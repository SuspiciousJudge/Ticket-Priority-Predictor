const AuditLog = require('../models/AuditLog');

// Fields to redact from diff snapshots (never log secrets)
const REDACTED_FIELDS = new Set(['password', 'token', 'resetPasswordToken', 'secret', 'apiKey']);

function redact(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  const clean = {};
  for (const [k, v] of Object.entries(obj)) {
    clean[k] = REDACTED_FIELDS.has(k) ? '[REDACTED]' : v;
  }
  return clean;
}

/**
 * Derive a human-readable action string from the HTTP context.
 * Format: resource.verb — e.g. "ticket.created", "ticket.priority.updated"
 */
function deriveAction(method, path, body) {
  const seg = path.replace(/^\/api(\/v\d+)?/, '').split('/').filter(Boolean);
  const resource = seg[0] || 'unknown';
  const hasId = seg[1] && seg[1].length > 10; // likely an ObjectId
  const sub = hasId ? seg[2] : seg[1];

  if (method === 'POST' && !hasId) return `${resource}.created`;
  if (method === 'POST' && sub === 'comments') return `ticket.comment.added`;
  if (method === 'PUT' || method === 'PATCH') {
    // Detect specific field changes for richer action labels
    if (body?.priority) return `ticket.priority.updated`;
    if (body?.status)   return `ticket.status.updated`;
    if (body?.assignee) return `ticket.assignee.updated`;
    return `${resource}.updated`;
  }
  if (method === 'DELETE') return `${resource}.deleted`;
  return `${resource}.${method.toLowerCase()}`;
}

module.exports = async function auditLogger(req, res, next) {
  const method = (req.method || '').toUpperCase();
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) return next();

  // Capture response status code after the handler runs
  const originalJson = res.json.bind(res);
  let capturedStatus = 200;
  res.json = function (body) {
    capturedStatus = res.statusCode;
    return originalJson(body);
  };

  // Run handler first, then log
  res.on('finish', () => {
    try {
      const seg = (req.originalUrl || req.url).replace(/^\/api(\/v\d+)?/, '').split('/').filter(Boolean);
      const resourceType = (seg[0] || 'unknown').replace(/s$/, ''); // "tickets" → "ticket"
      const resourceId = seg[1] && seg[1].length > 10 ? seg[1] : undefined;

      const entry = new AuditLog({
        actor: {
          userId:    req.user?._id || null,
          role:      req.user?.role || 'anonymous',
          ip:        req.ip || req.connection?.remoteAddress,
          userAgent: req.get('User-Agent') || '',
        },
        action:   deriveAction(method, req.originalUrl || req.url, req.body),
        resource: { type: resourceType, id: resourceId },
        diff: method !== 'DELETE' ? {
          before: undefined,              // populated by controller when available
          after:  redact(req.body || {}),
        } : undefined,
        correlationId: req.correlationId,
        method,
        path:       req.originalUrl || req.url,
        statusCode: capturedStatus,
      });

      entry.save().catch((e) => console.warn('[audit] save failed:', e?.message));
    } catch (e) {
      console.warn('[audit] logger error:', e?.message);
    }
  });

  return next();
};
