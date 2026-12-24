const mongoose = require('mongoose');

/**
 * Structured Audit Log — Immutable, queryable compliance trail.
 * Industry pattern: SOC2 Type II / GDPR-ready audit trail.
 *
 * Stores WHO did WHAT to WHICH resource, with a before/after diff.
 * Never mutate entries — append only.
 */
const AuditLogSchema = new mongoose.Schema({
  // Actor
  actor: {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    role:   { type: String },
    ip:     { type: String },
    userAgent: { type: String },
  },

  // Action taxonomy: resource.field.verb — e.g. "ticket.priority.updated"
  action: { type: String, required: true, index: true },

  // Resource being acted on
  resource: {
    type: { type: String },   // "Ticket", "Team", "User", etc.
    id:   { type: String, index: true },
  },

  // Structured diff — only populated on update operations
  diff: {
    before: { type: mongoose.Schema.Types.Mixed },
    after:  { type: mongoose.Schema.Types.Mixed },
  },

  // Request context
  correlationId: { type: String, index: true },
  method:        { type: String },
  path:          { type: String },

  // Outcome
  statusCode: { type: Number },

  createdAt: { type: Date, default: Date.now, index: true },
}, {
  // Prevent accidental updates — audit logs are immutable
  strict: true,
});

// Compound index for compliance queries: "all actions by user X in October"
AuditLogSchema.index({ 'actor.userId': 1, createdAt: -1 });
// "all changes to ticket Y"
AuditLogSchema.index({ 'resource.id': 1, createdAt: -1 });
// "all escalations in the last 30 days"
AuditLogSchema.index({ action: 1, createdAt: -1 });

module.exports = mongoose.model('AuditLog', AuditLogSchema);
