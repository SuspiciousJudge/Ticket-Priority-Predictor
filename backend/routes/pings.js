const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const Ping = require('../models/Ping');
const User = require('../models/User');

// POST /api/pings — send a ping
router.post('/', auth, async (req, res, next) => {
  try {
    const { ticketId, toUserId, contextSnippet, message } = req.body;
    if (!ticketId || !toUserId) {
      return res.status(400).json({ success: false, message: 'ticketId and toUserId are required' });
    }
    if (String(toUserId) === String(req.user._id)) {
      return res.status(400).json({ success: false, message: 'Cannot ping yourself' });
    }

    const target = await User.findById(toUserId).select('_id name');
    if (!target) return res.status(404).json({ success: false, message: 'Target user not found' });

    const ping = await Ping.create({
      ticket: ticketId,
      from:   req.user._id,
      to:     toUserId,
      contextSnippet: (contextSnippet || '').slice(0, 500),
      message: (message || '').slice(0, 300),
    });

    return res.status(201).json({ success: true, data: ping });
  } catch (err) { next(err); }
});

// GET /api/pings/my — pings sent TO the current user
router.get('/my', auth, async (req, res, next) => {
  try {
    const pings = await Ping.find({
      to:       req.user._id,
      status:   { $in: ['pending', 'replied'] },
      expiresAt: { $gt: new Date() },
    })
      .populate('from', 'name avatar')
      .populate('ticket', 'ticketId title priority')
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();

    return res.json({ success: true, data: pings });
  } catch (err) { next(err); }
});

// GET /api/pings/ticket/:ticketId — ping log for a ticket
router.get('/ticket/:ticketId', auth, async (req, res, next) => {
  try {
    const pings = await Ping.find({ ticket: req.params.ticketId })
      .populate('from', 'name avatar')
      .populate('to', 'name avatar')
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    return res.json({ success: true, data: pings });
  } catch (err) { next(err); }
});

// PATCH /api/pings/:id/acknowledge
router.patch('/:id/acknowledge', auth, async (req, res, next) => {
  try {
    const ping = await Ping.findOne({ _id: req.params.id, to: req.user._id });
    if (!ping) return res.status(404).json({ success: false, message: 'Ping not found' });
    ping.status = 'acknowledged';
    await ping.save();
    return res.json({ success: true, data: ping });
  } catch (err) { next(err); }
});

// PATCH /api/pings/:id/reply
router.patch('/:id/reply', auth, async (req, res, next) => {
  try {
    const ping = await Ping.findOne({ _id: req.params.id, to: req.user._id });
    if (!ping) return res.status(404).json({ success: false, message: 'Ping not found' });
    ping.reply    = (req.body.reply || '').slice(0, 300);
    ping.status   = 'replied';
    ping.repliedAt = new Date();
    await ping.save();
    return res.json({ success: true, data: ping });
  } catch (err) { next(err); }
});

module.exports = router;
