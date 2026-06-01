// GET/POST /api/auth/logout — clears the session cookie and redirects to the login screen.

const { buildCookie } = require('../shared/auth');

module.exports = async function (context, req) {
  const clearCookie = buildCookie('', 0);
  if (req.method === 'POST') {
    // AJAX logout
    context.res = {
      status: 200,
      headers: { 'Set-Cookie': clearCookie, 'Cache-Control': 'no-store' },
      body: { ok: true }
    };
    return;
  }
  // GET — top-level navigation (Logout link). Clear and redirect.
  context.res = {
    status: 302,
    headers: {
      'Set-Cookie': clearCookie,
      'Location': '/',
      'Cache-Control': 'no-store'
    }
  };
};
