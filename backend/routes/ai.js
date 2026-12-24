const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const authorize = require('../middleware/authorize');
const Ticket = require('../models/Ticket');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const { getModelHealth, getModelMetrics } = require('../utils/mlPredict');
const { runRetrain } = require('../utils/retrain');
const { explainPrediction } = require('../utils/mlPredict');
const { aiLimiter } = require('../middleware/rateLimiters');
const { getBreaker, getAllBreakerStatuses } = require('../utils/circuitBreaker');

// Circuit breaker for the external Gemini AI service
const geminiBreaker = getBreaker('gemini-ai', { threshold: 5, cooldownMs: 30_000 });

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const AIConversation = require('../models/AIConversation');

function normalizeText(value, maxLen) {
  return String(value || '').trim().slice(0, maxLen);
}

// GET /api/ai/model-health
router.get('/model-health', auth, authorize('admin', 'manager'), aiLimiter, async (req, res, next) => {
  try {
    const health = await getModelHealth();
    return res.json({ success: true, data: health });
  } catch (err) {
    return next(err);
  }
});

// GET /api/ai/model-metrics
router.get('/model-metrics', auth, authorize('admin', 'manager'), aiLimiter, async (req, res, next) => {
  try {
    const metrics = getModelMetrics();
    return res.json({ success: true, data: metrics });
  } catch (err) {
    return next(err);
  }
});

// POST /api/ai/retrain - trigger retraining (admin only)
router.post('/retrain', auth, authorize('admin'), aiLimiter, async (req, res, next) => {
  try {
    if (process.env.ENABLE_AUTO_RETRAIN !== 'true' && process.env.ALLOW_MANUAL_RETRAIN !== 'true') {
      return res.status(403).json({ success: false, message: 'Retraining disabled in server config' });
    }
    const result = await runRetrain();
    return res.json({ success: true, data: result });
  } catch (err) {
    return next(err);
  }
});

// POST /api/ai/explain — return explainability info for a ticket
router.post('/explain', auth, authorize('admin', 'manager'), aiLimiter, async (req, res, next) => {
  try {
    const title = String(req.body?.title || '').slice(0, 500);
    const description = String(req.body?.description || '').slice(0, 4000);
    if (!title) return res.status(400).json({ success: false, message: 'title is required' });
    const explanation = await explainPrediction(title, description, req.body?.customerTier || '');
    return res.json({ success: true, data: explanation });
  } catch (err) { next(err); }
});

// GET /api/ai/conversation — fetch recent conversation for user (self) or admin for any user
router.get('/conversation/:userId?', auth, aiLimiter, async (req, res, next) => {
  try {
    const targetUser = req.params.userId || (req.user && req.user._id);
    if (!targetUser) return res.status(400).json({ success: false, message: 'userId required' });
    if (String(targetUser) !== String(req.user?._id) && !['admin','manager'].includes(req.user.role)) {
      return res.status(403).json({ success: false, message: 'Forbidden' });
    }
    const conv = await AIConversation.findOne({ userId: targetUser }).lean();
    return res.json({ success: true, data: conv || { messages: [] } });
  } catch (err) { next(err); }
});

// POST /api/ai/chat
router.post('/chat', auth, aiLimiter, async (req, res, next) => {
  try {
    const message = normalizeText(req.body?.message, 4000);
    const conversationHistory = Array.isArray(req.body?.conversationHistory) ? req.body.conversationHistory.slice(-20) : [];

    if (!message) {
      return res.status(400).json({ success: false, message: 'Message is required' });
    }

    const safeHistory = conversationHistory
      .filter((msg) => msg && (msg.role === 'user' || msg.role === 'assistant'))
      .map((msg) => ({
        role: msg.role,
        content: normalizeText(msg.content, 2000),
      }));

    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({ success: false, message: 'AI service not configured. Please set GEMINI_API_KEY.' });
    }

    // Fetch user's recent tickets for context
    const userId = req.user?._id;
    let ticketContext = '';
    if (userId) {
      const recentTickets = await Ticket.find({
        $or: [{ assignee: userId }, { createdBy: userId }]
      })
        .sort({ createdAt: -1 })
        .limit(10)
        .select('ticketId title description priority status category createdAt')
        .lean();

      if (recentTickets.length > 0) {
        ticketContext = '\n\nHere are the user\'s recent tickets:\n' +
          recentTickets.map(t =>
            `- [${t.ticketId}] "${t.title}" | Priority: ${t.priority} | Status: ${t.status} | Category: ${t.category || 'N/A'}`
          ).join('\n');
      }
    }

    // Fetch overall stats
    const stats = await Ticket.aggregate([
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          open: { $sum: { $cond: [{ $eq: ['$status', 'Open'] }, 1, 0] } },
          inProgress: { $sum: { $cond: [{ $eq: ['$status', 'In Progress'] }, 1, 0] } },
          resolved: { $sum: { $cond: [{ $eq: ['$status', 'Resolved'] }, 1, 0] } },
          critical: { $sum: { $cond: [{ $eq: ['$priority', 'Critical'] }, 1, 0] } },
          high: { $sum: { $cond: [{ $eq: ['$priority', 'High'] }, 1, 0] } },
        }
      }
    ]);
    const s = stats[0] || {};
    const statsContext = `\nCurrent system stats: ${s.total || 0} total tickets, ${s.open || 0} open, ${s.inProgress || 0} in progress, ${s.resolved || 0} resolved, ${s.critical || 0} critical, ${s.high || 0} high priority.`;

    const systemPrompt = `You are TicketIQ Assistant — a helpful, concise IT service management assistant built into the TicketIQ dashboard.

Your capabilities:
- Answer questions about the user's tickets (status, priority, assignments)
- Provide insights and summaries from ticket data
- Suggest solutions based on common IT issues
- Help draft ticket descriptions
- Explain priority levels and SLA implications

Rules:
- Be concise and professional
- Use markdown formatting for lists and emphasis
- If you don't know something, say so honestly
- Never make up ticket data — only reference what's provided
- Keep responses under 300 words unless asked for detail
${statsContext}${ticketContext}`;

    const model = genAI.getGenerativeModel({ model: 'gemini-pro' });

    const formattedHistory = safeHistory
      .map(msg => ({
        role: msg.role === 'user' ? 'user' : 'model',
        parts: [{ text: msg.content }],
      }))
      .filter((msg, idx) => {
        if (idx === 0) return msg.role === 'user';
        return true;
      });

    const chat = model.startChat({
      history: formattedHistory,
    });

    const userMessageWithContext = `${systemPrompt}\n\nUser query: ${message}`;
    const result = await chat.sendMessage(userMessageWithContext);
    const response = result.response.text();

    // Persist conversation if enabled
    try {
      if (process.env.SAVE_CHAT_HISTORY === 'true' && req.user && req.user._id) {
        const conv = await AIConversation.findOneAndUpdate(
          { userId: req.user._id },
          { $push: { messages: { role: 'user', content: message } } , $set: { updatedAt: new Date() } },
          { upsert: true, new: true }
        );
        // push assistant reply
        conv.messages.push({ role: 'assistant', content: response });
        conv.updatedAt = new Date();
        await conv.save();
      }
    } catch (e) { console.warn('Saving chat history failed:', e && e.message); }

    res.json({
      success: true,
      data: {
        message: response,
        role: 'assistant',
      },
    });
  } catch (err) {
    console.error('AI Chat Error:', err);
    if (err.message?.includes('API_KEY')) {
      return res.status(500).json({ success: false, message: 'Invalid Gemini API key' });
    }
    next(err);
  }
});

