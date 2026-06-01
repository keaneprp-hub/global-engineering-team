// POST /api/project/{id}/notes — PM adds a note to a project

const { requirePM } = require('../shared/auth');
const { findProjectAcrossOwners, upsertProject } = require('../shared/db');

module.exports = async function (context, req) {
  const user = requirePM(context, req);
  if (!user) return;

  const id = context.bindingData.id;
  const body = req.body || {};
  const text = typeof body.body === 'string' ? body.body.trim() : '';

  if (!text) {
    context.res = { status: 400, body: { error: 'Note body is required' } };
    return;
  }
  if (text.length > 2000) {
    context.res = { status: 400, body: { error: 'Note too long (max 2000 chars)' } };
    return;
  }

  const project = await findProjectAcrossOwners(id);
  if (!project) {
    context.res = { status: 404, body: { error: 'Project not found' } };
    return;
  }

  project.notes = Array.isArray(project.notes) ? project.notes : [];
  const note = {
    id: 'n_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    author: user.displayName,
    authorId: user.id,
    date: new Date().toISOString().slice(0, 10),
    body: text
  };
  project.notes.push(note);

  const saved = await upsertProject(project);
  context.res = { status: 201, body: { note, project: saved } };
};
