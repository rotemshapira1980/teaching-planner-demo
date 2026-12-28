// Yearly teaching plan ("תכנון הוראה שנתי"): before the semesters are planned, each
// lecturer chooses which courses they want to teach next academic year, in winter and
// in spring. Courses only: no days or hours. The admin sees everyone's choices.
//
// Only users whose role in users.csv is lecturer get the form (the GitHub job checks
// it again). Saved in plans.csv: one row per lecturer, year, season and course; sending
// replaces that lecturer's rows of the year, in the semesters open for requests (terms.js). The admin approves or rejects each course
// (`status`: empty = waiting); a course sent again unchanged keeps its answer.
//   online  the GitHub job saves it (actions `plan`, `plan-decide`) and data/plans.json is republished
//   local   api/plans.csv, the file in the data folder (planb/run.py)
(() => {
  const { esc } = App.util;
  const P = App.planbConfig, C = App.courses, year = () => App.term.year();     // the year chosen at the top
  const { csvRows, cell, local, soon, editCsv } = App.planb;
  const ui = App.ui, { icon, ltr } = ui, T = App.t.plan, K = App.t.common;
  const seasons = App.config.seasons;
  const COLS = ['id', 'year', 'season', 'lecturer', 'courseCode', 'courseName', 'credits', 'userId', 'updatedAt', 'status', 'decidedAt'];
  const STATUS = T.status, MAX = 30;
  const sum = list => Math.round(list.reduce((n, r) => n + (Number(r.credits) || 0), 0) * 10) / 10;
  const when = ui.dateTime;

  // ---------------------------------------------------------------- data ----
  let plans = [], state = 'loading';               // loading | ok | error
  // The file has the season in Hebrew, for reading in Excel; here it is winter / spring.
  const fromFile = o => ({ ...o, season: C.normOffered(o.season), credits: C.normCredits(o.credits),
    status: ['approved', 'rejected'].includes(o.status) ? o.status : '', decidedAt: o.decidedAt || '' });
  const chip = r => ui.chip(r.status || 'pending', STATUS[r.status]);
  const toCsv = list => '\ufeff' + [COLS.join(','), ...list.map(r => COLS.map(k =>
    cell(k === 'season' ? (seasons.find(s => s.id === r.season) || { name: '' }).name : r[k])).join(','))].join('\r\n') + '\r\n';
  function fromCsv(text) {
    const [head, ...rows] = csvRows(text);
    return head ? rows.map(r => fromFile(Object.fromEntries(head.map((h, i) => [h.trim(), r[i] ?? ''])))).filter(r => r.id) : [];
  }
  const mine = (r, u) => r.userId === u.id && r.year === year();
  const isOpen = season => App.term.isOpen({ year: year(), season });
  App.term.addYears(() => plans.map(r => r.year).filter(App.term.normYear));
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
    const cur = App.shell.current(), id = cur && cur.id;
    if (!App.auth.user() || !['plan', 'home', 'reports'].includes(id)) return;
    if (id === 'plan' && !App.can('plan.decide') && (draftOf(App.auth.user()) || Object.values(App.state.planOther || {}).some(Boolean))) return;
    if (document.querySelector('#main input[aria-expanded=true]')) return void setTimeout(redraw, 1000);
    App.shell.refresh();
  }

  // ---- choices not sent yet: kept in this tab, for this user, until sent or signed out ----
  const DRAFT = 'demo.draft';
  function draftOf(u) {
    return drafts(u)[year()] || null;
  }
  function drafts(u) {                             // year → rows
    try { const d = JSON.parse(sessionStorage.getItem(DRAFT)); return (d && d.userId === u.id && d.years) || {}; } catch (e) { return {}; }
  }
  function setDraft(u, rows) {
    const years = { ...drafts(u), [year()]: rows || undefined };
    if (Object.values(years).some(Boolean)) sessionStorage.setItem(DRAFT, JSON.stringify({ userId: u.id, years })); else sessionStorage.removeItem(DRAFT);
  }

  // The local file: `update` turns the list in it into the new list.
  async function saveLocal(update) {
    let next = plans;
    await editCsv('api/plans.csv', text => toCsv(next = update(fromCsv(text))));
    plans = next;
  }

  const same = (r, c) => text([r]) === text([c]);
  async function submit(u, chosen) {
    const at = new Date().toISOString();
    // A course sent before, and not changed, keeps the admin's answer (as in apply.py).
    const answer = c => {
      const old = plans.find(r => mine(r, u) && same(r, c));
      return { status: old ? old.status : '', decidedAt: old ? old.decidedAt : '' };
    };
    // Only the semesters open for requests; what was sent for a closed one stays as it is.
    const y = year(), open = seasons.map(s => s.id).filter(isOpen), send = chosen.filter(c => open.includes(c.season));
    const old = r => r.userId === u.id && r.year === y && open.includes(r.season);
    const rows = send.map(c => ({ id: `pl-${u.id.slice(0, 12)}-${y}-${c.season}-${c.courseCode}`, year: y, season: c.season,
      lecturer: u.lecturer || u.name, courseCode: c.courseCode, courseName: c.courseName, credits: c.credits, userId: u.id, updatedAt: at, ...answer(c) }));
    if (local.on) return saveLocal(list => [...list.filter(x => !old(x)), ...rows]);
    await App.planb.send('plan', { year: y, rows: send.map(({ season, courseCode, courseName, credits }) => ({ season, courseCode, courseName, credits })) });
    plans = [...plans.filter(x => !old(x)), ...rows];
    sessionStorage.setItem(SENT, JSON.stringify({ userId: u.id, year: y, rows: plans.filter(r => r.userId === u.id && r.year === y), at: Date.now() }));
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
    id: 'plan', title: T.title, route: 'plan', icon: 'plan', roles: ['lecturer', 'manager'], nav: true, order: 15,
    badge: u => (u.roles.includes('manager') ? thisYear().filter(r => !r.status).length : 0),
    render(el, ctx) {
      if (state !== 'ok') { el.innerHTML = ui.page({ title: T.title }) + (state === 'error' ? ui.empty(T.loadErr, T.loadErrSub) : `<p class="muted">${K.loading}</p>`); return; }
      if (App.can('plan.decide')) overview(el, ctx); else form(el, ctx);
    }
  });
  const thisYear = () => plans.filter(r => r.year === year());

  // ---- lecturers ----
  function form(el, ctx) {
    const u = ctx.user, saved = plans.filter(r => mine(r, u)), draft = draftOf(u), dirty = !!draft;
    const some = seasons.some(s => isOpen(s.id));                      // a closed semester shows what was sent and nothing else
    const chosen = (draft ? [...draft.filter(r => isOpen(r.season)), ...saved.filter(r => !isOpen(r.season))] : saved).map(r => ({ season: r.season, courseCode: r.courseCode, courseName: r.courseName, credits: r.credits }));
    const typed = ctx.state.planOther = ctx.state.planOther || {};     // season → a course typed by hand, not added yet
    const blanks = ctx.state.planRows = ctx.state.planRows || {};      // season → empty course rows opened with the button
    const inSeason = s => chosen.filter(c => c.season === s).length;
    const rowsOf = s => Math.max(blanks[s] || 0, inSeason(s) ? 0 : 1);
    const rowId = (s, i) => `pl-${s}${i ? '-' + (i + 1) : ''}`;        // pl-winter, pl-winter-2, …
    const courses = App.catalog.courses();
    el.innerHTML = `${ui.page({ title: T.title, sub: `${esc(T.year(App.term.longYear(year())))}. ${T.sub}` })}
      <div class="seasons">${seasons.map(s => {
        const list = chosen.filter(c => c.season === s.id), o = typed[s.id], id = 'pl-' + s.id, on = isOpen(s.id);
        return `<section class="panel" data-season="${s.id}"><div class="phead"><h2>${esc(T.season(s.name))}</h2><span class="muted small">${list.length ? T.total(list.length, sum(list)) : ''}</span></div>
          ${list.length ? `<ul class="picked">${list.map((c, n) => { const r = saved.find(x => same(x, c)); return `<li><div><small class="muted">${T.nth(n + 1)}</small><b>${esc(c.courseName)}</b><small class="muted">${ltr(c.courseCode)} · ${esc(C.fmtCredits(c.credits))} ${K.credits}</small></div>
            ${r ? chip(r) : `<span class="chip">${T.fresh}</span>`}${on ? `<button type="button" class="iconbtn" data-del="${esc(c.courseCode)}" aria-label="${T.remove}: ${esc(c.courseName)}" title="${T.remove}">${icon('trash')}</button>` : ''}</li>`; }).join('')}</ul>` : ''}
          ${on ? '' : `<div class="note">${icon('lock')}<p>${T.shut}</p></div></section>`}${!on ? '' : `${Array.from({ length: rowsOf(s.id) }, (_, i) => { const row = rowId(s.id, i), n = T.nth(list.length + i + 1); return `<div class="field blank"><label for="${row}">${n}</label><div class="blankrow"><div data-pick="${row}"></div>
            ${list.length + rowsOf(s.id) > 1 ? `<button type="button" class="iconbtn" data-less aria-label="${T.less}: ${n}" title="${T.less}">${icon('close')}</button>` : ''}</div><p class="ferr" id="${row}-err" hidden></p></div>`; }).join('')}
          <button type="button" class="ghost addrow" id="${id}-more"${chosen.length + rowsOf(s.id) >= MAX ? ' disabled' : ''}>${icon('plus')}${T.add}</button>
          ${o ? `<form class="fields" style="margin-top:16px" autocomplete="off" novalidate><h3>${T.other}</h3><div class="two">${ui.field(id + '-code', K.courseNo, `<input id="${id}-code" data-f="code" inputmode="numeric" maxlength="8" dir="ltr" placeholder="00340010" value="${esc(o.code)}">`)}
            ${ui.field(id + '-credits', K.credits, `<input id="${id}-credits" data-f="credits" inputmode="decimal" maxlength="5" placeholder="3.5" value="${esc(o.credits)}">`)}</div>
            ${ui.field(id + '-name', K.courseName, `<input id="${id}-name" data-f="name" maxlength="120" value="${esc(o.name)}">`)}
            <div class="tools"><button type="submit">${T.addOther}</button><button type="button" class="ghost" data-cancel>${K.cancel}</button></div></form>` : ''}</section>`}`; }).join('')}</div>
      <div class="sendbar"><p role="status">${dirty ? `<b>${T.dirty}</b>` : saved.length ? esc((some ? T.sentAt : T.sentOn)(when(saved[0].updatedAt))) : T.never}${chosen.length ? `<br><span class="muted small">${T.year2(chosen.length, sum(chosen))}</span>` : ''}</p>
        ${dirty ? `<button type="button" class="ghost" id="pl-discard">${T.discard}</button>` : ''}${some ? `<button type="button" id="pl-send"${dirty ? '' : ' disabled'}>${saved.length ? T.update : T.send}</button>` : ''}</div>`;

    const change = (list, season) => { setDraft(u, text(list) === text(saved) ? null : list); App.shell.refresh(); const i = document.getElementById(`pl-${season}-more`); if (i) i.focus(); };
    const add = (season, c, row = rowId(season, 0)) => {
      if (chosen.some(x => x.season === season && x.courseCode === c.courseCode)) return ui.fieldError(el, row, T.twice);
      if (chosen.length >= MAX) return ui.fieldError(el, row, T.max(MAX));
      typed[season] = null;
      blanks[season] = rowsOf(season) - 1;
      change([...chosen, { season, ...c }], season);
    };
    el.querySelectorAll('[data-season]').forEach(box => {
      const season = box.dataset.season, id = 'pl-' + season, f = box.querySelector('form'), v = n => f.querySelector(`[data-f="${n}"]`).value.trim();
      if (!isOpen(season)) return;
      box.querySelectorAll('[data-pick]').forEach(host => ui.picker(host, { id: host.dataset.pick, courses, other: true, onPick: c => {
        if (!c) return;
        if (c === 'other') { typed[season] = { code: '', name: '', credits: '' }; App.shell.refresh(); document.getElementById(id + '-code').focus(); return; }
        add(season, { courseCode: c.code, courseName: c.name, credits: c.credits ?? null }, host.dataset.pick);
      } }));
      box.querySelector(`#${id}-more`).onclick = () => {
        const n = rowsOf(season);
        blanks[season] = n + 1;
        App.shell.refresh();
        document.getElementById(rowId(season, n)).focus();
      };
      box.querySelectorAll('[data-less]').forEach(b => { b.onclick = () => { blanks[season] = rowsOf(season) - 1; App.shell.refresh(); document.getElementById(id + '-more').focus(); }; });
      box.querySelectorAll('[data-del]').forEach(b => { b.onclick = async () => {
        const c = chosen.find(x => x.season === season && x.courseCode === b.dataset.del), was = saved.find(r => same(r, c));
        if (was && was.status === 'approved' && !await ui.confirm({ title: T.apprQ, text: T.apprText(c.courseName), ok: T.remove, danger: true })) return;
        if (App.auth.user() === u) change(chosen.filter(x => x !== c), season);
      }; });
      if (!f) return;
      f.oninput = () => { typed[season] = { code: v('code'), name: f.querySelector('[data-f=name]').value, credits: v('credits') }; };
      f.querySelector('[data-cancel]').onclick = () => { typed[season] = null; App.shell.refresh(); document.getElementById(id + '-more').focus(); };
      f.onsubmit = e => {
        e.preventDefault();
        const code = v('code'), name = v('name'), credits = C.normCredits(v('credits')), known = /^\d{3,8}$/.test(code) && App.catalog.find(code);
        if (known) { ctx.toast(T.found(known.code)); return add(season, { courseCode: known.code, courseName: known.name, credits: known.credits ?? null }); }
        ui.fieldError(el, id + '-code', /^\d{3,8}$/.test(code) ? '' : T.badCode);
        ui.fieldError(el, id + '-name', name ? '' : T.noName);
        ui.fieldError(el, id + '-credits', credits == null ? T.noCred : '');
        const bad = f.querySelector('[aria-invalid]');
        if (bad) return bad.focus();
        add(season, { courseCode: C.normCode(code), courseName: name, credits });
      };
    });
    const undo = el.querySelector('#pl-discard');
    if (undo) undo.onclick = () => { setDraft(u, null); ctx.state.planRows = null; App.shell.refresh(); };
    if (some) el.querySelector('#pl-send').onclick = async e => {
      const btn = e.currentTarget;
      if (!chosen.length && !await ui.confirm({ title: T.emptyQ, text: T.emptyText, ok: T.emptyGo, danger: true })) return;
      el.querySelectorAll('button, input').forEach(x => { x.disabled = true; });
      btn.textContent = T.sending;
      try {
        await submit(u, chosen);
      } catch (x) {
        ctx.toast(T.failed(x.message));
        if (App.auth.user() === u) App.shell.refresh();
        return;
      }
      setDraft(u, null);
      if (App.auth.user() !== u) return;
      ctx.toast(soon(T.sent));
      App.shell.refresh();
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
  const missing = () => { const have = new Set(thisYear().map(r => r.userId)); return (lecturers || []).filter(x => !have.has(x.h)).map(x => x.n).sort((a, b) => a.localeCompare(b, 'he')); };
  // Wishes for one course in one season that were not rejected.
  const open = (list, r) => list.filter(x => x.season === r.season && x.courseCode === r.courseCode && x.status !== 'rejected').length;
  const group = (list, key) => { const m = new Map(); list.forEach(r => { const k = key(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); }); return [...m.values()]; };
  const FILTER = { all: () => true, waiting: r => !r.status, approved: r => r.status === 'approved', rejected: r => r.status === 'rejected', multi: (r, list) => r.status !== 'rejected' && open(list, r) > 1 };

  function overview(el, ctx) {
    if (!lecturers) loadLecturers();
    const st = ctx.state.pl = Object.assign({ group: 'course', status: 'all', q: '' }, ctx.state.pl);
    const list = thisYear(), late = missing(), sent = new Set(list.map(r => r.userId)).size, words = ui.plain(st.q).split(' ').filter(Boolean);
    const hit = list.filter(r => words.every(w => ui.plain(`${r.lecturer} ${r.courseName} ${r.courseCode}`).includes(w)));
    const rows = hit.filter(r => FILTER[st.status](r, list)), n = k => list.filter(r => FILTER[k](r, list)).length;
    const btn = (r, to, label) => `<button type="button" class="compact${to === 'approved' ? '' : ' ghost'}" data-to="${to}" data-id="${esc(r.id)}" aria-label="${label}: ${esc(r.lecturer)}, ${esc(r.courseName)}">${label}</button>`;
    const acts = r => `${chip(r)}<span class="tools">${r.status ? btn(r, '', T.undo) : btn(r, 'approved', T.approve) + btn(r, 'rejected', T.reject)}</span>`;
    const multi = r => (open(list, r) > 1 ? ` <span class="chip pending">${T.multi(open(list, r))}</span>` : '');
    const by = (a, b) => a.courseCode.localeCompare(b.courseCode) || a.lecturer.localeCompare(b.lecturer, 'he');
    const course = r => `<b>${esc(r.courseName)}</b><small>${ltr(r.courseCode)} · ${esc(C.fmtCredits(r.credits))} ${K.credits}</small>`;
    const byCourse = () => `<div class="seasons">${seasons.map(s => {
      const wanted = new Set(list.filter(r => r.season === s.id).map(r => r.courseCode));
      const none = App.catalog.courses().filter(c => s.semesters.includes(App.catalog.semesterOf(c.code)) && !App.catalog.technionWide(c.code) && !wanted.has(c.code));
      return `<section class="panel"><h2>${esc(T.season(s.name))}</h2>${group(rows.filter(r => r.season === s.id).sort(by), r => r.courseCode).map(g => `
        <div class="dayrow" style="grid-template-columns:minmax(0,1fr)"><div><div>${course(g[0])}${multi(g[0])}</div>${g.map(r => `<div class="wish"><span>${esc(r.lecturer)}</span>${acts(r)}</div>`).join('')}</div></div>`).join('') || `<p class="muted">${list.some(r => r.season === s.id) ? T.noMatch : T.nothing}</p>`}
        ${none.length ? `<details style="margin-top:16px" data-open="un-${s.id}"${st['un-' + s.id] ? ' open' : ''}><summary class="muted">${T.uncovered(none.length)}</summary><p class="names">${none.map(c => `<span>${esc(c.name)}</span>`).join('')}</p></details>` : ''}</section>`; }).join('')}</div>`;
    const byLecturer = () => ui.table({ caption: T.byLect, rows: group(rows.slice().sort((a, b) => a.lecturer.localeCompare(b.lecturer, 'he') || by(a, b)), r => r.userId), none: ui.empty(list.length ? T.noMatch : T.nothing), cols: [
      { t: K.lecturer, c: g => `<b>${esc(g[0].lecturer)}</b>` }, ...seasons.map(s => ({ t: s.name, c: g => `<div>${g.filter(r => r.season === s.id).map(r => `<div class="wish"><span>${course(r)}${multi(r)}</span>${acts(r)}</div>`).join('') || `<span class="muted">${K.none}</span>`}</div>` })),
      { t: T.sum, cls: 'num', c: g => sum(list.filter(r => r.userId === g[0].userId)) }, { t: T.sentCol, cls: 'num', c: g => esc(when(g[0].updatedAt)) }] });
    // Nothing in this year yet, but something in another: a way to it.
    const last = !list.length && plans.map(r => r.year).filter(App.term.normYear).sort().pop();
    el.innerHTML = `${ui.page({ title: T.title, sub: esc(T.year(App.term.longYear(year()))), actions: `<button type="button" id="pl-out" class="ghost"${reportReady() ? '' : ' disabled'}>${icon('download')}${T.excel}</button>` })}
      ${last ? `<div class="note" style="margin-bottom:16px">${icon('plan')}<div><b>${T.nothing}</b> <button type="button" class="link" data-term="${last}-${App.term.current().season}">${esc(T.toYear(App.term.hebrew(last)))}</button></div></div>` : ''}
      <div class="figures">${[['sent', lecturers ? T.of(lecturers.length - late.length, lecturers.length) : sent], ['waiting', n('waiting')], ['approved', n('approved')], ['rejected', n('rejected')], ['credits', sum(list.filter(FILTER.approved))]].map(([k, v]) => `<div><b>${v}</b><span>${T.fig[k]}</span></div>`).join('')}</div>
      <div class="bar">${ui.seg('group', [['course', T.byCourse], ['lecturer', T.byLect]], st.group, T.group)}${ui.seg('pst', Object.entries(T.filter), st.status, K.status)}
        <div class="searchbox">${icon('search')}<input id="pl-q" type="search" aria-label="${K.search}" placeholder="${T.ph}" value="${esc(st.q)}"></div></div>
      ${late.length ? `<details class="panel" style="margin-bottom:16px" data-open="late"${st.late ? ' open' : ''}><summary><b>${T.missing(late.length)}</b></summary><p class="names">${late.map(x => `<span>${esc(x)}</span>`).join('')}</p></details>` : ''}
      ${st.group === 'lecturer' ? byLecturer() : byCourse()}`;
    el.querySelectorAll('[data-open]').forEach(d => { d.ontoggle = () => { st[d.dataset.open] = d.open; }; });
    el.querySelectorAll('[data-group]').forEach(b => { b.onclick = () => { st.group = b.dataset.group; App.shell.refresh(); }; });
    el.querySelectorAll('[data-pst]').forEach(b => { b.onclick = () => { st.status = b.dataset.pst; App.shell.refresh(); }; });
    el.querySelector('#pl-q').oninput = e => { st.q = e.target.value; App.shell.refresh(); };
    el.querySelectorAll('[data-to]').forEach(b => { b.onclick = async () => {
      const { id, to } = b.dataset;
      el.querySelectorAll('[data-to]').forEach(x => { x.disabled = true; });
      try { await decide(id, to); ctx.toast(soon(T.done[to])); } catch (x) { ctx.toast(K.notSaved(x.message)); }
      App.shell.update(); redraw();
    }; });
    el.querySelector('#pl-out').onclick = downloadReport;
  }

  // ---- for the overview and the reports page ----
  const reportReady = () => state === 'ok' && !!(thisYear().length || App.exams.count() || App.store.yearEvents().length);
  const downloadReport = () => ui.download(T.file(year()), report(thisYear(), missing()), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  App.plan = {
    reportReady, downloadReport,
    // null until the plan was loaded
    summary() {
      if (state !== 'ok') return null;
      if (!lecturers) loadLecturers();
      const list = thisYear(), late = missing(), people = group(list, r => r.userId);
      return { waiting: list.filter(r => !r.status).length, multi: group(list.filter(r => FILTER.multi(r, list)), r => r.season + r.courseCode).length,
        lecturers: lecturers ? lecturers.length : people.length, submitted: lecturers ? lecturers.length - late.length : people.length, missing: late, sent: people.map(g => ({ name: g[0].lecturer, at: g[0].updatedAt })) };
    },
    mine: u => (state === 'ok' ? { draft: !!draftOf(u), rows: plans.filter(r => mine(r, u)) } : null)
  };

  // The weekly schedule for the report: one row per session, its back-to-back hours joined as on the schedule page.
  function sessions() {
    const W = App.week, slot = e => (W.slotOf(e.start) || { i: -9 }).i;
    const room = id => (App.config.resources.find(r => r.id === id) || { name: id }).name;
    const semOrder = e => [...W.allSemesters(), W.NONE].indexOf(W.semOf(e));
    const semester = e => `${W.semesters().includes(W.semOf(e)) ? App.t.schedule.semN(W.semOf(e)) : W.semName(W.semOf(e))} (${App.term.seasonName(e.season)})`;
    const seasonOrder = e => seasons.findIndex(s => s.id === e.season);
    const key = (e, c) => [e.season, W.semOf(e), e.day, c.code, c.type, c.lecturer, e.resourceId, e.group || e.id].join('|');
    const open = new Map(), out = [];
    App.store.yearEvents().sort((a, b) => seasonOrder(a) - seasonOrder(b) || semOrder(a) - semOrder(b) || a.day - b.day || a.start.localeCompare(b.start)).forEach(e => {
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
  App.bus.on('auth', u => { if (!u) sessionStorage.removeItem(DRAFT); });
  const start = App.sync.start;
  App.sync.start = async () => {
    await start();                                 // decides local or online
    await load();
    setInterval(() => { if (App.auth.user()) { load(); if (App.auth.has('manager')) loadLecturers(); } }, local.on ? 5000 : 60000);
  };
})();
