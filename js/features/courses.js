// Page: the course catalog. The study program's courses together with the shared list
// (App.catalog.courses), whether they are in the week or not. The manager adds, edits and
// removes, and imports a CSV after seeing what it would change.
(() => {
  const { esc } = App.util, ui = App.ui, { icon, ltr } = ui;
  const T = App.t.courses, K = App.t.common, W = App.week, C = App.courses;
  const seasonName = id => (App.config.seasons.find(s => s.id === id) || { name: '' }).name;
  const kindOf = c => (App.catalog.alwaysElective(c.code) ? 'graduate' : App.catalog.technionWide(c.code) ? 'wide' : W.semesters().includes(App.catalog.semesterOf(c.code)) ? 'required' : 'elective');
  const shared = code => App.store.courses().some(c => c.code === code);

  function edit(c, ctx) {
    const isNew = !c, sem = c && App.catalog.semesterOf(c.code), fixed = c && W.semesters().includes(sem);
    const d = ui.dialog({ title: isNew ? T.newTitle : T.editTitle, sub: isNew ? '' : ltr(c.code),
      body: `<form id="cof" class="fields" autocomplete="off" novalidate>
        ${ui.field('co-code', K.courseNo, `<input id="co-code" inputmode="numeric" maxlength="8" dir="ltr" placeholder="00340010" value="${esc(isNew ? '' : c.code)}"${isNew ? '' : ' readonly'}>`)}
        ${ui.field('co-name', K.courseName, `<input id="co-name" maxlength="120" value="${esc(isNew ? '' : c.name)}">`)}
        <div class="two">${ui.field('co-cred', K.credits, `<input id="co-cred" inputmode="decimal" value="${esc(isNew ? '' : c.credits ?? '')}">`)}
          ${fixed ? `<div class="field"><label>${T.given}</label><p>${esc(W.semName(sem))}</p></div>` : ui.field('co-offer', T.given, `<select id="co-offer"><option value="">${T.unknown}</option>${App.config.seasons.map(s => `<option value="${s.id}"${c && c.offered === s.id ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select>`)}</div></form>`,
      foot: `<button type="button" class="ghost" data-close>${K.cancel}</button><button type="submit" form="cof">${K.save}</button>` });
    d.$(isNew ? '#co-code' : '#co-name').focus();
    d.$('#cof').onsubmit = e => {
      e.preventDefault();
      const typed = d.$('#co-code').value.trim(), code = isNew ? C.normCode(typed) : c.code, name = d.$('#co-name').value.trim(), cred = d.$('#co-cred').value.trim(), credits = C.normCredits(cred);
      ui.fieldError(d.el, 'co-code', !typed ? T.needCode : isNew && !/^\d{3,8}$/.test(typed) ? T.badCode : isNew && App.catalog.find(code) ? T.exists(App.catalog.find(code).code) : '');
      ui.fieldError(d.el, 'co-name', name ? '' : T.needName);
      ui.fieldError(d.el, 'co-cred', cred && credits == null ? T.badCred : '');
      const bad = d.$('[aria-invalid]');
      if (bad) return bad.focus();
      const o = d.$('#co-offer');
      App.actions.saveCourse({ code, name, credits, ...(o ? { offered: o.value } : {}) });
      d.close(); ctx.toast(T.saved(code));
    };
  }

  async function remove(c, hours, ctx) {
    if (!await ui.confirm({ title: T.removeQ(c.code), text: hours ? T.removeUsed(hours) : T.removeFree, ok: K.delete, danger: true })) return;
    App.actions.removeCourse(c.code);
    ctx.toast(T.removed(c.code));
  }

  async function importFile(file, ctx) {
    const { courses, errors } = App.csv.parseCourses(await file.text());
    if (!courses.length) return ctx.toast(errors[0] || T.none);
    const rows = courses.map(c => {
      const old = App.catalog.find(c.code), was = [];
      if (old && c.name !== old.name) was.push(old.name);
      if (old && c.credits != null && c.credits !== old.credits) was.push(`${C.fmtCredits(old.credits)} ${K.credits}`);
      if (old && c.offered !== undefined && c.offered !== (old.offered || '')) was.push(seasonName(old.offered) || T.unknown);
      return { ...c, kind: !old ? 'new' : was.length ? 'upd' : 'same', was: was.join(' · ') };
    });
    const count = k => rows.filter(r => r.kind === k).length, changes = rows.filter(r => r.kind !== 'same');
    const ok = await ui.confirm({ title: T.imTitle, ok: T.imGo, html: `<p><b>${T.imCount(count('new'), count('upd'), count('same'))}</b></p><p class="muted">${T.imKeep}</p>
      ${errors.length ? `<div class="note warn">${icon('warn')}<div><b>${T.imErr(errors.length)}</b><ul>${errors.slice(0, 20).map(x => `<li>${esc(x)}</li>`).join('')}</ul></div></div>` : ''}
      ${changes.length ? `<div class="preview">${ui.table({ caption: T.imTitle, rows: changes.slice(0, 100), cols: [{ t: K.courseNo, cls: 'num', c: r => ltr(r.code) }, { t: K.courseName, c: r => `${esc(r.name)}${r.was ? `<small>${esc(T.was(r.was))}</small>` : ''}` }, { t: K.credits, c: r => esc(C.fmtCredits(r.credits)) }, { t: K.status, c: r => (r.kind === 'new' ? T.imNew : T.imUpd) }] })}</div>` : ''}` });
    if (!ok) return;
    App.actions.saveCourses(courses.map(({ code, name, credits, offered }) => ({ code, name, credits, ...(offered !== undefined ? { offered } : {}) })));
    ctx.toast(T.imDone(count('new'), count('upd')));
  }

  App.features.register({
    id: 'courses', title: T.title, route: 'courses', icon: 'book', roles: ['requester', 'manager', 'student'], nav: true, order: 35, live: true,
    render(el, ctx) {
      const boss = App.can('courses.edit'), st = ctx.state.co = Object.assign({ q: '', sched: 'all', kind: '', season: '' }, ctx.state.co);
      const all = App.catalog.courses(), sessions = App.scheduling.sessionCount(), hours = new Map(), placed = {};
      ctx.store.allEvents().forEach(e => hours.set(e.courseCode, (hours.get(e.courseCode) || 0) + 1));      // every year: asked before removing
      ctx.store.events().forEach(e => { const s = W.semOf(e); if (W.semesters().includes(s)) placed[e.courseCode] = placed[e.courseCode] || s; });
      const semester = c => { const s = App.catalog.semesterOf(c.code); return W.semesters().includes(s) ? s : placed[c.code] || 0; };
      const seasonOf = c => (semester(c) ? W.seasonOf(semester(c)).id : c.offered || '');
      const exam = c => (App.exams ? App.exams.of(c.code) : [])[0];
      const rows = all.filter(c => ui.match(c, st.q) && (st.sched === 'all' || (st.sched === 'yes') === sessions.has(c.code)) && (!st.kind || kindOf(c) === st.kind) && (!st.season || !seasonOf(c) || seasonOf(c) === st.season));
      const opt = (list, v) => list.map(([a, t]) => `<option value="${esc(a)}"${a === v ? ' selected' : ''}>${esc(t)}</option>`).join('');
      el.innerHTML = `${ui.page({ title: T.title, sub: T.sub(all.length, all.filter(c => sessions.has(c.code)).length, esc(App.term.name())), actions: boss ? `<button type="button" id="new">${icon('plus')}${T.add}</button>${ui.menu(K.more, [`<label class="btn" for="co-in">${icon('upload')}${T.import}</label>`, `<button type="button" id="co-out">${icon('download')}${T.export}</button>`])}<input id="co-in" type="file" accept=".csv,text/csv" class="sr" tabindex="-1">` : '' })}
        <div class="bar"><div class="searchbox">${icon('search')}<input id="co-q" type="search" aria-label="${K.search}" placeholder="${T.ph}" value="${esc(st.q)}"></div>
          ${ui.seg('sched', [['all', T.all], ['yes', T.scheduled], ['no', T.unscheduled]], st.sched, T.sched)}
          <div class="filters"><select id="co-kind" aria-label="${T.kind}">${opt([['', T.anyKind], ...Object.entries(T.kinds)], st.kind)}</select><select id="co-season" aria-label="${T.given}">${opt([['', T.anySeason], ...App.config.seasons.map(s => [s.id, s.name])], st.season)}</select></div>
          <p class="muted small" role="status">${K.results(rows.length)}</p></div>
        ${ui.table({ caption: T.title, rows, none: ui.empty(T.none, T.noneHint, `<button type="button" class="ghost" id="co-clear">${K.clear}</button>`), cols: [
          { t: K.courseNo, cls: 'num', c: c => ltr(c.code) }, { t: K.courseName, c: c => `<b>${esc(c.name)}</b>` }, { t: K.credits, cls: 'num', c: c => esc(C.fmtCredits(c.credits)) }, { t: T.kind, c: c => T.kinds[kindOf(c)] },
          { t: T.given, c: c => (semester(c) ? esc(W.semName(semester(c))) : esc(seasonName(c.offered)) || `<span class="muted">${T.unknown}</span>`) },
          { t: T.sched, c: c => (sessions.has(c.code) ? `<button type="button" class="link" data-sess="${esc(c.code)}" aria-label="${T.toSched}: ${esc(c.name)}">${T.sessions(sessions.get(c.code))}</button>` : `<span class="muted">${T.no}</span>`) },
          { t: T.exam, cls: 'num', c: c => (exam(c) ? `<button type="button" class="link" data-exam="${esc(c.code)}" aria-label="${T.toExams}: ${esc(c.name)}">${esc(exam(c).shown)}</button>` : `<span class="muted">${K.none}</span>`) },
          ...(boss ? [{ t: '', cls: 'act', c: c => `<span class="rowacts">${shared(c.code) ? `<button type="button" class="iconbtn" data-del="${esc(c.code)}" aria-label="${K.delete}: ${esc(c.name)}" title="${K.delete}">${icon('trash')}</button>` : ''}<button type="button" class="ghost compact" data-edit="${esc(c.code)}" aria-label="${K.edit}: ${esc(c.name)}">${K.edit}</button></span>` }] : [])] })}`;
      const $ = s => el.querySelector(s), each = (s, fn) => el.querySelectorAll(s).forEach(b => { b.onclick = () => fn(b); }), find = code => all.find(c => c.code === code);
      $('#co-q').oninput = e => { st.q = e.target.value; App.shell.refresh(); };
      ['kind', 'season'].forEach(k => { $('#co-' + k).onchange = e => { st[k] = e.target.value; App.shell.refresh(); }; });
      each('[data-sched]', b => { st.sched = b.dataset.sched; App.shell.refresh(); });
      each('#co-clear', () => { ctx.state.co = null; App.shell.refresh(); });
      each('[data-sess]', b => {
        const e = ctx.store.events().find(x => x.courseCode === b.dataset.sess);
        Object.assign(ctx.state, { season: App.term.current().season, semester: W.semOf(e) === W.NONE ? W.NONE : 'all', f: { course: b.dataset.sess } });
        ctx.go('schedule');
      });
      each('[data-exam]', b => { App.term.set({ season: exam(find(b.dataset.exam)).season }); ctx.state.ex = { q: b.dataset.exam }; ctx.go('exams'); });
      if (!boss) return;
      $('#new').onclick = () => edit(null, ctx);
      $('#co-out').onclick = () => ui.downloadCsv('courses.csv', App.csv.stringifyCourses(ctx.store.courses()));
      $('#co-in').onchange = e => { const file = e.target.files[0]; e.target.value = ''; if (file) importFile(file, ctx); };
      each('[data-edit]', b => edit(find(b.dataset.edit), ctx));
      each('[data-del]', b => remove(find(b.dataset.del), hours.get(b.dataset.del) || 0, ctx));
    }
  });
})();
