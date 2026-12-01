// Counts failed attempts per key inside a time window, in memory.
// Enough to slow password guessing on a single server; a multi-server
// deployment would need a shared store such as Redis.

function createAttemptLimiter({ windowMs, max }) {
  const entries = new Map();   // key -> { count, resetAt }

  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [key, e] of entries) if (e.resetAt <= now) entries.delete(key);
  }, windowMs);
  sweep.unref();               // never keep the process alive just for cleanup

  const live = (key) => {
    const e = entries.get(key);
    return e && e.resetAt > Date.now() ? e : null;
  };

  return {
    // Seconds until `key` may try again, or 0 if it is not blocked.
    blockedFor(key) {
      const e = live(key);
      return e && e.count >= max ? Math.ceil((e.resetAt - Date.now()) / 1000) : 0;
    },
    fail(key) {
      const e = live(key);
      if (e) e.count += 1;
      else entries.set(key, { count: 1, resetAt: Date.now() + windowMs });
    },
    clear(key) {
      entries.delete(key);
    },
  };
}

module.exports = { createAttemptLimiter };
