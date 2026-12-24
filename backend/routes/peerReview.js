const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const authorize = require('../middleware/authorize');
const Ticket = require('../models/Ticket');
const User = require('../models/User');

// POST /api/peer-review/request/:ticketId — agent requests peer review before closing
router.post('/request/:ticketId', auth, async (req, res, next) => {
  try {
    const ticket = await Ticket.findById(req.params.ticketId);
    if (!ticket) return res.status(404).json({ success: false, message: 'Ticket not found' });

    // Pick a random agent/manager (not the assignee, not the requester)
    const candidates = await User.find({
      _id: { $nin: [req.user._id, ticket.assignee] },
      role: { $in: ['admin', 'manager', 'agent'] },
      isActive: true,
    }).select('_id name').limit(10).lean();

    if (!candidates.length) {
      // No peer available — auto-approve and allow close
      ticket.peerReview = { status: 'skipped' };
      await ticket.save();
      return res.json({ success: true, data: ticket.peerReview, skipped: true });
    }

    const reviewer = candidates[Math.floor(Math.random() * candidates.length)];
    ticket.peerReview = { status: 'pending', reviewedBy: reviewer._id };
    await ticket.save();

    return res.json({ success: true, data: { ...ticket.peerReview.toObject?.() || ticket.peerReview, reviewer } });
  } catch (err) { next(err); }
});

// PATCH /api/peer-review/:ticketId/submit — reviewer submits verdict
router.patch('/:ticketId/submit', auth, async (req, res, next) => {
  try {
    const { verdict, note } = req.body;
    if (!['yes', 'partially', 'no'].includes(verdict)) {
      return res.status(400).json({ success: false, message: 'verdict must be yes | partially | no' });
    }

    const ticket = await Ticket.findById(req.params.ticketId);
    if (!ticket) return res.status(404).json({ success: false, message: 'Ticket not found' });
    if (String(ticket.peerReview?.reviewedBy) !== String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'You are not the assigned reviewer' });
    }

    ticket.peerReview.verdict    = verdict;
    ticket.peerReview.note       = (note || '').slice(0, 300);
    ticket.peerReview.reviewedAt = new Date();
    ticket.peerReview.status     = verdict === 'no' ? 'rejected' : 'approved';

    // If rejected, reopen the ticket
    if (verdict === 'no') {
      ticket.statusHistory.push({ from: ticket.status, to: 'Open', changedBy: req.user._id });
      ticket.status = 'Open';
      ticket.reopenCount = (ticket.reopenCount || 0) + 1;
    }

    await ticket.save();
    return res.json({ success: true, data: ticket });
  } catch (err) { next(err); }
});

// GET /api/peer-review/pending — reviews assigned to current user
router.get('/pending', auth, async (req, res, next) => {
  try {
    const tickets = await Ticket.find({
      'peerReview.reviewedBy': req.user._id,
      'peerReview.status': 'pending',
    })
      .select('ticketId title priority peerReview createdAt')
      .limit(20)
      .lean();
    return res.json({ success: true, data: tickets });
  } catch (err) { next(err); }
});

module.exports = router;
