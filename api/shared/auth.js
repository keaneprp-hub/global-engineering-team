// Auth helpers — reads our own JWT from the `tp_token` cookie.
// No dependency on SWA's built-in auth.

const { verify } = require('./jwt');

const COOKIE_NAME = 'tp_token';

function getCookie(req, name) {
  const cookie = (req.headers && (req.headers.cookie || req.headers.Cookie)) || '';
  const parts = cookie.split(';');
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i].trim();
    const idx = p.indexOf('=');
    if (idx > 0 && p.slice(0, idx) === name) {
      try { return decodeURIComponent(p.slice(idx + 1)); } catch (e) { return p.slice(idx + 1); }
    }
  }
  return null;
}

function buildCookie(value, maxAgeSeconds) {
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'Secure',
    'SameSite=Lax'
  ];
  if (maxAgeSeconds === 0) parts.push('Max-Age=0');
  else if (maxAgeSeconds) parts.push(`Max-Age=${maxAgeSeconds}`);
  return parts.join('; ');
}

// Returns { id, email, displayName, role } or null when unauthenticated.
// User id is always the lowercased email — keeps the model trivial.
function getUser(req) {
  const token = getCookie(req, COOKIE_NAME);
  if (!token) return null;
  const payload = verify(token);
  if (!payload || !payload.email) return null;
  const email = String(payload.email).toLowerCase();
  const allowedDomain = (process.env.ALLOWED_EMAIL_DOMAIN || '').toLowerCase().trim();
  if (allowedDomain && !email.endsWith('@' + allowedDomain)) return null;
  const pmEmail = (process.env.PM_EMAIL || '').toLowerCase().trim();
  const isPM = !!pmEmail && email === pmEmail;
  return {
    id: email,
    email,
    displayName: payload.name || email,
    role: isPM ? 'pm' : 'member'
  };
}

function requireAuth(context, req) {
  const user = getUser(req);
  if (!user) {
    context.res = { status: 401, body: { error: 'Not signed in' } };
    return null;
  }
  return user;
}

function requirePM(context, req) {
  const user = requireAuth(context, req);
  if (!user) return null;
  if (user.role !== 'pm') {
    context.res = { status: 403, body: { error: 'Forbidden — PM only' } };
    return null;
  }
  return user;
}

function initials(name) {
  if (!name) return '?';
  const cleaned = name.replace(/@.*$/, '').replace(/[._-]/g, ' ');
  const parts = cleaned.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function isAllowedDomain(email) {
  const allowedDomain = (process.env.ALLOWED_EMAIL_DOMAIN || '').toLowerCase().trim();
  if (!allowedDomain) return true;
  return String(email || '').toLowerCase().endsWith('@' + allowedDomain);
}

module.exports = { getUser, requireAuth, requirePM, initials, buildCookie, isAllowedDomain, COOKIE_NAME };