// POST /api/ai/suggest-priority — Quick priority suggestion without full chat
router.post('/suggest-priority', auth, aiLimiter, async (req, res, next) => {
  try {
    const title = normalizeText(req.body?.title, 500);
    const description = normalizeText(req.body?.description, 4000);
    if (!title) return res.status(400).json({ success: false, message: 'Title is required' });

    if (!process.env.GEMINI_API_KEY) {
      // Fallback to rule-based
      const { predictPriority } = require('../utils/mlPredict');
      const prediction = await predictPriority(title, description || '', '');
      return res.json({ success: true, data: prediction });
    }

    const model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash' });
    const prompt = `You are an IT ticket priority classifier. Given the following ticket, respond ONLY with a JSON object (no markdown, no code fences):
{"priority": "Critical|High|Medium|Low", "confidence": 0-100, "reasoning": "one sentence explanation"}

Title: ${title}
Description: ${description || 'No description provided'}`;

    const fallback = () => {
      const { predictPriority } = require('../utils/mlPredict');
      return predictPriority(title, description || '', '');
    };

    const rawResult = await geminiBreaker.call(
      () => model.generateContent(prompt).then((r) => ({ _raw: r.response.text().trim() })),
      fallback,
    );

    // If we got a raw Gemini response, parse it; otherwise it's already the fallback shape
    if (rawResult?._raw) {
      try {
        const parsed = JSON.parse(rawResult._raw.replace(/```json\n?|\n?```/g, '').trim());
        return res.json({ success: true, data: parsed, source: 'ai' });
      } catch {
        return res.json({ success: true, data: { priority: 'Medium', confidence: 50, reasoning: 'Could not parse AI response' }, source: 'ai' });
      }
    }
    return res.json({ success: true, data: rawResult, source: 'fallback', circuitOpen: geminiBreaker.isOpen });
  } catch (err) { next(err); }
});

// GET /api/ai/circuit-status — exposes breaker state for ops/health dashboards
router.get('/circuit-status', auth, authorize('admin', 'manager'), (req, res) => {
  res.json({ success: true, data: getAllBreakerStatuses() });
});

// POST /api/ai/draft-reply
router.post('/draft-reply', auth, aiLimiter, async (req, res, next) => {
  try {
    const ticketTitle = normalizeText(req.body?.ticketTitle, 500);
    const ticketDescription = normalizeText(req.body?.ticketDescription, 4000);
    const tone = normalizeText(req.body?.tone || 'professional', 30);
    const length = normalizeText(req.body?.length || 'standard', 20);
    if (!ticketTitle) {
      return res.status(400).json({ success: false, message: 'ticketTitle is required' });
    }

    if (!process.env.GEMINI_API_KEY) {
      const fallbackLength = length === 'brief'
        ? `Thank you for reporting this issue. We are reviewing it and will update you soon.`
        : `Thanks for reporting this issue. We have reviewed the ticket "${ticketTitle}" and are actively investigating it. Next update will be shared once we complete initial triage.`;
      return res.json({ success: true, data: { draft: fallbackLength } });
    }

    const model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash' });
    const wordLimit = length === 'brief' ? '40 words' : length === 'detailed' ? '120 words' : '80 words';
    const prompt = `Write a ${length} customer-facing ticket update in ${tone} tone.
Ticket title: ${ticketTitle}
Ticket description: ${ticketDescription || 'No description'}

Rules:
- Keep it under ${wordLimit}
- Mention current status and next action
- Do not promise an exact resolution time unless explicitly known
- Output only the message text`;

    const result = await model.generateContent(prompt);
    const draft = result.response.text().trim();
    return res.json({ success: true, data: { draft } });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
