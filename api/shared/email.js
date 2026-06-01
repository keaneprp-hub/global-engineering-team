// Resend email helper.
// Env vars:
//   RESEND_API_KEY   — from resend.com/api-keys (starts with "re_")
//   EMAIL_FROM       — sender address. Either onboarding@resend.dev (Resend's test sender)
//                      or an address at a domain you verified in Resend.
//   EMAIL_FROM_NAME  — optional display name, defaults to "Global Engineering Team"

const { Resend } = require('resend');

function configured() {
  return !!process.env.RESEND_API_KEY && !!process.env.EMAIL_FROM;
}

async function sendMagicLink(to, link) {
  if (!configured()) {
    // Dev fallback — log the link instead of sending. Useful before Resend is set up.
    console.warn('Email not configured. Magic link for', to, '→', link);
    return { devMode: true };
  }
  const resend = new Resend(process.env.RESEND_API_KEY);
  const fromName = process.env.EMAIL_FROM_NAME || 'Global Engineering Team';
  const fromHeader = `${fromName} <${process.env.EMAIL_FROM}>`;
  const { error } = await resend.emails.send({
    from: fromHeader,
    to,
    subject: 'Sign in to Global Engineering Team',
    text: `Click the link below to sign in to Global Engineering Team:\n\n${link}\n\nThis link expires in 15 minutes and can only be used once. If you didn't request it, ignore this email.`,
    html: htmlBody(link)
  });
  if (error) throw new Error(error.message || JSON.stringify(error));
  return { devMode: false };
}

function htmlBody(link) {
  return `<!DOCTYPE html>
<html>
<body style="font-family: -apple-system, Segoe UI, sans-serif; background: #FBFAF8; padding: 32px; color: #0A0A0A;">
  <div style="max-width: 480px; margin: 0 auto; background: #fff; border-radius: 12px; padding: 32px; border: 1px solid rgba(10,10,10,0.06);">
    <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 20px;">
      <span style="display:inline-block; width: 22px; height: 22px; background: #DA291C; border-radius: 5px;"></span>
      <span style="font-weight: 700; font-size: 16px; letter-spacing: -0.02em;">Global Engineering Team</span>
      <span style="font-size: 9.5px; font-weight: 700; letter-spacing: 0.12em; color: #DA291C; background: rgba(218,41,28,0.08); border: 1px solid rgba(218,41,28,0.18); padding: 2px 7px; border-radius: 4px;">MATTEL INTERNAL</span>
    </div>
    <h1 style="font-size: 22px; font-weight: 800; letter-spacing: -0.025em; margin: 0 0 10px;">Sign in to Global Engineering Team</h1>
    <p style="color: #525252; font-size: 14px; line-height: 1.55; margin: 0 0 24px;">Click the button below to sign in. This link is valid for 15 minutes and works only once.</p>
    <p style="margin: 0 0 24px;">
      <a href="${link}" style="display: inline-block; background: #DA291C; color: #fff; text-decoration: none; font-weight: 600; font-size: 14px; padding: 11px 22px; border-radius: 10px;">Sign in to Global Engineering Team</a>
    </p>
    <p style="color: #8A8A8A; font-size: 12px; line-height: 1.55; margin: 0 0 6px;">Or copy this URL into your browser:</p>
    <p style="color: #525252; font-size: 12px; word-break: break-all; margin: 0 0 24px;">${link}</p>
    <hr style="border: 0; border-top: 1px solid rgba(10,10,10,0.06); margin: 24px 0;">
    <p style="color: #8A8A8A; font-size: 11.5px; line-height: 1.55; margin: 0;">If you didn't request this email, you can ignore it. Someone may have typed your address by mistake.</p>
  </div>
  <p style="text-align: center; color: #8A8A8A; font-size: 11px; margin: 20px 0 0;">© Mattel, Inc. · For internal use only</p>
</body>
</html>`;
}

module.exports = { sendMagicLink, configured };
