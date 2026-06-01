// GET    /api/project/{id}  — read a project (owner OR PM)
// PUT    /api/project/{id}  — update a project (owner only)
// DELETE /api/project/{id}  — delete a project (owner only)

const { requireAuth } = require('../shared/auth');
const { findProjectAcrossOwners, upsertProject, deleteProject } = require('../shared/db');

const STATUSES = new Set(['On Track', 'At Risk', 'Delayed', 'Not Started']);
const PRIORITIES = new Set(['Low', 'Medium', 'High']);

module.exports = async function (context, req) {
  const user = requireAuth(context, req);
  if (!user) return;
  const id = context.bindingData.id;
  if (!id) {
    context.res = { status: 400, body: { error: 'Missing project id' } };
    return;
  }

  const existing = await findProjectAcrossOwners(id);
  if (!existing) {
    context.res = { status: 404, body: { error: 'Project not found' } };
    return;
  }

  const isOwner = existing.ownerId === user.id;
  const isPM = user.role === 'pm';

  if (req.method === 'GET') {
    if (!isOwner && !isPM) {
      context.res = { status: 403, body: { error: 'Forbidden' } };
      return;
    }
    context.res = { status: 200, body: existing };
    return;
  }

  if (req.method === 'PUT') {
    if (!isOwner) {
      context.res = { status: 403, body: { error: 'Only the owner can edit this project' } };
      return;
    }
    const body = req.body || {};
    const updated = {
      ...existing,
      name: typeof body.name === 'string' && body.name.trim() ? body.name.slice(0, 200) : existing.name,
      description: typeof body.description === 'string' ? body.description.slice(0, 2000) : existing.description,
      goals: typeof body.goals === 'string' ? body.goals.slice(0, 2000) : existing.goals,
      status: STATUSES.has(body.status) ? body.status : existing.status,
      priority: PRIORITIES.has(body.priority) ? body.priority : (existing.priority || 'Medium'),
      progress: clampInt(body.progress, existing.progress),
      blockers: typeof body.blockers === 'string' ? body.blockers.slice(0, 2000) : existing.blockers,
      nextSteps: typeof body.nextSteps === 'string' ? body.nextSteps.slice(0, 2000) : existing.nextSteps
    };
    const saved = await upsertProject(updated);
    context.res = { status: 200, body: saved };
    return;
  }

  if (req.method === 'DELETE') {
    if (!isOwner) {
      context.res = { status: 403, body: { error: 'Only the owner can delete this project' } };
      return;
    }
    await deleteProject(id, existing.ownerId);
    context.res = { status: 204 };
    return;
  }

  context.res = { status: 405, body: { error: 'Method not allowed' } };
};

function clampInt(v, fallback) {
  const n = parseInt(v, 10);
  if (Number.isNaN(n)) return fallback;
  return Math.max(0, Math.min(100, n));
}
