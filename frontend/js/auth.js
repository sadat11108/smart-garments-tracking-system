/* Login, logout and current-user handling.
 * The session lives in an httpOnly cookie set by the backend; JavaScript never sees the token.
 */
(function () {
  'use strict';
  const { api } = window.SG;
  let currentUser = null;

  function homeFor(user) {
    return user && user.role === 'BUYER' ? '/buyer-portal.html' : '/dashboard.html';
  }

  async function me({ redirect = true } = {}) {
    if (currentUser) return currentUser;
    const data = await api.get('/api/auth/me', null, { redirectOn401: redirect });
    currentUser = data.user;
    return currentUser;
  }

  async function login(email, password) {
    const data = await api.post('/api/auth/login', { email, password }, { redirectOn401: false });
    currentUser = data.user;
    return currentUser;
  }

  async function logout() {
    try { await api.post('/api/auth/logout'); } catch (_) { /* ignore */ }
    currentUser = null;
    location.href = '/login.html';
  }

  // Use on every protected page. Sends the user to the right place if the role does not match.
  // This only improves the experience; the backend enforces permissions on every request.
  async function requireRole(roles) {
    const user = await me();
    if (roles && !roles.includes(user.role)) {
      location.replace(homeFor(user));
      throw new Error('redirecting');
    }
    return user;
  }

  window.SG.auth = { me, login, logout, requireRole, homeFor };
})();
