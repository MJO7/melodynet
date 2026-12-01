// Rejects any request containing a NUL character (U+0000) in its URL or JSON body.
// PostgreSQL cannot store NUL in text, so such input would otherwise reach the
// database and come back as a 500 error.

function hasNul(value) {
  if (typeof value === 'string') return value.includes('\u0000');
  if (Array.isArray(value)) return value.some(hasNul);
  if (value && typeof value === 'object') {
    return Object.entries(value).some(([k, v]) => k.includes('\u0000') || hasNul(v));
  }
  return false;
}

function rejectNul(req, res, next) {
  if (/%00/i.test(req.originalUrl) || hasNul(req.body)) {
    return res.status(400).json({ error: 'invalid characters in request' });
  }
  next();
}

module.exports = { rejectNul };
