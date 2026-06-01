// POST /api/digest/run
// Generates the weekly team digest and emails it to the PM.
// Protected by a shared secret in `X-Digest-Secret` header (or ?secret= for manual testing).
// Scheduled by .github/workflows/digest-weekly.yml (Mondays 09:00 UTC).

const { Resend } = require('resend');
const { listUsers, listAllProjects } = require('../shared/db');

function priorityRank(p) { return p === 'High' ? 3 : p === 'Medium' ? 2 : p === 'Low' ? 1 : 0; }
function statusRank(s) { return s === 'Delayed' ? 4 : s === 'At Risk' ? 3 : s === 'Not Started' ? 2 : s === 'On Track' ? 1 : 0; }

function esc(s) {
  if (s == null) return '';
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function badgeColor(status) {
  return {
    'On Track': '#047857',
    'At Risk': '#B45309',
    'Delayed': '#DA291C',
    'Not Started': '#475569'
  }[status] || '#475569';
}
function badgeBg(status) {
  return {
    'On Track': 'rgba(16,145,99,0.12)',
    'At Risk': 'rgba(245,158,11,0.16)',
    'Delayed': 'rgba(218,41,28,0.12)',
    'Not Started': 'rgba(100,116,139,0.14)'
  }[status] || 'rgba(100,116,139,0.14)';
}
function priorityColor(p) { return p === 'High' ? '#DA291C' : p === 'Medium' ? '#4338CA' : '#64748B'; }
function priorityBg(p) { return p === 'High' ? 'rgba(218,41,28,0.14)' : p === 'Medium' ? 'rgba(99,102,241,0.10)' : 'rgba(100,116,139,0.10)'; }

function buildDigest(users, projects, baseUrl) {
  const userById = new Map(users.map(u => [u.id, u]));

  const stats = {
    total: projects.length,
    onTrack: projects.filter(p => p.status === 'On Track').length,
    atRisk: projects.filter(p => p.status === 'At Risk').length,
    delayed: projects.filter(p => p.status === 'Delayed').length,
    notStarted: projects.filter(p => p.status === 'Not Started').length
  };

  const attention = projects
    .filter(p => p.status === 'Delayed' || p.status === 'At Risk' || (p.priority === 'High' && p.status !== 'On Track'))
    .sort((a, b) => {
      const s = statusRank(b.status) - statusRank(a.status);
      if (s !== 0) return s;
      return priorityRank(b.priority) - priorityRank(a.priority);
    });

  const subject = `Weekly digest · ${stats.total} project${stats.total === 1 ? '' : 's'} · ${stats.atRisk} at risk · ${stats.delayed} delayed`;
  return { stats, attention, userById, subject };
}

function digestHtml({ stats, attention, userById }, baseUrl) {
  const dateStr = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });

  const attentionRows = attention.length === 0
    ? `<tr><td colspan="4" style="padding:18px;text-align:center;color:#64748B;font-size:13px;">Nothing needs attention right now. 🎉</td></tr>`
    : attention.map(p => {
        const owner = userById.get(p.ownerId);
        const ownerName = owner ? owner.displayName : p.ownerId;
        return `<tr>
          <td style="padding:12px;border-bottom:1px solid rgba(10,10,10,0.06);font-size:13px;color:#0A0A0A;font-weight:600;">${esc(ownerName)}</td>
          <td style="padding:12px;border-bottom:1px solid rgba(10,10,10,0.06);font-size:13px;color:#0A0A0A;">${esc(p.name)}</td>
          <td style="padding:12px;border-bottom:1px solid rgba(10,10,10,0.06);font-size:11.5px;">
            <span style="display:inline-block;padding:3px 9px;border-radius:6px;font-weight:600;background:${badgeBg(p.status)};color:${badgeColor(p.status)};">${esc(p.status)}</span>
            <span style="display:inline-block;padding:3px 9px;border-radius:6px;font-weight:600;background:${priorityBg(p.priority || 'Medium')};color:${priorityColor(p.priority || 'Medium')};margin-left:4px;">${esc(p.priority || 'Medium')}</span>
          </td>
          <td style="padding:12px;border-bottom:1px solid rgba(10,10,10,0.06);font-size:13px;color:#64748B;">${p.progress || 0}%</td>
        </tr>`;
      }).join('');

  return `<!DOCTYPE html>
<html><body style="font-family:-apple-system,Segoe UI,sans-serif;background:#FBFAF8;padding:32px;color:#0A0A0A;margin:0;">
  <div style="max-width:600px;margin:0 auto;background:#fff;border-radius:14px;padding:32px;border:1px solid rgba(10,10,10,0.06);">
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:6px;">
      <span style="display:inline-block;width:22px;height:22px;background:#DA291C;border-radius:5px;"></span>
      <span style="font-weight:700;font-size:16px;letter-spacing:-0.02em;">Global Engineering Team</span>
      <span style="font-size:9.5px;font-weight:700;letter-spacing:0.12em;color:#DA291C;background:rgba(218,41,28,0.08);border:1px solid rgba(218,41,28,0.18);padding:2px 7px;border-radius:4px;">MATTEL INTERNAL</span>
    </div>
    <h1 style="font-size:22px;font-weight:800;letter-spacing:-0.025em;margin:8px 0 4px;">Weekly digest</h1>
    <p style="color:#525252;font-size:13px;margin:0 0 24px;">${esc(dateStr)}</p>

    <table style="width:100%;border-collapse:collapse;margin-bottom:24px;">
      <tr>
        <td style="width:25%;padding:14px 12px;background:#fff;border:1px solid rgba(10,10,10,0.06);border-radius:10px 0 0 10px;text-align:center;">
          <div style="font-size:10px;font-weight:700;letter-spacing:0.12em;color:#8A8A8A;text-transform:uppercase;">Total</div>
          <div style="font-size:24px;font-weight:800;letter-spacing:-0.02em;color:#0A0A0A;margin-top:4px;">${stats.total}</div>
        </td>
        <td style="width:25%;padding:14px 12px;background:#fff;border:1px solid rgba(10,10,10,0.06);border-left:0;text-align:center;">
          <div style="font-size:10px;font-weight:700;letter-spacing:0.12em;color:#047857;text-transform:uppercase;">On track</div>
          <div style="font-size:24px;font-weight:800;letter-spacing:-0.02em;color:#047857;margin-top:4px;">${stats.onTrack}</div>
        </td>
        <td style="width:25%;padding:14px 12px;background:#fff;border:1px solid rgba(10,10,10,0.06);border-left:0;text-align:center;">
          <div style="font-size:10px;font-weight:700;letter-spacing:0.12em;color:#B45309;text-transform:uppercase;">At risk</div>
          <div style="font-size:24px;font-weight:800;letter-spacing:-0.02em;color:#B45309;margin-top:4px;">${stats.atRisk}</div>
        </td>
        <td style="width:25%;padding:14px 12px;background:#fff;border:1px solid rgba(10,10,10,0.06);border-left:0;border-radius:0 10px 10px 0;text-align:center;">
          <div style="font-size:10px;font-weight:700;letter-spacing:0.12em;color:#DA291C;text-transform:uppercase;">Delayed</div>
          <div style="font-size:24px;font-weight:800;letter-spacing:-0.02em;color:#DA291C;margin-top:4px;">${stats.delayed}</div>
        </td>
      </tr>
    </table>

    <div style="font-size:13.5px;font-weight:700;color:#0A0A0A;margin-bottom:8px;">Needs your attention</div>
    <p style="color:#64748B;font-size:12px;margin:0 0 14px;">Projects that are at risk, delayed, or high priority and not yet on track.</p>
    <table style="width:100%;border-collapse:collapse;margin-bottom:24px;border:1px solid rgba(10,10,10,0.06);border-radius:10px;overflow:hidden;">
      <thead><tr style="background:#FBFAF8;">
        <th style="padding:10px 12px;text-align:left;font-size:10.5px;text-transform:uppercase;letter-spacing:0.1em;color:#8A8A8A;font-weight:700;">Owner</th>
        <th style="padding:10px 12px;text-align:left;font-size:10.5px;text-transform:uppercase;letter-spacing:0.1em;color:#8A8A8A;font-weight:700;">Project</th>
        <th style="padding:10px 12px;text-align:left;font-size:10.5px;text-transform:uppercase;letter-spacing:0.1em;color:#8A8A8A;font-weight:700;">Status / Priority</th>
        <th style="padding:10px 12px;text-align:left;font-size:10.5px;text-transform:uppercase;letter-spacing:0.1em;color:#8A8A8A;font-weight:700;">Progress</th>
      </tr></thead>
      <tbody>${attentionRows}</tbody>
    </table>

    <p style="margin:0 0 8px;">
      <a href="${esc(baseUrl)}/#/dashboard" style="display:inline-block;background:#DA291C;color:#fff;text-decoration:none;font-weight:600;font-size:14px;padding:10px 20px;border-radius:10px;">Open Team Dashboard</a>
    </p>
    <hr style="border:0;border-top:1px solid rgba(10,10,10,0.06);margin:24px 0;">
    <p style="color:#8A8A8A;font-size:11.5px;line-height:1.55;margin:0;">This digest is sent every Monday at 09:00 UTC. Not finding it useful? Edit <code>.github/workflows/digest-weekly.yml</code> to change the schedule or disable it.</p>
  </div>
  <p style="text-align:center;color:#8A8A8A;font-size:11px;margin:20px 0 0;">© Mattel, Inc. · For internal use only</p>
</body></html>`;
}

