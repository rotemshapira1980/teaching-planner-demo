// Demo mode (planb/demo/build_demo.py): the online site with made-up data and no GitHub.
// Loaded last, before js/main.js, and only in the demo build. What the GitHub job
// (planb/actions/apply.py) does on the real site is done here in the browser: the
// "published" files in data/ are the starting point, and changes are kept in this
// browser's localStorage. Nothing is sent anywhere.
(() => {
  const { esc } = App.util;
  const { csvRows, cell } = App.planb;
  const P = App.planbConfig;
  const DB = 'demo.db';                            // file name → its text after changes made here
  const ADMIN = 'admin@example.org';
  const PEOPLE = [['נועה תפוז', 'מרצה'], ['אורי ענן', 'מרצה'], ['עדי פטל', 'מתרגל/ת'], ['טל קיווי', 'סטודנט/ית']];

  const db = () => { try { return JSON.parse(localStorage.getItem(DB)) || {}; } catch (e) { return {}; } };
  const realFetch = window.fetch.bind(window);
  async function read(name) {
    const saved = db()[name];
    return saved !== undefined ? saved : (await realFetch('data/' + name, { cache: 'no-store' })).text();
  }
  function write(files) {
    try { localStorage.setItem(DB, JSON.stringify({ ...db(), ...files })); }
    catch (e) { throw new Error('הדפדפן לא מאפשר לשמור (גלישה פרטית או אחסון מלא)'); }
  }
  window.fetch = async (url, opt) => {
    const path = String(url).split('?')[0];
    if (path.startsWith('api/')) return new Response('', { status: 404 });      // no sync server in the demo
    const m = path.match(/^data\/([\w.-]+)$/);
    return m ? new Response(await read(m[1]), { status: 200 }) : realFetch(url, opt);
  };

  // Changed rows replace or add rows by their first column; `remove` deletes.
  async function upsert(name, csv, remove) {
    const [head, ...rows] = csvRows(await read(name));
    const map = new Map(rows.map(r => [r[0], r]));
    const [newHead, ...changed] = csvRows(csv || '');
    (newHead || []).forEach(h => { if (!head.includes(h)) head.push(h); });
    changed.forEach(r => map.set(r[0], head.map(h => r[newHead.indexOf(h)] ?? '')));
    (remove || []).forEach(k => map.delete(k));
    return '\ufeff' + [head, ...map.values()].map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
  }
  const list = async name => JSON.parse(await read(name));

  App.planb.send = async (action, payload) => {
    const u = App.auth.user(), now = new Date().toISOString();
    if (!u) throw new Error('צריך להיכנס מחדש');
    if (action === 'events') return write({ 'events.csv': await upsert('events.csv', payload.csv, payload.remove) });
    if (action === 'courses') return write({ 'courses.csv': await upsert('courses.csv', payload.csv, payload.remove) });
    if (action === 'request') {
      const all = await list('requests.json');
      all.push({ ...payload, status: 'pending', requesterId: u.id, requesterName: u.name, createdAt: now, decidedAt: '' });
      return write({ 'requests.json': JSON.stringify(all) });
    }
    if (action === 'approve' || action === 'reject') {
      const all = await list('requests.json'), r = all.find(x => x.id === payload.id);
      if (!r) throw new Error('הבקשה לא נמצאה');
      Object.assign(r, { status: action === 'approve' ? 'approved' : 'rejected', decidedAt: now });
      const files = { 'requests.json': JSON.stringify(all) };
      if (action === 'approve') files['events.csv'] = await upsert('events.csv', payload.eventCsv);
      return write(files);
    }
    if (action === 'plan') {
      const names = Object.fromEntries(App.config.seasons.map(s => [s.id, s.name]));
      const all = await list('plans.json');
      const open = App.config.seasons.filter(s => App.term.isOpen({ year: payload.year, season: s.id })).map(s => s.name);
      const keep = all.filter(r => !(r.userId === u.id && r.year === payload.year && open.includes(r.season)));
      const rows = payload.rows.map(r => ({ id: `pl-${u.id.slice(0, 12)}-${payload.year}-${r.season}-${r.courseCode}`, year: payload.year,
        season: names[r.season], lecturer: u.lecturer || u.name, courseCode: r.courseCode, courseName: r.courseName,
        credits: r.credits ?? '', userId: u.id, updatedAt: now, status: '', decidedAt: '' }));
      rows.forEach(r => {                          // not changed: the admin's answer stays
        const was = all.find(x => x.id === r.id);
        if (was && was.courseName === r.courseName && String(was.credits) === String(r.credits)) Object.assign(r, { status: was.status, decidedAt: was.decidedAt });
      });
      return write({ 'plans.json': JSON.stringify([...keep, ...rows]) });
    }
    if (action === 'term') {
      const all = await list('terms.json'), id = `${payload.year}-${payload.season}`;
      return write({ 'terms.json': JSON.stringify([...all.filter(x => x.id !== id), { id, status: payload.open ? 'open' : 'closed' }]) });
    }
    if (action === 'plan-decide') {
      const all = await list('plans.json'), r = all.find(x => x.id === payload.id);
      if (!r) throw new Error('הקורס כבר לא בתכנון');
      Object.assign(r, { status: payload.status, decidedAt: payload.status ? now : '' });
      return write({ 'plans.json': JSON.stringify(all) });
    }
    if (action === 'users') {
      const data = await list('users.json');
      const add = await Promise.all((payload.add || []).map(async x =>
        ({ h: await App.auth.keyHash(x.key), n: x.name, r: x.role, l: x.lecturer, by: 'k' })));
      const gone = new Set([...(payload.remove || []), ...add.map(x => x.h)]);
      data.users = [...data.users.filter(x => !gone.has(x.h)), ...add];
      return write({ 'users.json': JSON.stringify(data) });
    }
    throw new Error('פעולה לא מוכרת');
  };

  // ---- texts about saving: here nothing leaves this browser ----
  const here = 'נשמר בדפדפן הזה בלבד';
  Object.assign(App.t.sync, { awaiting: here, mine: here, published: () => 'נתונים בדויים · נשמר בדפדפן הזה בלבד' });
  App.t.online.soon = ' השינוי נשמר בדפדפן הזה בלבד.';

  // ---- sign-in: one click per role, and no password field (so nobody types a real one) ----
  const login = App.features.find('login');
  const draw = login.render;
  login.render = (el, ctx) => {
    draw(el, ctx);
    el.querySelector('#adminBox').remove();
    el.querySelector('#keyForm').insertAdjacentHTML('beforebegin', `
      <div class="stackv"><p>בחרו תפקיד להתנסות. אפשר להתנתק ולהחליף תפקיד בכל רגע.</p>
        <button type="button" id="demoAdmin">כניסה כמנהלת לדוגמה</button>
        ${PEOPLE.map(([n, r]) => `<button type="button" class="ghost" data-who="${esc(n)}">${esc(n)} · ${esc(r)}</button>`).join('')}
        <div class="or">או עם מפתח, כמו באתר האמיתי</div></div>`);
    el.querySelector('#key').placeholder = 'למשל נועהתפוז';
    el.querySelector('#demoAdmin').onclick = () => App.auth.finish('מנהלת לדוגמה', [ADMIN], 'demo');
    el.querySelectorAll('[data-who]').forEach(b => { b.onclick = () => App.auth.loginKey(b.dataset.who); });
  };

  // ---- the strip above every page ----
  const strip = document.createElement('div');
  strip.className = 'demobar';
  strip.innerHTML = '<span><b>הדגמה.</b> הנתונים בדויים ונשמרים רק בדפדפן הזה.</span><button type="button" class="link">איפוס</button>';
  document.querySelector('.work').prepend(strip);
  strip.querySelector('button').onclick = async () => {
    if (!await App.ui.confirm({ title: 'לאפס את ההדגמה?', text: 'כל השינויים שעשיתם בדפדפן הזה יימחקו, וההדגמה תתחיל מחדש.', ok: 'איפוס', danger: true })) return;
    [localStorage, sessionStorage].forEach(s => Object.keys(s).filter(k => k.startsWith('demo.')).forEach(k => s.removeItem(k)));
    location.reload();
  };
  document.head.insertAdjacentHTML('beforeend', `<style>
    .demobar{display:flex;flex-wrap:wrap;gap:2px 16px;align-items:center;justify-content:center;padding:6px 16px;background:var(--warn-bg);color:var(--warn);font-size:14px;border-bottom:1px solid var(--line)}
    .demobar button{color:inherit}</style>`);
})();
