// Yearly teaching plan ("תכנון הוראה שנתי"): before the semesters are planned, each
// lecturer chooses which courses they want to teach next academic year, in winter and
// in spring. Courses only: no days or hours. The admin sees everyone's choices.
//
// Only users whose role in users.csv is lecturer get the form (the GitHub job checks
// it again). Saved in plans.csv: one row per lecturer, year, season and course; sending
// replaces that lecturer's rows of the year. The admin approves or rejects each course
// (`status`: empty = waiting); a course sent again unchanged keeps its answer.
//   online  the GitHub job saves it (actions `plan`, `plan-decide`) and data/plans.json is republished
//   local   api/plans.csv, the file in the data folder (planb/run.py)
(() => {
  const { esc } = App.util;
  const P = App.planbConfig, C = App.courses;
  const { csvRows, cell, local } = App.planb;
  const seasons = App.config.seasons;
  const COLS = ['id', 'year', 'season', 'lecturer', 'courseCode', 'courseName', 'credits', 'userId', 'updatedAt', 'status', 'decidedAt'];
  const STATUS = { approved: 'אושר', rejected: 'נדחה', '': 'ממתין' };
  const OTHER = 'other', MAX = 30;
  const he = html => `<div dir="rtl" class="planb">${html}</div>`;
  const sum = list => list.reduce((n, r) => n + (Number(r.credits) || 0), 0);
  const when = iso => (iso ? new Date(iso).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' }) : '');

  // ---------------------------------------------------------------- data ----
  let plans = [], state = 'loading';               // loading | ok | error
  // The file has the season in Hebrew, for reading in Excel; here it is winter / spring.
  const fromFile = o => ({ ...o, season: C.normOffered(o.season), credits: C.normCredits(o.credits),
    status: ['approved', 'rejected'].includes(o.status) ? o.status : '', decidedAt: o.decidedAt || '' });
  const chip = r => `<span class="chip ${r.status || 'pending'}">${STATUS[r.status]}</span>`;
  const toCsv = list => '\ufeff' + [COLS.join(','), ...list.map(r => COLS.map(k =>
    cell(k === 'season' ? (seasons.find(s => s.id === r.season) || { name: '' }).name : r[k])).join(','))].join('\r\n') + '\r\n';
  function fromCsv(text) {
    const [head, ...rows] = csvRows(text);
    return head ? rows.map(r => fromFile(Object.fromEntries(head.map((h, i) => [h.trim(), r[i] ?? ''])))).filter(r => r.id) : [];
  }
  const mine = (r, u) => r.userId === u.id && r.year === P.planYear;
  const text = list => list.map(r => [r.season, r.courseCode, r.courseName, r.credits ?? ''].join('|')).sort().join('\n');

  // Sent from here and not published yet: shown on top of the published file (up to 10 minutes).
  const SENT = 'demo.plan';
  const DECIDED = 'demo.planDecided';             // the admin's answers: id → { status, decidedAt, at }
  const decided = () => { try { return JSON.parse(sessionStorage.getItem(DECIDED)) || {}; } catch (e) { return {}; } };
  const sent = () => { try { return JSON.parse(sessionStorage.getItem(SENT)); } catch (e) { return null; } };

  async function load() {
    try {
      let list;
      if (local.on) {
        const r = await fetch('api/plans.csv', { cache: 'no-store' });
        if (!r.ok && r.status !== 404) throw new Error('HTTP ' + r.status);
        list = r.ok ? fromCsv(await r.text()) : [];
      } else {
        const r = await fetch('data/plans.json?t=' + Date.now(), { cache: 'no-store' });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        list = (await r.json()).map(fromFile);
        const s = sent();
        if (s) {
          const isIt = r => r.userId === s.userId && r.year === s.year;
          if (text(list.filter(isIt)) === text(s.rows) || Date.now() - s.at > 10 * 60 * 1000) sessionStorage.removeItem(SENT);
          else list = [...list.filter(r => !isIt(r)), ...s.rows];
        }
        const d = decided();
        for (const [id, x] of Object.entries(d)) {
          const r = list.find(y => y.id === id);
          if ((r && r.status === x.status) || Date.now() - x.at > 10 * 60 * 1000) delete d[id];
          else if (r) Object.assign(r, { status: x.status, decidedAt: x.decidedAt });
        }
        sessionStorage.setItem(DECIDED, JSON.stringify(d));
      }
      const changed = state !== 'ok' || JSON.stringify(list) !== JSON.stringify(plans);
      plans = list; state = 'ok';
      if (changed) redraw();
    } catch (e) {
      if (state !== 'ok') { state = 'error'; redraw(); }        // keep showing what was loaded before
    }
  }
  // A form with choices that were not sent yet is not redrawn under the user's hands.
  function redraw() {
    const cur = App.shell.current();
    if (cur && cur.id === 'plan' && !App.state.planDraft) App.router.render();
  }

  // The local file: read it, change it (list → new list), write; again if it changed meanwhile.
  async function saveLocal(update) {
    for (let i = 0; i < 4; i++) {
      const r = await fetch('api/plans.csv', { cache: 'no-store' });
      if (!r.ok && r.status !== 404) throw new Error('HTTP ' + r.status);
      const list = r.ok ? fromCsv(await r.text()) : [];
      const tag = r.ok ? r.headers.get('ETag') : null;
      const next = update(list);
      const w = await fetch('api/plans.csv', { method: 'PUT', body: toCsv(next),
        headers: { 'Content-Type': 'text/csv; charset=utf-8', ...(tag ? { 'If-Match': tag } : {}) } });
      if (w.ok) { plans = next; return; }
      if (w.status === 423) throw new Error('plans.csv פתוח באקסל');
      if (w.status !== 409) throw new Error('HTTP ' + w.status);
    }
    throw new Error('הקובץ השתנה כמה פעמים; נסו שוב');
  }

  const same = (r, c) => text([r]) === text([c]);
  async function submit(u, chosen) {
    const at = new Date().toISOString();
    // A course sent before, and not changed, keeps the admin's answer (as in apply.py).
    const answer = c => {
      const old = plans.find(r => mine(r, u) && same(r, c));
      return { status: old ? old.status : '', decidedAt: old ? old.decidedAt : '' };
    };
    const rows = chosen.map(c => ({ id: `pl-${u.id.slice(0, 12)}-${P.planYear}-${c.season}-${c.courseCode}`, year: P.planYear, season: c.season,
      lecturer: u.lecturer || u.name, courseCode: c.courseCode, courseName: c.courseName, credits: c.credits, userId: u.id, updatedAt: at, ...answer(c) }));
    if (local.on) return saveLocal(list => [...list.filter(x => !mine(x, u)), ...rows]);
    await App.planb.send('plan', { year: P.planYear, rows: chosen.map(({ season, courseCode, courseName, credits }) => ({ season, courseCode, courseName, credits })) });
    sessionStorage.setItem(SENT, JSON.stringify({ userId: u.id, year: P.planYear, rows, at: Date.now() }));
    plans = [...plans.filter(x => !mine(x, u)), ...rows];
  }

  // The admin's answer to one course: 'approved', 'rejected', or '' to wait again.
  async function decide(id, status) {
    const decidedAt = status ? new Date().toISOString() : '';
    const set = list => list.map(r => (r.id === id ? { ...r, status, decidedAt } : r));
    if (local.on) return saveLocal(set);
    await App.planb.send('plan-decide', { id, status });
    sessionStorage.setItem(DECIDED, JSON.stringify({ ...decided(), [id]: { status, decidedAt, at: Date.now() } }));
    plans = set(plans);
  }

  // ------------------------------------------------------------ the page ----
  App.features.register({
    id: 'plan', title: 'תכנון הוראה שנתי', route: 'plan', roles: ['lecturer', 'manager'], nav: true, order: 15,
    render(el, ctx) {
      if (state !== 'ok') {
        el.innerHTML = he(`<section class="band head"><div><h1>תכנון הוראה שנתי</h1><p class="${state === 'error' ? 'err' : 'muted'}">${
          state === 'error' ? 'לא ניתן לטעון את התכנון. נסו לרענן את הדף.' : 'טוען…'}</p></div></section>`);
        return;
      }
      if (ctx.user.roles.includes('manager')) overview(el, ctx); else form(el, ctx);
    }
  });

  function courseOptions() {
    const groups = [['הנדסת מכונות', []], ['קורסי מוסמכים (0038)', []], ['פקולטות אחרות', []]];
    App.catalog.courses().forEach(c => groups[App.catalog.alwaysElective(c.code) ? 1 : App.catalog.technionWide(c.code) ? 2 : 0][1].push(c));
    return `<option value="">בחירת קורס</option><option value="${OTHER}">קורס אחר (הקלדה ידנית)</option>` +
      groups.filter(g => g[1].length).map(([name, list]) => `<optgroup label="${esc(name)}">${list.map(c =>
        `<option value="${esc(c.code)}">${esc(c.code)} · ${esc(c.name)} · ${esc(C.fmtCredits(c.credits))} נק"ז</option>`).join('')}</optgroup>`).join('');
  }
  const creditOptions = '<option value="">בחירה</option>' + Array.from({ length: 21 }, (_, i) => `<option>${i / 2}</option>`).join('');

  // ---- lecturers ----
  function form(el, ctx) {
    const u = ctx.user;
    const saved = plans.filter(r => mine(r, u));
    const chosen = (App.state.planDraft || saved).map(r => ({ season: r.season, courseCode: r.courseCode, courseName: r.courseName, credits: r.credits }));
    const dirty = !!App.state.planDraft;
    const options = courseOptions();
    // Empty fields per season: at least two courses are offered; "+" adds more. An entry
    // is null, or what was typed by hand in that field so far.
    const open = App.state.planOpen = App.state.planOpen || {};
    seasons.forEach(s => {
      const o = open[s.id] = open[s.id] || [], n = chosen.filter(c => c.season === s.id).length;
      while (n + o.length < 2) o.push(null);
    });
    el.innerHTML = he(`
      <section class="band head"><div><h1>תכנון הוראה שנתי</h1>
        <p class="muted">שנת הלימודים ${esc(P.planYearName)}. בחרו את הקורסים שתרצו ללמד בכל סמסטר, אחד או יותר, ולחצו על "שליחה". אין צורך לציין ימים ושעות.</p></div></section>
      <div class="planyear">${seasons.map(s => {
        const list = chosen.filter(c => c.season === s.id);
        const slot = (o, k) => {
          const id = `pl-${s.id}-${k}`;
          return `
          <form class="slot" data-k="${k}" autocomplete="off" novalidate>
            <label for="${id}">קורס ${list.length + k + 1}${list.length + k ? ' (לא חובה)' : ''}</label>
            <select id="${id}" data-f="course">${options}</select>
            <div data-other hidden>
              <div class="two">
                <div><label for="${id}-code">מספר קורס</label><input id="${id}-code" data-f="code" inputmode="numeric" maxlength="8" placeholder="00340010"></div>
                <div><label for="${id}-cred">נק"ז</label><select id="${id}-cred" data-f="credits">${creditOptions}</select></div>
              </div>
              <label for="${id}-name">שם קורס</label><input id="${id}-name" data-f="name" maxlength="120">
              <button type="submit" class="ghost">הוספה לרשימה</button>
            </div>
            <p class="err" role="alert"></p>
          </form>`; };
        return `
        <div class="card" data-season="${s.id}">
          <h2>סמסטר ${esc(s.name)}</h2>
          <ul class="picked">${list.map((c, i) => `
            <li><div><small class="muted">קורס ${i + 1}</small><b>${esc(c.courseName)}</b><span>${esc(c.courseCode)} · ${esc(C.fmtCredits(c.credits))} נק"ז</span></div>
              ${(r => (r ? chip(r) : ''))(saved.find(r => same(r, c)))}
              <button type="button" class="ghost" data-del="${esc(c.courseCode)}" aria-label="הסרת ${esc(c.courseName)}">הסרה</button></li>`).join('')}</ul>
          ${open[s.id].map(slot).join('')}
          <button type="button" class="ghost more" ${chosen.length >= MAX || open[s.id].length >= 5 ? 'disabled' : ''}>+ הוספת קורס נוסף</button>
          ${list.length ? `<p class="small muted">${list.length === 1 ? 'קורס אחד' : list.length + ' קורסים'} · ${sum(list)} נק"ז</p>` : ''}
        </div>`; }).join('')}</div>
      <div class="planbar">
        <button id="pl-send" ${dirty ? '' : 'disabled'}>${saved.length ? 'שליחת העדכון' : 'שליחה'}</button>
        <p class="muted" role="status">${dirty ? 'יש בחירות שעוד לא נשלחו.' : saved.length ? `התכנון נשלח ב-${esc(when(saved[0].updatedAt))}. אפשר לשנות ולשלוח שוב.` : 'התכנון עוד לא נשלח.'}</p>
      </div>`);

    // After a change: draw again and go on from the season's next empty field.
    const show = (season, last) => {
      form(el, ctx);
      const all = el.querySelectorAll(`[data-season="${season}"] .slot > select`);
      const next = (last ? all[all.length - 1] : all[0]) || el.querySelector(`[data-season="${season}"] .more`);
      if (next) next.focus();
    };
    const change = (list, season) => { App.state.planDraft = text(list) === text(saved) ? null : list; show(season); };
    el.querySelectorAll('[data-season]').forEach(box => {
      const season = box.dataset.season;
      box.querySelectorAll('.slot').forEach(f => {
        const k = +f.dataset.k, $ = n => f.querySelector(`[data-f="${n}"]`);
        const err = m => { f.querySelector('.err').textContent = m; };
        const add = c => {
          if (chosen.some(x => x.season === season && x.courseCode === c.courseCode)) { if ($('course').value !== OTHER) $('course').value = ''; return err('הקורס כבר ברשימה של הסמסטר הזה.'); }
          if (chosen.length >= MAX) return err(`אפשר לבחור עד ${MAX} קורסים.`);
          open[season].splice(k, 1);
          change([...chosen, { season, ...c }], season);
        };
        // What was typed by hand stays when another field is filled or added.
        const keep = () => { open[season][k] = $('course').value === OTHER ? { code: $('code').value, name: $('name').value, credits: $('credits').value } : null; };
        const typed = open[season][k];
        if (typed) {
          $('course').value = OTHER; f.querySelector('[data-other]').hidden = false;
          ['code', 'name', 'credits'].forEach(n => { $(n).value = typed[n]; });
        }
        f.oninput = keep;
        $('course').onchange = () => {
          err(''); keep();
          const v = $('course').value;
          f.querySelector('[data-other]').hidden = v !== OTHER;
          if (v === OTHER) return $('code').focus();
          const c = v && App.catalog.find(v);
          if (c) add({ courseCode: c.code, courseName: c.name, credits: c.credits ?? null });
        };
        f.onsubmit = e => {
          e.preventDefault();
          if ($('course').value !== OTHER) return;
          const code = $('code').value.trim(), name = $('name').value.trim(), credits = $('credits').value;
          if (!/^\d{3,8}$/.test(code)) return err('מספר קורס: ספרות בלבד, 3 עד 8.');
          const known = App.catalog.find(code);
          if (known) { ctx.toast(`קורס ${known.code} נמצא ברשימה, והפרטים נלקחו ממנה.`); return add({ courseCode: known.code, courseName: known.name, credits: known.credits ?? null }); }
          if (!name) return err('הוסיפו שם קורס.');
          if (credits === '') return err('בחרו נק"ז.');
          add({ courseCode: C.normCode(code), courseName: name, credits: Number(credits) });
        };
      });
      box.querySelector('.more').onclick = () => { open[season].push(null); show(season, true); };
      box.querySelectorAll('[data-del]').forEach(b => b.onclick = () =>
        change(chosen.filter(x => !(x.season === season && x.courseCode === b.dataset.del)), season));
    });
    el.querySelector('#pl-send').onclick = async e => {
      if (!chosen.length && !confirm('הרשימה ריקה. לבטל את התכנון ששלחת?')) return;
      const btn = e.target;
      el.querySelectorAll('button, select, input').forEach(x => { x.disabled = true; });
      btn.textContent = 'שולח…';
      try {
        await submit(u, chosen);
      } catch (x) {
        ctx.toast('התכנון לא נשלח: ' + x.message);
        if (App.auth.user() === u && el.contains(btn)) form(el, ctx);
        return;
      }
      if (App.auth.user() !== u) return;
      App.state.planDraft = null; App.state.planOpen = null;
      ctx.toast(local.on ? 'התכנון נשמר.' : 'התכנון נשלח. הוא יופיע אצל המנהלת מיד.');
      redraw();
    };
  }

  // ---- the admin ----
  let lecturers = null;                            // [{h, n}] from the users list, null until loaded
  async function loadLecturers() {
    const by = App.auth.mode() === 'keys' ? 'k' : 'e';
    try {
      const r = await fetch('data/users.json?t=' + Date.now(), { cache: 'no-store' });
      const list = ((await r.json()).users || []).filter(x => (x.by || 'e') === by && (P.roles[x.r] || []).includes('lecturer')).map(x => ({ h: x.h, n: x.l || x.n }));
      if (JSON.stringify(list) !== JSON.stringify(lecturers)) { lecturers = list; redraw(); }
    } catch (e) { /* the list of who has not sent is left out */ }
  }

  function overview(el, ctx) {
    if (!lecturers) loadLecturers();
    const list = plans.filter(r => r.year === P.planYear);
    const people = new Map();
    list.forEach(r => { if (!people.has(r.userId)) people.set(r.userId, { name: r.lecturer, at: r.updatedAt, rows: [] }); people.get(r.userId).rows.push(r); });
    const byName = [...people.values()].sort((a, b) => a.name.localeCompare(b.name, 'he'));
    const missing = (lecturers || []).filter(x => !people.has(x.h)).map(x => x.n).sort((a, b) => a.localeCompare(b, 'he'));
    const courseCell = rows => rows.map(r => `<div>${esc(r.courseName)} <small class="muted">${esc(r.courseCode)}</small> ${chip(r)}</div>`).join('') || '<span class="muted">אין</span>';
    const bySeason = s => {
      const m = new Map();
      list.filter(r => r.season === s.id).forEach(r => { if (!m.has(r.courseCode)) m.set(r.courseCode, { ...r, who: [] }); m.get(r.courseCode).who.push(r); });
      return [...m.values()].sort((a, b) => a.courseCode.localeCompare(b.courseCode));
    };
    // One lecturer's wish for a course, with the admin's answer.
    const wish = r => {
      const btn = (to, label) => `<button type="button" ${to === 'approved' ? '' : 'class="ghost"'} data-to="${to}" data-id="${esc(r.id)}"
        aria-label="${label}: ${esc(r.lecturer)}, ${esc(r.courseName)}">${label}</button>`;
      return `<div class="wish"><span>${esc(r.lecturer)}</span>${chip(r)}<span class="acts">${
        r.status ? btn('', 'ביטול ההחלטה') : btn('approved', 'אישור') + btn('rejected', 'דחייה')}</span></div>`;
    };
    const waiting = list.filter(r => !r.status).length;
    el.innerHTML = he(`
      <section class="band head"><div><h1>תכנון הוראה שנתי</h1>
        <p class="muted">שנת הלימודים ${esc(P.planYearName)}. ${lecturers ? `שלחו ${lecturers.length - missing.length} מתוך ${lecturers.length} מרצים.` : ''}${list.length ? ` ממתינים להחלטה: ${waiting} מתוך ${list.length} קורסים.` : ''}</p></div>
        <div class="tools"><button id="pl-out" class="ghost" ${list.length || App.exams.count() || App.store.events().length ? '' : 'disabled'}>דוח Excel</button></div></section>
      <div class="planyear">${seasons.map(s => {
        const rows = bySeason(s), open = r => r.who.filter(x => x.status !== 'rejected').length;
        return `<div class="card"><h2>סמסטר ${esc(s.name)}</h2>
          <div class="scroll"><table><thead><tr><th>קורס</th><th>נק"ז</th><th>מי רוצה ללמד</th></tr></thead><tbody>${rows.map(r => `
            <tr><td>${esc(r.courseName)}<br><small class="muted">${esc(r.courseCode)}</small></td><td>${esc(C.fmtCredits(r.credits))}</td>
              <td>${r.who.map(wish).join('')}${open(r) > 1 ? `<b class="multi">${open(r)} מרצים</b>` : ''}</td></tr>`).join('')
            || '<tr><td colspan="3" class="muted">עוד לא נבחרו קורסים</td></tr>'}</tbody></table></div></div>`; }).join('')}</div>
      <h2>לפי מרצה</h2>
      <div class="scroll"><table><thead><tr><th>מרצה</th>${seasons.map(s => `<th>${esc(s.name)}</th>`).join('')}<th>סה"כ נק"ז</th><th>נשלח</th></tr></thead>
        <tbody>${byName.map(p => `<tr><td>${esc(p.name)}</td>${seasons.map(s => `<td>${courseCell(p.rows.filter(r => r.season === s.id))}</td>`).join('')}
          <td>${sum(p.rows)}</td><td>${esc(when(p.at))}</td></tr>`).join('') || `<tr><td colspan="${seasons.length + 3}" class="muted">עוד לא נשלחו תכנונים</td></tr>`}</tbody></table></div>
      ${missing.length ? `<details class="card missing" ${App.state.planMissing ? 'open' : ''}><summary>עוד לא שלחו (${missing.length})</summary><p>${missing.map(esc).join(' · ')}</p></details>` : ''}`);
    const d = el.querySelector('.missing');
    if (d) d.ontoggle = () => { App.state.planMissing = d.open; };
    el.querySelectorAll('[data-to]').forEach(b => b.onclick = async () => {
      const { id, to } = b.dataset;
      el.querySelectorAll('[data-to]').forEach(x => { x.disabled = true; });
      try {
        await decide(id, to);
        const what = { approved: 'הקורס אושר.', rejected: 'הקורס נדחה.', '': 'ההחלטה בוטלה.' }[to];
        ctx.toast(local.on ? what : `${what} המרצה יראה את זה מיד.`);
      } catch (x) { ctx.toast('לא נשמר: ' + x.message); }
      redraw();
    });
    el.querySelector('#pl-out').onclick = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([report(list, missing)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      a.download = `תכנון הוראה שנתי ${P.planYear}.xlsx`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
  }

  // The weekly schedule for the report: one row per session, its back-to-back hours joined as on the schedule page.
  function sessions() {
    const W = App.week, slot = e => (W.slotOf(e.start) || { i: -9 }).i;
    const room = id => (App.config.resources.find(r => r.id === id) || { name: id }).name;
    const semOrder = e => [...W.allSemesters(), W.NONE].indexOf(W.semOf(e));
    const semester = e => {
      const s = W.semOf(e) === W.ELECTIVE && seasons.find(x => x.id === C.offered(e.courseCode));
      return W.semName(W.semOf(e)) + (s ? ` (${s.name})` : '');
    };
    const key = (e, c) => [W.semOf(e), e.day, c.code, c.type, c.lecturer, e.resourceId, e.group || e.id].join('|');
    const open = new Map(), out = [];
    App.store.events().slice().sort((a, b) => semOrder(a) - semOrder(b) || a.day - b.day || a.start.localeCompare(b.start)).forEach(e => {
      const c = C.info(e), k = key(e, c), r = open.get(k);
      if (r && r.last + 1 === slot(e)) { r.row[3] = e.end; r.last = slot(e); return; }
      const row = [semester(e), W.dayName(e.day), e.start, e.end, c.name, c.code, c.type, c.lecturer, room(e.resourceId), c.credits];
      out.push(row); open.set(k, { row, last: slot(e) });
    });
    return out;
  }

  // The Excel report: every choice, a summary by lecturer (also who has not sent), by course, the exams, and the weekly schedule.
  // The credit totals are formulas on the first sheet, so they follow changes made in Excel.
  function report(list, missing) {
    const DETAIL = 'פירוט';
    const order = r => seasons.findIndex(s => s.id === r.season);
    const nameOf = r => (seasons.find(s => s.id === r.season) || { name: '' }).name;
    const rows = [...list].sort((a, b) => a.lecturer.localeCompare(b.lecturer, 'he') || order(a) - order(b) || a.courseCode.localeCompare(b.courseCode));
    const end = rows.length + 1;
    const people = [...new Set(rows.map(r => r.lecturer))];
    const range = c => `'${DETAIL}'!$${c}$2:$${c}$${end}`;
    const summary = people.map((name, i) => {
      const own = rows.filter(r => r.lecturer === name), n = i + 2;
      const per = seasons.flatMap(s => {
        const l = own.filter(r => r.season === s.id);
        return [{ f: `COUNTIFS(${range('A')},$A${n},${range('B')},"${s.name}")`, v: l.length }, { f: `SUMIFS(${range('E')},${range('A')},$A${n},${range('B')},"${s.name}")`, v: sum(l) }];
      });
      return [name, ...per, { f: `C${n}+E${n}`, v: sum(own) }, own[0].updatedAt ? new Date(own[0].updatedAt) : 'נשלח',
        { f: `SUMIFS(${range('E')},${range('A')},$A${n},${range('F')},"${STATUS.approved}")`, v: sum(own.filter(r => r.status === 'approved')) }];
    });
    const courses = new Map();
    rows.forEach(r => { const k = order(r) + r.courseCode; if (!courses.has(k)) courses.set(k, { ...r, who: [] }); courses.get(k).who.push(r); });
    return App.xlsx.build([
      { name: DETAIL, cols: [{ title: 'מרצה', width: 26 }, { title: 'סמסטר', width: 11 }, { title: 'מספר קורס', width: 14 }, { title: 'שם קורס', width: 44 }, { title: 'נק"ז', width: 9 }, { title: 'סטטוס', width: 11 }],
        rows: rows.map(r => [r.lecturer, nameOf(r), r.courseCode, r.courseName, r.credits, STATUS[r.status]]) },
      { name: 'סיכום לפי מרצה', cols: [{ title: 'מרצה', width: 26 }, ...seasons.flatMap(s => [{ title: `קורסים ב${s.name}`, width: 16 }, { title: `נק"ז ב${s.name}`, width: 14 }]), { title: 'סה"כ נק"ז', width: 13 }, { title: 'נשלח בתאריך', width: 19 }, { title: 'נק"ז שאושרו', width: 13 }],
        rows: [...summary, ...missing.map(name => [name, null, null, null, null, null, 'עוד לא נשלח', null])] },
      { name: 'לפי קורס', cols: [{ title: 'סמסטר', width: 11 }, { title: 'מספר קורס', width: 14 }, { title: 'שם קורס', width: 44 }, { title: 'נק"ז', width: 9 }, { title: 'מספר מרצים', width: 14 }, { title: 'מי רוצה ללמד', width: 50 }, { title: 'אושר ל', width: 34 }],
        rows: [...courses.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([, r]) => [nameOf(r), r.courseCode, r.courseName, r.credits, r.who.length, r.who.map(x => x.lecturer).join(', '),
          r.who.filter(x => x.status === 'approved').map(x => x.lecturer).join(', ')]) },
      { name: 'מבחנים', cols: [{ title: 'סמסטר', width: 11 }, { title: 'שם קורס', width: 44 }, { title: 'מספר קורס', width: 14 }, { title: 'יום', width: 11 }, { title: 'תאריך', width: 14 }],
        rows: seasons.flatMap(s => App.exams.list(s.id).map(r => [s.name, r.name, r.code, r.day, r.date ? { ymd: r.date } : 'טרם נקבע'])) },
      { name: 'מערכת שעות', cols: [{ title: 'סמסטר', width: 20 }, { title: 'יום', width: 10 }, { title: 'משעה', width: 9 }, { title: 'עד שעה', width: 10 }, { title: 'שם קורס', width: 40 }, { title: 'מספר קורס', width: 14 }, { title: 'סוג', width: 10 }, { title: 'מרצה', width: 24 }, { title: 'חדר', width: 14 }, { title: 'נק"ז', width: 9 }],
        rows: sessions() }
    ]);
  }

  // --------------------------------------------------------------- start ----
  // At sign-out only: at sign-in the form may already be on the screen, using these.
  App.bus.on('auth', u => { if (!u) { App.state.planDraft = null; App.state.planOpen = null; } });
  const start = App.sync.start;
  App.sync.start = async () => {
    await start();                                 // decides local or online
    await load();
    setInterval(() => { if (App.auth.user()) { load(); if (App.auth.has('manager')) loadLecturers(); } }, local.on ? 5000 : 60000);
  };
})();
