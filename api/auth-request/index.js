// POST /api/auth/request
// Body: { email }
// Action: validate, store a magic-link record, send the link via email.

const crypto = require('crypto');
const { isAllowedDomain } = require('../shared/auth');
const { createMagicLink } = require('../shared/db');
const { sendMagicLink } = require('../shared/email');

const TTL_SECONDS = 15 * 60; // 15 minutes

function randomToken() {
  return crypto.randomBytes(32).toString('base64')
    .replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function isValidEmail(s) {
  return typeof s === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}

module.exports = async function (context, req) {
  const body = req.body || {};
  const email = String(body.email || '').trim().toLowerCase();

  if (!isValidEmail(email)) {
    context.res = { status: 400, body: { error: 'Please enter a valid email address.' } };
    return;
  }

  if (!isAllowedDomain(email)) {
    const dom = (process.env.ALLOWED_EMAIL_DOMAIN || '').trim();
    context.res = {
      status: 403,
      body: { error: `Only @${dom} email addresses can sign in.` }
    };
    return;
  }

  const baseUrl = (process.env.APP_BASE_URL || '').replace(/\/$/, '');
  if (!baseUrl) {
    context.log.error('APP_BASE_URL env var is not set — cannot build magic link');
    context.res = { status: 500, body: { error: 'Server misconfigured (missing APP_BASE_URL).' } };
    return;
  }

  const rawToken = randomToken();
  try {
    await createMagicLink(rawToken, email, TTL_SECONDS);
  } catch (e) {
    context.log.error('Failed to store magic link', e);
    context.res = { status: 500, body: { error: 'Could not generate sign-in link. Try again.' } };
    return;
  }

  const link = `${baseUrl}/api/auth/callback?token=${encodeURIComponent(rawToken)}`;

  try {
    const r = await sendMagicLink(email, link);
    context.res = {
      status: 200,
      body: {
        ok: true,
        // If SendGrid isn't configured yet, return the link so dev can test.
        // In production this branch is never hit because configured() is true.
        ...(r && r.devMode ? { devLink: link } : {})
      }
    };
  } catch (e) {
    context.log.error('SendGrid send failed', e && (e.response && e.response.body || e.message));
    context.res = { status: 500, body: { error: 'Could not send sign-in email. Try again or contact your PM.' } };
  }
};
