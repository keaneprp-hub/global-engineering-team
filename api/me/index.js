// GET  /api/me       — return current signed-in user profile (creating it on first login)
// PUT  /api/me       — update current user's profile (displayName, title)

const { requireAuth, initials } = require('../shared/auth');
const { upsertUser, getUserById } = require('../shared/db');

module.exports = async function (context, req) {
  const user = requireAuth(context, req);
  if (!user) return;

  // On first sign-in for this principal, create their record in `users`.
  let dbUser = await getUserById(user.id);
  if (!dbUser) {
    dbUser = await upsertUser({
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      initials: initials(user.displayName),
      role: user.role,
      title: ''
    });
  } else if (dbUser.role !== user.role) {
    // Keep role in sync with auth decision (PM_EMAIL changes etc.)
    dbUser.role = user.role;
    dbUser = await upsertUser(dbUser);
  }

  if (req.method === 'PUT') {
    const body = req.body || {};
    if (typeof body.displayName === 'string' && body.displayName.trim()) {
      dbUser.displayName = body.displayName.trim();
      dbUser.initials = initials(dbUser.displayName);
    }
    if (typeof body.title === 'string') {
      dbUser.title = body.title.trim();
    }
    dbUser = await upsertUser(dbUser);
  }

  context.res = {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
    body: {
      id: dbUser.id,
      email: dbUser.email,
      displayName: dbUser.displayName,
      initials: dbUser.initials,
      title: dbUser.title || '',
      role: dbUser.role,
      provider: user.provider
    }
  };
};
