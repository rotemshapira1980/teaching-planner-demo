// Sign-in for the online version. Two ways, chosen by `signIn` in config.js:
//   'keys'       a lecturer types their key (users.csv; by default the full name
//                without spaces). The admin types a username and password; the site
//                checks them against adminCheck, a slow hash the build makes from the
//                repository secrets. Each admin change is then signed with a key
//                derived from the password, which the GitHub job checks (planb/signin.py).
//   'microsoft'  Microsoft account (OAuth 2.0 authorization code flow with PKCE, the
//                flow Microsoft documents for single-page apps), then a lookup in the
//                users list: listed → their roles; not listed → only "request access".
// The sign-in screen is shown on every visit; nothing is remembered between visits.
//
// A static site cannot keep its files secret: this decides what the app shows,
// not who can download the published schedule file.
App.auth = (() => {
  const P = () => App.planbConfig;
  const KEY = 'planb.pkce';
  let user = null;
  let idToken = '';                 // kept in memory only, for saving requests online
  let lecturerKey = '';             // 'keys' mode: the lecturer's key, sent with their requests
  let adminKey = null;              // 'keys' mode: HMAC key from the admin password (CryptoKey, not extractable)
  let status = { busy: false, error: '' };

  const b64u = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const random = n => b64u(crypto.getRandomValues(new Uint8Array(n)));
  const sha256 = async text => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  const hex = bytes => [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
  const authority = () => `https://login.microsoftonline.com/${encodeURIComponent(P().microsoft.tenant || 'organizations')}/oauth2/v2.0`;
  const redirectUri = () => location.origin + location.pathname;

  const mode = () => P().signIn || 'microsoft';
  const normKey = s => String(s || '').normalize('NFC').replace(/\s+/g, '').toLowerCase();
  const keyHash = async key => hex(await sha256(P().userHashSalt + ':key:' + normKey(key)));
  const utf8b64 = text => btoa(String.fromCharCode(...new TextEncoder().encode(text)));

  function set(u) { user = u; App.bus.emit('auth', u); }
  function setStatus(s) { status = { ...status, ...s }; App.bus.emit('auth-status', status); }

  // ---- users list (data/users.json, hashed emails) ----
  let usersPromise = null;
  function users() {
    usersPromise = usersPromise || fetch('data/users.json?t=' + Date.now(), { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : { users: [] })).catch(() => ({ users: [] }));
    return usersPromise;
  }
  async function lookup(emails) {
    const list = await users();
    for (const e of emails) {
      const h = hex(await sha256(P().userHashSalt + ':' + e.trim().toLowerCase()));
      const row = (list.users || []).find(u => u.h === h && (u.by || 'e') === 'e');
      if (row) return { email: e.trim().toLowerCase(), row };
    }
    return null;
  }
  async function adminEmail() {
    return P().adminEmail || (await users()).admin || '';
  }

  // A user's id is the same salted hash the users list and the request job use,
  // so "my requests" can be matched without publishing email addresses.
  async function finish(name, emails, method, token = '') {
    idToken = token;
    const hit = await lookup(emails);
    const email = hit ? hit.email : (emails[0] || '').toLowerCase();
    const id = hex(await sha256(P().userHashSalt + ':' + email));
    if (!hit) return set({ id, name, email, roles: ['pending'], method });
    const roles = P().roles[String(hit.row.r || '').trim().toLowerCase()] || P().roles[hit.row.r] || [];
    set({ id, name, email, roles: roles.length ? roles : ['pending'], lecturer: hit.row.l || '', method });
  }

  // ---- 'keys' mode: lecturer key ----
  async function loginKey(key) {
    setStatus({ error: '' });
    if (!normKey(key)) { setStatus({ error: 'הקלידו את מפתח הכניסה.' }); return; }
    const h = await keyHash(key);
    const row = ((await users()).users || []).find(u => u.by === 'k' && u.h === h);
    if (!row) { setStatus({ error: 'המפתח לא נמצא ברשימת המשתמשים. המפתח הוא השם המלא בלי רווחים; אם הוא נכון, פנו למנהלת.' }); return; }
    const roles = (P().roles[String(row.r || '').trim().toLowerCase()] || P().roles[row.r] || []).filter(r => r !== 'manager');
    lecturerKey = normKey(key);
    set({ id: h, name: row.n || key, email: '', roles: roles.length ? roles : ['student'], lecturer: row.l || '', method: 'key' });
  }

  // ---- the admin signs in as a lecturer, and goes back without typing the password again ----
  // The same sign-in as with the lecturer's own key, so what is sent is saved under that name.
  let adminUser = null;             // the admin while signed in as a lecturer (memory only)
  async function loginAs(name) {
    if (!user || !user.roles.includes('manager')) return false;
    const me = user;
    await loginKey(name);
    if (user === me) return false;  // no such key; status().error says why
    adminUser = me;
    App.bus.emit('auth', user);     // drawn again, now that backToAdmin() is possible
    return true;
  }
  function backToAdmin() {
    if (!adminUser) return;
    const me = adminUser;
    adminUser = null; lecturerKey = '';
    set(me);
  }

  // ---- 'keys' mode: admin username and password ----
  async function adminSecret(name, password) {
    const enc = new TextEncoder();
    const base = await crypto.subtle.importKey('raw', enc.encode(normKey(name) + '\n' + password), 'PBKDF2', false, ['deriveBits']);
    return new Uint8Array(await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('planner-admin:' + P().userHashSalt), iterations: 200000 }, base, 256));
  }
  async function loginAdmin(name, password) {
    setStatus({ error: '' });
    if (!P().adminCheck) { setStatus({ error: 'כניסת מנהלת עוד לא הוגדרה: חסרים הסודות PLANNER_ADMIN_USER ו-PLANNER_ADMIN_PASSWORD ב-GitHub.' }); return; }
    if (!normKey(name) || !password) { setStatus({ error: 'הקלידו שם משתמש וסיסמה.' }); return; }
    setStatus({ busy: true });
    try {
      const secret = await adminSecret(name, password);
      if (hex(await sha256Bytes(secret)) !== P().adminCheck) { setStatus({ busy: false, error: 'שם המשתמש או הסיסמה שגויים.' }); return; }
      adminKey = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
      secret.fill(0);
      setStatus({ busy: false });
      set({ id: 'admin', name: name.trim(), email: '', roles: ['manager', 'requester'], method: 'admin' });
    } catch (e) {
      setStatus({ busy: false, error: 'הכניסה נכשלה: ' + e.message });
    }
  }
  const sha256Bytes = async bytes => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));

  // What the GitHub job gets to know who clicked (planb/actions/apply.py, identify()).
  async function proof(action, payloadB64) {
    if (!user) return '';
    if (user.method === 'microsoft') return idToken;
    if (user.method === 'key') return lecturerKey ? utf8b64(JSON.stringify({ m: 'key', k: lecturerKey })) : '';
    if (user.method === 'admin' && adminKey) {
      const t = Date.now();
      const s = hex(new Uint8Array(await crypto.subtle.sign('HMAC', adminKey, new TextEncoder().encode(`${action}\n${payloadB64}\n${t}`))));
      return utf8b64(JSON.stringify({ m: 'admin', t, s }));
    }
    return '';
  }

  // ---- Microsoft sign-in ----
  async function loginMicrosoft() {
    const ms = P().microsoft;
    if (!ms.clientId) { setStatus({ error: 'Microsoft sign-in is not set up yet (planb/web/config.js).' }); return; }
    const verifier = random(32), state = random(16), nonce = random(16);
    sessionStorage.setItem(KEY, JSON.stringify({ verifier, state, nonce, hash: location.hash }));
    const q = new URLSearchParams({
      client_id: ms.clientId, response_type: 'code', redirect_uri: redirectUri(), response_mode: 'query',
      scope: 'openid profile email', state, nonce, prompt: 'select_account',
      code_challenge: b64u(await sha256(verifier)), code_challenge_method: 'S256'
    });
    location.assign(`${authority()}/authorize?${q}`);
  }

  function claims(jwt) {
    const part = jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(part + '='.repeat((4 - part.length % 4) % 4)), c => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  // Back from login.microsoftonline.com with ?code=… (or ?error=…).
  async function handleRedirect() {
    const q = new URLSearchParams(location.search);
    if (!q.has('code') && !q.has('error')) return;
    const saved = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    sessionStorage.removeItem(KEY);
    history.replaceState(null, '', location.pathname + (saved && saved.hash || ''));
    if (q.has('error')) { setStatus({ error: q.get('error_description') || q.get('error') }); return; }
    if (!saved || saved.state !== q.get('state')) { setStatus({ error: 'The sign-in answer did not match. Please sign in again.' }); return; }
    setStatus({ busy: true, error: '' });
    try {
      const res = await fetch(`${authority()}/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: P().microsoft.clientId, grant_type: 'authorization_code', code: q.get('code'),
          redirect_uri: redirectUri(), code_verifier: saved.verifier, scope: 'openid profile email'
        })
      });
      const j = await res.json();
      if (!res.ok || !j.id_token) throw new Error(j.error_description || j.error || 'HTTP ' + res.status);
      const c = claims(j.id_token);
      if (c.nonce !== saved.nonce || c.aud !== P().microsoft.clientId) throw new Error('The sign-in token is not for this app.');
      const emails = [c.email, c.preferred_username, c.upn].filter(Boolean);
      await finish(c.name || emails[0] || 'User', emails, 'microsoft', j.id_token);
      setStatus({ busy: false });
    } catch (e) {
      setStatus({ busy: false, error: 'Sign-in failed: ' + e.message });
    }
  }

  // The admin's own computer (served by planb/run.py) may open the app without
  // Microsoft sign-in: whoever uses that computer can edit the files anyway.
  async function isLocalAdminHost() {
    if (!['localhost', '127.0.0.1'].includes(location.hostname)) return false;
    try { return (await fetch('api/health', { cache: 'no-store' })).ok; } catch (e) { return false; }
  }
  function loginLocalAdmin() {
    set({ id: 'local-admin', name: 'מנהלת (מחשב מקומי)', email: '', roles: ['manager', 'requester'], method: 'local' });
  }

  return {
    user: () => user,
    has: role => !!user && user.roles.includes(role),
    status: () => status,
    mode, normKey, keyHash,
    proof,                                      // (action, payload as base64) → sign-in proof for the job
    loginKey, loginAdmin, users,
    loginAs, backToAdmin, isAdminAsLecturer: () => !!adminUser,
    loginMicrosoft, loginLocalAdmin, isLocalAdminHost, handleRedirect, adminEmail,
    finish,                                     // (name, [emails], method): used by the tests
    logout() { idToken = ''; lecturerKey = ''; adminKey = null; adminUser = null; setStatus({ error: '' }); set(null); }
  };
})();
