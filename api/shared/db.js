// Cosmos DB client + repository helpers.
//
// Containers:
//   users        — partition key /id    (id = lowercased email)
//   projects     — partition key /ownerId (ownerId = lowercased email of the project owner)
//   magic_links  — partition key /id    (id = sha256 hash of the raw token)
//
// Env vars:
//   COSMOS_ENDPOINT — https://<account>.documents.azure.com:443/
//   COSMOS_KEY      — the primary key
//   COSMOS_DB       — database name (defaults to "teampulse")

const { CosmosClient } = require('@azure/cosmos');
const crypto = require('crypto');

let _client = null;
let _db = null;
let _users = null;
let _projects = null;
let _magicLinks = null;
let _initPromise = null;

function getClient() {
  if (_client) return _client;
  const endpoint = process.env.COSMOS_ENDPOINT;
  const key = process.env.COSMOS_KEY;
  if (!endpoint || !key) throw new Error('Missing COSMOS_ENDPOINT or COSMOS_KEY env vars');
  _client = new CosmosClient({ endpoint, key });
  return _client;
}

async function ensureContainers() {
  if (_initPromise) return _initPromise;
  _initPromise = (async () => {
    const dbName = process.env.COSMOS_DB || 'teampulse';
    const { database } = await getClient().databases.createIfNotExists({ id: dbName });
    _db = database;
    const u = await database.containers.createIfNotExists({ id: 'users', partitionKey: '/id' });
    _users = u.container;
    const p = await database.containers.createIfNotExists({ id: 'projects', partitionKey: '/ownerId' });
    _projects = p.container;
    // Magic links — auto-expire stale docs via TTL. defaultTtl: -1 enables TTL, ttl per doc is set on write.
    const m = await database.containers.createIfNotExists({ id: 'magic_links', partitionKey: '/id', defaultTtl: -1 });
    _magicLinks = m.container;
  })();
  return _initPromise;
}

// ---------- Users ----------
async function upsertUser(user) {
  await ensureContainers();
  const id = String(user.id || user.email).toLowerCase();
  const doc = {
    id,
    email: id,
    displayName: user.displayName || id,
    initials: user.initials || '?',
    title: user.title || '',
    role: user.role || 'member',
    updatedAt: new Date().toISOString(),
    createdAt: user.createdAt || new Date().toISOString()
  };
  const { resource } = await _users.items.upsert(doc);
  return resource;
}

async function getUserById(id) {
  await ensureContainers();
  const key = String(id).toLowerCase();
  try {
    const { resource } = await _users.item(key, key).read();
    return resource || null;
  } catch (e) {
    if (e.code === 404) return null;
    throw e;
  }
}

async function listUsers() {
  await ensureContainers();
  const { resources } = await _users.items.query('SELECT * FROM c').fetchAll();
  return resources;
}

// ---------- Projects ----------
async function listProjectsByOwner(ownerId) {
  await ensureContainers();
  const { resources } = await _projects.items
    .query({ query: 'SELECT * FROM c WHERE c.ownerId = @ownerId', parameters: [{ name: '@ownerId', value: String(ownerId).toLowerCase() }] })
    .fetchAll();
  return resources;
}

async function listAllProjects() {
  await ensureContainers();
  const { resources } = await _projects.items.query('SELECT * FROM c').fetchAll();
  return resources;
}

async function findProjectAcrossOwners(id) {
  await ensureContainers();
  const { resources } = await _projects.items
    .query({ query: 'SELECT * FROM c WHERE c.id = @id', parameters: [{ name: '@id', value: id }] })
    .fetchAll();
  return resources[0] || null;
}

async function upsertProject(project) {
  await ensureContainers();
  project.ownerId = String(project.ownerId).toLowerCase();
  project.updatedAt = new Date().toISOString();
  if (!project.createdAt) project.createdAt = project.updatedAt;
  const { resource } = await _projects.items.upsert(project);
  return resource;
}

async function deleteProject(id, ownerId) {
  await ensureContainers();
  await _projects.item(id, String(ownerId).toLowerCase()).delete();
}

// ---------- Magic links ----------
function hashToken(raw) {
  return crypto.createHash('sha256').update(String(raw)).digest('hex');
}

async function createMagicLink(rawToken, email, ttlSeconds) {
  await ensureContainers();
  const id = hashToken(rawToken);
  const doc = {
    id,
    email: String(email).toLowerCase(),
    used: false,
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
    ttl: ttlSeconds + 600 // give Cosmos ~10 min grace after expiry before TTL deletion
  };
  await _magicLinks.items.create(doc);
  return doc;
}

async function consumeMagicLink(rawToken) {
  await ensureContainers();
  const id = hashToken(rawToken);
  let doc;
  try {
    const { resource } = await _magicLinks.item(id, id).read();
    doc = resource;
  } catch (e) {
    if (e.code === 404) return null;
    throw e;
  }
  if (!doc) return null;
  if (doc.used) return { error: 'used' };
  if (new Date(doc.expiresAt).getTime() < Date.now()) return { error: 'expired' };
  doc.used = true;
  doc.usedAt = new Date().toISOString();
  await _magicLinks.items.upsert(doc);
  return { email: doc.email };
}

module.exports = {
  ensureContainers,
  upsertUser,
  getUserById,
  listUsers,
  listProjectsByOwner,
  listAllProjects,
  findProjectAcrossOwners,
  upsertProject,
  deleteProject,
  createMagicLink,
  consumeMagicLink
};
