// GET /api/members  — list every team member with their projects (PM only)

const { requirePM } = require('../shared/auth');
const { listUsers, listAllProjects } = require('../shared/db');

module.exports = async function (context, req) {
  const user = requirePM(context, req);
  if (!user) return;

  const [users, projects] = await Promise.all([listUsers(), listAllProjects()]);

  const byOwner = new Map();
  for (const p of projects) {
    if (!byOwner.has(p.ownerId)) byOwner.set(p.ownerId, []);
    byOwner.get(p.ownerId).push(p);
  }

  const members = users
    .filter(u => u.role !== 'pm') // exclude the PM from the member list
    .map(u => ({
      id: u.id,
      displayName: u.displayName,
      initials: u.initials,
      title: u.title || '',
      email: u.email,
      projects: byOwner.get(u.id) || []
    }))
    .sort((a, b) => a.displayName.localeCompare(b.displayName));

  context.res = {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
    body: { members }
  };
};
