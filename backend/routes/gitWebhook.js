/**
 * Git Bridge Webhook
 * Receives push/PR events from GitHub/GitLab and links commits to tickets.
 *
 * Setup: add  POST /api/webhooks/git  as a webhook URL in your repo settings.
 * Secret verification via GITHUB_WEBHOOK_SECRET env var (optional for local dev).
 *
 * Ticket ID pattern in commit message: [TKT-123]  or  fixes TKT-456
 */

const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const Ticket = require('../models/Ticket');

const TICKET_ID_RE = /\b(?:TKT-|#)(\d+)\b/gi;

function extractTicketIds(text = '') {
  const ids = [];
  let m;
  while ((m = TICKET_ID_RE.exec(text)) !== null) {
    ids.push(`TKT-${m[1]}`);
  }
  TICKET_ID_RE.lastIndex = 0;
  return [...new Set(ids)];
}

function verifySignature(req) {
  const secret = process.env.GITHUB_WEBHOOK_SECRET;
  if (!secret) return true; // skip verification in dev
  const sig = req.headers['x-hub-signature-256'] || req.headers['x-hub-signature'];
  if (!sig) return false;
  const hmac = crypto.createHmac('sha256', secret);
  hmac.update(JSON.stringify(req.body));
  const expected = `sha256=${hmac.digest('hex')}`;
  return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}

// Derive new status from commit intent keywords
function inferStatusFromMessage(msg = '') {
  const lower = msg.toLowerCase();
  if (/\b(fix|fixes|fixed|resolve|resolves|resolved|close|closes|closed)\b/.test(lower)) return 'In Progress';
  if (/\b(wip|work in progress|start|working on)\b/.test(lower)) return 'In Progress';
  return null;
}

// POST /api/webhooks/git
router.post('/', express.json({ type: '*/*' }), async (req, res) => {
  if (!verifySignature(req)) {
    return res.status(401).json({ success: false, message: 'Invalid webhook signature' });
  }

  const event = req.headers['x-github-event'] || req.headers['x-gitlab-event'] || 'push';
  const payload = req.body;

  const commits = payload.commits || (payload.head_commit ? [payload.head_commit] : []);
  const branch  = payload.ref ? payload.ref.replace('refs/heads/', '') : payload.object_kind === 'push' ? payload.ref : null;

  const results = [];

  for (const commit of commits) {
    const message = commit.message || commit.title || '';
    const sha     = commit.id || commit.sha || '';
    const author  = commit.author?.name || commit.author?.username || 'unknown';
    const url     = commit.url || '';
    const ticketIds = extractTicketIds(message);

    for (const ticketId of ticketIds) {
      const ticket = await Ticket.findOne({ ticketId });
      if (!ticket) continue;

      // Append commit to history (cap at 50)
      const entry = { sha: sha.slice(0, 10), message: message.slice(0, 200), author, timestamp: new Date(), ciStatus: 'pending', url };
      ticket.commitHistory = [...(ticket.commitHistory || []).slice(-49), entry];

      if (branch) ticket.linkedBranch = branch;

      // Auto-status transition
      const newStatus = inferStatusFromMessage(message);
      if (newStatus && ticket.status === 'Open') {
        ticket.statusHistory = ticket.statusHistory || [];
        ticket.statusHistory.push({ from: ticket.status, to: newStatus, changedBy: null, changedAt: new Date() });
        ticket.status = newStatus;
      }

      // Flaky patch detector — reopened after a fix commit
      if (ticket.reopenCount >= 2 && /\b(fix|resolve)\b/i.test(message)) {
        ticket.regressionFingerprint = {
          detectedAt: new Date(),
          commitSha: sha.slice(0, 10),
          commitMessage: message.slice(0, 200),
          commitAuthor: author,
          matchedKeywords: ['reopen', 'fix'],
          confidence: Math.min(100, ticket.reopenCount * 30),
        };
      }

      await ticket.save();
      results.push({ ticketId, sha: sha.slice(0, 10), action: 'linked' });
    }
  }

  // CI status update (GitHub status events)
  if (event === 'status' || event === 'check_run') {
    const sha    = payload.sha || payload.check_run?.head_sha;
    const state  = payload.state || payload.check_run?.conclusion;
    const ciMap  = { success: 'passing', failure: 'failing', error: 'failing', pending: 'pending' };
    const ciStatus = ciMap[state] || 'unknown';

    if (sha) {
      await Ticket.updateMany(
        { 'commitHistory.sha': sha.slice(0, 10) },
        { $set: { 'commitHistory.$[el].ciStatus': ciStatus } },
        { arrayFilters: [{ 'el.sha': sha.slice(0, 10) }] }
      );
    }
  }

  return res.json({ success: true, processed: results.length, results });
});

module.exports = router;
