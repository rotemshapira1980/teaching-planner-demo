// Pages and behaviour added for Option B, on top of the resource-scheduler app.
// Loaded before js/main.js. Two places the same code runs:
//   online  (GitHub Pages): the published data. Requests, approvals, and the
//           admin's changes to bookings, courses and users start the GitHub
//           Actions job (planb/actions/apply.py), which saves them and
//           republishes the site within 1–2 minutes. The person who made the
//           change sees it at once.
//   local   (admin computer, planb/run.py): full editing; schedule, requests and
//           courses saved to the shared data folder and synced through git.
// The only email the site opens is "request access".
(() => {
  const { esc } = App.util;
  const P = App.planbConfig;
  const local = { on: false };                     // true once api/health answers (planb/run.py)
  // `send` starts the request job on GitHub (one place, so tests can replace it).
  App.planb = { local, send: dispatch };

  const ui = App.ui, { icon } = ui, T = App.t;
  const mailto = (to, subject, body) =>
    `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replace(/\r?\n/g, '\r\n'))}`;
  // Said after something was saved: at once on the admin computer, in a minute or two on the site.
  const soon = text => text + (local.on ? '' : T.online.soon);

  // ---------------------------------------------------------------- sign-in ----
  App.features.register({
    id: 'mslogin', title: T.login.title, route: 'login', public: true, nav: false, order: 0,
    render(el) {
      const st = App.auth.status(), keys = App.auth.mode() === 'keys', L = T.login;
      el.innerHTML = `
        <section class="login"><div class="panel">
          <div><h1>${esc(P.appName)}</h1><p class="muted">${esc(App.config.appSub)}</p></div>
          ${keys ? `<form id="keyForm">
            ${ui.field('key', L.key, `<input id="key" autocomplete="off" placeholder="${L.keyPh}" required>`, { hint: L.keyHint })}
            <button>${L.enter}</button></form>` : `<p class="muted">${L.msSub}</p><button type="button" id="ms">${L.ms}</button>`}
          <p id="err" class="err" role="alert">${esc(st.error)}</p>
          ${keys ? `<details id="adminBox"${st.adminOpen ? ' open' : ''}><summary>${L.admin}</summary><form id="adminForm">
            ${ui.field('au', L.user, '<input id="au" autocomplete="username" required>')}${ui.field('ap', L.pass, '<input id="ap" type="password" autocomplete="current-password" required>')}
            <button id="adminGo">${L.enterAdmin}</button></form></details>` : ''}
          <div id="localAdmin" class="stackv" hidden><div class="or">${L.or}</div><button type="button" id="la" class="ghost">${L.local}</button><p class="small muted">${L.localSub}</p></div>
        </div></section>`;
      const $ = q => el.querySelector(q);
      if (keys) {
        $('#keyForm').onsubmit = e => { e.preventDefault(); App.auth.loginKey($('#key').value); };
        $('#adminForm').onsubmit = e => { e.preventDefault(); App.auth.loginAdmin($('#au').value, $('#ap').value); };
        $('#adminBox').ontoggle = e => { App.auth.status().adminOpen = e.target.open; };
      } else $('#ms').onclick = () => App.auth.loginMicrosoft();
      App.auth.isLocalAdminHost().then(ok => {
        if (ok && $('#localAdmin')) { $('#localAdmin').hidden = false; $('#la').onclick = () => App.auth.loginLocalAdmin(); }
      });
    }
  });
  // Only the message and the buttons change, so what was typed stays.
  App.bus.on('auth-status', st => {
    const err = document.getElementById('err'), go = document.getElementById('adminGo');
    if (App.auth.user() || !err) return;
    err.textContent = st.error;
    document.querySelectorAll('.login button').forEach(b => { b.disabled = !!st.busy; });
    if (go) go.textContent = st.busy ? T.login.busy : T.login.enterAdmin;
  });

  // ------------------------------------------- the admin signs in as a lecturer ----
  // App.state starts again at every switch (state.js), so nothing half-typed moves to the other person.
  async function pickLecturer() {
    const names = ((await App.auth.users()).users || []).filter(u => u.by === 'k' && ['lecturer', 'מרצה'].includes(String(u.r || '').trim().toLowerCase()))
      .map(u => u.n).sort((a, b) => a.localeCompare(b, 'he'));
    if (!names.length) { App.shell.toast(T.as.none); return; }
    const d = ui.dialog({ title: T.as.enter, body: `<p class="muted">${T.as.sub}</p><form id="asForm">${ui.field('as-who', T.common.lecturer, `<select id="as-who">${names.map(n => `<option>${esc(n)}</option>`).join('')}</select>`)}</form>`,
      foot: `<button type="button" class="ghost" data-close>${T.common.cancel}</button><button type="submit" form="asForm">${T.login.enter}</button>` });
    d.$('select').focus();
    d.$('form').onsubmit = async e => {
      e.preventDefault();
      if (await App.auth.loginAs(d.$('select').value)) { d.close(); App.router.go('home'); }
      else ui.fieldError(d.el, 'as-who', T.as.otherKey);
    };
  }
  App.shell.extend({
    account: u => (App.auth.mode() === 'keys' && u.roles.includes('manager') ? [{ id: 'asLec', icon: 'swap', label: T.as.enter, run: pickLecturer }] : []),
    banner: u => (App.auth.isAdminAsLecturer() ? { id: 'asBack', text: T.as.banner(u.name), label: T.as.back, run: () => { App.auth.backToAdmin(); App.router.go('home'); } } : null)
  });

  // ------------------------------------------------------- request access ----
  App.features.register({
    id: 'access', title: T.access.title, route: 'access', icon: 'lock', roles: ['pending'], nav: true, order: 1,
    render(el, ctx) {
      const u = ctx.user, A = T.access;
      el.innerHTML = `<section class="login"><div class="panel"><h1>${A.head}</h1><p>${A.text} ${ui.ltr(u.email)}</p><p class="muted">${A.sub}</p>
        <a id="ask" class="btn" href="#">${A.send}</a><p id="noadmin" class="err"></p></div></section>`;
      App.auth.adminEmail().then(to => {
        const a = el.querySelector('#ask');
        if (!a) return;
        if (!to) { el.querySelector('#noadmin').textContent = A.none; a.hidden = true; return; }
        a.href = mailto(to, `${A.title}: ${P.appName}`,
          `שלום,\n\nאבקש גישה ל${P.appName}.\n\nשם: ${u.name}\nדוא"ל: ${u.email}\nתפקיד: (מרצה / מתרגל/ת / סטודנט/ית)\nקורסים: \n\nתודה`);
      });
    }
  });

  // ------------------------------------ requests saved by the GitHub job ----
  const SENT = 'demo.sent';                       // sent here, not yet on the published site
  const sentList = () => { try { return JSON.parse(sessionStorage.getItem(SENT)) || []; } catch (e) { return []; } };
  const b64 = text => btoa(String.fromCharCode(...new TextEncoder().encode(text)));

  async function dispatch(action, payload) {
    if (local.on && action === 'users') {          // the admin computer: planb/run.py writes users.csv
      const res = await fetch('api/users', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
        .catch(() => { throw new Error(T.users.offline); });
      if (!res.ok) throw new Error(res.status === 423 ? T.users.locked : T.users.refused(res.status));
      return;
    }
    const g = P.github, data = b64(JSON.stringify(payload));
    if (!g.dispatchKey) throw new Error(T.online.noKey);
    const token = await App.auth.proof(action, data);
    if (!token) throw new Error(T.login.again);
    const res = await fetch(`https://api.github.com/repos/${g.repo}/actions/workflows/${g.workflow}/dispatches`, {
      method: 'POST',
      headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + g.dispatchKey, 'X-GitHub-Api-Version': '2022-11-28' },
      body: JSON.stringify({ ref: g.ref, inputs: { action, payload: data, token } })
    }).catch(() => { throw new Error(T.online.noNet); });
    if (res.status !== 204) throw new Error(T.online.answer(res.status));
  }

  // Online, requests and answers start the job (App.actions calls these). What was answered
  // here stays answered on the screen until the published file has it (or 10 minutes pass).
  const answered = new Map();                      // request id → { status, decidedAt, at }
  App.actions.remote = () => (local.on ? null : {
    async request(built, shown) {
      await App.planb.send('request', built);
      sessionStorage.setItem(SENT, JSON.stringify([...sentList(), { ...shown, sending: true }]));
    },
    async decide(r, booking) {
      await App.planb.send(booking ? 'approve' : 'reject', { id: r.id, ...(booking ? { eventCsv: App.csv.stringify([booking]) } : {}) });
      answered.set(r.id, { status: booking ? 'approved' : 'rejected', decidedAt: new Date().toISOString(), at: Date.now() });
      if (booking) { pending.events.set(booking.id, { row: booking, at: Date.now() }); showEvents(); }
    }
  });

  // ------------------------------------------------------------------ data ----
  const CSV = App.csv;
  // Replace lists inside App.store without changing the app's store code.
  function replaceCourses(list) {
    const arr = App.store.courses();
    arr.splice(0, arr.length, ...list.map(c => ({ code: c.code, name: c.name || '', credits: c.credits ?? null, offered: c.offered || '' })));
    App.store.upsertCourses([]);                    // sorts and saves
  }
  function replaceRequests(list) {
    App.store.replaceRequests(list);
  }
  const REQ_COLS = ['id', 'status', 'semester', 'day', 'start', 'end', 'resourceId', 'courseCode', 'courseName', 'credits', 'type',
    'lecturer', 'purpose', 'requesterId', 'requesterName', 'requesterEmail', 'createdAt', 'decidedAt', 'decidedBy', 'year', 'season'];
  const cell = v => { const s = String(v ?? ''); return /[",\n\r;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const requestsToCsv = list => '\ufeff' + [REQ_COLS.join(','), ...list.map(r => REQ_COLS.map(k => cell(k === 'season' ? App.term.seasonName(r.season) : r[k])).join(','))].join('\r\n') + '\r\n';
  function csvRows(text) {                         // RFC 4180 reader
    const rows = []; let row = [], f = '', q = false;
    text = text.replace(/^\ufeff/, '');
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; }
      else if (ch === '"') q = true;
      else if (ch === ',') { row.push(f); f = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
      else f += ch;
    }
    if (f || row.length) { row.push(f); rows.push(row); }
    return rows.filter(r => r.some(x => x !== ''));
  }
  function csvToRequests(text) {
    const [head, ...rows] = csvRows(text);
    if (!head) return [];
    const num = new Set(['semester', 'day', 'credits']);
    return rows.map(r => {
      const o = {};
      head.forEach((h, i) => { const v = r[i] ?? ''; o[h] = num.has(h) && v !== '' ? Number(v) : v; });
      if (o.credits === '') o.credits = null;
      return App.term.stamp(o);
    }).filter(o => o.id);
  }

  // Local: requests.csv and courses.csv in the data folder, through planb/run.py.
  function syncFile(url, toText, fromText, current) {
    // `loaded`: nothing is saved before the shared file was read once, so a page that
    // opens with an old list cannot write it over the file. `saves`: an answer that was
    // on its way while this page saved is dropped; the next pull reads the new file.
    let tag = null, last = null, busy = false, loaded = false, saves = 0;
    async function pull() {
      if (busy) return;
      const before = saves;
      const res = await fetch(url, { cache: 'no-store', headers: tag ? { 'If-None-Match': tag } : {} });
      if (res.status === 304) return;
      if (res.status === 404) { tag = null; loaded = true; return push(); }
      if (!res.ok) return;
      const text = await res.text();
      if (before !== saves) return;
      tag = res.headers.get('ETag');
      last = text;
      loaded = true;
      if (text !== toText(current())) fromText(text);
    }
    async function push() {
      const text = toText(current());
      if (!loaded || text === last || busy) return;
      busy = true; saves++;
      try {
        const res = await fetch(url, { method: 'PUT', body: text, headers: { 'Content-Type': 'text/csv; charset=utf-8', ...(tag ? { 'If-Match': tag } : {}) } });
        if (res.status === 409) { tag = res.headers.get('ETag'); last = await res.text(); fromText(last); App.shell.toast(T.sync.reloaded); return; }
        if (res.status === 423) { App.shell.toast(T.sync.fileLocked(url.split('/').pop())); return; }
        if (res.ok) { tag = res.headers.get('ETag'); last = text; }
      } finally { busy = false; }
    }
    return { pull, push };
  }

  // A small shared file changed in one step: read it, change its text, write it; again if it
  // changed meanwhile. A file that does not exist yet reads as empty.
  App.planb.editCsv = async (url, change) => {
    for (let i = 0; i < 4; i++) {
      const r = await fetch(url, { cache: 'no-store' });
      if (!r.ok && r.status !== 404) throw new Error('HTTP ' + r.status);
      const tag = r.ok ? r.headers.get('ETag') : null;
      const w = await fetch(url, { method: 'PUT', body: change(r.ok ? await r.text() : ''),
        headers: { 'Content-Type': 'text/csv; charset=utf-8', ...(tag ? { 'If-Match': tag } : {}) } });
      if (w.ok) return;
      if (w.status === 423) throw new Error(T.sync.fileLocked(url.split('/').pop()));
      if (w.status !== 409) throw new Error('HTTP ' + w.status);
    }
    throw new Error(T.plan.busy);
  };

  const coursesText = () => '\ufeff' + CSV.stringifyCourses(App.store.courses());
  const shared = [
    syncFile('api/requests.csv', requestsToCsv, t => replaceRequests(csvToRequests(t)), () => App.store.allRequests()),
    syncFile('api/courses.csv', l => '\ufeff' + CSV.stringifyCourses(l), t => replaceCourses(CSV.parseCourses(t).courses), () => App.store.courses())
  ];

  // ----------------------------------------------- admin edits on the site ----
  // Online, the admin's changes (drag, add, edit, delete, import, undo; courses)
  // are sent to the job. They show here at once and stay on top of the published
  // files until those catch up (or 10 minutes pass).
  const isAdmin = () => { const u = App.auth.user(); return !!u && u.roles.includes('manager'); };
  const pending = { events: new Map(), courses: new Map() };     // id → { row | null (deleted), at }
  const pub = { events: [], courses: [] };
  let loading = false, lastCourses = null;
  const line = text => text.split('\r\n')[1];
  const evText = e => line(CSV.stringify([e]));
  const coText = c => line(CSV.stringifyCourses([c]));
  const copy = x => JSON.parse(JSON.stringify(x));
  function overlay(kind, list, key, text) {
    const out = new Map(list.map(x => [x[key], x]));
    for (const [id, p] of pending[kind]) {
      const cur = out.get(id);
      const landed = p.row ? !!cur && text(cur) === text(p.row) : !cur;
      if (landed || Date.now() - p.at > 10 * 60 * 1000) { pending[kind].delete(id); continue; }
      if (p.row) out.set(id, p.row); else out.delete(id);
    }
    return [...out.values()];
  }
  function showEvents() {
    loading = true;
    try { App.store.replaceEvents(overlay('events', pub.events, 'id', evText)); } finally { loading = false; }
  }
  const snapCourses = () => { lastCourses = new Map(App.store.courses().map(c => [c.code, coText(c)])); };
  function onlineStatus(text, state = 'ok') { onlineInfo = { state, text }; App.bus.emit('sync', onlineInfo); }

  // Big changes (an import) go in several jobs, each well under GitHub's input limit.
  async function sendChanges(action, kind, rows, remove, toCsv, key) {
    const size = list => new TextEncoder().encode(toCsv(list)).length;
    const chunks = [];
    let cur = [];
    for (const r of rows) {
      cur.push(r);
      if (cur.length > 1 && size(cur) > 18000) { cur.pop(); chunks.push(cur); cur = [r]; }
    }
    if (cur.length || !chunks.length) chunks.push(cur);
    const gone = [];
    for (let i = 0; i < remove.length; i += 800) gone.push(remove.slice(i, i + 800));
    onlineStatus(T.sync.saving, 'saving');
    try {
      for (let i = 0; i < Math.max(chunks.length, gone.length); i++) {
        const part = chunks[i] || [];
        await App.planb.send(action, { csv: part.length ? toCsv(part) : '', remove: gone[i] || [] });
      }
      onlineStatus(T.sync.awaiting, 'awaiting');
    } catch (err) {
      [...rows.map(r => r[key]), ...remove].forEach(id => pending[kind].delete(id));
      App.shell.toast(T.common.notSaved(err.message));
      loadPublished();
    }
  }

  const dirtyEv = new Set();
  let evTimer = 0;
  App.bus.on('events-changed', ids => {
    if (local.on || loading || !isAdmin()) return;
    (ids || []).forEach(id => dirtyEv.add(id));
    clearTimeout(evTimer);
    evTimer = setTimeout(() => {
      const ids2 = [...dirtyEv]; dirtyEv.clear();
      const now = new Map(App.store.allEvents().map(e => [e.id, e]));
      const known = new Set([...pub.events.map(e => e.id), ...pending.events.keys()]);
      const rows = ids2.filter(id => now.has(id)).map(id => copy(now.get(id)));
      const remove = ids2.filter(id => !now.has(id) && known.has(id));
      if (!rows.length && !remove.length) return;
      const at = Date.now();
      rows.forEach(e => pending.events.set(e.id, { row: e, at }));
      remove.forEach(id => pending.events.set(id, { row: null, at }));
      sendChanges('events', 'events', rows, remove, CSV.stringify, 'id');
    }, 1500);
  });
  App.bus.on('data', () => {
    if (local.on || loading || !lastCourses || !isAdmin()) return;
    const now = new Map(App.store.courses().map(c => [c.code, c]));
    const rows = [...now.values()].filter(c => lastCourses.get(c.code) !== coText(c)).map(copy);
    const remove = [...lastCourses.keys()].filter(k => !now.has(k));
    if (!rows.length && !remove.length) return;
    snapCourses();
    const at = Date.now();
    rows.forEach(c => pending.courses.set(c.code, { row: c, at }));
    remove.forEach(k => pending.courses.set(k, { row: null, at }));
    sendChanges('courses', 'courses', rows, remove, CSV.stringifyCourses, 'code');
  });

  // Online: the published copies in data/ (rebuilt by GitHub after every change).
  let onlineInfo = null, lastGot = null;
  const published = at => ({ state: 'ok', text: T.sync.published(ui.dateTime(at)) });
  async function loadPublished() {
    if (App.state.dragging || dirtyEv.size) return;               // an edit is under way here
    loading = true;
    try {
      const get = async f => { const r = await fetch(`data/${f}?t=${Date.now()}`, { cache: 'no-store' }); return r.ok ? r.text() : null; };
      const [ev, co, meta, pubReq] = await Promise.all([get('events.csv'), get('courses.csv'), get('published.json'), get('requests.json')]);
      const got = [ev, co, pubReq, pending.events.size, pending.courses.size, answered.size].join('\n');
      const at = meta ? JSON.parse(meta).at : '';
      // Nothing new and nothing waiting: the open page is not drawn again.
      if (got === lastGot && !pending.events.size && !pending.courses.size && !answered.size && !sentList().length) return void (onlineInfo = published(at));
      lastGot = got;
      if (co) pub.courses = CSV.parseCourses(co).courses;
      replaceCourses(overlay('courses', pub.courses, 'code', coText));
      if (ev) {
        const parsed = CSV.parse(ev);
        if (parsed.courses.length) App.store.upsertCourses(parsed.courses, { onlyNew: true });   // as App.sync does
        pub.events = parsed.events;
      }
      App.store.replaceEvents(overlay('events', pub.events, 'id', evText));
      const list = pubReq ? JSON.parse(pubReq).map(r => ({ ...r, semester: +r.semester, day: +r.day,
        credits: r.credits === '' ? null : Number(r.credits) })) : [];
      // Keep what was sent from here until the job has published it (or 10 minutes passed).
      const ids = new Set(list.map(r => r.id));
      list.forEach(r => {
        const a = answered.get(r.id);
        if (!a) return;
        if (r.status !== 'pending' || Date.now() - a.at > 10 * 60 * 1000) answered.delete(r.id);
        else Object.assign(r, { status: a.status, decidedAt: a.decidedAt });
      });
      const keep = sentList().filter(r => !ids.has(r.id) && Date.now() - Date.parse(r.createdAt) < 10 * 60 * 1000);
      sessionStorage.setItem(SENT, JSON.stringify(keep));
      replaceRequests([...list, ...keep]);
      const busy = pending.events.size + pending.courses.size;
      onlineInfo = busy ? { state: 'awaiting', text: T.sync.mine } : published(at);
    } catch (e) {
      onlineInfo = { state: 'error', text: T.sync.failed };
    } finally {
      loading = false;
      snapCourses();
      App.bus.emit('sync', onlineInfo);
    }
  }

  const start = App.sync.start, info = App.sync.info;
  App.sync.info = () => onlineInfo || info();
  App.sync.start = async () => {
    await start();
    if (App.sync.mode() === 'file') {
      local.on = true;
      App.bus.on('data', () => shared.forEach(s => s.push()));
      const tick = () => shared.forEach(s => s.pull().catch(() => {}));
      tick(); setInterval(tick, 3000);
    } else {
      await loadPublished();
      setInterval(loadPublished, 60 * 1000);
    }
  };

  // ---------------------------------------------------------------- users ----
  // The admin adds, changes and removes users on the site. Only salted hashes of the keys and
  // addresses are published, so the list shows names and roles, and a key only when it is the
  // name without spaces. In 'keys' mode the admin is not in the list (username and password).
  const keysMode = () => App.auth.mode() === 'keys';
  const roleKey = r => {
    const app = P.roles[String(r).toLowerCase()] || P.roles[r] || [];
    return app.includes('manager') ? 'admin' : ['lecturer', 'ta', 'student'].find(k => app.includes(k)) || '';
  };
  const hashOf = async email => [...new Uint8Array(await crypto.subtle.digest('SHA-256',
    new TextEncoder().encode(P.userHashSalt + ':' + email.trim().toLowerCase())))].map(b => b.toString(16).padStart(2, '0')).join('');
  const noSpaces = s => String(s || '').replace(/\s+/g, '');
  const pendingUsers = { add: new Map(), remove: new Set() };        // hash → user; hashes
  let userRows = null;                             // null: not loaded; 'error'

  async function loadUsers() {
    App.auth.forgetUsers();                        // "sign in as a lecturer" offers the new list too
    try {
      const res = await fetch('data/users.json?t=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const keys = keysMode(), list = ((await res.json()).users || []).filter(u => (u.by || 'e') === (keys ? 'k' : 'e'));
      if (keys) for (const u of list) u.k = (await App.auth.keyHash(noSpaces(u.n))) === u.h ? noSpaces(u.n) : '';
      const have = new Map(list.map(u => [u.h, u]));
      pendingUsers.add.forEach((u, h) => { const x = have.get(h); if (x && x.r === u.r && x.n === u.n && (x.l || '') === (u.l || '')) pendingUsers.add.delete(h); });
      pendingUsers.remove.forEach(h => { if (!have.has(h)) pendingUsers.remove.delete(h); });
      userRows = [...list.filter(u => !pendingUsers.add.has(u.h)).map(u => ({ ...u, wait: pendingUsers.remove.has(u.h) ? T.users.leaving : '' })),
        ...[...pendingUsers.add.entries()].map(([h, u]) => ({ ...u, h, wait: T.users.wait }))].sort((a, b) => (a.n || '').localeCompare(b.n || '', 'he'));
    } catch (e) { if (!Array.isArray(userRows)) userRows = 'error'; }
    const cur = App.shell.current();
    if (cur && cur.id === 'users') App.shell.refresh();
  }

  function editUser(u, ctx) {
    const U = T.users, keys = keysMode(), roles = Object.entries(U.roles).filter(([k]) => !(keys && k === 'admin'));
    const d = ui.dialog({ title: u ? U.edit : U.add, body: `<form id="uf" class="fields" autocomplete="off" novalidate>
        ${ui.field('u-name', U.name, `<input id="u-name" maxlength="120" value="${esc(u ? u.n : '')}">`)}
        ${keys ? ui.field('u-key', U.key, `<input id="u-key" maxlength="120" placeholder="${U.keyPh}" value="${esc(u ? u.k : '')}">`, { hint: !u ? U.keyHint : u.k ? U.keyWarn : U.keyNeeded })
          : ui.field('u-email', U.email, `<input id="u-email" type="email" dir="ltr" placeholder="${U.emailPh}">`, { hint: U.hidden })}
        ${ui.field('u-role', U.role, `<select id="u-role">${roles.map(([k, t]) => `<option value="${k}"${u && roleKey(u.r) === k ? ' selected' : ''}>${t}</option>`).join('')}</select>`)}
        ${ui.field('u-lect', `${U.lect} (${T.common.optional})`, `<input id="u-lect" maxlength="120" value="${esc(u ? u.l : '')}">`, { hint: U.lectHint })}</form><p class="err" role="alert"></p>`,
      foot: `<button type="button" class="ghost" data-close>${T.common.cancel}</button><button type="submit" form="uf">${T.common.save}</button>` });
    const val = id => d.$('#' + id).value.trim();
    d.$('#u-name').focus();
    d.$('form').onsubmit = async e => {
      e.preventDefault();
      const x = { name: val('u-name'), role: val('u-role'), lecturer: val('u-lect') };
      if (keys) x.key = noSpaces(val('u-key')) || noSpaces(x.name); else x.email = val('u-email').toLowerCase();
      const hash = keys ? await App.auth.keyHash(x.key) : await hashOf(x.email);
      ui.fieldError(d.el, 'u-name', x.name ? '' : U.needName);
      if (keys) ui.fieldError(d.el, 'u-key', u && !u.k && !val('u-key') ? U.keyNeeded : (!u || u.h !== hash) && userRows.some(r => r.h === hash) ? U.exists : '');
      else ui.fieldError(d.el, 'u-email', /^[^@\s,]+@[^@\s,]+\.[^@\s,]+$/.test(x.email) ? '' : U.needMail);
      const bad = d.$('[aria-invalid]');
      if (bad) return bad.focus();
      const gone = u && u.h !== hash ? [u.h] : [], btn = d.$('[type=submit]');
      btn.disabled = true;
      try { await App.planb.send('users', { add: [x], ...(gone.length ? { remove: gone } : {}) }); }
      catch (err) { btn.disabled = false; d.$('.err').textContent = T.common.notSaved(err.message); return; }
      pendingUsers.add.set(hash, { n: x.name, r: x.role, l: x.lecturer, k: x.key });
      gone.forEach(h => pendingUsers.remove.add(h));
      d.close(); ctx.toast(soon(U.saved)); loadUsers();
    };
  }

  App.features.register({
    id: 'users', title: T.users.title, route: 'users', icon: 'users', roles: ['manager'], nav: true, order: 40,
    render(el, ctx) {
      const U = T.users, st = ctx.state.us = ctx.state.us || { q: '', role: '', asked: false }, keys = keysMode();
      if (!st.asked) { st.asked = true; loadUsers(); }
      const head = ui.page({ title: U.title, sub: U.sub, actions: `<button type="button" id="new">${icon('plus')}${U.add}</button>` });
      if (!Array.isArray(userRows)) { el.innerHTML = head + (userRows ? ui.empty(U.failed) : `<p class="muted">${T.common.loading}</p>`); return; }
      const words = ui.plain(st.q).split(' ').filter(Boolean);
      const rows = userRows.filter(u => (!st.role || roleKey(u.r) === st.role) && words.every(w => ui.plain(`${u.n} ${u.l || ''}`).includes(w)));
      el.innerHTML = `${head}<div class="bar"><div class="searchbox">${icon('search')}<input id="us-q" type="search" aria-label="${T.common.search}" placeholder="${U.ph}" value="${esc(st.q)}"></div>
          <div class="filters"><select id="us-role" aria-label="${U.role}"><option value="">${U.allRoles}</option>${Object.entries(U.roles).filter(([k]) => userRows.some(u => roleKey(u.r) === k)).map(([k, t]) => `<option value="${k}"${st.role === k ? ' selected' : ''}>${t}</option>`).join('')}</select></div>
          <p class="muted small" role="status">${T.common.results(rows.length)}</p></div>
        ${ui.table({ caption: U.title, rows, none: ui.empty(U.none), cols: [{ t: U.name, c: u => `<b>${esc(u.n || U.noName)}</b>` }, { t: U.role, c: u => esc(U.roles[roleKey(u.r)] || u.r) },
          ...(keys ? [{ t: U.key, c: u => (u.k ? esc(u.k) : `<span class="muted">${U.custom}</span>`) }] : []), { t: U.lect, c: u => esc(u.l || T.common.none) },
          { t: '', cls: 'act', c: u => (u.wait ? `<span class="muted">${u.wait}</span>` : `<span class="rowacts"><button type="button" class="ghost compact" data-edit="${esc(u.h)}" aria-label="${T.common.edit}: ${esc(u.n)}">${T.common.edit}</button><button type="button" class="danger ghost compact" data-del="${esc(u.h)}" aria-label="${U.remove}: ${esc(u.n)}">${icon('trash')}${U.remove}</button></span>`) }] })}
        <p class="small muted" style="margin-top:12px">${keys ? U.admin : U.hidden}</p>`;
      const $ = q => el.querySelector(q), byHash = h => userRows.find(u => u.h === h);
      $('#us-q').oninput = e => { st.q = e.target.value; App.shell.refresh(); };
      $('#us-role').onchange = e => { st.role = e.target.value; App.shell.refresh(); };
      $('#new').onclick = () => editUser(null, ctx);
      el.querySelectorAll('[data-edit]').forEach(b => { b.onclick = () => editUser(byHash(b.dataset.edit), ctx); });
      el.querySelectorAll('[data-del]').forEach(b => { b.onclick = async () => {
        const u = byHash(b.dataset.del);
        if (!await ui.confirm({ title: U.removeQ(u.n || U.noName), text: U.removeText, ok: U.remove, danger: true })) return;
        try { await App.planb.send('users', { remove: [u.h] }); } catch (err) { ctx.toast(T.common.notSaved(err.message)); return; }
        pendingUsers.remove.add(u.h);
        ctx.toast(soon(U.removed)); loadUsers();
      }; });
    }
  });

  Object.assign(App.planb, { csvRows, cell, soon });     // used by plan.js
  App.auth.handleRedirect();
})();
