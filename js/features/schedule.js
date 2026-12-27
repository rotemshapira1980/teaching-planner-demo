// Page: the fixed weekly schedule. A season (winter / spring), a semester or all of them, and
// filters. Shown as a table of days and hours, or as a list; phones get one day as a list.
// Managers add, edit, move and delete; others with permission ask for a free hour. A booking
// opens its details first. The logic is in App.scheduling, the changes go through App.actions.
(() => {
  const { esc, uid } = App.util;
  const ui = App.ui, { icon, ltr } = ui;
  const T = App.t.schedule, K = App.t.common;
  const W = App.week, C = App.courses, S = App.scheduling;
  const cfg = App.config;
  const phone = window.matchMedia('(max-width: 639px)');
  const TYPE = { 'הרצאה': 'lecture', 'תרגול': 'tutorial', 'מעבדה': 'lab', 'פרויקט': 'project' };
  const typeKey = t => TYPE[t] || 'other';
  const redraw = () => App.shell.refresh();
  const when = (day, slots) => `${W.dayName(day)} ${slots[0].start}–${slots[slots.length - 1].end}`;

  // ---- where the page opens ----
  // The season now being taught (October to February: winter), if it has bookings.
  const seasonNow = () => (((new Date().getMonth() + 4) % 12) < 6 ? 'winter' : 'spring');
  function setUp(st, user) {
    if (st.season) return;
    const evs = App.store.events(), has = id => evs.some(e => W.semesters().includes(W.semOf(e)) && S.seasonOf(e) === id);
    const now = seasonNow(), other = cfg.seasons.find(s => s.id !== now).id;
    const season = !has(now) && has(other) ? other : now;
    if (!evs.length) return void Object.assign(st, { semester: 'all', view: st.view || 'grid', seasonGuess: season });
    st.season = season;
    st.view = st.view || 'grid';
    const own = user.lecturer && !user.roles.includes('manager');
    if (own && evs.some(e => S.names(e.lecturer).includes(user.lecturer))) { st.f.lecturer = user.lecturer; st.semester = 'all'; return; }
    if (user.roles.includes('ta')) { st.f.type = 'tutlab'; st.semester = 'all'; return; }
    if (st.semester === undefined || st.semester === 'all') st.semester = cfg.seasons.find(s => s.id === season).semesters.find(n => evs.some(e => W.semOf(e) === n)) || 'all';
  }

  // ---- one booking or request, as text ----
  function flags(r, issues) {
    const found = r.items.map(i => issues.get(i.id)).filter(Boolean);
    const first = k => found.map(x => x[k]).find(Boolean);
    return { banned: first('banned'), clash: first('clash'), lecturer: first('lecturer'), missing: first('missing') };
  }
  function block(r, issues, { style = '', edit, showSem }) {
    const x = r.items[0], c = x.c, f = flags(r, issues), hard = f.banned || f.clash;
    const tag = x.kind === 'pending' ? [icon('clock'), T.pending] : hard ? [icon('warn'), T.conflict] : f.lecturer ? [icon('warn'), T.double] : f.missing ? [icon('warn'), T.gap] : null;
    const lines = [`${esc(c.type || "?")} · ${ltr(c.code)}`, esc(c.lecturer), x.resourceId === App.resources.noRoomId() ? '' : esc(S.roomName(x.resourceId)), showSem ? esc(W.semName(W.semOf(x))) : ''].filter(Boolean);
    return `<button type="button" class="blk ${x.kind}${edit && x.kind === 'booked' ? ' drag' : ''}${hard && x.kind === 'booked' ? ' conflict' : (f.lecturer || f.missing) ? ' soft' : ''}${r.len > 1 ? ' long' : ''}" data-type="${typeKey(c.type)}"${App.catalog.technionWide(c.code) ? ' data-wide="1"' : ''}
      data-ids="${esc(r.items.map(i => i.id).join(' '))}" data-day="${r.day}" data-slot="${r.start}" style="${style}">
      ${tag ? `<span class="tag">${tag[0]}${tag[1]}</span>` : ''}<b>${esc(c.name || T.noName)}</b>${lines.map(l => `<span>${l}</span>`).join('')}<span class="when">${ltr(S.runTime(r))}</span><span class="sr">${esc(W.dayName(r.day))}</span></button>`;
  }

  // ---- details of a booking or a waiting request ----
  function details(run, issues, ctx) {
    const x = run.items[0], c = x.c, f = flags(run, issues), edit = App.can('schedule.edit') && x.kind === 'booked';
    const why = [f.banned && [T.whyBanned(f.banned.label), 'bad'], f.clash && [T.whyClash, 'bad'], f.lecturer && [T.whyLect, 'warn'], f.missing && [T.missing([...new Set(run.items.flatMap(i => i.c.missing))].join(', ')), 'warn'],
      W.semOf(x) === W.ELECTIVE && !C.offered(x.courseCode) && [T.noSeason, '']].filter(Boolean);
    const d = ui.dialog({ title: c.name || T.noName, sub: x.kind === 'pending' ? T.reqDetails : T.details, side: true,
      body: `${x.kind === 'pending' ? `<div>${ui.chip('pending')}</div>` : ''}${why.map(([t, k]) => `<div class="note ${k}">${icon('warn')}<p>${esc(t)}</p></div>`).join('')}
        <dl class="facts"><dt>${K.courseNo}</dt><dd>${ltr(c.code || K.none)}</dd><dt>${K.time}</dt><dd>${esc(W.dayName(run.day))} ${ltr(S.runTime(run))}</dd><dt>${K.type}</dt><dd>${esc(c.type || K.none)}</dd>
        <dt>${K.lecturer}</dt><dd>${esc(c.lecturer || K.none)}</dd><dt>${K.room}</dt><dd>${esc(S.roomName(x.resourceId))}</dd><dt>${K.semester}</dt><dd>${esc(W.semName(W.semOf(x)))}</dd><dt>${K.credits}</dt><dd>${esc(C.fmtCredits(c.credits))}</dd>
        ${x.purpose ? `<dt>${K.notes}</dt><dd>${esc(x.purpose)}</dd>` : ''}</dl>
        ${c.code ? `<div><button type="button" class="ghost" data-course>${icon('book')}${T.toCourse}</button></div>` : ''}`,
      foot: edit ? `<button type="button" class="ghost danger start" data-del>${icon('trash')}${K.delete}</button><button type="button" data-edit>${icon('edit')}${K.edit}</button>`
        : x.kind === 'pending' && App.can('request.decide') ? `<button type="button" data-req>${T.toReq}</button>` : '' });
    const on = (s, fn) => { const b = d.$(s); if (b) b.onclick = () => { d.close(); fn(); }; };
    on('[data-course]', () => { ctx.state.co = { q: c.code }; ctx.go('courses'); });
    on('[data-req]', () => { ctx.state.rq = { tab: 'pending', q: c.name }; ctx.go('requests'); });
    on('[data-edit]', () => editor(run.items, null, ctx));
    on('[data-del]', async () => {
      const w = `${W.dayName(run.day)} ${S.runTime(run)}`;
      if (!await ui.confirm({ title: T.confirmDel, text: T.confirmDelText(c.name || T.noName, w), ok: K.delete, danger: true })) return;
      App.actions.changeBookings({}, run.items.map(i => i.id), []);
      ctx.toast(T.deleted(c.name || T.noName), { label: K.undo, run: App.actions.undo });
    });
  }

  // ---- add or edit ----
  // run: the session's bookings in slot order, or null for a new one at `where`
  // ({ day, start, …course details of a row from an imported file }).
  function editor(run, where, ctx) {
    const ev = run ? run[0] : null, pre = ev || where, st = ctx.state;
    const slots = W.slots(), days = W.days();
    const courses = App.catalog.courses();
    if (pre.courseCode && !courses.some(c => c.code === pre.courseCode)) courses.push({ code: pre.courseCode, name: pre.courseName || T.noName, credits: pre.credits ?? null });
    const room = ev ? ev.resourceId : (pre.room && (cfg.resources.find(r => r.name === pre.room || r.id === pre.room) || {}).id) || App.resources.noRoomId();
    const opts = (list, value) => list.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(value) ? ' selected' : ''}>${esc(t)}</option>`).join('');
    const sem = ev ? W.semOf(ev) : pre.semester !== undefined && pre.semester !== '' ? W.norm(pre.semester) : typeof st.semester === 'number' ? st.semester : cfg.seasons.find(s => s.id === (st.season || seasonNow())).semesters[0];
    const day = days.includes(pre.day) ? pre.day : days[0], at = (W.slotOf(pre.start) || slots[0]).i;
    const people = [...new Set(App.store.events().map(e => e.lecturer).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'he'));
    let code = pre.courseCode || '', agreed = '';
    const d = ui.dialog({ title: ev ? T.editTitle : T.newTitle, sub: pre.unplacedId ? T.fromFile : T.every, wide: true,
      body: `<form id="ed" class="fields" autocomplete="off" novalidate>
        <div class="field"><label for="ed-course">${K.course}</label><div id="ed-pick"></div><p class="ferr" id="ed-course-err" hidden></p></div>
        <div class="two">${ui.field('ed-type', K.type, `<select id="ed-type">${opts(cfg.sessionTypes.map(t => [t, t]), pre.type)}</select>`)}
          ${ui.field('ed-lecturer', K.lecturer, `<input id="ed-lecturer" list="ed-people" value="${esc(pre.lecturer || '')}"><datalist id="ed-people">${people.map(n => `<option value="${esc(n)}">`).join('')}</datalist>`)}</div>
        <div class="two">${ui.field('ed-day', K.day, `<select id="ed-day">${opts(days.map(x => [x, W.dayName(x)]), day)}</select>`)}
          ${ui.field('ed-slot', T.from, `<select id="ed-slot">${opts(slots.map(s => [s.i, s.start]), at)}</select>`)}
          ${ui.field('ed-len', T.len, `<select id="ed-len">${opts([1, 2, 3, 4, 5, 6].map(n => [n, n]), run ? run.length : 1)}</select>`)}</div>
        <div class="two">${ui.field('ed-sem', K.semester, `<select id="ed-sem">${opts([...W.allSemesters(), W.NONE].map(n => [n, W.semName(n)]), sem)}</select>`)}
          ${ui.field('ed-res', K.room, `<select id="ed-res">${opts(cfg.resources.map(r => [r.id, r.name]), room)}</select>`)}
          <div id="ed-offer-row">${ui.field('ed-offer', T.offer, `<select id="ed-offer">${opts([['', T.offerNone], ...cfg.seasons.map(s => [s.id, s.name])], C.offered(code))}</select>`)}</div></div>
        <div id="ed-msg" role="alert"></div></form>`,
      foot: `<button type="button" class="ghost" data-close>${K.cancel}</button><button type="submit" form="ed" id="ed-save">${K.save}</button>` });
    const $ = d.$, val = id => $('#' + id).value;
    const message = (text, kind = 'bad') => { $('#ed-msg').innerHTML = text ? `<div class="note ${kind}">${icon('warn')}<p>${esc(text)}</p></div>` : ''; if (text) $('#ed-msg').scrollIntoView({ block: 'nearest' }); };
    const offerRow = () => { $('#ed-offer-row').hidden = +val('ed-sem') !== W.ELECTIVE; };
    const pick = ui.picker($('#ed-pick'), { id: 'ed-course', courses, value: code, onPick: c => {
      code = c.code; ui.fieldError(d.el, 'ed-course', '');
      $('#ed-offer').value = C.offered(code);
      if (!ev) $('#ed-sem').value = App.catalog.semesterOf(code);
      offerRow(); changed();
    } });
    // A change after a warning needs a new look.
    const changed = () => { agreed = ''; message(''); $('#ed-save').textContent = K.save; };
    $('#ed').addEventListener('input', changed);
    $('#ed-sem').addEventListener('change', offerRow);
    offerRow();
    (ev ? $('#ed-type') : pick).focus();

    $('#ed').onsubmit = e => {
      e.preventDefault();
      const c = courses.find(x => x.code === code), type = val('ed-type'), lecturer = val('ed-lecturer').trim();
      ui.fieldError(d.el, 'ed-course', c ? '' : T.pickCourse);
      ui.fieldError(d.el, 'ed-lecturer', !lecturer && C.needsLecturer(type) ? T.pickLect : '');
      const bad = d.$('[aria-invalid]');
      if (bad) return bad.focus();
      const b = { day: +val('ed-day'), first: +val('ed-slot'), len: +val('ed-len'), semester: +val('ed-sem'), courseCode: c.code, resourceId: val('ed-res'), type, lecturer };
      const old = run || [], { error, warning } = S.check(b, old.map(x => x.id));
      if (error) return message(error);
      if (warning && agreed !== warning) { message(T.lectBusy(warning), 'warn'); agreed = warning; $('#ed-save').textContent = T.anyway; return; }
      if (b.semester === W.ELECTIVE && val('ed-offer') !== C.offered(c.code)) App.actions.saveCourse({ code: c.code, name: c.name, credits: c.credits, offered: val('ed-offer') });
      // One booking per slot: the session's bookings stay in order; hours are added or dropped at the end.
      const span = S.span(b.first, b.len), patches = {}, add = [];
      let group = ev && (ev.group || ev.id);
      span.forEach((sl, i) => {
        const one = { courseCode: c.code, courseName: c.name, credits: c.credits ?? null, type, lecturer, day: b.day, start: sl.start, end: sl.end, semester: b.semester, resourceId: b.resourceId };
        if (old[i]) patches[old[i].id] = { ...one, group };
        else { const id = uid('ev'); group = group || id; add.push({ id, ...one, group }); }
      });
      App.actions.changeBookings(patches, old.slice(b.len).map(x => x.id), add);
      if (pre.unplacedId) ctx.store.dropUnplaced(pre.unplacedId);
      d.close();
      ctx.toast((ev ? T.saved : T.added)(when(b.day, span)), { label: K.undo, run: App.actions.undo });
    };
  }

  // ---- bookings from a CSV file: what is in it first, then replace ----
  async function importFile(file, ctx) {
    const p = App.csv.parse(await file.text());
    if (!p.events.length) return ctx.toast(p.errors[0] || T.imNone);
    const fresh = p.courses.filter(c => !C.find(c.code)).length;
    const list = (title, items) => (items.length ? `<div class="note warn">${icon('warn')}<div><b>${esc(title)}</b><ul class="preview">${items.slice(0, 50).map(x => `<li>${esc(x)}</li>`).join('')}</ul></div></div>` : '');
    const ok = await ui.confirm({ title: T.imTitle, ok: T.imGo, danger: ctx.store.events().length > 0,
      html: `<p>${esc(T.imCount(p.events.length, ctx.store.events().length))}</p>${fresh ? `<p>${esc(T.imCourses(fresh))}</p>` : ''}${p.added.length ? `<p>${esc(T.imRooms(p.added.join(', ')))}</p>` : ''}${list(T.imSkipped(p.errors.length), p.errors)}${list(T.imWarn(p.warnings.length), p.warnings)}` });
    if (!ok) return;
    if (p.courses.length) ctx.store.upsertCourses(p.courses, { onlyNew: true });
    ctx.store.setUnplaced(p.skipped);
    ctx.store.importEvents(p.events);
    Object.assign(ctx.state, { season: null, semester: undefined, f: {} });      // open where the new bookings are
    redraw();
    ctx.toast(T.imDone(p.events.length), { label: K.undo, run: App.actions.undo });
  }

  // ---- moving a booking with the mouse ----
  function dragging(box, runs, ctx) {
    const st = ctx.state;
    box.querySelectorAll('.blk.drag').forEach(b => b.addEventListener('pointerdown', e => {
      if (e.button || e.pointerType === 'touch') return;             // touch: move it from the edit form
      const run = runs.get(b.dataset.ids), ev = run.items[0];
      const cellAt = m => document.elementsFromPoint(m.clientX, m.clientY).find(n => n.classList && n.classList.contains('cell'));
      // Which of its hours was grabbed, so that hour lands under the pointer.
      const home = cellAt(e), grab = home ? +home.dataset.slot - run.start : 0;
      const target = c => ({ day: +c.dataset.day, first: +c.dataset.slot - grab, len: run.len, semester: W.semOf(ev), courseCode: ev.courseCode, resourceId: ev.resourceId, type: ev.type, lecturer: ev.lecturer });
      const ids = run.items.map(x => x.id), x0 = e.clientX, y0 = e.clientY;
      let moved = false, over = null;
      b.setPointerCapture(e.pointerId);
      const move = m => {
        if (!moved && Math.abs(m.clientX - x0) < 5 && Math.abs(m.clientY - y0) < 5) return;
        if (!moved) { moved = true; st.dragging = true; b.classList.add('lifting'); }
        b.style.transform = `translate(${m.clientX - x0}px,${m.clientY - y0}px)`;
        const c = cellAt(m);
        if (c === over) return;
        if (over) over.classList.remove('over', 'bad');
        over = c;
        if (c && c !== home) c.classList.add(S.check(target(c), ids).error ? 'bad' : 'over');
      };
      const up = async m => {
        b.removeEventListener('pointermove', move); b.removeEventListener('pointerup', up); b.removeEventListener('pointercancel', up);
        st.dragging = false;
        if (!moved) return;                        // a plain click opens the details
        st.justDragged = true; setTimeout(() => { st.justDragged = false; }, 0);
        const c = m.type === 'pointerup' ? over : null;
        redraw();
        if (!c || c === home) return;
        const t = target(c), { error, warning } = S.check(t, ids);
        if (error) return ctx.toast(T.notMoved(error));
        if (warning && !await ui.confirm({ title: T.anyway + '?', text: T.lectBusy(warning), ok: T.anyway })) return;
        const span = S.span(t.first, t.len);
        App.actions.changeBookings(Object.fromEntries(ids.map((id, i) => [id, { day: t.day, start: span[i].start, end: span[i].end }])), [], []);
        ctx.toast(T.moved(ev.c.name || T.noName, when(t.day, span)), { label: K.undo, run: App.actions.undo });
      };
      b.addEventListener('pointermove', move); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
    }));
  }

  // ---- the table ----
  function grid(runs, issues, { edit, ask, showSem }) {
    const days = W.days(), slots = W.slots(), today = new Date().getDay(), lanes = S.lanes(runs);
    const col = {};
    let n = 2;
    days.forEach(d => { col[d] = n; n += lanes[d]; });
    const cell = (d, s) => {
      const no = W.blockedAt(d, s.start), act = (edit || ask) && !(no && !no.types);
      const name = no ? `${W.dayName(d)} ${s.start}, ${no.label}` : edit ? T.addAt(W.dayName(d), s.start) : ask ? T.askAt(W.dayName(d), s.start) : '';
      const attrs = `class="cell${no ? ' nogo' : ''}" data-day="${d}" data-slot="${s.i}" style="grid-row:${s.i + 2};grid-column:${col[d]}/span ${lanes[d]}"`;
      const inside = no ? `<span class="nogo-l">${esc(no.label)}</span>` : act ? icon('plus') : '';
      return act ? `<button type="button" ${attrs} aria-label="${esc(name)}" tabindex="${d === days[0] && !s.i ? 0 : -1}">${inside}</button>` : `<div ${attrs}>${inside}</div>`;
    };
    return `<div class="wkbox" data-keep="week" role="group" aria-label="${T.title}"><div class="wk" style="grid-template-columns:var(--tlw) ${days.map(d => `repeat(${lanes[d]},minmax(var(--lanew),1fr))`).join(' ')};grid-template-rows:40px">
      <div class="corner" style="grid-row:1;grid-column:1"></div>${days.map(d => `<div class="dh${d === today ? ' today' : ''}" style="grid-row:1;grid-column:${col[d]}/span ${lanes[d]}">${esc(W.dayName(d))}</div>`).join('')}
      ${slots.map(s => `<div class="tl" style="grid-row:${s.i + 2};grid-column:1"><b>${ltr(s.start)}</b>${ltr(s.end)}</div>${days.map(d => cell(d, s)).join('')}`).join('')}
      ${[...runs].sort((a, b) => a.day - b.day || a.start - b.start).map(r => block(r, issues, { edit, showSem, style: `grid-row:${r.start + 2}/span ${r.len};grid-column:${col[r.day] + r.lane}` })).join('')}</div></div>`;
  }
  // Arrow keys move between the free hours. Right to left: the left arrow goes to the next day.
  function arrows(box) {
    box.addEventListener('keydown', e => {
      const c = e.target.closest('button.cell'), step = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [1, 0], ArrowRight: [-1, 0] }[e.key];
      if (!c || !step) return;
      e.preventDefault();
      let d = +c.dataset.day, s = +c.dataset.slot, to = null;
      do { d += step[0]; s += step[1]; to = box.querySelector(`.cell[data-day="${d}"][data-slot="${s}"]`); } while (to && to.tagName !== 'BUTTON');
      if (to) { c.tabIndex = -1; to.tabIndex = 0; to.focus(); }
    });
  }

  // ---- the list ----
  function agenda(runs, issues, days, showSem) {
    return `<div class="agenda">${days.map(d => {
      const list = runs.filter(r => r.day === d).sort((a, b) => a.start - b.start || b.len - a.len);
      return `<section><h2>${esc(W.dayName(d))}</h2>${list.length ? `<ul>${list.map(r => `<li>${block(r, issues, { showSem })}</li>`).join('')}</ul>` : `<p class="muted">${T.emptyDay}</p>`}</section>`;
    }).join('')}</div>`;
  }

  App.features.register({
    id: 'schedule', title: T.title, route: 'schedule', icon: 'calendar', roles: ['requester', 'manager', 'student'], nav: true, order: 10, live: true,
    render(el, ctx) {
      const st = ctx.state, f = st.f, user = ctx.user;
      setUp(st, user);
      const edit = App.can('schedule.edit'), ask = !edit && App.can('request.create');
      const season = cfg.seasons.find(s => s.id === (st.season || st.seasonGuess)) || cfg.seasons[0];
      const all = S.items(), issues = S.issues(all);
      const noneCount = all.filter(x => W.semOf(x) === W.NONE).length;
      if (st.semester === W.NONE && !noneCount) st.semester = 'all';

      // What is shown: the season, then the semester, then the filters.
      const here = all.filter(x => (st.semester === W.NONE ? W.semOf(x) === W.NONE : S.inSeason(x, season.id)));
      const inType = x => !f.type || (f.type === 'tutlab' ? ['תרגול', 'מעבדה'].includes(x.c.type) : x.c.type === f.type);
      const KINDS = ['banned', 'clash', 'lecturer', 'missing'];
      const problem = Object.fromEntries(KINDS.map(k => [k, here.filter(x => issues.get(x.id) && issues.get(x.id)[k]).length]));
      if (f.issue && !problem[f.issue]) f.issue = '';
      const shown = here.filter(x => (st.semester === 'all' || st.semester === W.NONE || f.issue || W.semOf(x) === st.semester)
        && (!f.lecturer || S.names(x.lecturer).includes(f.lecturer)) && (!f.course || x.courseCode === f.course) && (!f.room || x.resourceId === f.room) && inType(x) && (!f.issue || issues.get(x.id)?.[f.issue]));
      const runs = S.runs(shown), byIds = new Map(runs.map(r => [r.items.map(i => i.id).join(' '), r]));
      const hidden = shown.length - runs.reduce((n, r) => n + r.len, 0);
      const showSem = st.semester === 'all' || !!f.issue;
      const people = [...new Set(all.flatMap(x => S.names(x.lecturer)))].sort((a, b) => a.localeCompare(b, 'he'));
      const rooms = cfg.resources.filter(r => all.some(x => x.resourceId === r.id));
      const small = phone.matches, days = W.days(), today = new Date().getDay();
      if (!days.includes(st.day)) st.day = days.includes(today) ? today : days[0];
      const credit = f.lecturer && S.credits().find(x => x.name === f.lecturer);
      const opt = (list, v) => list.map(([a, t]) => `<option value="${esc(a)}"${a === (v || '') ? ' selected' : ''}>${esc(t)}</option>`).join('');
      const on = ['lecturer', 'course', 'type', 'room', 'issue'].filter(k => f[k]).length;
      const mine = user.lecturer && people.includes(user.lecturer);

      const more = [
        ...(edit ? [`<label class="btn" for="csv-in">${icon('upload')}${T.import}</label>`] : []),
        ...(App.can('schedule.export') ? [`<button type="button" id="csv-out">${icon('download')}${T.export}</button>`] : []),
        ...(edit ? [`<button type="button" id="undo"${ctx.store.canUndo() ? '' : ' disabled'}>${icon('undo')}${K.undo}</button>`] : []),
        `<button type="button" id="print">${icon('print')}${T.print}</button>`];
      el.innerHTML = `
        ${ui.page({ title: T.title, sub: T.sub, actions: `${edit ? `<button type="button" id="new">${icon('plus')}${T.add}</button>` : ask ? `<button type="button" id="new">${icon('plus')}${T.request}</button>` : ''}${ui.menu(K.more, more)}${edit ? '<input id="csv-in" type="file" accept=".csv,text/csv" class="sr" tabindex="-1">' : ''}` })}
        <div class="bar sems">
          ${ui.seg('season', cfg.seasons.map(s => [s.id, T.seasonName(s.name)]), season.id, T.season)}
          ${ui.seg('sem', [['all', T.allSem], ...season.semesters.map(n => [n, T.semN(n)]), [W.ELECTIVE, W.electiveName], ...(noneCount ? [[W.NONE, W.noneName, noneCount]] : [])], st.semester, T.sem)}
          ${App.features.find('exams') ? `<button type="button" class="ghost compact" id="to-exams">${icon('exam')}${T.exams}</button>` : ''}
          ${mine ? `<span class="end">${ui.seg('mine', [['1', T.mine], ['', T.whole]], f.lecturer === user.lecturer ? '1' : '', T.view)}</span>` : ''}
        </div>
        <div class="bar"><details class="fbox" id="fbox"${small && !st.fOpen ? '' : ' open'}><summary class="btn ghost">${icon('settings')}${T.filters}${on ? ` <span class="n">${on}</span>` : ''}</summary><div class="filters" role="group" aria-label="${T.filters}">
            <select id="f-lecturer" aria-label="${K.lecturer}" class="${f.lecturer ? 'on' : ''}">${opt([['', T.allLect], ...people.map(p => [p, p])], f.lecturer)}</select>
            <div id="f-course-box"></div>
            <select id="f-type" aria-label="${K.type}" class="${f.type ? 'on' : ''}">${opt([['', T.allTypes], ...cfg.sessionTypes.map(t => [t, t]), ['tutlab', T.tutLab]], f.type)}</select>
            ${rooms.length > 1 ? `<select id="f-room" aria-label="${K.room}" class="${f.room ? 'on' : ''}">${opt([['', T.allRooms], ...rooms.map(r => [r.id, r.name])], f.room)}</select>` : ''}
            ${f.lecturer || f.course || f.type || f.room || f.issue ? `<button type="button" class="link" id="f-clear">${K.clear}</button>` : ''}</div></details>
          <div class="viewseg">${ui.seg('view', [['grid', T.grid], ['list', T.list]], st.view, T.view)}</div></div>
        ${edit && KINDS.some(k => problem[k]) ? `<div class="bar">${KINDS.filter(k => problem[k]).map(k => `<button type="button" class="issue${k === 'banned' || k === 'clash' ? '' : ' soft'}" data-issue="${k}" aria-pressed="${f.issue === k}">${esc(T.issue[k](problem[k]))}</button>`).join('')}${f.issue ? `<span class="muted small">${T.only}</span>` : ''}</div>` : ''}
        ${edit && ctx.store.unplaced().length ? `<details class="panel unplaced" id="unplaced"${st.unOpen === false ? '' : ' open'}><summary><b>${esc(T.unTitle(ctx.store.unplaced().length))}</b></summary><p class="muted">${T.unSub}</p><ul>${ctx.store.unplaced().map(u => `
          <li><span><b>${esc(u.courseName || T.noName)}</b> ${ltr(u.courseCode)}${u.type ? ' · ' + esc(u.type) : ''}${u.lecturer ? ' · ' + esc(u.lecturer) : ''}<br><small class="muted">${esc(App.t.csv.row(u.line, u.why))}</small></span>
          <span class="tools"><button type="button" class="compact" data-place="${esc(u.id)}">${T.place}</button><button type="button" class="ghost compact" data-skip="${esc(u.id)}">${T.skip}</button></span></li>`).join('')}</ul></details>` : ''}
        <div class="bar"><p class="legend"><span class="sr">${T.legend}:</span>${cfg.sessionTypes.map(t => `<span data-type="${typeKey(t)}"><i></i>${esc(t)}</span>`).join('')}<span data-type="other" data-wide="1"><i></i>${T.wide}</span></p>
          <p class="end muted small" role="status">${T.count(runs.length)}${credit ? ` · ${T.credits(Math.round(credit.total * 10) / 10)}` : ''}${hidden ? ` · ${T.hidden(hidden)}` : ''}</p></div>
        ${small ? `<div class="seg days" role="group" aria-label="${K.day}">${days.map(d => { const n = runs.filter(r => r.day === d).length; return `<button type="button" data-showday="${d}" aria-pressed="${d === st.day}">${esc(W.dayName(d))}${n ? ` <span class="n">${n}</span>` : ''}</button>`; }).join('')}</div>${agenda(runs, issues, [st.day], showSem)}`
          : !runs.length && !edit && !ask ? ui.empty(T.empty, T.emptyHint)
          : st.view === 'list' ? agenda(runs, issues, days, showSem) : `${grid(runs, issues, { edit, ask, showSem })}${edit || ask ? `<p class="muted small">${T.keys}</p>` : ''}`}`;

      const $ = s => el.querySelector(s), each = (s, fn) => el.querySelectorAll(s).forEach(fn);
      each('[data-season]', b => { b.onclick = () => {
        const was = season.semesters.indexOf(st.semester);
        st.season = b.dataset.season;
        if (was >= 0) st.semester = cfg.seasons.find(s => s.id === st.season).semesters[was];      // semester 3 ↔ 4
        if (st.semester === W.NONE) st.semester = 'all';
        redraw();
      }; });
      each('[data-sem]', b => { b.onclick = () => { st.season = season.id; st.semester = b.dataset.sem === 'all' ? 'all' : +b.dataset.sem; f.issue = ''; redraw(); }; });
      each('[data-mine]', b => { b.onclick = () => { f.lecturer = b.dataset.mine ? user.lecturer : ''; if (f.lecturer) st.semester = 'all'; redraw(); }; });
      each('[data-view]', b => { b.onclick = () => { st.view = b.dataset.view; redraw(); }; });
      each('[data-showday]', b => { b.onclick = () => { st.day = +b.dataset.showday; redraw(); }; });
      each('[data-issue]', b => { b.onclick = () => { f.issue = f.issue === b.dataset.issue ? '' : b.dataset.issue; redraw(); }; });
      // One person teaches in several semesters: choosing a name shows all of them.
      ['lecturer', 'type', 'room'].forEach(k => { const s = $('#f-' + k); if (s) s.onchange = () => { f[k] = s.value; if (k === 'lecturer' && s.value) st.semester = 'all'; redraw(); }; });
      const used = new Set(all.map(x => x.courseCode));
      ui.picker($('#f-course-box'), { id: 'f-course', courses: App.catalog.courses().filter(c => used.has(c.code)), value: f.course, clearable: true, label: T.allCourses, onPick: c => { f.course = c ? c.code : ''; if (c) st.semester = 'all'; redraw(); } });
      if (!f.course) $('#f-course').placeholder = T.allCourses;
      if ($('#f-clear')) $('#f-clear').onclick = () => { st.f = {}; redraw(); };
      $('#fbox').ontoggle = e => { if (small) st.fOpen = e.target.open; };
      if ($('#to-exams')) $('#to-exams').onclick = () => { st.ex = { season: season.id }; ctx.go('exams'); };
      if ($('#unplaced')) $('#unplaced').ontoggle = e => { st.unOpen = e.target.open; };
      each('[data-place]', b => { b.onclick = () => { const u = ctx.store.unplaced().find(x => x.id === b.dataset.place); if (u) editor(null, { ...u, unplacedId: u.id, semester: u.semester || App.catalog.semesterOf(u.courseCode) }, ctx); }; });
      each('[data-skip]', b => { b.onclick = () => ctx.store.dropUnplaced(b.dataset.skip); });

      const start = where => {
        if (edit) return editor(null, where, ctx);
        st.prefill = { ...where, ...(typeof st.semester === 'number' ? { semester: st.semester } : {}) };
        ctx.go('request');
      };
      if ($('#new')) $('#new').onclick = () => (edit ? start({ day: st.day }) : ctx.go('request'));
      if ($('#undo')) $('#undo').onclick = App.actions.undo;
      if ($('#csv-out')) $('#csv-out').onclick = () => ui.downloadCsv('events.csv', App.csv.stringify(ctx.store.events()));
      if ($('#csv-in')) $('#csv-in').onchange = e => { const file = e.target.files[0]; e.target.value = ''; if (file) importFile(file, ctx); };
      $('#print').onclick = () => window.print();
      each('.blk', b => { b.onclick = () => { if (!st.justDragged) details(byIds.get(b.dataset.ids), issues, ctx); }; });
      each('button.cell', b => { b.onclick = () => { const s = W.slots()[+b.dataset.slot]; start({ day: +b.dataset.day, start: s.start, end: s.end }); }; });
      const box = $('.wkbox');
      if (box) { arrows(box); if (edit) dragging(box, byIds, ctx); }
    }
  });
  phone.addEventListener('change', () => { const c = App.shell.current(); if (c && c.id === 'schedule') redraw(); });
})();
