// GET  /api/my-projects   — list current user's projects
// POST /api/my-projects   — create a new project owned by current user

const { requireAuth } = require('../shared/auth');
const { listProjectsByOwner, upsertProject } = require('../shared/db');

const STATUSES = new Set(['On Track', 'At Risk', 'Delayed', 'Not Started']);
const PRIORITIES = new Set(['Low', 'Medium', 'High']);

function sanitizeProject(input, ownerId) {
  const status = STATUSES.has(input.status) ? input.status : 'Not Started';
  const priority = PRIORITIES.has(input.priority) ? input.priority : 'Medium';
  const progress = clampInt(input.progress, 0, 100, 0);
  return {
    ownerId,
    name: stringField(input.name, 'Untitled project', 200),
    description: stringField(input.description, '', 2000),
    goals: stringField(input.goals, '', 2000),
    status,
    priority,
    progress,
    blockers: stringField(input.blockers, '', 2000),
    nextSteps: stringField(input.nextSteps, '', 2000),
    notes: Array.isArray(input.notes) ? input.notes : []
  };
}

function stringField(v, fallback, maxLen) {
  if (typeof v !== 'string') return fallback;
  return v.slice(0, maxLen);
}

function clampInt(v, lo, hi, fallback) {
  const n = parseInt(v, 10);
  if (Number.isNaN(n)) return fallback;
  return Math.max(lo, Math.min(hi, n));
}

function newId() {
  return 'p_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

module.exports = async function (context, req) {
  const user = requireAuth(context, req);
  if (!user) return;

  if (req.method === 'GET') {
    const projects = await listProjectsByOwner(user.id);
    context.res = {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
      body: projects
    };
    return;
  }

  // POST — create new project for this user
  const body = req.body || {};
  const project = sanitizeProject(body, user.id);
  project.id = newId();
  const saved = await upsertProject(project);
  context.res = { status: 201, body: saved };
};
