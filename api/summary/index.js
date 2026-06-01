// GET /api/summary — high-level snapshot of every project across the team.
// Visible to every authed user. Strips PM notes and verbose detail fields.

const { requireAuth } = require('../shared/auth');
const { listUsers, listAllProjects } = require('../shared/db');

module.exports = async function (context, req) {
  const user = requireAuth(context, req);
  if (!user) return;

  const [users, projects] = await Promise.all([listUsers(), listAllProjects()]);
  const userById = new Map(users.map(u => [u.id, u]));

  const rows = projects
    .map(p => {
      const owner = userById.get(p.ownerId);
      return {
        projectId: p.id,
        projectName: p.name,
        status: p.status,
        priority: p.priority || 'Medium',
        progress: p.progress,
        owner: owner ? {
          id: owner.id,
          displayName: owner.displayName,
          initials: owner.initials,
          title: owner.title || ''
        } : { id: p.ownerId, displayName: 'Unknown', initials: '?', title: '' }
      };
    })
    .sort((a, b) => a.owner.displayName.localeCompare(b.owner.displayName));

  const stats = {
    total: rows.length,
    onTrack: rows.filter(r => r.status === 'On Track').length,
    atRisk: rows.filter(r => r.status === 'At Risk').length,
    delayed: rows.filter(r => r.status === 'Delayed').length,
    notStarted: rows.filter(r => r.status === 'Not Started').length
  };

  context.res = {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
    body: { stats, rows }
  };
};
