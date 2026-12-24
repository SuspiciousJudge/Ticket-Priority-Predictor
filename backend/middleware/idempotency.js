const mongoose = require('mongoose');

/**
 * Idempotency Key Middleware
 * Industry pattern: Stripe-style safe retries for POST /api/tickets.
 *
 * Client sends header:  Idempotency-Key: <uuid>
 * On first request:  execute normally, cache the response in MongoDB for 24h.
 * On duplicate key:  return the cached response immediately (HTTP 200), no side-effect.
 *
 * Uses a lightweight in-process Map as a fast-path cache (single-instance).
 * Falls back to MongoDB for durability and multi-instance correctness.
 */

// In-process cache: key → { statusCode, body, expiresAt }
const inMemoryCache = new Map();
const TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

// Lazy-define the Mongo model only once
let IdempotencyRecord;
function getModel() {
  if (IdempotencyRecord) return IdempotencyRecord;
  const schema = new mongoose.Schema({
    key:        { type: String, required: true, unique: true, index: true },
    userId:     { type: String },
    statusCode: { type: Number },
    body:       { type: mongoose.Schema.Types.Mixed },
    expiresAt:  { type: Date, default: () => new Date(Date.now() + TTL_MS) },
  });
  schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 }); // MongoDB TTL index
  IdempotencyRecord = mongoose.model('IdempotencyRecord', schema);
  return IdempotencyRecord;
}

module.exports = function idempotency(req, res, next) {
  const key = req.headers['idempotency-key'];
  if (!key || typeof key !== 'string' || key.length > 128) return next();

  const userId = req.user?._id?.toString() || 'anon';
  const cacheKey = `${userId}:${key}`;

  // Fast path: in-process cache
  const cached = inMemoryCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    res.setHeader('Idempotent-Replayed', 'true');
    return res.status(cached.statusCode).json(cached.body);
  }

  // Slow path: MongoDB lookup
  getModel().findOne({ key: cacheKey }).lean().then((record) => {
    if (record) {
      // Warm in-process cache for subsequent duplicate requests
      inMemoryCache.set(cacheKey, {
        statusCode: record.statusCode,
        body: record.body,
        expiresAt: new Date(record.expiresAt).getTime(),
      });
      res.setHeader('Idempotent-Replayed', 'true');
      return res.status(record.statusCode).json(record.body);
    }

    // First time: intercept the response to cache it
    const originalJson = res.json.bind(res);
    res.json = function (body) {
      const sc = res.statusCode || 200;
      // Only cache successful creates (2xx)
      if (sc >= 200 && sc < 300) {
        const entry = { statusCode: sc, body, expiresAt: Date.now() + TTL_MS };
        inMemoryCache.set(cacheKey, entry);
        getModel().create({ key: cacheKey, userId, statusCode: sc, body })
          .catch((e) => console.warn('[idempotency] cache write failed:', e?.message));
      }
      return originalJson(body);
    };

    next();
  }).catch(() => next()); // On DB error, let the request through
};
