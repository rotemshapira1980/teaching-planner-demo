// Authentication (simulated). Both login paths produce the same principal:
//   { id, name, email, roles, method: 'microsoft' | 'code' }
// Production: Microsoft login = Azure Static Web Apps /.auth/login/aad,
// code login = POST /api/code-login (hashed codes, signed HttpOnly cookie).
App.auth = (() => {
  const KEY = 'scheduler.session';
  let user = null;
  try { user = JSON.parse(sessionStorage.getItem(KEY)); } catch (e) { user = null; }

  function set(u) {
    user = u;
    try { u ? sessionStorage.setItem(KEY, JSON.stringify(u)) : sessionStorage.removeItem(KEY); } catch (e) { /* ignore */ }
    App.bus.emit('auth', u);
  }

  return {
    user: () => user,
    has: role => !!user && user.roles.includes(role),
    loginMicrosoft(accountId) {
      const a = App.config.demoAccounts.find(x => x.id === accountId);
      if (a) set({ ...a, method: 'microsoft' });
      return !!a;
    },
    loginCode(code) {
      const c = App.config.accessCodes.find(x => x.code === String(code).trim().toUpperCase());
      if (c) set({ id: c.id, name: c.name, email: '', roles: c.roles, method: 'code' });
      return !!c;
    },
    logout() { set(null); }
  };
})();
