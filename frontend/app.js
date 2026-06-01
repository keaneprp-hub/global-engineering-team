// Global Engineering Team — frontend app
// Talks to our own /api/* endpoints. Auth is a JWT cookie set by /api/auth/callback.

const state = {
  me: null,           // profile from /api/me  { id, email, displayName, initials, title, role }
  membersCache: null, // PM only — { members: [...] }
  pendingEmail: null  // email we just sent a link to
};

const STATUSES = ['On Track', 'At Risk', 'Delayed', 'Not Started'];
const PRIORITIES = ['Low', 'Medium', 'High'];

function priorityBadgeClass(p) {
  return { Low: 'badge-priority-low', Medium: 'badge-priority-medium', High: 'badge-priority-high' }[p] || 'badge-priority-medium';
}
function priorityLabel(p) {
  return p === 'Medium' ? 'Med' : (p || 'Med');
}

// ===================================================================
// API client
// ===================================================================
async function api(path, opts = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    credentials: 'same-origin',
    ...opts,
    body: opts.body ? JSON.stringify(opts.body) : undefined
  });
  const ct = res.headers.get('content-type') || '';
  const isJson = ct.includes('application/json');
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    if (isJson) {
      try { const j = await res.json(); if (j.error) msg = j.error; } catch (e) {}
    }
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  if (res.status === 204) return null;
  return isJson ? res.json() : res.text();
}