function digestText({ stats, attention, userById }, baseUrl) {
  const lines = [];
  lines.push(`Global Engineering Team — Weekly digest`);
  lines.push('');
  lines.push(`Stats: ${stats.total} total · ${stats.onTrack} on track · ${stats.atRisk} at risk · ${stats.delayed} delayed`);
  lines.push('');
  lines.push('Needs your attention:');
  if (attention.length === 0) {
    lines.push('  (Nothing right now)');
  } else {
    for (const p of attention) {
      const owner = userById.get(p.ownerId);
      lines.push(`  - ${(owner && owner.displayName) || p.ownerId}: ${p.name} [${p.status}, ${p.priority || 'Medium'}, ${p.progress || 0}%]`);
    }
  }
  lines.push('');
  lines.push(`Open dashboard: ${baseUrl}/#/dashboard`);
  return lines.join('\n');
}

module.exports = async function (context, req) {
  const expected = (process.env.DIGEST_SECRET || '').trim();
  const provided = (req.headers['x-digest-secret'] || (req.query && req.query.secret) || '').toString().trim();
  if (!expected) {
    context.res = { status: 500, body: { error: 'DIGEST_SECRET not configured on server' } };
    return;
  }
  if (provided !== expected) {
    context.res = { status: 401, body: { error: 'unauthorized' } };
    return;
  }

  const pmEmail = (process.env.PM_EMAIL || '').toLowerCase().trim();
  if (!pmEmail) {
    context.res = { status: 400, body: { error: 'PM_EMAIL not configured' } };
    return;
  }
  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) {
    context.res = { status: 400, body: { error: 'Resend not configured' } };
    return;
  }
  const baseUrl = (process.env.APP_BASE_URL || '').replace(/\/$/, '');

  let users, projects;
  try {
    [users, projects] = await Promise.all([listUsers(), listAllProjects()]);
  } catch (e) {
    context.log.error('Cosmos read failed', e);
    context.res = { status: 500, body: { error: 'Failed to read projects' } };
    return;
  }

  const digest = buildDigest(users, projects, baseUrl);

  try {
    const resend = new Resend(process.env.RESEND_API_KEY);
    const fromName = process.env.EMAIL_FROM_NAME || 'Global Engineering Team';
    const { error } = await resend.emails.send({
      from: `${fromName} <${process.env.EMAIL_FROM}>`,
      to: pmEmail,
      subject: digest.subject,
      html: digestHtml(digest, baseUrl),
      text: digestText(digest, baseUrl)
    });
    if (error) throw new Error(error.message || JSON.stringify(error));
  } catch (e) {
    context.log.error('Resend send failed', e && (e.message || e));
    context.res = { status: 500, body: { error: 'Failed to send digest email' } };
    return;
  }

  context.res = {
    status: 200,
    body: {
      ok: true,
      sentTo: pmEmail,
      stats: digest.stats,
      attentionCount: digest.attention.length
    }
  };
};
