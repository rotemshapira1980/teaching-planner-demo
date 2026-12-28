// Exams ("מבחנים"): a page of its own, also opened from the semester bar of the weekly schedule
// and from the course catalog. The dates are in exams-data.js. The admin's Excel report
// (plan.js) has them on a sheet of their own.
App.exams = (() => {
  const { esc, parseYmd } = App.util, ui = App.ui, { icon, ltr } = ui, T = App.t.exams, K = App.t.common;
  const seasons = App.config.seasons, bare = c => String(c || '').replace(/^0+/, '');
  // The chosen year's exams → [{ code, name, date, day, season, shown }] by date; exams with no date yet come last.
  const list = season => ((App.examList[App.term.year()] || {})[season] || [])
    .map(([code, name, date]) => ({ code, name, date, season, day: date ? App.config.dayNames[parseYmd(date).getDay()] : '', shown: date ? date.split('-').reverse().join('/') : T.unset }))
    .sort((a, b) => (a.date || '9').localeCompare(b.date || '9') || a.code.localeCompare(b.code));
  const all = () => seasons.flatMap(s => list(s.id));
  const of = code => all().filter(x => bare(x.code) === bare(code));
  const count = () => all().length;

  App.features.register({
    id: 'exams', title: T.title, route: 'exams', icon: 'exam', roles: ['requester', 'manager', 'student'], nav: true, order: 38, live: true,
    render(el, ctx) {
      const st = ctx.state.ex = Object.assign({ q: '', mine: false }, ctx.state.ex), season = App.term.current().season;
      const me = ctx.user.lecturer, S = App.scheduling;
      const codes = new Set(me ? ctx.store.events().filter(e => S.names(e.lecturer).includes(me)).map(e => bare(e.courseCode)) : []);
      const inSeason = list(season), rows = inSeason.filter(x => ui.match(x, st.q) && (!st.mine || codes.has(bare(x.code))));
      el.innerHTML = `${ui.page({ title: T.title, sub: `${esc(App.t.term.year(App.term.longYear(App.term.year())))}. ${T.sub}` })}
        <div class="bar">${ui.seg('exs', seasons.map(s => [s.id, App.t.schedule.seasonName(s.name), list(s.id).length]), season, App.t.schedule.season)}
          <div class="searchbox">${icon('search')}<input id="ex-q" type="search" aria-label="${K.search}" placeholder="${T.ph}" value="${esc(st.q)}"></div>
          ${codes.size ? `<label class="check"><input type="checkbox" id="ex-mine"${st.mine ? ' checked' : ''}>${T.mine}</label>` : ''}</div>
        ${ui.table({ caption: T.title, rows, none: ui.empty(inSeason.length ? T.none : T.empty), cols: [{ t: K.date, cls: 'num', c: x => (x.date ? `<b>${ltr(x.shown)}</b>` : `<span class="muted">${T.unset}</span>`) }, { t: K.day, c: x => esc(x.day) },
          { t: K.courseName, c: x => esc(x.name) }, { t: K.courseNo, cls: 'num', c: x => ltr(x.code) }] })}`;
      el.querySelectorAll('[data-exs]').forEach(b => { b.onclick = () => { App.term.set({ season: b.dataset.exs }); }; });
      el.querySelector('#ex-q').oninput = e => { st.q = e.target.value; App.shell.refresh(); };
      const m = el.querySelector('#ex-mine');
      if (m) m.onchange = () => { st.mine = m.checked; App.shell.refresh(); };
    }
  });
  return { list, all, of, count };
})();
