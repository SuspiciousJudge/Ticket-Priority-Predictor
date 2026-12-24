/**
 * Circuit Breaker — Resilience Engineering pattern (Martin Fowler / Netflix Hystrix).
 *
 * States:
 *   CLOSED     — normal operation, calls go through
 *   OPEN       — service is failing; calls short-circuit immediately with fallback
 *   HALF_OPEN  — cooldown elapsed; one probe request let through to test recovery
 *
 * Usage:
 *   const cb = new CircuitBreaker({ name: 'gemini-ai', threshold: 5, cooldownMs: 30000 });
 *   const result = await cb.call(() => gemini.generateContent(...), fallbackValue);
 */

const STATES = { CLOSED: 'CLOSED', OPEN: 'OPEN', HALF_OPEN: 'HALF_OPEN' };

class CircuitBreaker {
  constructor({
    name        = 'service',
    threshold   = 5,       // failures before opening
    cooldownMs  = 30000,   // ms before moving OPEN → HALF_OPEN
    successReset = 2,      // consecutive successes in HALF_OPEN to close again
  } = {}) {
    this.name         = name;
    this.threshold    = threshold;
    this.cooldownMs   = cooldownMs;
    this.successReset = successReset;

    this.state          = STATES.CLOSED;
    this.failureCount   = 0;
    this.successCount   = 0;
    this.lastFailureAt  = null;
    this.openedAt       = null;
  }

  get isOpen()     { return this.state === STATES.OPEN; }
  get isClosed()   { return this.state === STATES.CLOSED; }
  get isHalfOpen() { return this.state === STATES.HALF_OPEN; }

  /** Call the service function. Returns fallback if the circuit is open. */
  async call(fn, fallback) {
    this._maybeTransitionToHalfOpen();

    if (this.state === STATES.OPEN) {
      console.warn(`[CircuitBreaker:${this.name}] OPEN — returning fallback`);
      return typeof fallback === 'function' ? fallback() : fallback;
    }

    try {
      const result = await fn();
      this._onSuccess();
      return result;
    } catch (err) {
      this._onFailure(err);
      if (typeof fallback === 'function') return fallback(err);
      if (fallback !== undefined) return fallback;
      throw err;
    }
  }

  _maybeTransitionToHalfOpen() {
    if (this.state === STATES.OPEN && this.openedAt) {
      const elapsed = Date.now() - this.openedAt;
      if (elapsed >= this.cooldownMs) {
        this.state = STATES.HALF_OPEN;
        this.successCount = 0;
        console.info(`[CircuitBreaker:${this.name}] HALF_OPEN — probing recovery`);
      }
    }
  }

  _onSuccess() {
    if (this.state === STATES.HALF_OPEN) {
      this.successCount += 1;
      if (this.successCount >= this.successReset) {
        this.state        = STATES.CLOSED;
        this.failureCount = 0;
        console.info(`[CircuitBreaker:${this.name}] CLOSED — service recovered`);
      }
    } else {
      this.failureCount = 0; // reset rolling window on success
    }
  }

  _onFailure(err) {
    this.failureCount  += 1;
    this.lastFailureAt  = Date.now();
    console.warn(`[CircuitBreaker:${this.name}] failure ${this.failureCount}/${this.threshold}:`, err?.message);

    if (this.failureCount >= this.threshold && this.state !== STATES.OPEN) {
      this.state    = STATES.OPEN;
      this.openedAt = Date.now();
      console.error(`[CircuitBreaker:${this.name}] OPEN — circuit tripped after ${this.failureCount} failures`);
    }
  }

  /** JSON-serialisable status for health endpoints */
  status() {
    return {
      name:         this.name,
      state:        this.state,
      failureCount: this.failureCount,
      openedAt:     this.openedAt ? new Date(this.openedAt).toISOString() : null,
      cooldownMs:   this.cooldownMs,
    };
  }
}

// Singleton breakers — shared across the process
const breakers = {};

function getBreaker(name, options = {}) {
  if (!breakers[name]) breakers[name] = new CircuitBreaker({ name, ...options });
  return breakers[name];
}

function getAllBreakerStatuses() {
  return Object.values(breakers).map((b) => b.status());
}

module.exports = { CircuitBreaker, getBreaker, getAllBreakerStatuses };
