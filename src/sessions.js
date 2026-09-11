const { randomUUID, createHmac, timingSafeEqual } = require('node:crypto');
const buckets = new Map();
function allow(key, limit) {
  const now = Date.now();
  for (const [k, v] of buckets) if (v.until <= now) buckets.delete(k);
  let b = buckets.get(key);
  if (!b) { if (buckets.size >= 10000) return false; b = { count: 0, until: now + 3600000 }; buckets.set(key, b); }
  return ++b.count <= limit;
}
function secret() { return process.env.GARAGEIQ_ACCESS_TOKEN; }
function sign(value) { return createHmac('sha256', secret()).update(value).digest('base64url'); }
function verify(token) {
  try {
    if (!secret() || secret().length < 32 || typeof token !== 'string' || token.length > 1024) return null;
    const [body, signature, extra] = token.split('.');
    if (!body || !signature || extra) return null;
    const actual = Buffer.from(signature), expected = Buffer.from(sign(body));
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
    const data = JSON.parse(Buffer.from(body, 'base64url').toString());
    return typeof data.id === 'string' && Number.isFinite(data.exp) && data.exp > Date.now() ? data.id : null;
  } catch { return null; }
}
function attach(app) {
  app.post('/session', (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!secret() || secret().length < 32) return res.status(503).json({ error: 'Chat is temporarily unavailable.' });
    // Socket address cannot be spoofed with a client-supplied forwarding header.
    // Behind a proxy this conservatively shares the limit across clients.
    if (!allow('issue:' + req.socket.remoteAddress, 20) || !allow('issue:global', 100)) return res.status(429).json({ error: 'Please try again later.' });
    const expiresAt = Date.now() + 30 * 86400000;
    const body = Buffer.from(JSON.stringify({ id: randomUUID(), exp: expiresAt })).toString('base64url');
    res.json({ token: body + '.' + sign(body), expiresAt });
  });
}
module.exports = { attach, verify, allow };
