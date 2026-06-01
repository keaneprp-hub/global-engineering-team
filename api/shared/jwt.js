// Minimal HS256 JWT — no external dep, uses Node's built-in crypto.
// Used for session tokens stored in an HttpOnly cookie.

const crypto = require('crypto');

function b64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function b64urlDecode(str) {
  str = str.replace(/-/g, '+').replace(/_/g, '/');
  const pad = str.length % 4;
  if (pad) str += '='.repeat(4 - pad);
  return Buffer.from(str, 'base64');
}

function getSecret() {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 32) throw new Error('JWT_SECRET must be set (32+ chars)');
  return s;
}

// Issue a token. expSeconds defaults to 7 days.
function sign(payload, expSeconds = 7 * 24 * 60 * 60) {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify({
    ...payload,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + expSeconds
  }));
  const sig = b64url(crypto.createHmac('sha256', getSecret()).update(`${header}.${body}`).digest());
  return `${header}.${body}.${sig}`;
}

function verify(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [h, b, s] = parts;
  let expected;
  try {
    expected = b64url(crypto.createHmac('sha256', getSecret()).update(`${h}.${b}`).digest());
  } catch (e) {
    return null;
  }
  if (s.length !== expected.length) return null;
  let ok = false;
  try { ok = crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected)); } catch (e) { return null; }
  if (!ok) return null;
  try {
    const payload = JSON.parse(b64urlDecode(b).toString());
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch (e) {
    return null;
  }
}

module.exports = { sign, verify };
