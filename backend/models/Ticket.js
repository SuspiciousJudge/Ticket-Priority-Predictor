const mongoose = require('mongoose');

const AttachmentSchema = new mongoose.Schema({
  filename: String,
  url: String,
  uploadedAt: { type: Date, default: Date.now }
});

const CommentSub = new mongoose.Schema({
  author: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  text: String,
  createdAt: { type: Date, default: Date.now }
});

const AiPredSchema = new mongoose.Schema({
  predictedPriority: String,
  confidence: Number,
  reasoning: String
}, { _id: false });

const SimilarSchema = new mongoose.Schema({
  ticketId: String,
  similarity: Number
}, { _id: false });

const PriorityOverrideSchema = new mongoose.Schema({
  from: String,
  to: String,
  reason: String,
  overriddenBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  overriddenAt: { type: Date, default: Date.now },
}, { _id: false });

const StatusHistorySchema = new mongoose.Schema({
  from: String,
  to: String,
  changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  changedAt: { type: Date, default: Date.now },
}, { _id: false });

const ModelFeedbackSchema = new mongoose.Schema({
  correct: { type: Boolean, required: true },
  comment: String,
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  createdAt: { type: Date, default: Date.now },
}, { _id: false });

const TicketSchema = new mongoose.Schema({
  ticketId:       { type: String, unique: true },
  // Optimistic Concurrency Control — client must echo this value on updates.
  // Server rejects with 409 if version doesn't match (concurrent edit detected).
  schemaVersion:  { type: Number, default: 0 },
  title: { type: String, required: true },
  description: { type: String, required: true },
  priority: { type: String, enum: ['Critical', 'High', 'Medium', 'Low'], default: 'Medium' },
  status: { type: String, enum: ['Open', 'In Progress', 'Resolved', 'Closed'], default: 'Open' },
  category: String,
  customerTier: { type: String, enum: ['Enterprise', 'Business', 'Professional', 'Premium', 'Basic', 'Free'], default: 'Basic' },
  assignee: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  team: { type: mongoose.Schema.Types.ObjectId, ref: 'Team' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  sentiment: { type: String, enum: ['Angry', 'Frustrated', 'Neutral', 'Calm', 'Happy'] },
  confidence: { type: Number },
  estimatedTime: String,
  estimatedResolutionTime: Number,
  resolutionTime: Number,
  slaDeadline: { type: Date },
  affectedUsers: Number,
  tags: [String],
  attachments: [AttachmentSchema],
  comments: [CommentSub],
  aiPredictions: AiPredSchema,
  similarTickets: [SimilarSchema],
  impactScore: { type: Number, default: 0 },
  priorityOverrideAudit: [PriorityOverrideSchema],
  statusHistory: [StatusHistorySchema],
  modelFeedback: [ModelFeedbackSchema],
  reopenCount: { type: Number, default: 0 },

  // Git Bridge — links commits/branches to this ticket
  linkedBranch: { type: String },
  commitHistory: [{
    sha:       { type: String },
    message:   { type: String },
    author:    { type: String },
    timestamp: { type: Date },
    ciStatus:  { type: String, enum: ['passing', 'failing', 'pending', 'unknown'], default: 'unknown' },
    url:       { type: String },
    _id: false,
  }],
  regressionFingerprint: {
    detectedAt:    { type: Date },
    commitSha:     { type: String },
    commitMessage: { type: String },
    commitAuthor:  { type: String },
    matchedKeywords: [String],
    confidence:    { type: Number },
  },

  // Peer Review gate — quality check before close
  peerReview: {
    status:     { type: String, enum: ['pending', 'approved', 'rejected', 'skipped'], default: 'skipped' },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: { type: Date },
    verdict:    { type: String, enum: ['yes', 'partially', 'no'] },
    note:       { type: String },
  },

  // Time-boxing — agent self-imposes a resolution timer
  timeBox: {
    startedAt:   { type: Date },
    durationMin: { type: Number },
    expiresAt:   { type: Date },
    agentId:     { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    expired:     { type: Boolean, default: false },
  },
}, { timestamps: true });

// Indexes for query performance
TicketSchema.index({ team: 1, status: 1 });
TicketSchema.index({ priority: 1 });
TicketSchema.index({ createdAt: -1 });
TicketSchema.index({ assignee: 1, status: 1 });
TicketSchema.index({ title: 'text', description: 'text' });

module.exports = mongoose.model('Ticket', TicketSchema);
