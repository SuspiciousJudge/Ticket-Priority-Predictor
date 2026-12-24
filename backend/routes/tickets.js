const express = require('express');
const router = express.Router();
const ticketController = require('../controllers/ticketController');
const auth = require('../middleware/auth');
const authorize = require('../middleware/authorize');
const { heavyExportLimiter } = require('../middleware/rateLimiters');
const idempotency = require('../middleware/idempotency');
const Ticket = require('../models/Ticket');
const mongoose = require('mongoose');

router.get('/stats', auth, ticketController.stats);
router.get('/export-csv', auth, authorize('admin', 'manager'), heavyExportLimiter, ticketController.exportCsv);
router.get('/export-json', auth, authorize('admin', 'manager'), heavyExportLimiter, ticketController.exportJson);
router.get('/executive-snapshot', auth, authorize('admin', 'manager'), heavyExportLimiter, ticketController.executiveSnapshotPdf);

// Ticket Archaeology — longitudinal history of similar resolved tickets
router.get('/:id/archaeology', auth, async (req, res, next) => {
  try {
    const source = await Ticket.findById(req.params.id).select('title description category tags').lean();
    if (!source) return res.status(404).json({ success: false, message: 'Ticket not found' });

    // Tokenize for keyword match
    const words = `${source.title} ${source.description || ''}`
      .toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/)
      .filter(w => w.length > 3 && !['this','that','with','from','have','been','they','their','what','when','will','your','about','which'].includes(w));
    const keyWords = [...new Set(words)].slice(0, 15);

    // Find resolved tickets with overlapping keywords
    const resolved = await Ticket.find({
      _id: { $ne: req.params.id },
      status: { $in: ['Resolved', 'Closed'] },
      resolutionTime: { $exists: true, $ne: null },
      $text: { $search: keyWords.slice(0, 5).join(' ') },
    })
      .select('ticketId title priority resolutionTime createdAt updatedAt reopenCount comments category assignee')
      .populate('assignee', 'name')
      .sort({ createdAt: -1 })
      .limit(10)
      .lean();

    // Trend: group by month
    const monthCounts = {};
    for (const t of resolved) {
      const key = new Date(t.createdAt).toISOString().slice(0, 7);
      monthCounts[key] = (monthCounts[key] || 0) + 1;
    }
    const trend = Object.entries(monthCounts)
      .map(([month, count]) => ({ month, count }))
      .sort((a, b) => a.month.localeCompare(b.month));

    // Most common resolution (last comment as proxy)
    const resolutions = resolved.map(t => ({
      ticketId: t.ticketId,
      title: t.title,
      priority: t.priority,
      resolvedBy: t.assignee?.name || 'Unknown',
      resolutionTimeH: t.resolutionTime,
      resolvedAt: t.updatedAt,
      reopenCount: t.reopenCount || 0,
      lastComment: t.comments?.[t.comments.length - 1]?.text?.slice(0, 200) || '',
    }));

    return res.json({
      success: true,
      data: {
        totalOccurrences: resolved.length,
        trend,
        resolutions,
        keywords: keyWords.slice(0, 8),
        increasing: trend.length >= 2 && trend[trend.length - 1].count >= trend[trend.length - 2].count,
      },
    });
  } catch (err) { next(err); }
});

// SLA Domino — which tickets breach if this one takes N more hours
router.get('/:id/sla-domino', auth, async (req, res, next) => {
  try {
    const extraHours = Number(req.query.extraHours) || 2;
    const source = await Ticket.findById(req.params.id).select('priority slaDeadline team').lean();
    if (!source) return res.status(404).json({ success: false, message: 'Ticket not found' });

    const simulatedNow = new Date(Date.now() + extraHours * 60 * 60 * 1000);

    const atRisk = await Ticket.find({
      _id: { $ne: req.params.id },
      status: { $in: ['Open', 'In Progress'] },
      slaDeadline: { $gte: new Date(), $lte: simulatedNow },
      ...(source.team ? { team: source.team } : {}),
    })
      .select('ticketId title priority slaDeadline assignee customerTier')
      .populate('assignee', 'name')
      .sort({ slaDeadline: 1 })
      .limit(10)
      .lean();

    // Agents sorted by workload (assigned open tickets count)
    const agentLoads = await Ticket.aggregate([
      { $match: { status: { $in: ['Open', 'In Progress'] }, assignee: { $exists: true, $ne: null } } },
      { $group: { _id: '$assignee', load: { $sum: 1 } } },
      { $sort: { load: 1 } },
      { $limit: 5 },
    ]);

    return res.json({
      success: true,
      data: {
        simulatedExtraHours: extraHours,
        ticketsAtRisk: atRisk.map(t => ({
          ...t,
          minutesLeft: Math.max(0, Math.round((new Date(t.slaDeadline) - new Date()) / 60000)),
        })),
        agentsByLoad: agentLoads,
      },
    });
  } catch (err) { next(err); }
});

// PATCH /:id/timebox — start or cancel time-boxing
router.patch('/:id/timebox', auth, async (req, res, next) => {
  try {
    const { durationMin, action } = req.body;
    const ticket = await Ticket.findById(req.params.id);
    if (!ticket) return res.status(404).json({ success: false, message: 'Ticket not found' });

    if (action === 'cancel') {
      ticket.timeBox = undefined;
    } else {
      const mins = Math.min(120, Math.max(5, Number(durationMin) || 25));
      ticket.timeBox = {
        startedAt:   new Date(),
        durationMin: mins,
        expiresAt:   new Date(Date.now() + mins * 60 * 1000),
        agentId:     req.user._id,
        expired:     false,
      };
    }
    await ticket.save();
    return res.json({ success: true, data: ticket.timeBox });
  } catch (err) { next(err); }
});

router.get('/:id/similar', auth, ticketController.similar);
router.get('/:id', auth, ticketController.getById);
router.post('/:id/comments', auth, ticketController.addComment);
router.put('/:id', auth, ticketController.update);
router.delete('/:id', auth, ticketController.remove);
router.post('/search', auth, ticketController.semanticSearch);

router.get('/', auth, ticketController.getAll);
router.post('/', auth, idempotency, ticketController.create);
router.post('/import-json', auth, authorize('admin'), heavyExportLimiter, ticketController.importJson);

module.exports = router;
