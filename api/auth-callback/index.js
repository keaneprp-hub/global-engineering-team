// GET /api/auth/callback?token=…
// Action: validate token, look up or auto-create user, issue JWT, set cookie, redirect to the app.

const { sign } = require('../shared/jwt');
const { buildCookie, initials, isAllowedDomain } = require('../shared/auth');
const { consumeMagicLink, getUserById, upsertUser } = require('../shared/db');

const SESSION_SECONDS = 7 * 24 * 60 * 60; // 7 days

function redirectHtml(url, message) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=${url}"><title>TeamPulse</title>
<style>body{font-family:-apple-system,Segoe UI,sans-serif;background:#FBFAF8;color:#0A0A0A;padding:40px;text-align:center}</style></head>
<body><p>${message}</p><p><a href="${url}">Continue to TeamPulse</a></p></body></html>`;
}

module.exports = async function (context, req) {
  const token = (req.query && req.query.token) || '';

  if (!token) {
    context.res = { status: 400, headers: { 'Content-Type': 'text/html' }, body: redirectHtml('/?error=missing_token', 'Missing token. Returning to sign-in…') };
    return;
  }

  let result;
  try {
    result = await consumeMagicLink(token);
  } catch (e) {
    context.log.error('consumeMagicLink failed', e);
    context.res = { status: 500, headers: { 'Content-Type': 'text/html' }, body: redirectHtml('/?error=server', 'Something went wrong. Try requesting a new link.') };
    return;
  }

  if (!result) {
    context.res = { status: 400, headers: { 'Content-Type': 'text/html' }, body: redirectHtml('/?error=invalid_link', 'This link is invalid. Returning to sign-in…') };
    return;
  }
  if (result.error === 'expired') {
    context.res = { status: 400, headers: { 'Content-Type': 'text/html' }, body: redirectHtml('/?error=expired_link', 'This link has expired. Returning to sign-in…') };
    return;
  }
  if (result.error === 'used') {
    context.res = { status: 400, headers: { 'Content-Type': 'text/html' }, body: redirectHtml('/?error=used_link', 'This link was already used. Returning to sign-in…') };
    return;
  }

  const email = String(result.email || '').toLowerCase();
  if (!isAllowedDomain(email)) {
    context.res = { status: 403, headers: { 'Content-Type': 'text/html' }, body: redirectHtml('/?error=domain', 'Sign-in not authorized for this email.') };
    return;
  }

  // Look up or create the user
  let user = await getUserById(email);
  if (!user) {
    user = await upsertUser({
      id: email,
      email,
      displayName: email,            // defaults to the email; user can change on /profile
      initials: initials(email),
      role: 'member',                // PM role is decided dynamically from PM_EMAIL on each request
      title: ''
    });
  }

  // Issue JWT
  let jwt;
  try {
    jwt = sign({ email: user.email, name: user.displayName, sub: user.id }, SESSION_SECONDS);
  } catch (e) {
    context.log.error('Failed to issue JWT', e);
    context.res = { status: 500, headers: { 'Content-Type': 'text/html' }, body: redirectHtml('/?error=server', 'Server misconfigured. Contact your admin.') };
    return;
  }

  const cookie = buildCookie(jwt, SESSION_SECONDS);

  context.res = {
    status: 302,
    headers: {
      'Set-Cookie': cookie,
      'Location': '/',
      'Cache-Control': 'no-store',
      'Content-Type': 'text/html'
    },
    body: redirectHtml('/', 'Signed in. Redirecting…')
  };
};
