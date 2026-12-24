const { randomUUID } = require('crypto');

/**
 * Correlation ID Middleware
 * Propagates or generates a unique request ID across the full call chain.
 * Industry pattern: OpenTelemetry / distributed tracing foundation.
 *
 * Client sends:  X-Correlation-ID: <uuid>   (optional)
 * Server stamps: X-Correlation-ID: <uuid>   on every response
 * req.correlationId is available to all downstream middleware and controllers.
 */
module.exports = function correlationId(req, res, next) {
  const incoming = req.headers['x-correlation-id'];
  // Trust incoming IDs only if they look like a UUID (basic sanity check)
  const isValidUUID = typeof incoming === 'string' && /^[0-9a-f-]{32,36}$/i.test(incoming);
  req.correlationId = isValidUUID ? incoming : randomUUID();

  res.setHeader('X-Correlation-ID', req.correlationId);
  next();
};
