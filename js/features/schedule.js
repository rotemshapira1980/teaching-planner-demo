// Feature: the fixed weekly schedule (weekdays × time slots), all rooms together.
// Choosing a lecturer shows all their bookings, every semester, in one week;
// "חזרה לתצוגה כללית" goes back. A table sums each lecturer's credits.
// The week repeats, so there are no dates. Managers (config.dragRoles) click a
// free slot to add a booking, click a booking to edit or delete it, and drag it
// to another slot. Everyone else clicks a free slot to request it.
// Changes go to the CSV file via App.sync.
App.features.register({
  id: 'schedule', title: 'Weekly schedule', route: 'schedule', roles: ['requester', 'manager'], nav: true, order: 10, live: true,
  render(el, ctx) {
    const { esc, uid } = ctx.util;
    const W = App.week, cfg = ctx.config, st = ctx.state;
    if (st.semester !== W.NONE) st.semester = W.norm(st.semester || W.semesters()[0]);
    const none = st.semester === W.NONE;               // the "ללא שיוך סמסטר" tab
    const elective = st.semester === W.ELECTIVE;       // the "קורסי בחירה" tab, under the chosen season
    if (!elective && !none) st.season = W.seasonOf(st.semester).id;
    const season = none ? null : cfg.seasons.find(s => s.id === st.season) || cfg.seasons[0];
    const C = App.courses;
    const noneCount = ctx.store.events().filter(e => W.semOf(e) === W.NONE).length;
    const canEdit = cfg.dragRoles.some(r => ctx.user.roles.includes(r));
    const days = W.days(), slots = W.slots();
    const today = new Date().getDay();
    // Phones show one day at a time (CSS); this is the day shown there.
    if (!days.includes(st.day)) st.day = days.includes(today) ? today : days[0];
    // Touch screens tap to edit (and move from the dialog) instead of dragging.
    const touch = window.matchMedia('(pointer: coarse)').matches;
    const resName = id => (cfg.resources.find(r => r.id === id) || { name: id }).name;
    const lecOf = x => (x.lecturer || '').trim();

    // Credits per lecturer: each course counted once per group (winter / spring /
    // electives). Lectures, labs and projects count; tutorials don't, so tutors are left out.
    const COUNTED = ['הרצאה', 'מעבדה', 'פרויקט'];
    const groupOf = e => { const s = W.semOf(e); return s === W.ELECTIVE ? 'elective' : s === W.NONE ? 'none' : W.seasonOf(s).id; };
    const credits = {};
    ctx.store.events().forEach(e => {
      const name = lecOf(e), c = C.info(e);
      if (!name || !COUNTED.includes(c.type)) return;
      const L = credits[name] = credits[name] || { name, groups: {} };
      const g = L.groups[groupOf(e)] = L.groups[groupOf(e)] || new Map();
      g.set(c.code || c.name, +c.credits || 0);
    });
    const sumOf = m => (m ? [...m.values()].reduce((a, b) => a + b, 0) : 0);
    const lecturers = Object.values(credits).sort((a, b) => a.name.localeCompare(b.name, 'he'));
    lecturers.forEach(L => { L.total = Object.values(L.groups).reduce((a, m) => a + sumOf(m), 0); });
    if (st.lecturer && !credits[st.lecturer]) st.lecturer = '';
    const fmt = n => String(Math.round(n * 10) / 10);
    const groupCols = [...cfg.seasons.map(s => ({ id: s.id, name: s.name })), { id: 'elective', name: W.electiveName }];

    // Lecturer view: everything this lecturer teaches, all semesters in one week.
    const lecView = !!st.lecturer;
    const items = [
      ...ctx.store.events().map(e => ({ ...e, kind: 'booked', c: App.courses.info(e) })),
      ...ctx.store.requests().filter(r => r.status === 'pending').map(r => ({ ...r, kind: 'pending', c: App.courses.info(r) }))
    ].filter(x => lecView ? lecOf(x) === st.lecturer
      : W.semOf(x) === st.semester && (!elective || C.offeredIn(x.courseCode, season.id)));
    const inCell = (d, s) => items.filter(x => x.day === d && x.start === s.start);

    // Two items in one room, slot and semester (possible after editing the CSV in Excel) are flagged.
    // Electives clash only when their courses can be given in the same season.
    // The "ללא חדר" room is not a real room: bookings there never clash.
    const noRoom = (cfg.resources.find(r => r.name === cfg.noRoomName) || {}).id;
    const clashes = new Set();
    days.forEach(d => slots.forEach(s => {
      const c = inCell(d, s);
      c.forEach(x => {
        if (x.resourceId !== noRoom && c.some(y => y !== x && y.resourceId === x.resourceId && W.semOf(y) === W.semOf(x)
          && (W.semOf(x) !== W.ELECTIVE || C.sameSeason(x.courseCode, y.courseCode)))) clashes.add(x.id);
      });
    }));
    // Bookings outside the configured days or slots can't be shown in the grid.
    const hidden = items.filter(x => !days.includes(x.day) || !W.slotOf(x.start)).length;
    // Bookings missing a course number, name, lecturer, type or credits are marked.
    const incomplete = items.filter(x => x.kind === 'booked' && x.c.missing.length).length;
    const courseLine = c => `${c.name || 'קורס ללא שם'}`;

    // Colour by session type (css: .blk[data-type]).
    const typeKey = t => ({ 'הרצאה': 'lecture', 'תרגול': 'tutorial', 'מעבדה': 'lab', 'פרויקט': 'project' })[t] || 'other';

    // Bookings in a blocked time (App.config.blockedTimes: Wednesday noon, …) are marked.
    const banned = new Set(items.filter(x => W.blockedAt(x.day, x.start, x.c.type)).map(x => x.id));
    const wide = c => App.catalog.technionWide(c.code);

    // ---- Runs: back-to-back hours of one session (same course, type, lecturer, room,
    // semester and group: App.week.assignGroups) are shown as one block spanning those hours. ----
    const runKey = x => [x.kind, W.semOf(x), x.courseCode, x.c.type, lecOf(x), x.resourceId, x.kind === 'booked' ? x.group || x.id : x.id].join('|');
    const runs = [];
    days.forEach(d => {
      const open = new Map();   // runKey → run still growing at the previous slot
      slots.forEach(s => {
        const next = new Map();
        inCell(d, s).forEach(x => {
          const k = runKey(x), r = open.get(k);
          if (r && !next.has(k)) { r.items.push(x); r.len++; next.set(k, r); }
          else { const n = { day: d, start: s.i, len: 1, items: [x] }; runs.push(n); next.set(k, n); }
        });
        open.clear(); next.forEach((v, k) => open.set(k, v));
      });
    });
    // Lanes: runs that overlap in time on one day sit side by side.
    const lanes = {};
    days.forEach(d => {
      const ends = [];          // per lane: the slot after its last run
      runs.filter(r => r.day === d).sort((a, b) => a.start - b.start || b.len - a.len).forEach(r => {
        let l = ends.findIndex(e => e <= r.start);
        if (l < 0) { l = ends.length; ends.push(0); }
        ends[l] = r.start + r.len; r.lane = l;
      });
      lanes[d] = Math.max(1, ends.length);
    });
    // Phones show one day (st.day); other screens all days. Columns: time, then each day's lanes.
    const phone = window.matchMedia('(max-width: 639px)').matches;
    const shownDays = phone ? [st.day] : days;
    const colOf = {};
    let col = 2;
    shownDays.forEach(d => { colOf[d] = col; col += lanes[d]; });
    const gridCols = `var(--tlw) ${shownDays.map(d => `repeat(${lanes[d]}, minmax(var(--lanew), 1fr))`).join(' ')}`;
    const minW = phone ? 0 : 76 + shownDays.reduce((a, d) => a + lanes[d] * 104, 0);

    const block = r => {
      const x = r.items[0], last = r.items[r.items.length - 1];
      const edit = canEdit && x.kind === 'booked';
      const c = x.c, gap = c.missing.length ? `חסר: ${c.missing.join(', ')}` : '';
      const clash = r.items.some(i => clashes.has(i.id));
      const ban = r.items.map(i => banned.has(i.id) && W.blockedAt(i.day, i.start, c.type)).find(Boolean);
      const time = `${x.start}–${last.end}`;
      const tip = [c.name, c.code, wide(c) ? 'קורס כלל טכניוני' : '', c.type, c.lecturer, c.credits != null ? `${c.credits} נק"ז` : '', time, gap,
        clash ? 'Shares this slot with another booking.' : '', ban ? `בשעה אסורה: ${ban.label}` : '', edit ? 'Click to edit. Drag to move.' : ''].filter(Boolean).join(' · ');
      return `<div data-type="${typeKey(c.type)}"${wide(c) ? ' data-wide="1"' : ''} class="blk ${x.kind}${edit ? ' drag' : ''}${clash ? ' clash' : ''}${ban ? ' banned' : ''}${gap ? ' gap' : ''}${r.len > 1 ? ' long' : ''}"
        data-id="${esc(x.id)}" data-ids="${esc(r.items.map(i => i.id).join(' '))}" data-day="${r.day}" data-slot="${r.start}"
        style="grid-row:${r.start + 2} / span ${r.len};grid-column:${colOf[r.day] + r.lane}"${edit ? ' tabindex="0"' : ''} title="${esc(tip)}">
        <b>${x.kind === 'pending' ? 'ממתין: ' : ''}${esc(courseLine(c))}</b>
        <span>${esc(c.code || '------')} · ${esc(c.type || 'סוג?')} · ${esc(App.courses.fmtCredits(c.credits))} נק"ז</span>
        <span>${lecView ? esc(W.semName(W.semOf(x))) : [c.lecturer || (App.courses.needsLecturer(c.type) ? 'מרצה?' : ''), resName(x.resourceId)].filter(Boolean).map(esc).join(' · ')}</span>
        ${r.len > 1 ? `<span class="when" dir="ltr">${esc(time)}</span>` : ''}</div>`;
    };
    const cell = (d, s) => {
      const n = inCell(d, s).length, b = W.blockedAt(d, s.start);
      return `<div class="cell${d === today ? ' today' : ''}${b ? ' nogo' : ''}" data-day="${d}" data-slot="${s.i}" tabindex="0"
        style="grid-row:${s.i + 2};grid-column:${colOf[d]} / span ${lanes[d]}"
        aria-label="${esc(W.dayName(d))} ${s.start}–${s.end}${b ? ', ' + esc(b.label) : n ? '' : ', free'}">${b ? `<span class="nogo-l">${esc(b.label)}</span>` : ''}</div>`;
    };

    el.innerHTML = `
      <section class="band head">
        <div>
          <h1>Weekly schedule</h1>
          <p class="muted">The same week repeats. ${canEdit ? (touch ? 'Tap a free slot to add a booking, tap a booking to edit or move it.' : 'Click a free slot to add a booking, click a booking to edit it, drag it to move it.') : (touch ? 'Tap a free slot to request it.' : 'Click a free slot to request it.')}</p>
        </div>
        <div class="tools">
          <label class="sr" for="sch-lec">מרצה</label>
          <select id="sch-lec" dir="rtl"><option value="">כל המרצים</option>${lecturers.map(L => `<option value="${esc(L.name)}"${L.name === st.lecturer ? ' selected' : ''}>${esc(L.name)}</option>`).join('')}</select>
          <button id="new">New request</button>
        </div>
      </section>
      ${lecView ? `<div class="lecbar" dir="rtl">
        <p><b>${esc(st.lecturer)}</b> · כל הסמסטרים · ${runs.length} שיבוצים · ${fmt(credits[st.lecturer].total)} נק"ז</p>
        <button type="button" id="lec-back">חזרה לתצוגה כללית</button>
      </div>` : `
      <nav class="sems" dir="rtl" aria-label="סמסטר">
        <div class="seg season">${cfg.seasons.map(s => `<button type="button" class="${s === season ? 'on' : 'ghost'}" data-season="${esc(s.id)}" aria-pressed="${s === season}">סמסטר ${esc(s.name)}</button>`).join('')}<button type="button" class="${none ? 'on' : 'ghost'}" data-nosem aria-pressed="${none}">${esc(W.noneName)}${noneCount ? ` (${noneCount})` : ''}</button></div>
        ${none ? '' : `<div class="seg">${[...season.semesters, W.ELECTIVE].map(n => `<button type="button" class="${n === st.semester ? 'on' : 'ghost'}" data-sem="${n}" aria-pressed="${n === st.semester}">${n === W.ELECTIVE ? esc(W.electiveName) : 'סמסטר ' + n}</button>`).join('')}</div>`}
      </nav>`}
      <div class="subbar">
        <p id="sync" class="sync"></p>
        ${clashes.size ? `<p class="clashnote">${clashes.size} bookings share a slot</p>` : ''}
        ${hidden ? `<p class="clashnote">${hidden} outside the days or slots</p>` : ''}
        ${incomplete ? `<p class="clashnote" dir="rtl">${incomplete} שיבוצים חסרי פרטים</p>` : ''}
        ${banned.size ? `<p class="clashnote" dir="rtl">${banned.size} שעות משובצות בזמן אסור</p>` : ''}
        <div class="tools">
          ${canEdit ? `<button id="undo" class="ghost"${ctx.store.canUndo() ? '' : ' disabled'}>Undo</button>` : ''}
          ${canEdit ? `<label class="btn ghost" for="csv-in">Import CSV</label><input id="csv-in" type="file" accept=".csv,text/csv" hidden>` : ''}
          <button id="csv-out" class="ghost">Export CSV</button>
        </div>
      </div>
      <p class="legend" dir="rtl" aria-label="מקרא">${cfg.sessionTypes.map(t => `<span><i class="blk booked" data-type="${typeKey(t)}"></i>${esc(t)}</span>`).join('')}<span><i class="blk booked" data-wide="1"></i>קורס כלל טכניוני</span></p>
      ${canEdit && ctx.store.unplaced().length ? `<section class="card unplaced" dir="rtl" aria-labelledby="un-h">
        <h2 id="un-h">קורסים מהקובץ שלא שובצו (${ctx.store.unplaced().length})</h2>
        <p class="muted small">השורות האלה בקובץ שייבאת לא נכנסו למערכת השעות. לשבץ אותן?</p>
        <ul>${ctx.store.unplaced().map(u => `<li>
          <span><b>${esc(u.courseName || 'קורס ללא שם')}</b> · ${esc(u.courseCode || 'ללא מספר')}${u.type ? ' · ' + esc(u.type) : ''}${u.lecturer ? ' · ' + esc(u.lecturer) : ''}
            <small class="muted">שורה ${u.line}: ${esc(u.why)}</small></span>
          <span class="acts"><button type="button" data-place="${esc(u.id)}">שבץ</button><button type="button" class="ghost" data-skip="${esc(u.id)}">לא לשבץ</button></span>
        </li>`).join('')}</ul>
      </section>` : ''}
      <details class="card lecsum" dir="rtl"${st.lecOpen ? ' open' : ''}>
        <summary>נק"ז לפי מרצה (${lecturers.length})</summary>
        <p class="muted small">כל קורס נספר פעם אחת לכל מרצה שמעביר בו הרצאה, מעבדה או פרויקט. תרגולים לא נספרים. לחיצה על שם מציגה את כל השיבוצים שלו בכל הסמסטרים.</p>
        <div class="scroll"><table class="stack">
          <thead><tr><th>מרצה</th>${groupCols.map(g => `<th>${esc(g.name)}</th>`).join('')}<th>סה"כ</th></tr></thead>
          <tbody>${lecturers.map(L => `<tr${L.name === st.lecturer ? ' class="on"' : ''}>
            <td><button type="button" class="link" data-lec="${esc(L.name)}">${esc(L.name)}</button></td>
            ${groupCols.map(g => `<td>${L.groups[g.id] ? fmt(sumOf(L.groups[g.id])) : ''}</td>`).join('')}
            <td><b>${fmt(L.total)}</b></td></tr>`).join('')}</tbody>
        </table></div>
      </details>
      <nav class="daytabs" dir="rtl" aria-label="יום">${days.map(d => {
        const n = runs.filter(r => r.day === d).length;   // blocks, not hours
        return `<button type="button" class="${d === st.day ? 'on' : 'ghost'}" data-showday="${d}" aria-pressed="${d === st.day}">${esc(W.dayName(d))}${n ? `<small>${n}</small>` : ''}</button>`;
      }).join('')}</nav>
      <div class="scroll" dir="rtl">
        <div class="wk runs" style="grid-template-columns:${gridCols};min-width:${minW}px" data-show="${st.day}">
          <div class="corner" style="grid-row:1;grid-column:1"></div>
          ${shownDays.map(d => `<div class="dh${d === today ? ' today' : ''}" data-day="${d}" style="grid-row:1;grid-column:${colOf[d]} / span ${lanes[d]}">${esc(W.dayName(d))}</div>`).join('')}
          ${slots.map(s => `<div class="tl" style="grid-row:${s.i + 2};grid-column:1"><b>${esc(s.start)}</b><span>${esc(s.end)}</span></div>${shownDays.map(d => cell(d, s)).join('')}`).join('')}
          ${runs.filter(r => shownDays.includes(r.day)).map(block).join('')}
        </div>
      </div>
      <dialog id="ed" class="card" aria-labelledby="ed-h">
        <form id="edf" autocomplete="off" novalidate>
          <h2 id="ed-h"></h2>
          <p id="ed-when" class="muted"></p>
          <label for="ed-course">קורס</label>
          <select id="ed-course" dir="rtl" required></select>
          <div class="two">
            <div><label for="ed-type">סוג</label>
              <select id="ed-type" dir="rtl">${cfg.sessionTypes.map(t => `<option>${esc(t)}</option>`).join('')}</select></div>
            <div><label for="ed-credits">נק"ז</label><input id="ed-credits" readonly tabindex="-1"></div>
          </div>
          <label for="ed-res">חדר</label>
          <select id="ed-res" dir="rtl">${cfg.resources.map(r => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('')}</select>
          <label for="ed-sem">סמסטר</label>
          <select id="ed-sem" dir="rtl"><option value="${W.NONE}">${esc(W.noneName)}</option>${W.allSemesters().map(n => `<option value="${n}">${esc(W.semName(n))}</option>`).join('')}</select>
          <div id="ed-offer-row">
            <label for="ed-offer">הקורס עובר ב (לא חובה)</label>
            <select id="ed-offer" dir="rtl"><option value="">לא צוין</option>${cfg.seasons.map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}</select>
          </div>
          <div class="two">
            <div><label for="ed-day">יום</label>
              <select id="ed-day" dir="rtl">${days.map(d => `<option value="${d}">${esc(W.dayName(d))}</option>`).join('')}</select></div>
            <div><label for="ed-slot">משעה</label>
              <select id="ed-slot">${slots.map(s => `<option value="${s.i}">${esc(s.start)}</option>`).join('')}</select></div>
          </div>
          <label for="ed-len">משך (שעות ברצף)</label>
          <select id="ed-len">${[1, 2, 3, 4, 5, 6].map(n => `<option value="${n}">${n}</option>`).join('')}</select>
          <label for="ed-lecturer">מרצה</label>
          <input id="ed-lecturer" dir="rtl" list="ed-lecturers">
          <datalist id="ed-lecturers">${[...new Set(ctx.store.events().map(e => e.lecturer).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'he')).map(n => `<option value="${esc(n)}">`).join('')}</datalist>
          <p id="ed-err" class="err" role="alert"></p>
          <div class="acts">
            <button type="button" id="ed-del" class="ghost danger">Delete</button>
            <button type="button" id="ed-cancel" class="ghost">Cancel</button>
            <button type="submit">Save</button>
          </div>
        </form>
      </dialog>`;

    const $ = s => el.querySelector(s);
    const rerender = () => App.shell.render(App.shell.current());
    const wk = $('.wk');

    // Sync status line, updated in place.
    const showSync = i => { const s = document.getElementById('sync'); if (s) { s.textContent = i.text; s.className = 'sync ' + i.state; } };
    showSync(App.sync.info());
    if (!App.state.syncHooked) { App.state.syncHooked = true; App.bus.on('sync', showSync); }
    // The grid is laid out for phone or wider screens: redraw when that changes.
    if (!App.state.phoneHooked) {
      App.state.phoneHooked = true;
      window.matchMedia('(max-width: 639px)').addEventListener('change', () => { if (location.hash.startsWith('#schedule') && !st.editing) rerender(); });
    }

    $('#sch-lec').onchange = e => { st.lecturer = e.target.value; rerender(); };
    el.querySelectorAll('[data-lec]').forEach(b => b.onclick = () => { st.lecturer = st.lecturer === b.dataset.lec ? '' : b.dataset.lec; rerender(); });
    $('.lecsum').addEventListener('toggle', e => { st.lecOpen = e.target.open; });
    el.querySelectorAll('[data-season]').forEach(b => b.onclick = () => {
      st.season = b.dataset.season;
      if (!elective) st.semester = cfg.seasons.find(s => s.id === st.season).semesters[0];
      rerender();
    });
    el.querySelectorAll('[data-sem]').forEach(b => b.onclick = () => { st.semester = +b.dataset.sem; rerender(); });
    const noSem = $('[data-nosem]');
    if (noSem) noSem.onclick = () => { st.semester = W.NONE; rerender(); };
    const back = $('#lec-back');
    if (back) back.onclick = () => { st.lecturer = ''; rerender(); };
    el.querySelectorAll('[data-showday]').forEach(b => b.onclick = () => { st.day = +b.dataset.showday; rerender(); });
    $('#new').onclick = () => ctx.go('request');

    // ---- Import / export ----
    const csvIn = $('#csv-in');
    if (csvIn) csvIn.onchange = async () => {
      const f = csvIn.files[0];
      if (!f) return;
      const { events, errors, warnings, courses, added, skipped } = App.csv.parse(await f.text());
      if (!events.length) { ctx.toast(errors[0] || 'No bookings found in that file'); return; }
      if (courses.length) ctx.store.upsertCourses(courses, { onlyNew: true });
      // Courses in the file that could not be placed: the schedule asks about each one.
      ctx.store.setUnplaced(skipped);
      // Show the semester that got the most bookings, so the import is visible.
      const counts = new Map();
      events.forEach(e => { const k = W.semOf(e); counts.set(k, (counts.get(k) || 0) + 1); });
      const top = [...counts].sort((a, b) => b[1] - a[1])[0];
      if (top) st.semester = top[0];
      st.lecturer = '';
      ctx.store.importEvents(events);
      ctx.toast(`Imported ${events.length} bookings. Showing ${W.semName(st.semester)}` + (added.length ? `, ${added.length} new room(s): ${added.join(', ')}` : '') + (errors.length ? `, skipped ${errors.length} row(s)` : '') + (warnings.length ? `, ${warnings.length} detail(s) missing: ${warnings[0]}` : ''));
    };
    $('#csv-out').onclick = async () => {
      const text = '﻿' + App.csv.stringify(ctx.store.events());
      const name = 'events.csv';
      try {
        const dl = window.claude && window.claude.use ? await window.claude.use('downloads') : null;
        if (dl) { await dl.save({ filename: name, data: text }); ctx.toast('Saved events.csv'); return; }
        if (window.claude && window.claude.use) throw { code: 'unavailable' };
        const a = document.createElement('a');           // plain browser (local prototype)
        a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
        a.download = name; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      } catch (e) {
        if (e && e.code === 'declined') return;
        try { await navigator.clipboard.writeText(text.slice(1)); ctx.toast('Download not available here: CSV copied to the clipboard'); }
        catch (e2) { ctx.toast('Could not export here'); }
      }
    };
    const undoBtn = $('#undo');
    if (undoBtn) undoBtn.onclick = () => { if (ctx.store.undo()) ctx.toast('Undone'); };

    // Other bookings and pending requests in a slot of a room (`skip`: ids to leave out).
    // Electives clash only when their courses can be given in the same season.
    const others = (skip, day, start, sem, code, room) => room === noRoom ? [] : [
      ...ctx.store.events().filter(e => !skip.includes(e.id)),
      ...ctx.store.requests().filter(r => r.status === 'pending').map(r => ({ ...r, pending: true }))
    ].filter(x => x.resourceId === room && W.semOf(x) === sem && x.day === day && x.start === start
      && (sem !== W.ELECTIVE || C.sameSeason(code, x.courseCode)));

    // A short name for a booking or pending request in messages.
    const label = x => { const c = App.courses.info(x); return `${x.pending ? 'ממתין: ' : ''}"${c.name || c.code || 'שיבוץ'}"${c.type ? ' (' + c.type + ')' : ''}`; };

    // ---- Add / edit / delete dialog (managers) ----
    const dlg = $('#ed');
    const err = m => { $('#ed-err').textContent = m; };
    dlg.addEventListener('close', () => { st.editing = false; rerender(); });
    $('#ed-cancel').onclick = () => dlg.close();

    // A run of back-to-back slots, placed at day + first slot: one booking per slot.
    // Returns the slots, or null when it runs past the last slot of the day.
    const spanAt = (first, len) => (first + len <= slots.length ? slots.slice(first, first + len) : null);
    // The first booking in the way of `run` (moved to day/first, length len), or null.
    const blocked = (run, day, first, len, sem, code, room) => {
      const skip = run.map(e => e.id);
      for (const s of spanAt(first, len)) { const b = others(skip, day, s.start, sem, code, room)[0]; if (b) return b; }
      return null;
    };

    // run: the run's bookings (in slot order), or null for a new booking at `where`.
    // `where` may also carry a course to fill in (a course from the file that wasn't placed).
    function editor(run, where) {
      const ev = run ? run[0] : null;
      const w = ev ? { day: ev.day, start: ev.start, end: ev.end } : where;
      const pre = ev || where;
      const noRoomId = (cfg.resources.find(r => r.name === cfg.noRoomName) || cfg.resources[0]).id;
      const preRoom = !ev && where.room ? (cfg.resources.find(r => r.name === where.room || r.id === where.room) || {}).id : null;
      $('#ed-len').value = String(run ? run.length : 1);
      $('#ed-h').textContent = ev ? 'Edit booking' : 'New booking';
      $('#ed-when').textContent = !ev && where.unplacedId ? 'קורס מהקובץ שלא שובץ: בחרו יום ושעה' : 'every week';
      $('#ed-res').value = ev ? ev.resourceId : preRoom || noRoomId;
      $('#ed-sem').value = String(ev ? W.semOf(ev) : where.semester ?? st.semester);
      $('#ed-day').value = String(days.includes(w.day) ? w.day : st.day);
      $('#ed-slot').value = String((W.slotOf(w.start) || slots[0]).i);
      // Course list: the catalog, plus this booking's own course if it isn't there.
      const list = ctx.store.courses().slice();
      if (pre.courseCode && !list.some(c => c.code === pre.courseCode)) list.push({ code: pre.courseCode, name: pre.courseName || '(לא בקטלוג)', credits: pre.credits ?? null });
      $('#ed-course').innerHTML = `<option value="">בחירת קורס</option>` +
        list.map(c => `<option value="${esc(c.code)}">${esc(c.code)} · ${esc(c.name)}</option>`).join('');
      const showCredits = () => { const c = list.find(x => x.code === $('#ed-course').value); $('#ed-credits').value = c ? App.courses.fmtCredits(c.credits) : ''; };
      $('#ed-course').value = pre.courseCode || '';
      // Electives: when the course is given (a course setting, shared by all its bookings).
      const showOffer = () => {
        $('#ed-offer-row').hidden = +$('#ed-sem').value !== W.ELECTIVE;
        $('#ed-offer').value = C.offered($('#ed-course').value);
      };
      $('#ed-course').onchange = () => { showCredits(); showOffer(); };
      $('#ed-sem').onchange = showOffer;
      showCredits();
      showOffer();
      $('#ed-type').value = App.courses.validType(pre.type) ? pre.type : cfg.sessionTypes[0];
      $('#ed-lecturer').value = pre.lecturer || '';
      $('#ed-del').hidden = !ev;
      err(list.length ? '' : 'אין קורסים בקטלוג. הוסיפו קורסים בעמוד Courses.');
      st.editing = true;
      dlg.showModal();
      $('#ed-course').focus();

      $('#edf').onsubmit = e => {
        e.preventDefault();
        const c = list.find(x => x.code === $('#ed-course').value);
        const type = $('#ed-type').value, lecturer = $('#ed-lecturer').value.trim();
        if (!c) { err('בחרו קורס.'); return; }
        if (!lecturer && App.courses.needsLecturer(type)) { err('הוסיפו שם מרצה.'); return; }
        const fields = { courseCode: c.code, courseName: c.name, credits: c.credits ?? null, type, lecturer };
        const s = slots[+$('#ed-slot').value];
        const semester = +$('#ed-sem').value;
        if (semester === W.ELECTIVE && C.find(c.code) && $('#ed-offer').value !== C.offered(c.code))
          ctx.store.upsertCourses([{ code: c.code, offered: $('#ed-offer').value }]);
        const day = +$('#ed-day').value, len = +$('#ed-len').value;
        const span = spanAt(s.i, len);
        if (!span) { err(`${len} שעות מ-${s.start} עוברות את סוף היום.`); return; }
        const nogo = span.map(sl => W.blockedAt(day, sl.start, type)).find(Boolean);
        if (nogo) { err(`אי אפשר לשבץ ${type} ב${W.dayName(day)} ${nogo.from}–${nogo.to}: ${nogo.label}.`); return; }
        const resourceId = $('#ed-res').value;
        const busy = blocked(run || [], day, s.i, len, semester, c.code, resourceId);
        if (busy) { err(`בחדר ובשעות האלה כבר יש: ${label(busy)}`); return; }
        // One booking per slot: keep the run's bookings in order, add or drop at the end.
        // All the hours share the session's group, so they stay one block.
        const old = run || [], patches = {}, add = [];
        let group = old[0] && (old[0].group || old[0].id);
        span.forEach((sl, i) => {
          const one = { ...fields, day, start: sl.start, end: sl.end, semester, resourceId };
          if (old[i]) patches[old[i].id] = { ...one, group };
          else { const id = uid('ev'); group = group || id; add.push({ id, ...one, group }); }
        });
        const remove = old.slice(len).map(e => e.id);
        ctx.store.changeEvents(patches, remove, add);
        if (!ev && where.unplacedId) ctx.store.dropUnplaced(where.unplacedId);
        const when = `${W.dayName(day)} ${span[0].start}–${span[span.length - 1].end}`;
        ctx.toast(ev ? `Booking saved: ${when}` : `Booking added: ${when}`);
        dlg.close();
      };
      $('#ed-del').onclick = () => {
        ctx.store.changeEvents({}, run.map(e => e.id));
        ctx.toast(`Deleted ${label(ev)}${run.length > 1 ? ` (${run.length} שעות)` : ''}. Undo brings it back.`);
        dlg.close();
      };
    }
    // The bookings of a block, in slot order.
    const runOf = b => (b.dataset.ids || '').split(' ').map(id => ctx.store.events().find(x => x.id === id)).filter(Boolean)
      .sort((a, z) => a.start.localeCompare(z.start));

    // ---- Clicks on slots and bookings ----
    wk.addEventListener('click', e => {
      if (st.justDragged) return;
      const b = e.target.closest('.blk');
      if (b) {
        const run = canEdit ? runOf(b) : [];
        if (run.length) editor(run);
        return;
      }
      const c = e.target.closest('.cell');
      if (!c) return;
      const s = slots[+c.dataset.slot], day = +c.dataset.day;
      const nogo = W.blockedAt(day, s.start);
      if (nogo && !nogo.types) { ctx.toast(`${nogo.label}: אין שיבוצים ב${W.dayName(day)} ${nogo.from}–${nogo.to}`); return; }
      if (canEdit) return editor(null, { day, start: s.start, end: s.end });
      st.prefill = { semester: none ? W.semesters()[0] : st.semester, day, start: s.start, end: s.end };
      ctx.go('request');
    });
    wk.addEventListener('keydown', e => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.cell, .blk')) { e.preventDefault(); e.target.click(); }
    });

    if (!canEdit) return;

    // ---- Courses from the imported file that weren't placed: place or leave out ----
    el.querySelectorAll('[data-skip]').forEach(b => b.onclick = () => {
      const u = ctx.store.unplaced().find(x => x.id === b.dataset.skip);
      ctx.store.dropUnplaced(b.dataset.skip);
      ctx.toast(`${u ? u.courseName || u.courseCode : 'הקורס'} לא ישובץ`);
    });
    el.querySelectorAll('[data-place]').forEach(b => b.onclick = () => {
      const u = ctx.store.unplaced().find(x => x.id === b.dataset.place);
      if (!u) return;
      const semester = App.catalog.alwaysElective(u.courseCode) ? W.ELECTIVE
        : /\d|בחירה/.test(u.semester || '') ? W.norm(/\d/.test(u.semester) ? +u.semester.replace(/\D/g, '') : u.semester)
        : App.catalog.semesterOf(u.courseCode);
      editor(null, { ...u, semester, end: '', unplacedId: u.id });
    });

    // ---- Drag a booking to another slot ----
    wk.querySelectorAll('.blk.drag').forEach(b => b.addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.pointerType === 'touch') return;   // touch: a tap opens the editor
      const run = runOf(b), ev = run[0];
      if (!ev) return;
      e.preventDefault();
      const cellAt = m => document.elementsFromPoint(m.clientX, m.clientY).find(n => n.classList && n.classList.contains('cell'));
      // Where in the run it was grabbed, so the run lands with that hour under the pointer.
      const home = cellAt(e), grab = home ? +home.dataset.slot - +b.dataset.slot : 0;
      const firstAt = c => +c.dataset.slot - grab;
      // A blocked time (Wednesday noon, …) the run would cover at day/first, or null.
      const nogoAt = (day, first) => spanAt(first, run.length).map(s => W.blockedAt(day, s.start, ev.type)).find(Boolean) || null;
      const fits = c => firstAt(c) >= 0 && spanAt(firstAt(c), run.length) && !nogoAt(+c.dataset.day, firstAt(c))
        && !blocked(run, +c.dataset.day, firstAt(c), run.length, W.semOf(ev), ev.courseCode, ev.resourceId);
      const x0 = e.clientX, y0 = e.clientY;
      let moved = false, target = null;
      b.setPointerCapture(e.pointerId);
      const mark = (c, on) => { if (!c) return; c.classList.remove('over', 'bad'); if (on && c !== home) c.classList.add(fits(c) ? 'over' : 'bad'); };

      const move = m => {
        if (!moved && Math.abs(m.clientX - x0) < 5 && Math.abs(m.clientY - y0) < 5) return;
        if (!moved) { moved = true; st.dragging = true; b.classList.add('lifting'); }
        b.style.transform = `translate(${m.clientX - x0}px,${m.clientY - y0}px)`;
        const c = cellAt(m);
        if (c !== target) { mark(target, false); target = c; mark(target, true); }
      };
      const up = () => {
        b.removeEventListener('pointermove', move);
        b.removeEventListener('pointerup', up);
        b.removeEventListener('pointercancel', up);
        st.dragging = false;
        mark(target, false);
        if (!moved) return;                      // a plain click: the click handler opens the editor
        st.justDragged = true; setTimeout(() => { st.justDragged = false; }, 0);
        if (!target || target === home) { rerender(); return; }
        const day = +target.dataset.day, first = firstAt(target), span = first >= 0 && spanAt(first, run.length);
        if (!span) { ctx.toast('Not moved: it would run past the end of the day'); rerender(); return; }
        const nogo = nogoAt(day, first);
        if (nogo) { ctx.toast(`לא הוזז: ${nogo.label} (${W.dayName(day)} ${nogo.from}–${nogo.to})`); rerender(); return; }
        const busy = blocked(run, day, first, run.length, W.semOf(ev), ev.courseCode, ev.resourceId);
        if (busy) { ctx.toast(`Not moved: that time has ${label(busy)}`); rerender(); return; }
        const patches = {};
        run.forEach((x, i) => { patches[x.id] = { day, start: span[i].start, end: span[i].end }; });
        ctx.store.changeEvents(patches);
        ctx.toast(`Moved ${label(ev)} to ${W.dayName(day)} ${span[0].start}–${span[span.length - 1].end}`);
      };
      b.addEventListener('pointermove', move);
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
    }));
  }
});
