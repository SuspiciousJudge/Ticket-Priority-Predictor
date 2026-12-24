const mongoose = require('mongoose');

/**
 * Developer Ping — interrupt-level attention request.
 * Distinct from notification: short-lived, urgent, requires acknowledgement.
 */
const PingSchema = new mongoose.Schema({
  ticket:    { type: mongoose.Schema.Types.ObjectId, ref: 'Ticket', required: true },
  from:      { type: mongoose.Schema.Types.ObjectId, ref: 'User',   required: true },
  to:        { type: mongoose.Schema.Types.ObjectId, ref: 'User',   required: true },
  // The specific text snippet the sender highlighted
  contextSnippet: { type: String, maxlength: 500 },
  message:   { type: String, maxlength: 300 },
  expiresAt: { type: Date,   default: () => new Date(Date.now() + 30 * 60 * 1000) }, // 30 min
  status:    { type: String, enum: ['pending', 'acknowledged', 'replied', 'expired'], default: 'pending' },
  reply:     { type: String, maxlength: 300 },
  repliedAt: { type: Date },
}, { timestamps: true });

PingSchema.index({ to: 1, status: 1, expiresAt: -1 });
PingSchema.index({ ticket: 1 });
// TTL: auto-remove expired pings after 48h
PingSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 48 * 3600 });

module.exports = mongoose.model('Ping', PingSchema);