// ===================================================================
// Helpers
// ===================================================================
function esc(s) {
  if (s == null) return '';
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function statusBadgeClass(s) {
  return { 'On Track': 'badge-ontrack', 'At Risk': 'badge-atrisk', 'Delayed': 'badge-delayed', 'Not Started': 'badge-notstarted' }[s] || 'badge-notstarted';
}
function showToast(msg, kind) {
  let t = document.querySelector('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t); }
  t.className = 'toast' + (kind === 'error' ? ' toast-error' : '');
  t.textContent = msg;
  requestAnimationFrame(() => t.classList.add('show'));
  clearTimeout(t._hideTimer);
  t._hideTimer = setTimeout(() => t.classList.remove('show'), 2400);
}
function navigate(route) { location.hash = '#/' + route.replace(/^\//, ''); }
function currentRoute() {
  const h = location.hash.replace(/^#\/?/, '');
  if (!h) return state.me ? { name: defaultRouteFor(state.me) } : { name: 'login' };
  if (h === 'login') return { name: 'login' };
  if (h === 'my-projects') return { name: 'my-projects' };
  if (h === 'dashboard') return { name: 'dashboard' };
  if (h === 'summary') return { name: 'summary' };
  if (h === 'profile') return { name: 'profile' };
  if (h === 'check-email') return { name: 'check-email' };
  if (h.startsWith('project/')) return { name: 'project', id: h.slice('project/'.length) };
  if (h.startsWith('member/')) return { name: 'member', id: h.slice('member/'.length) };
  return state.me ? { name: defaultRouteFor(state.me) } : { name: 'login' };
}
function defaultRouteFor(me) { return me && me.role === 'pm' ? 'dashboard' : 'my-projects'; }

function footerHtml() {
  const year = new Date().getFullYear();
  return `<div class="app-footer">
    <div class="footer-mark"><span class="dot"></span><span>Global Engineering Team</span><span style="color: var(--text-3); font-weight: 500;">· Mattel Internal</span></div>
    <div>© ${year} Mattel, Inc. · For internal use only</div>
  </div>`;
}

function navHtml(activePage) {
  const me = state.me;
  if (!me) {
    return `<div class="nav">
      <div class="nav-brand"><span class="nav-brand-dot"></span><span>Global Engineering Team</span><span class="mattel-pill">Mattel</span></div>
      <div class="nav-user"><a href="#/login" class="logout" style="color:var(--mattel-red); margin:0; font-weight:600;">Sign in</a></div>
    </div>`;
  }
  const isPM = me.role === 'pm';
  const links = isPM
    ? [{ href: '#/dashboard', label: 'Team Dashboard', key: 'dashboard' }, { href: '#/summary', label: 'Summary', key: 'summary' }]
    : [{ href: '#/my-projects', label: 'My Projects', key: 'my-projects' }, { href: '#/summary', label: 'Summary', key: 'summary' }];
  const linksHtml = links.map(l => `<a href="${l.href}" class="${activePage === l.key ? 'active' : ''}">${esc(l.label)}</a>`).join('');
  const roleTag = isPM ? 'PM' : 'MEMBER';
  const roleClass = isPM ? 'pm' : '';
  return `<div class="nav">
    <div class="nav-brand"><span class="nav-brand-dot"></span><span>Global Engineering Team</span><span class="mattel-pill">Mattel</span></div>
    <div class="nav-links">${linksHtml}</div>
    <div class="nav-user">
      <a href="#/profile" style="color: var(--text-1); text-decoration: none; display: flex; align-items: center; gap: 9px;">
        <span>${esc(me.displayName)}</span>
      </a>
      <span class="role-tag ${roleClass}">${roleTag}</span>
      <a href="/api/auth/logout" class="logout">Logout</a>
    </div>
  </div>`;
}

// ===================================================================
// Views
// ===================================================================
function getQueryError() {
  // Read ?error=... from the URL (set by /api/auth/callback on failures).
  const m = location.search.match(/[?&]error=([^&]+)/);
  if (!m) return null;
  const code = decodeURIComponent(m[1]);
  return ({
    missing_token: "That link wasn't valid. Try requesting a new one.",
    invalid_link: "That sign-in link wasn't recognized. Try again.",
    expired_link: 'That sign-in link expired. Request a new one below.',
    used_link: "That sign-in link was already used. Request a new one.",
    domain: 'Only @mattel.com addresses can sign in.',
    server: 'Something went wrong on our end. Try again in a moment.'
  })[code] || 'Sign-in failed. Try again.';
}

function clearQueryError() {
  if (location.search) {
    history.replaceState({}, '', location.pathname + location.hash);
  }
}

function renderLogin() {
  const errMsg = getQueryError();
  const errHtml = errMsg
    ? `<div style="background: rgba(218,41,28,0.08); border: 1px solid rgba(218,41,28,0.2); color: var(--mattel-red); border-radius: 10px; padding: 10px 14px; font-size: 13px; margin-bottom: 18px;">${esc(errMsg)}</div>`
    : '';
  return `<div class="login-wrap"><div class="login-card">
    <div class="nav-brand" style="margin-bottom: 22px;">
      <span class="nav-brand-dot"></span>
      <span>Global Engineering Team</span>
      <span class="mattel-pill">Mattel Internal</span>
    </div>
    <h1>Sign in to Global Engineering Team</h1>
    <p class="sub">Enter your <strong>@mattel.com</strong> email. We'll send you a one-time sign-in link — no password needed.</p>

    ${errHtml}

    <form id="login-form" autocomplete="off">
      <div class="form-row">
        <label for="email">Mattel email</label>
        <input type="text" id="email" placeholder="you@mattel.com" autocomplete="email" autocapitalize="none" autocorrect="off">
      </div>
      <button type="submit" class="btn btn-primary" id="send-link-btn" style="width: 100%; justify-content: center;">Send sign-in link</button>
    </form>

    <p class="login-disclaimer">
      For internal Mattel team use. The sign-in link works once and expires in 15 minutes.
      Project data is stored in Mattel's Azure tenant.
    </p>
  </div></div>`;
}

function renderCheckEmail() {
  const email = state.pendingEmail || '';
  return `<div class="login-wrap"><div class="login-card">
    <div class="nav-brand" style="margin-bottom: 22px;">
      <span class="nav-brand-dot"></span>
      <span>Global Engineering Team</span>
      <span class="mattel-pill">Mattel Internal</span>
    </div>
    <h1>Check your inbox</h1>
    <p class="sub">We sent a sign-in link to <strong>${esc(email)}</strong>. Open it from this device and you'll be signed in.</p>

    <div style="background: rgba(255,199,44,0.12); border: 1px solid rgba(217,119,6,0.18); border-left: 3px solid var(--mattel-yellow); padding: 12px 16px; border-radius: 10px; font-size: 13px; color: #292524; margin-bottom: 20px;">
      The link expires in <strong>15 minutes</strong> and can only be used once.
      If you don't see the email, check spam or junk.
    </div>

    <div class="btn-row">
      <button class="btn btn-secondary" data-action="back-to-login" style="flex:1; justify-content:center;">Use a different email</button>
      <button class="btn btn-primary" data-action="resend-link" style="flex:1; justify-content:center;">Resend</button>
    </div>
  </div></div>`;
}

function renderMyProjects(projects) {
  const cardsHtml = projects.length === 0
    ? `<div class="card"><div class="empty-state"><h3>No projects yet</h3><p>Add your first project to get started.</p><button class="btn btn-primary" data-action="new-project">+ Add new project</button></div></div>`
    : projects.map(p => {
        const nc = (p.notes || []).length;
        return `<div class="project-card">
          <div class="pc-top">
            <div style="min-width: 0; flex: 1;">
              <div class="pc-name" data-pid="${esc(p.id)}">${esc(p.name)}</div>
              <div class="pc-meta">${esc((p.description || '').slice(0, 110))}${(p.description || '').length > 110 ? '…' : ''}</div>
            </div>
            <div class="pc-actions">
              <button class="btn btn-secondary" data-action="edit-project" data-pid="${esc(p.id)}">Edit</button>
              <button class="btn btn-danger" data-action="delete-project" data-pid="${esc(p.id)}">Delete</button>
            </div>
          </div>
          <div class="flex-between" style="margin-top: 10px;">
            <div style="display: flex; gap: 6px; flex-wrap: wrap;">
              <span class="badge ${statusBadgeClass(p.status)}">${esc(p.status)}</span>
              <span class="badge ${priorityBadgeClass(p.priority || 'Medium')}">${esc(priorityLabel(p.priority || 'Medium'))}</span>
            </div>
            <span class="muted" style="font-size: 11.5px;">${nc} PM note${nc === 1 ? '' : 's'}</span>
          </div>
          <div class="pc-progress-row">
            <div class="progress"><div class="progress-fill" style="width: ${p.progress}%"></div></div>
            <span class="pc-pct">${p.progress}%</span>
          </div>
        </div>`;
      }).join('');

  return navHtml('my-projects') + `<div class="container">
    <div class="page-header">
      <div>
        <div class="page-title">My Projects</div>
        <div class="page-subtitle">${projects.length} project${projects.length === 1 ? '' : 's'} · Keep them updated so your PM has the latest.</div>
      </div>
      <div class="btn-row">
        <button class="btn btn-primary" data-action="new-project">+ Add new project</button>
      </div>
    </div>
    ${cardsHtml}
  </div>` + footerHtml();
}

function renderEditProject(p) {
  const notesHtml = (p.notes && p.notes.length)
    ? p.notes.slice().reverse().map(n => `<div class="note"><div class="meta">${esc(n.author)} · ${esc(n.date)}</div><div class="body">${esc(n.body)}</div></div>`).join('')
    : '<p class="muted" style="font-size: 13.5px;">No notes from your PM yet on this project.</p>';
  return navHtml('my-projects') + `<div class="container">
    <div style="margin-bottom: 16px;"><a href="#/my-projects" style="font-size: 13.5px; font-weight: 500;">&larr; Back to My Projects</a></div>
    <div class="page-header">
      <div>
        <div class="page-title">Edit project</div>
        <div class="page-subtitle">Update your project info. Your PM sees this and may add notes below.</div>
      </div>
      <div class="btn-row">
        <button class="btn btn-secondary" data-action="cancel-edit">Cancel</button>
        <button class="btn btn-primary" data-action="save-project" data-pid="${esc(p.id)}">Save changes</button>
      </div>
    </div>
    <form autocomplete="off">
      <div class="card">
        <div class="card-title">Project basics</div>
        <div class="form-row"><label for="name">Project name</label><input type="text" id="name" value="${esc(p.name)}"></div>
        <div class="form-row"><label for="description">Short description</label><textarea id="description">${esc(p.description || '')}</textarea></div>
        <div class="form-row"><label for="goals">Goals / objectives</label><textarea id="goals">${esc(p.goals || '')}</textarea><div class="hint">What does success look like for this project?</div></div>
      </div>
      <div class="card">
        <div class="card-title">Status, priority & progress</div>
        <div class="row-2">
          <div class="form-row">
            <label for="status">Current status</label>
            <select id="status">${STATUSES.map(s => `<option ${s === p.status ? 'selected' : ''}>${s}</option>`).join('')}</select>
          </div>
          <div class="form-row">
            <label for="priority">Priority</label>
            <select id="priority">${PRIORITIES.map(s => `<option ${s === (p.priority || 'Medium') ? 'selected' : ''}>${s}</option>`).join('')}</select>
          </div>
        </div>
        <div class="form-row">
          <label for="progress">Progress: <span id="progress-val">${p.progress}</span>%</label>
          <input type="range" id="progress" min="0" max="100" step="5" value="${p.progress}">
        </div>
        <div class="form-row"><label for="blockers">Blockers / risks</label><textarea id="blockers">${esc(p.blockers || '')}</textarea></div>
        <div class="form-row"><label for="nextSteps">Next steps</label><textarea id="nextSteps">${esc(p.nextSteps || '')}</textarea></div>
      </div>
      <div class="card">
        <div class="card-title">PM Notes on this project</div>
        ${notesHtml}
        <p class="muted" style="font-size: 11.5px; margin-top: 10px;">Only your PM can write notes here.</p>
      </div>
      <div class="card" style="border-color: rgba(218, 41, 28, 0.2);">
        <div class="card-title" style="color: var(--mattel-red);">Danger zone</div>
        <p class="muted" style="font-size: 13.5px; margin-bottom: 14px;">Deleting this project removes it from your list and the team summary.</p>
        <button class="btn btn-danger" data-action="delete-project-confirm" data-pid="${esc(p.id)}">Delete this project</button>
      </div>
    </form>
  </div>` + footerHtml();
}

function renderDashboard(members) {
  const allProjs = members.flatMap(m => m.projects || []);
  const stats = {
    members: members.length,
    onTrack: allProjs.filter(p => p.status === 'On Track').length,
    atRisk: allProjs.filter(p => p.status === 'At Risk').length,
    delayed: allProjs.filter(p => p.status === 'Delayed').length
  };

  const cards = members.length === 0
    ? `<div class="empty-state"><h3>No team members yet</h3><p>Members will appear here once they sign in for the first time.</p></div>`
    : members.map(m => {
        const projs = m.projects || [];
        const onTrack = projs.filter(p => p.status === 'On Track').length;
        const atRisk = projs.filter(p => p.status === 'At Risk').length;
        const delayed = projs.filter(p => p.status === 'Delayed').length;
        const notStarted = projs.filter(p => p.status === 'Not Started').length;
        const noteCount = projs.reduce((s, p) => s + ((p.notes || []).length), 0);
        const mix = [];
        if (onTrack) mix.push(`${onTrack} on track`);
        if (atRisk) mix.push(`${atRisk} at risk`);
        if (delayed) mix.push(`${delayed} delayed`);
        if (notStarted) mix.push(`${notStarted} not started`);
        return `<a class="member-card" data-action="open-member" data-mid="${esc(m.id)}">
          <span class="avatar">${esc(m.initials)}</span>
          <h3>${esc(m.displayName)}</h3>
          <div class="role">${esc(m.title || m.email)}</div>
          <div class="project-count">${projs.length} project${projs.length === 1 ? '' : 's'}</div>
          <div class="status-mix">${mix.join(' · ') || 'No projects yet'}</div>
          <div class="note-count">${noteCount} note${noteCount === 1 ? '' : 's'}</div>
        </a>`;
      }).join('');

  return navHtml('dashboard') + `<div class="container">
    <div class="page-header">
      <div>
        <div class="page-title">Team Dashboard</div>
        <div class="page-subtitle">Click any team member to review their projects and add notes.</div>
      </div>
    </div>
    <div class="stat-row">
      <div class="stat-card"><div class="stat-label">Members</div><div class="stat-value">${stats.members}</div></div>
      <div class="stat-card stat-green"><div class="stat-label">On track</div><div class="stat-value">${stats.onTrack}</div></div>
      <div class="stat-card stat-amber"><div class="stat-label">At risk</div><div class="stat-value">${stats.atRisk}</div></div>
      <div class="stat-card stat-red"><div class="stat-label">Delayed</div><div class="stat-value">${stats.delayed}</div></div>
    </div>
    <div class="card">
      <div class="card-title">Team members · ${allProjs.length} project${allProjs.length === 1 ? '' : 's'}</div>
      <div class="member-grid">${cards}</div>
    </div>
  </div>` + footerHtml();
}

function renderMember(member) {
  const projs = member.projects || [];
  const projectsHtml = projs.length === 0
    ? `<div class="card"><div class="empty-state"><h3>No projects yet</h3><p>This team member hasn't added any projects.</p></div></div>`
    : projs.map(p => {
        const notesHtml = (p.notes && p.notes.length)
          ? p.notes.slice().reverse().map(n => `<div class="note"><div class="meta">${esc(n.author)} · ${esc(n.date)}</div><div class="body">${esc(n.body)}</div></div>`).join('')
          : '<p class="muted" style="font-size: 13.5px;">No notes yet.</p>';
        return `<div class="card" data-pid="${esc(p.id)}">
          <div class="flex-between" style="margin-bottom: 14px;">
            <div style="min-width:0; flex:1;">
              <div style="font-size: 18px; font-weight: 700; color: var(--text-1); letter-spacing: -0.018em;">${esc(p.name)}</div>
              <div class="muted" style="font-size: 13px; margin-top: 3px; line-height: 1.55;">${esc(p.description || '')}</div>
            </div>
            <div style="display: flex; gap: 6px; flex-shrink: 0; align-items: flex-start;">
              <span class="badge ${statusBadgeClass(p.status)}">${esc(p.status)}</span>
              <span class="badge ${priorityBadgeClass(p.priority || 'Medium')}">${esc(priorityLabel(p.priority || 'Medium'))}</span>
            </div>
          </div>
          <div class="row-2" style="margin-bottom: 14px;">
            <div class="form-row" style="margin: 0;"><label>Goals</label><div class="read-only-field">${esc(p.goals || '—')}</div></div>
            <div class="form-row" style="margin: 0;">
              <label>Progress: ${p.progress}%</label>
              <div class="progress" style="margin-top: 10px;"><div class="progress-fill" style="width: ${p.progress}%"></div></div>
            </div>
          </div>
          <div class="row-2" style="margin-bottom: 14px;">
            <div class="form-row" style="margin: 0;"><label>Blockers / risks</label><div class="read-only-field">${esc(p.blockers || '—')}</div></div>
            <div class="form-row" style="margin: 0;"><label>Next steps</label><div class="read-only-field">${esc(p.nextSteps || '—')}</div></div>
          </div>
          <div class="section-divider"></div>
          <div style="font-size: 13.5px; font-weight: 700; color: var(--text-1); margin-bottom: 12px;">PM Notes on this project</div>
          <div data-notes-for="${esc(p.id)}" style="margin-bottom: 14px;">${notesHtml}</div>
          <div class="form-row"><label for="note-input-${esc(p.id)}">Add a note about this project</label><textarea id="note-input-${esc(p.id)}" placeholder="e.g. Great milestone — let's revisit the timeline."></textarea></div>
          <div class="btn-row"><button class="btn btn-primary" data-action="add-note" data-pid="${esc(p.id)}">Add note</button></div>
        </div>`;
      }).join('');

  return navHtml('dashboard') + `<div class="container">
    <div style="margin-bottom: 16px;"><a href="#/dashboard" style="font-size:13.5px; font-weight: 500;">&larr; Back to dashboard</a></div>
    <div class="page-header">
      <div style="display:flex; align-items:center; gap:16px;">
        <span class="avatar-big">${esc(member.initials)}</span>
        <div>
          <div class="page-title">${esc(member.displayName)}</div>
          <div class="page-subtitle">${esc(member.title || member.email)} · ${projs.length} project${projs.length === 1 ? '' : 's'}</div>
        </div>
      </div>
    </div>
    ${projectsHtml}
  </div>` + footerHtml();
}

function renderSummary(payload) {
  const { stats, rows } = payload;
  const rowsHtml = rows.length === 0
    ? `<tr><td colspan="4"><div class="empty-state" style="padding:28px 0;"><h3>No projects yet</h3><p class="muted">Team members will appear here as they add projects.</p></div></td></tr>`
    : rows.map(r => `<tr>
        <td class="col-name">
          <div style="display:flex; align-items:center; gap:10px;">
            <span class="mini-avatar">${esc(r.owner.initials)}</span>
            <div><div>${esc(r.owner.displayName)}</div><div class="muted" style="font-size: 11.5px; font-weight: 400;">${esc(r.owner.title || '')}</div></div>
          </div>
        </td>
        <td>${esc(r.projectName)}</td>
        <td class="col-progress">
          <div class="progress"><div class="progress-fill" style="width: ${r.progress}%"></div></div>
          <div class="pct">${r.progress}%</div>
        </td>
        <td>
          <div style="display: flex; gap: 6px; flex-wrap: wrap;">
            <span class="badge ${statusBadgeClass(r.status)}">${esc(r.status)}</span>
            <span class="badge ${priorityBadgeClass(r.priority || 'Medium')}">${esc(priorityLabel(r.priority || 'Medium'))}</span>
          </div>
        </td>
      </tr>`).join('');

  return navHtml('summary') + `<div class="container">
    <div class="page-header">
      <div>
        <div class="page-title">Summary Progression</div>
        <div class="page-subtitle">A high-level snapshot of every project across the team.</div>
      </div>
    </div>
    <div class="stat-row">
      <div class="stat-card"><div class="stat-label">Total projects</div><div class="stat-value">${stats.total}</div></div>
      <div class="stat-card stat-green"><div class="stat-label">On track</div><div class="stat-value">${stats.onTrack}</div></div>
      <div class="stat-card stat-amber"><div class="stat-label">At risk</div><div class="stat-value">${stats.atRisk}</div></div>
      <div class="stat-card stat-red"><div class="stat-label">Delayed</div><div class="stat-value">${stats.delayed}</div></div>
    </div>
    <div class="card">
      <div class="card-title">All team projects</div>
      <table class="table">
        <thead><tr><th>Owner</th><th>Project</th><th class="col-progress">Progress</th><th>Status / Priority</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
  </div>` + footerHtml();
}

function renderProfile() {
  const me = state.me;
  return navHtml() + `<div class="container">
    <div class="page-header">
      <div>
        <div class="page-title">Your profile</div>
        <div class="page-subtitle">How your name and title appear to your team.</div>
      </div>
    </div>
    <div class="card">
      <div class="card-title">Profile details</div>
      <div class="form-row"><label>Email (your sign-in identity)</label><div class="read-only-field">${esc(me.email)}</div></div>
      <div class="form-row"><label for="displayName">Display name</label><input type="text" id="displayName" value="${esc(me.displayName)}"></div>
      <div class="form-row"><label for="title">Title / role</label><input type="text" id="title" value="${esc(me.title || '')}" placeholder="e.g. Senior UX Designer"></div>
      <div class="btn-row">
        <button class="btn btn-primary" data-action="save-profile">Save</button>
      </div>
    </div>
  </div>` + footerHtml();
}

// ===================================================================
// Page loaders + handlers
// ===================================================================
function setApp(html) {
  document.getElementById('app').innerHTML = html;
  window.scrollTo(0, 0);
  attachHandlers();
}
function showLoading() {
  document.getElementById('app').innerHTML = `<div class="boot"><div class="boot-mark"><span class="boot-dot"></span><span>Global Engineering Team</span></div><div class="boot-spinner"></div></div>`;
}
async function showError(err) {
  console.error(err);
  showToast(err.message || 'Something went wrong', 'error');
  if (err.status === 401) {
    state.me = null;
    setApp(renderLogin());
  }
}

async function loadMyProjects() {
  showLoading();
  try { setApp(renderMyProjects(await api('/api/my-projects'))); }
  catch (e) { showError(e); }
}
async function loadEditProject(id) {
  showLoading();
  try {
    const p = await api('/api/project/' + encodeURIComponent(id));
    setApp(renderEditProject(p));
    const progressEl = document.getElementById('progress');
    if (progressEl) progressEl.addEventListener('input', (e) => { document.getElementById('progress-val').textContent = e.target.value; });
  } catch (e) { showError(e); }
}
async function loadDashboard() {
  showLoading();
  try {
    const data = await api('/api/members');
    state.membersCache = data;
    setApp(renderDashboard(data.members));
  } catch (e) { showError(e); }
}
async function loadMember(id) {
  showLoading();
  try {
    if (!state.membersCache) state.membersCache = await api('/api/members');
    const member = state.membersCache.members.find(m => m.id === id);
    if (!member) { navigate('dashboard'); return; }
    setApp(renderMember(member));
  } catch (e) { showError(e); }
}
async function loadSummary() {
  showLoading();
  try { setApp(renderSummary(await api('/api/summary'))); }
  catch (e) { showError(e); }
}
function loadProfile() { setApp(renderProfile()); }

// ===================================================================
// Event handlers
// ===================================================================
function attachHandlers() {
  document.querySelectorAll('[data-action]').forEach(el => el.addEventListener('click', onAction));
  document.querySelectorAll('.pc-name').forEach(el => {
    el.addEventListener('click', (e) => { e.preventDefault(); navigate('project/' + el.dataset.pid); });
  });
  const loginForm = document.getElementById('login-form');
  if (loginForm) loginForm.addEventListener('submit', onLoginSubmit);
}

async function onLoginSubmit(e) {
  e.preventDefault();
  const emailEl = document.getElementById('email');
  const email = (emailEl.value || '').trim().toLowerCase();
  if (!email) { showToast('Enter your email', 'error'); return; }
  const btn = document.getElementById('send-link-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Sending…'; }
  try {
    await api('/api/auth/request', { method: 'POST', body: { email } });
    state.pendingEmail = email;
    clearQueryError();
    navigate('check-email');
  } catch (err) {
    showError(err);
    if (btn) { btn.disabled = false; btn.textContent = 'Send sign-in link'; }
  }
}

async function onAction(e) {
  e.preventDefault();
  const el = e.currentTarget;
  const action = el.dataset.action;
  if (action === 'back-to-login') { state.pendingEmail = null; navigate('login'); return; }
  if (action === 'resend-link') return resendLink();
  if (action === 'new-project') return createProject();
  if (action === 'edit-project') return navigate('project/' + el.dataset.pid);
  if (action === 'cancel-edit') return navigate('my-projects');
  if (action === 'save-project') return saveProject(el.dataset.pid);
  if (action === 'delete-project') return deleteProject(el.dataset.pid, false);
  if (action === 'delete-project-confirm') return deleteProject(el.dataset.pid, true);
  if (action === 'open-member') return navigate('member/' + el.dataset.mid);
  if (action === 'add-note') return addNote(el.dataset.pid);
  if (action === 'save-profile') return saveProfile();
}

async function resendLink() {
  if (!state.pendingEmail) { navigate('login'); return; }
  try {
    await api('/api/auth/request', { method: 'POST', body: { email: state.pendingEmail } });
    showToast('Link sent again — check your inbox');
  } catch (err) { showError(err); }
}

async function createProject() {
  try {
    const p = await api('/api/my-projects', { method: 'POST', body: {
      name: 'New Project', description: '', goals: '', status: 'Not Started', priority: 'Medium', progress: 0, blockers: '', nextSteps: ''
    }});
    navigate('project/' + p.id);
  } catch (e) { showError(e); }
}
async function saveProject(pid) {
  try {
    const body = {
      name: document.getElementById('name').value.trim() || 'Untitled project',
      description: document.getElementById('description').value,
      goals: document.getElementById('goals').value,
      status: document.getElementById('status').value,
      priority: document.getElementById('priority').value,
      progress: parseInt(document.getElementById('progress').value, 10),
      blockers: document.getElementById('blockers').value,
      nextSteps: document.getElementById('nextSteps').value
    };
    await api('/api/project/' + encodeURIComponent(pid), { method: 'PUT', body });
    showToast('Project saved');
    state.membersCache = null;
  } catch (e) { showError(e); }
}
async function deleteProject(pid, alreadyConfirmed) {
  if (!alreadyConfirmed && !confirm("Delete this project? This can't be undone.")) return;
  try {
    await api('/api/project/' + encodeURIComponent(pid), { method: 'DELETE' });
    showToast('Project deleted');
    state.membersCache = null;
    navigate('my-projects');
  } catch (e) { showError(e); }
}
async function addNote(pid) {
  const ta = document.getElementById('note-input-' + pid);
  const text = (ta.value || '').trim();
  if (!text) { showToast("Note can't be empty", 'error'); return; }
  try {
    await api('/api/project/' + encodeURIComponent(pid) + '/notes', { method: 'POST', body: { body: text } });
    showToast('Note added');
    state.membersCache = null;
    const r = currentRoute();
    if (r.name === 'member') loadMember(r.id);
  } catch (e) { showError(e); }
}
async function saveProfile() {
  try {
    const body = {
      displayName: document.getElementById('displayName').value.trim(),
      title: document.getElementById('title').value.trim()
    };
    state.me = await api('/api/me', { method: 'PUT', body });
    showToast('Profile saved');
    state.membersCache = null;
  } catch (e) { showError(e); }
}

// ===================================================================
// Router
// ===================================================================
function route() {
  const r = currentRoute();
  if (r.name === 'check-email') {
    if (!state.pendingEmail) { navigate('login'); return; }
    setApp(renderCheckEmail());
    return;
  }
  if (r.name === 'login') {
    if (state.me) { navigate(defaultRouteFor(state.me)); return; }
    setApp(renderLogin());
    return;
  }
  if (!state.me) { setApp(renderLogin()); return; }
  if (r.name === 'my-projects') return loadMyProjects();
  if (r.name === 'project') return loadEditProject(r.id);
  if (r.name === 'dashboard') {
    if (state.me.role !== 'pm') { navigate('my-projects'); return; }
    return loadDashboard();
  }
  if (r.name === 'member') {
    if (state.me.role !== 'pm') { navigate('my-projects'); return; }
    return loadMember(r.id);
  }
  if (r.name === 'summary') return loadSummary();
  if (r.name === 'profile') return loadProfile();
  setApp(renderLogin());
}

// ===================================================================
// Boot
// ===================================================================
async function boot() {
  showLoading();
  // No /.auth/me anymore — just ask our own backend who we are.
  try {
    state.me = await api('/api/me');
  } catch (e) {
    state.me = null;
  }
  route();
}

window.addEventListener('hashchange', route);
boot();
