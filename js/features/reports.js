// Page: files to download, and the credits of each lecturer.
(() => {
  const { esc } = App.util, ui = App.ui, { icon } = ui, T = App.t.reports, K = App.t.common;
  App.features.register({
    id: 'reports', title: T.title, route: 'reports', icon: 'report', roles: ['manager'], nav: true, order: 45, live: true,
    render(el, ctx) {
      const st = ctx.state.rp = Object.assign({ q: '' }, ctx.state.rp), fmt = n => (n == null ? '' : String(Math.round(n * 10) / 10));
      const words = ui.plain(st.q).split(' '), rows = App.scheduling.credits().filter(L => words.every(w => ui.plain(L.name).includes(w)));
      const groups = App.config.seasons.map(s => [s.id, s.name]), year = App.term.longYear(App.term.year());
      const item = (id, title, sub, off) => `<li><div><h3>${title}</h3><p>${sub}</p></div><button type="button" class="${id === 'excel' ? '' : 'ghost'}" data-get="${id}" aria-label="${T.get}: ${title}"${off ? ' disabled' : ''}>${icon('download')}${T.get}</button></li>`;
      el.innerHTML = `${ui.page({ title: T.title, sub: `${esc(App.t.term.year(year))}. ${T.sub}` })}
        <div class="panel"><ul class="rows">${App.plan ? item('excel', T.excel, App.plan.reportReady() ? T.excelSub : T.nothing, !App.plan.reportReady()) : ''}${item('csv', T.csv, T.csvSub(esc(App.term.name())))}${item('cat', T.cat, T.catSub)}</ul></div>
        <section class="section"><div class="phead"><div><h2>${T.credits}</h2><p class="muted small">${T.creditsSub}</p></div><div class="searchbox">${icon('search')}<input id="rp-q" type="search" aria-label="${T.ph}" placeholder="${T.ph}" value="${esc(st.q)}"></div></div>
        ${ui.table({ caption: T.credits, rows, none: ui.empty(T.nothing), cols: [{ t: K.lecturer, c: L => `<button type="button" class="link" data-lec="${esc(L.name)}">${esc(L.name)}</button>` },
          ...groups.map(([id, name]) => ({ t: name, cls: 'num', c: L => fmt(L.groups[id]) || `<span class="muted">${K.none}</span>` })), { t: T.total, cls: 'num', c: L => `<b>${fmt(L.total)}</b>` }] })}</section>`;
      const get = { excel: () => App.plan.downloadReport(), csv: () => ui.downloadCsv(`events-${App.term.id(App.term.current())}.csv`, App.csv.stringify(ctx.store.events())), cat: () => ui.downloadCsv('courses.csv', App.csv.stringifyCourses(ctx.store.courses())) };
      el.querySelectorAll('[data-get]').forEach(b => { b.onclick = get[b.dataset.get]; });
      el.querySelector('#rp-q').oninput = e => { st.q = e.target.value; App.shell.refresh(); };
      el.querySelectorAll('[data-lec]').forEach(b => { b.onclick = () => {
        const e = [...ctx.store.events(), ...ctx.store.yearEvents()].find(x => App.scheduling.lecturerOf(x) === b.dataset.lec);
        App.term.set({ season: e.season });
        Object.assign(ctx.state, { season: e.season, semester: 'all', f: { lecturer: App.scheduling.names(b.dataset.lec)[0] } });
        ctx.go('schedule');
      }; });
    }
  });
})();
