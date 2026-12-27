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
  const W = () => App.week;
  const P = App.planbConfig;
  const feat = id => App.features.all().find(f => f.id === id);
  const local = { on: false };                     // true once api/health answers (planb/run.py)
  // `send` starts the request job on GitHub (one place, so tests can replace it).
  App.planb = { local, send: dispatch };

  // ---------------------------------------------------------------- roles ----
  // Students see the schedule and courses; lecturers and TAs also send requests.
  ['schedule', 'courses'].forEach(id => { const f = feat(id); if (f) f.roles = [...new Set([...(f.roles || []), 'student'])]; });

  const mailto = (to, subject, body) =>
    `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replace(/\r?\n/g, '\r\n'))}`;
  const he = html => `<div dir="rtl" class="planb">${html}</div>`;

  // ---------------------------------------------------------------- sign-in ----
  App.features.register({
    id: 'mslogin', title: 'כניסה', route: 'login', public: true, nav: false, order: 0,
    render(el) {
      const st = App.auth.status();
      const keys = App.auth.mode() === 'keys';
      el.innerHTML = `
        <section class="login" dir="rtl"><div class="card">
          <h1>${esc(P.appName)}</h1>
          ${keys ? `
          <form id="keyForm" class="signin">
            <label for="key">מפתח כניסה</label>
            <input id="key" autocomplete="off" placeholder="השם המלא בלי רווחים, למשל ישראלישראלי" required>
            <button ${st.busy ? 'disabled' : ''}>כניסה</button>
          </form>
          <p id="err" class="err" role="alert">${esc(st.error)}</p>
          <details id="adminBox" ${st.adminOpen ? 'open' : ''}><summary>כניסת מנהלת</summary>
            <form id="adminForm" class="signin">
              <label for="au">שם משתמש</label><input id="au" autocomplete="username" required>
              <label for="ap">סיסמה</label><input id="ap" type="password" autocomplete="current-password" required>
              <button ${st.busy ? 'disabled' : ''}>${st.busy ? 'בודק…' : 'כניסה כמנהלת'}</button>
            </form>
          </details>` : `
          <p class="muted">כניסה עם חשבון Microsoft של הטכניון.</p>
          <button id="ms" class="ms" ${st.busy ? 'disabled' : ''}><span class="mslogo" aria-hidden="true"><i></i><i></i><i></i><i></i></span>${st.busy ? 'מתחבר…' : 'כניסה עם Microsoft'}</button>
          <p id="err" class="err" role="alert">${esc(st.error)}</p>`}
          <div id="localAdmin" hidden><div class="or"><span>או</span></div>
            <button id="la" class="ghost">כניסה כמנהלת במחשב הזה</button>
            <p class="small muted">זמין רק במחשב שמריץ את planb/run.py.</p></div>
        </div></section>`;
      if (keys) {
        el.querySelector('#keyForm').onsubmit = e => { e.preventDefault(); App.auth.loginKey(el.querySelector('#key').value); };
        el.querySelector('#adminForm').onsubmit = e => {
          e.preventDefault();
          App.auth.loginAdmin(el.querySelector('#au').value, el.querySelector('#ap').value);
        };
        el.querySelector('#adminBox').ontoggle = e => { App.auth.status().adminOpen = e.target.open; };
      } else {
        el.querySelector('#ms').onclick = () => App.auth.loginMicrosoft();
      }
      App.auth.isLocalAdminHost().then(ok => {
        const box = el.querySelector('#localAdmin');
        if (ok && box) { box.hidden = false; el.querySelector('#la').onclick = () => App.auth.loginLocalAdmin(); }
      });
    }
  });
  App.bus.on('auth-status', () => { if (!App.auth.user()) App.router.render(); });

  // ------------------------------------------- the admin signs in as a lecturer ----
  const switchTo = async change => {
    App.state.draft = App.state.prefill = App.state.planDraft = App.state.planOpen = null;     // nothing half-typed moves to the other person
    const ok = await change();
    if (ok !== false) App.router.go('schedule');
    return ok;
  };
  async function pickLecturer() {
    const names = ((await App.auth.users()).users || []).filter(u => u.by === 'k' && ['lecturer', 'מרצה'].includes(String(u.r || '').trim().toLowerCase()))
      .map(u => u.n).sort((a, b) => a.localeCompare(b, 'he'));
    if (!names.length) { App.shell.toast('אין מרצים ברשימת המשתמשים'); return; }
    document.getElementById('asDlg')?.remove();
    document.body.insertAdjacentHTML('beforeend', `
      <dialog id="asDlg" class="card" aria-labelledby="as-h" dir="rtl"><form>
        <h2 id="as-h">כניסה כמרצה</h2>
        <p class="muted">המערכת תיפתח כמו שהמרצה רואה אותה. בקשות ותכנון שנתי שיישלחו יישמרו בשם המרצה.</p>
        <label for="as-who">מרצה</label>
        <select id="as-who">${names.map(n => `<option>${esc(n)}</option>`).join('')}</select>
        <p class="err" role="alert"></p>
        <div class="acts"><button type="button" class="ghost">ביטול</button><button type="submit">כניסה</button></div>
      </form></dialog>`);
    const dlg = document.getElementById('asDlg');
    dlg.querySelector('.ghost').onclick = () => dlg.close();
    dlg.onclose = () => dlg.remove();
    dlg.querySelector('form').onsubmit = async e => {
      e.preventDefault();
      if (await switchTo(() => App.auth.loginAs(dlg.querySelector('select').value))) dlg.close();
      else dlg.querySelector('.err').textContent = 'למרצה הזה יש מפתח אחר מהשם המלא. אפשר להתנתק ולהיכנס עם המפתח.';
    };
    dlg.showModal();
  }
  App.bus.on('shell', user => {
    const out = document.getElementById('logout');
    if (!out || !user) return;
    const as = App.auth.isAdminAsLecturer();
    if (!as && !(App.auth.mode() === 'keys' && user.roles.includes('manager'))) return;
    out.insertAdjacentHTML('beforebegin', `<button id="asLec" class="${as ? '' : 'ghost'}">${as ? 'חזרה לניהול' : 'כניסה כמרצה'}</button>`);
    document.getElementById('asLec').onclick = as ? () => switchTo(() => App.auth.backToAdmin()) : pickLecturer;
  });

  // ------------------------------------------------------- request access ----
  App.features.register({
    id: 'access', title: 'בקשת גישה', route: 'access', roles: ['pending'], nav: true, order: 1,
    render(el, ctx) {
      const u = ctx.user;
      el.innerHTML = he(`
        <section class="login"><div class="card">
          <h1>אין לך עדיין גישה</h1>
          <p>נכנסת בתור <b>${esc(u.name)}</b> (<span dir="ltr">${esc(u.email)}</span>), אבל הכתובת הזאת לא ברשימת המשתמשים.</p>
          <p class="muted">הכפתור פותח מייל מוכן למנהלת המערכת. אפשר להוסיף בו פרטים לפני השליחה.</p>
          <a id="ask" class="btn" href="#">שליחת בקשת גישה במייל</a>
          <p id="noadmin" class="err"></p>
        </div></section>`);
      App.auth.adminEmail().then(to => {
        const a = el.querySelector('#ask');
        if (!to) { el.querySelector('#noadmin').textContent = 'לא הוגדרה כתובת מנהלת (planb/web/config.js או users.csv).'; a.hidden = true; return; }
        a.href = mailto(to, `בקשת גישה: ${P.appName}`,
          `שלום,\n\nאבקש גישה ל${P.appName}.\n\nשם: ${u.name}\nדוא"ל: ${u.email}\nתפקיד: (מרצה / מתרגל/ת / סטודנט/ית)\nקורסים: \n\nתודה`);
      });
    }
  });

  // ------------------------------------ requests saved by the GitHub job ----
  const SENT = 'demo.sent';                       // sent here, not yet on the published site
  const sentList = () => { try { return JSON.parse(sessionStorage.getItem(SENT)) || []; } catch (e) { return []; } };
  const b64 = text => btoa(String.fromCharCode(...new TextEncoder().encode(text)));

  async function dispatch(action, payload) {
    const g = P.github, data = b64(JSON.stringify(payload));
    if (!g.dispatchKey) throw new Error('שמירה באתר עוד לא הוגדרה (חסר מפתח GitHub)');
    const token = await App.auth.proof(action, data);
    if (!token) throw new Error('צריך להיכנס מחדש');
    const res = await fetch(`https://api.github.com/repos/${g.repo}/actions/workflows/${g.workflow}/dispatches`, {
      method: 'POST',
      headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + g.dispatchKey, 'X-GitHub-Api-Version': '2022-11-28' },
      body: JSON.stringify({ ref: g.ref, inputs: { action, payload: data, token } })
    });
    if (res.status !== 204) throw new Error('GitHub ענה ' + res.status);
  }

  // Online: "Send" in the request form starts the job instead of saving in this browser.
  const reqFeat = feat('request');
  if (reqFeat) {
    const draw = reqFeat.render;
    reqFeat.render = (el, ctx) => {
      draw(el, ctx);
      if (local.on) return;
      const $ = s => el.querySelector(s);
      $('#rq').onsubmit = async e => {
        e.preventDefault();
        const r = App.requestForm.build();
        if (!r) { ctx.toast('המשבצת לא עומדת בכל הכללים'); return; }
        r.id = r.id.toLowerCase();
        const btn = $('#send');
        btn.disabled = true; btn.textContent = 'שולח…';
        try {
          await App.planb.send('request', r);
        } catch (err) {
          btn.disabled = false; btn.textContent = 'Send to manager';
          ctx.toast('הבקשה לא נשלחה: ' + err.message);
          return;
        }
        const mine = { ...r, requesterName: ctx.user.name, status: 'pending', createdAt: new Date().toISOString(), sending: true };
        sessionStorage.setItem(SENT, JSON.stringify([...sentList(), mine]));
        ctx.store.addRequest(mine);
        ctx.state.draft = null;
        ctx.toast('הבקשה נשלחה. היא תופיע אצל המנהלת מיד.');
        ctx.go('requests');
      };
    };
  }

  // Online: approve / reject in the manager inbox start the job too.
  const inbox = feat('requests');
  if (inbox) {
    const draw = inbox.render;
    inbox.render = (el, ctx) => {
      draw(el, ctx);
      if (local.on) return;
      el.querySelectorAll('.outbox').forEach(x => x.remove());          // the app's simulated mail
      el.querySelectorAll('button[data-a]').forEach(btn => btn.onclick = async () => {
        const r = ctx.store.requests().find(x => x.id === btn.dataset.id);
        if (!r) return;
        const approve = btn.dataset.a === 'approve';
        const payload = { id: r.id };
        let ev = null;
        if (approve) {
          const res = ctx.rules.evaluate({ ...r, ignoreId: r.id }).find(x => x.id === 'conflict');
          if (res && !res.ok) { ctx.toast('אי אפשר לאשר. ' + res.message); return; }
          const c = App.courses.info(r);
          ev = { id: 'ev-' + r.id, semester: W().semOf(r), day: r.day, start: r.start, end: r.end, resourceId: r.resourceId,
            courseCode: c.code, courseName: c.name, credits: c.credits, type: c.type, lecturer: c.lecturer || r.requesterName };
          payload.eventCsv = App.csv.stringify([ev]);
        }
        el.querySelectorAll('button[data-a]').forEach(x => { x.disabled = true; });
        try {
          await App.planb.send(approve ? 'approve' : 'reject', payload);
        } catch (err) {
          ctx.toast('לא נשמר: ' + err.message);
          el.querySelectorAll('button[data-a]').forEach(x => { x.disabled = false; });
          return;
        }
        if (ev) { pending.events.set(ev.id, { row: ev, at: Date.now() }); showEvents(); }
        ctx.store.updateRequest(r.id, { status: approve ? 'approved' : 'rejected', sending: true });
        ctx.toast(`${approve ? 'אושר' : 'נדחה'}. מערכת השעות באתר תתעדכן מיד.`);
      });
    };
  }

  // -------------------------------------------------------- after sign-in ----
  // Online, the rule on/off switches stay on the admin computer (they are per browser).
  function readOnly() {
    const f = feat('rules');
    if (f) f.roles = ['manager-local'];
  }
  App.bus.on('auth', u => {
    App.state.lecturer = (u && u.lecturer) || '';
    if (!u) return;
    if (App.sync.mode() === 'browser') readOnly();
    // (Above: lecturers start in their own view, their courses in every semester.)
    App.router.render();                            // the router drew before these settings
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
    const arr = App.store.requests();
    arr.splice(0, arr.length, ...list);
    App.store.updateRequest('\u0000', {});          // saves (no such request)
  }
  const REQ_COLS = ['id', 'status', 'semester', 'day', 'start', 'end', 'resourceId', 'courseCode', 'courseName', 'credits', 'type',
    'lecturer', 'purpose', 'requesterId', 'requesterName', 'requesterEmail', 'createdAt', 'decidedAt', 'decidedBy'];
  const cell = v => { const s = String(v ?? ''); return /[",\n\r;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const requestsToCsv = list => '\ufeff' + [REQ_COLS.join(','), ...list.map(r => REQ_COLS.map(k => cell(r[k])).join(','))].join('\r\n') + '\r\n';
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
      return o;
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
        if (res.status === 409) { tag = res.headers.get('ETag'); last = await res.text(); fromText(last); App.shell.toast('הקובץ השתנה במקום אחר; נטען מחדש.'); return; }
        if (res.status === 423) { App.shell.toast(url.split('/').pop() + ' פתוח באקסל. סגרו אותו כדי לשמור.'); return; }
        if (res.ok) { tag = res.headers.get('ETag'); last = text; }
      } finally { busy = false; }
    }
    return { pull, push };
  }

  const coursesText = () => '\ufeff' + CSV.stringifyCourses(App.store.courses());
  const shared = [
    syncFile('api/requests.csv', requestsToCsv, t => replaceRequests(csvToRequests(t)), () => App.store.requests()),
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
    onlineStatus('שומר…');
    try {
      for (let i = 0; i < Math.max(chunks.length, gone.length); i++) {
        const part = chunks[i] || [];
        await App.planb.send(action, { csv: part.length ? toCsv(part) : '', remove: gone[i] || [] });
      }
      onlineStatus('נשמר. כולם יראו את השינוי מיד.');
    } catch (err) {
      [...rows.map(r => r[key]), ...remove].forEach(id => pending[kind].delete(id));
      App.shell.toast('השינוי לא נשמר: ' + err.message);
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
      const now = new Map(App.store.events().map(e => [e.id, e]));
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
  let onlineInfo = null;
  async function loadPublished() {
    if (App.state.dragging || dirtyEv.size) return;               // an edit is under way here
    loading = true;
    try {
      const get = async f => { const r = await fetch(`data/${f}?t=${Date.now()}`, { cache: 'no-store' }); return r.ok ? r.text() : null; };
      const [ev, co, meta, pubReq] = await Promise.all([get('events.csv'), get('courses.csv'), get('published.json'), get('requests.json')]);
      if (co) pub.courses = CSV.parseCourses(co).courses;
      replaceCourses(overlay('courses', pub.courses, 'code', coText));
      if (ev) {
        const parsed = CSV.parse(ev);
        if (parsed.courses.length) App.store.upsertCourses(parsed.courses, { onlyNew: true });   // as App.sync does
        pub.events = parsed.events;
      }
      App.store.replaceEvents(overlay('events', pub.events, 'id', evText));
      const published = pubReq ? JSON.parse(pubReq).map(r => ({ ...r, semester: +r.semester, day: +r.day,
        credits: r.credits === '' ? null : Number(r.credits) })) : [];
      // Keep what was sent from here until the job has published it (or 10 minutes passed).
      const ids = new Set(published.map(r => r.id));
      const keep = sentList().filter(r => !ids.has(r.id) && Date.now() - Date.parse(r.createdAt) < 10 * 60 * 1000);
      sessionStorage.setItem(SENT, JSON.stringify(keep));
      replaceRequests([...published, ...keep]);
      const at = meta ? JSON.parse(meta).at : '';
      const busy = pending.events.size + pending.courses.size;
      onlineInfo = { state: 'ok', text: busy ? 'שינויים שלך נשמרים; יופיעו לכולם מיד'
        : `מערכת השעות המפורסמת${at ? ' · עודכנה ' + new Date(at).toLocaleString('he-IL') : ''}` };
    } catch (e) {
      onlineInfo = { state: 'error', text: 'לא ניתן לטעון את מערכת השעות: ' + e.message };
    } finally {
      loading = false;
      snapCourses();
    }
    App.bus.emit('sync', onlineInfo);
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
      readOnly(); if (App.auth.user()) App.router.render();
      await loadPublished();
      setInterval(loadPublished, 60 * 1000);
    }
  };

  // ---------------------------------------------------------------- users ----
  // The admin adds, changes and removes users on the site. Only salted hashes of
  // the keys and addresses are published, so the list shows names and roles.
  // 'keys' mode: users are added by key (default: the name without spaces); the
  // admin is not in this list (username and password are GitHub secrets).
  const keysMode = () => App.auth.mode() === 'keys';
  const ROLE_ALL = [['admin', 'מנהל/ת'], ['lecturer', 'מרצה'], ['ta', 'מתרגל/ת'], ['student', 'סטודנט/ית']];
  const ROLE_OPTS = ROLE_ALL;
  const roleName = r => {
    const app = P.roles[String(r).toLowerCase()] || P.roles[r] || [];
    const key = app.includes('manager') ? 'admin' : app.includes('lecturer') ? 'lecturer' : app.includes('ta') ? 'ta' : app.includes('student') ? 'student' : '';
    return (ROLE_OPTS.find(o => o[0] === key) || [0, r])[1];
  };
  const hashOf = async email => [...new Uint8Array(await crypto.subtle.digest('SHA-256',
    new TextEncoder().encode(P.userHashSalt + ':' + email.trim().toLowerCase())))].map(b => b.toString(16).padStart(2, '0')).join('');
  const noSpaces = s => String(s || '').replace(/\s+/g, '');
  const pendingUsers = { add: new Map(), remove: new Set() };        // hash → user; hashes

  App.features.register({
    id: 'users', title: 'משתמשים', route: 'users', roles: ['manager'], nav: true, order: 40,
    render(el, ctx) {
      if (local.on) {
        el.innerHTML = he(`<section class="band head"><div><h1>משתמשים</h1>
          <p>במחשב הזה רשימת המשתמשים היא הקובץ <b>users.csv</b> בתיקיית הנתונים (פותחים ב-Excel, שומרים, סוגרים).
          באתר עצמו אפשר לערוך אותה גם בדף הזה.</p>
          <p class="muted">עמודות: <b>key</b> (מפתח הכניסה; ריק = השם בלי רווחים), <b>name</b>, <b>role</b> (lecturer / ta / student), <b>lecturer</b> (השם במערכת השעות).</p></div></section>`);
        return;
      }
      el.innerHTML = he('<p class="muted">טוען…</p>');
      fetch('data/users.json?t=' + Date.now(), { cache: 'no-store' }).then(r => (r.ok ? r.json() : { users: [] })).then(async data => {
        const keys = keysMode();
        data.users = data.users.filter(u => (u.by || 'e') === (keys ? 'k' : 'e'));
        if (keys) {                                 // show the key when it is the name without spaces (the usual case)
          for (const u of data.users) u.k = (await App.auth.keyHash(noSpaces(u.n))) === u.h ? noSpaces(u.n) : '(מפתח מותאם)';
        }
        const have = new Set(data.users.map(u => u.h));
        pendingUsers.add.forEach((u, h) => { if (have.has(h) && data.users.find(x => x.h === h).r === u.r) pendingUsers.add.delete(h); });
        pendingUsers.remove.forEach(h => { if (!have.has(h)) pendingUsers.remove.delete(h); });
        const rows = [...data.users.filter(u => !pendingUsers.add.has(u.h)).map(u => ({ ...u, wait: pendingUsers.remove.has(u.h) ? 'מוסר…' : '' })),
          ...[...pendingUsers.add.entries()].map(([h, u]) => ({ ...u, h, wait: 'נשמר…' }))]
          .sort((a, b) => (a.n || '').localeCompare(b.n || '', 'he'));
        el.innerHTML = he(`
          <section class="band head"><div><h1>משתמשים</h1>
            <p class="muted">מי יכול להיכנס לאתר ובאיזה תפקיד. שינוי מופיע מיד.</p></div></section>
          <form id="add" class="card" style="display:flex;flex-wrap:wrap;gap:.5rem;align-items:end;margin:0 0 1rem">
            ${keys ? '' : `<label>דוא"ל<br><input id="u-email" type="email" required dir="ltr" placeholder="name@example.org"></label>`}
            <label>שם מלא<br><input id="u-name" required></label>
            ${keys ? `<label>מפתח כניסה<br><input id="u-key" placeholder="השם בלי רווחים"></label>` : ''}
            <label>תפקיד<br><select id="u-role">${ROLE_OPTS.filter(([v]) => !(keys && v === 'admin')).map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label>
            <label>שם במערכת השעות (למרצים, רשות)<br><input id="u-lect"></label>
            <button>הוספה / עדכון</button>
          </form>
          <div class="scroll"><table class="stack">
            <thead><tr><th>שם</th>${keys ? '<th>מפתח כניסה</th>' : ''}<th>תפקיד</th><th>שם במערכת השעות</th><th></th></tr></thead>
            <tbody>${rows.map(u => `<tr><td>${esc(u.n || '(ללא שם)')}</td>${keys ? `<td>${esc(u.k || '')}</td>` : ''}<td>${esc(roleName(u.r))}</td><td>${esc(u.l || '')}</td>
              <td class="act">${u.wait ? `<span class="muted">${u.wait}</span>` : `<button class="ghost" data-del="${esc(u.h)}">הסרה</button>`}</td></tr>`).join('')
              || `<tr><td colspan="${keys ? 5 : 4}" class="muted">אין עדיין משתמשים.</td></tr>`}</tbody>
          </table></div>
          <p class="small muted">${keys
            ? 'מפתח הכניסה הוא השם המלא בלי רווחים, אלא אם הקלדת מפתח אחר. מסרי אותו למרצה. כניסת המנהלת היא בשם משתמש וסיסמה, ולא מופיעה כאן.'
            : 'כתובות הדוא"ל לא מוצגות כאן כי הן לא מתפרסמות באתר. לשינוי תפקיד מוסיפים שוב את אותה כתובת עם התפקיד החדש.'}</p>`);
        const $ = q => el.querySelector(q);
        if (keys) $('#u-name').oninput = () => { $('#u-key').placeholder = noSpaces($('#u-name').value) || 'השם בלי רווחים'; };
        $('#add').onsubmit = async e => {
          e.preventDefault();
          const u = { name: $('#u-name').value.trim(), role: $('#u-role').value, lecturer: $('#u-lect').value.trim() };
          if (keys) u.key = noSpaces($('#u-key').value) || noSpaces(u.name);
          else u.email = $('#u-email').value.trim().toLowerCase();
          try { await App.planb.send('users', { add: [u] }); } catch (err) { ctx.toast('לא נשמר: ' + err.message); return; }
          pendingUsers.add.set(keys ? await App.auth.keyHash(u.key) : await hashOf(u.email), { n: u.name, r: u.role, l: u.lecturer, k: u.key });
          ctx.toast('נשמר. המשתמש יוכל להיכנס מיד.');
          App.router.render();
        };
        el.querySelectorAll('button[data-del]').forEach(b => b.onclick = async () => {
          const u = data.users.find(x => x.h === b.dataset.del);
          if (!confirm(`להסיר את ${u && u.n ? u.n : 'המשתמש'}?`)) return;
          try { await App.planb.send('users', { remove: [b.dataset.del] }); } catch (err) { ctx.toast('לא נשמר: ' + err.message); return; }
          pendingUsers.remove.add(b.dataset.del);
          App.router.render();
        });
      });
    }
  });

  Object.assign(App.planb, { csvRows, cell });     // used by plan.js

  // --------------------------------------------------------------- footer ----
  const foot = document.querySelector('.foot');
  if (foot) foot.textContent = '';
  App.auth.handleRedirect();
})();
