/**
 * SLO Metrics API
 * Industry pattern: Google SRE — Service Level Objectives + Error Budget.
 *
 * Surfaces real operational metrics from the ticket database:
 *   - SLO compliance per priority tier (% resolved within target SLA window)
 *   - Error budget: how much of the monthly allowance is consumed
 *   - Burn rate: at current pace, when does the error budget exhaust?
 *   - Ticket throughput: created vs resolved per day (velocity)
 *   - Resolution time distribution: p50, p90, p99
 *   - Reopen rate: measure of resolution quality
 */

const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const authorize = require('../middleware/authorize');
const Ticket = require('../models/Ticket');
const AuditLog = require('../models/AuditLog');
const { getAllBreakerStatuses } = require('../utils/circuitBreaker');

// SLA targets in hours per priority (matches getSlaDeadline in ticketController)
const SLA_TARGETS_H = { Critical: 4, High: 12, Medium: 48, Low: 120 };

// Monthly SLO targets: % of tickets that must meet SLA
const SLO_TARGETS = { Critical: 99, High: 95, Medium: 90, Low: 85 };

function percentile(sortedArr, p) {
  if (!sortedArr.length) return 0;
  const idx = Math.ceil((p / 100) * sortedArr.length) - 1;
  return sortedArr[Math.max(0, idx)];
}

// GET /api/metrics/slo
router.get('/slo', auth, authorize('admin', 'manager', 'agent'), async (req, res, next) => {
  try {
    const windowDays = Math.min(90, Math.max(1, Number(req.query.days) || 30));
    const since = new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000);
    const teamFilter = req.query.team ? { team: req.query.team } : {};

    // Pull resolved tickets in the window with their resolution times
    const resolvedTickets = await Ticket.find({
      ...teamFilter,
      status: { $in: ['Resolved', 'Closed'] },
      updatedAt: { $gte: since },
      resolutionTime: { $exists: true, $ne: null },
    }).select('priority resolutionTime reopenCount createdAt').lean();

    // SLO compliance per priority
    const sloCompliance = {};
    for (const [priority, targetH] of Object.entries(SLA_TARGETS_H)) {
      const bucket = resolvedTickets.filter(t => t.priority === priority);
      const metSla  = bucket.filter(t => (t.resolutionTime || 0) <= targetH);
      const compliance = bucket.length
        ? Math.round((metSla.length / bucket.length) * 100 * 10) / 10
        : null;

      const sloTarget = SLO_TARGETS[priority];
      const errorBudgetTotal   = 100 - sloTarget;           // e.g. 1% for Critical
      const errorBudgetConsumed = compliance !== null
        ? Math.max(0, sloTarget - compliance)
        : null;
      const errorBudgetRemaining = errorBudgetConsumed !== null
        ? Math.max(0, errorBudgetTotal - errorBudgetConsumed)
        : null;

      // Burn rate: at current consumption, how many days until budget exhausted?
      const burnRatePerDay = errorBudgetConsumed !== null && windowDays > 0
        ? errorBudgetConsumed / windowDays
        : 0;
      const daysUntilExhaustion = burnRatePerDay > 0
        ? Math.round(errorBudgetRemaining / burnRatePerDay)
        : null;

      sloCompliance[priority] = {
        targetSlaHours: targetH,
        sloTarget,
        ticketsTotal: bucket.length,
        ticketsMetSla: metSla.length,
        compliancePct: compliance,
        errorBudget: {
          total:        parseFloat(errorBudgetTotal.toFixed(2)),
          consumed:     errorBudgetConsumed !== null ? parseFloat(errorBudgetConsumed.toFixed(2)) : null,
          remaining:    errorBudgetRemaining !== null ? parseFloat(errorBudgetRemaining.toFixed(2)) : null,
          burnRatePerDay: parseFloat(burnRatePerDay.toFixed(4)),
          daysUntilExhaustion,
          status: daysUntilExhaustion === null ? 'ok'
            : daysUntilExhaustion <= 3  ? 'critical'
            : daysUntilExhaustion <= 10 ? 'warning'
            : 'ok',
        },
      };
    }

    // Ticket throughput: created vs resolved per day for the window
    const [created, resolved] = await Promise.all([
      Ticket.aggregate([
        { $match: { ...teamFilter, createdAt: { $gte: since } } },
        { $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
            count: { $sum: 1 },
        }},
        { $sort: { _id: 1 } },
      ]),
      Ticket.aggregate([
        { $match: { ...teamFilter, updatedAt: { $gte: since }, status: { $in: ['Resolved', 'Closed'] } } },
        { $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$updatedAt' } },
            count: { $sum: 1 },
        }},
        { $sort: { _id: 1 } },
      ]),
    ]);

    // Merge into unified daily series
    const dailyMap = {};
    for (const d of created)  dailyMap[d._id] = { date: d._id, created: d.count, resolved: 0 };
    for (const d of resolved) {
      if (!dailyMap[d._id]) dailyMap[d._id] = { date: d._id, created: 0, resolved: 0 };
      dailyMap[d._id].resolved = d.count;
    }
    const throughput = Object.values(dailyMap).sort((a, b) => a.date.localeCompare(b.date));

    // Resolution time distribution (in hours) — p50, p90, p99
    const allResolutionTimes = resolvedTickets
      .map(t => t.resolutionTime)
      .filter(v => v != null && v > 0)
      .sort((a, b) => a - b);

    const resolutionDistribution = {
      p50: percentile(allResolutionTimes, 50),
      p90: percentile(allResolutionTimes, 90),
      p99: percentile(allResolutionTimes, 99),
      mean: allResolutionTimes.length
        ? Math.round(allResolutionTimes.reduce((s, v) => s + v, 0) / allResolutionTimes.length * 10) / 10
        : 0,
      sampleSize: allResolutionTimes.length,
    };

    // Reopen rate (quality metric)
    const reopenTotal = resolvedTickets.filter(t => (t.reopenCount || 0) > 0).length;
    const reopenRate  = resolvedTickets.length
      ? parseFloat(((reopenTotal / resolvedTickets.length) * 100).toFixed(2))
      : 0;

    // Currently open by priority (backlog snapshot)
    const openByPriority = await Ticket.aggregate([
      { $match: { ...teamFilter, status: { $in: ['Open', 'In Progress'] } } },
      { $group: { _id: '$priority', count: { $sum: 1 } } },
    ]);

    // Circuit breaker health
    const serviceHealth = getAllBreakerStatuses();

    return res.json({
      success: true,
      data: {
        windowDays,
        generatedAt: new Date().toISOString(),
        sloCompliance,
        throughput,
        resolutionDistribution,
        reopenRate,
        openBacklog: Object.fromEntries(openByPriority.map(p => [p._id, p.count])),
        serviceHealth,
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/metrics/audit-summary — recent audit activity (compliance view)
router.get('/audit-summary', auth, authorize('admin', 'manager'), async (req, res, next) => {
  try {
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000); // last 7 days

    const [actionCounts, topActors] = await Promise.all([
      AuditLog.aggregate([
        { $match: { createdAt: { $gte: since } } },
        { $group: { _id: '$action', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 20 },
      ]),
      AuditLog.aggregate([
        { $match: { createdAt: { $gte: since }, 'actor.userId': { $ne: null } } },
        { $group: { _id: '$actor.userId', role: { $first: '$actor.role' }, count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 10 },
      ]),
    ]);

    return res.json({
      success: true,
      data: { windowDays: 7, actionCounts, topActors },
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
