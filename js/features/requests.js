// Page: scheduling requests. The manager sees everyone's, waiting ones first, and approves or
// rejects after a new check against the schedule; everyone else sees their own.
(() => {
  const { esc } = App.util, ui = App.ui, { icon, ltr } = ui;
  const T = App.t.requests, K = App.t.common, W = App.week, C = App.courses;
  const waiting = () => App.store.requests().filter(r => r.status === 'pending').length;
  const course = r => { const c = C.info(r); return `<b>${esc(c.name || K.none)}</b><small>${ltr(c.code)} · ${esc(C.requestType(c.type))}</small>`; };
  const time = r => `${esc(W.dayName(r.day))} ${ltr(r.start + '–' + r.end)}`;

  async function decide(id, approve, ctx) {
    const r = ctx.store.requests().find(x => x.id === id);
    if (!r) return;
    if (approve) {
      const { error, warning } = App.actions.checkRequest(r);
      if (error) return ctx.toast(T.cant(error));
      if (warning && !await ui.confirm({ title: T.warn, text: warning, ok: T.warnGo })) return;
    } else if (!await ui.confirm({ title: T.rejectQ, text: `${C.info(r).name}, ${W.label(r)}, ${r.requesterName}`, ok: T.reject, danger: true })) return;
    document.querySelectorAll('[data-a]').forEach(b => { b.disabled = true; });
    try { await App.actions.decide(id, approve); ctx.toast(approve ? T.approved : T.rejected); }
    catch (e) { ctx.toast(K.notSaved(e.message)); }
    App.shell.refresh();
  }

  function details(r, ctx) {
    const c = C.info(r), can = r.status === 'pending' && App.can('request.decide');
    const res = can ? App.actions.checkRequest(r) : {};
    const d = ui.dialog({ title: c.name || T.details, sub: T.details, side: true,
      body: `<div>${ui.chip(r.status)}</div><dl class="facts"><dt>${K.courseNo}</dt><dd>${ltr(c.code)}</dd><dt>${K.credits}</dt><dd>${esc(C.fmtCredits(c.credits))}</dd><dt>${K.type}</dt><dd>${esc(C.requestType(c.type))}</dd><dt>${K.time}</dt><dd>${time(r)}</dd><dt>${K.semester}</dt><dd>${esc(W.semName(W.semOf(r)))}</dd>
        <dt>${K.lecturer}</dt><dd>${esc(r.lecturer || K.none)}</dd><dt>${T.who}</dt><dd>${esc(r.requesterName)}</dd><dt>${T.sentAt}</dt><dd>${esc(ui.dateTime(r.createdAt))}</dd>${r.purpose ? `<dt>${K.notes}</dt><dd>${esc(r.purpose)}</dd>` : ''}</dl>
        ${can ? `<div><h3>${T.checks}</h3><div class="note ${res.error ? 'bad' : res.warning ? 'warn' : 'ok'}" style="margin-top:8px">${icon(res.error || res.warning ? 'warn' : 'check')}<p>${esc(res.error || res.warning || T.clean)}</p></div></div>` : ''}`,
      foot: can ? `<button type="button" class="ghost danger start" data-no>${T.reject}</button><button type="button" data-yes${res.error ? ' disabled' : ''}>${T.approve}</button>` : '' });
    if (!can) return;
    d.$('[data-no]').onclick = () => { d.close(); decide(r.id, false, ctx); };
    d.$('[data-yes]').onclick = () => { d.close(); decide(r.id, true, ctx); };
  }

  App.features.register({
    id: 'requests', route: 'requests', icon: 'inbox', roles: ['requester', 'manager'], nav: true, order: 30, live: true,
    title: u => (u && u.roles.includes('manager') ? T.inbox : T.mine),
    badge: u => (u.roles.includes('manager') ? waiting() : 0),
    render(el, ctx) {
      const boss = App.can('request.decide'), st = ctx.state.rq = Object.assign({ tab: boss ? 'pending' : 'all', q: '' }, ctx.state.rq);
      const all = ctx.store.requests().filter(r => boss || r.requesterId === ctx.user.id);
      const words = ui.plain(st.q).split(' ').filter(Boolean);
      const found = all.filter(r => { const c = C.info(r), t = ui.plain([c.name, c.code, r.lecturer, r.requesterName].join(' ')); return words.every(w => t.includes(w)); });
      // Waiting: the oldest first. Answered: the newest first.
      const rows = found.filter(r => st.tab === 'all' || r.status === st.tab).sort((a, b) => (st.tab === 'pending' ? 1 : -1) * String(a.decidedAt || a.createdAt).localeCompare(String(b.decidedAt || b.createdAt)));
      el.innerHTML = `${ui.page({ title: boss ? T.inbox : T.mine, sub: `${esc(App.t.term.head(App.term.name()))}. ${boss ? T.inboxSub : T.mineSub}`, actions: `<button type="button" class="${boss ? 'ghost' : ''}" id="new">${icon('plus')}${App.t.request.title}</button>` })}
        <div class="bar">${ui.seg('tab', [...['pending', 'approved', 'rejected'].map(s => [s, App.t.status[s], found.filter(r => r.status === s).length]), ['all', K.all]], st.tab, K.status)}
          <div class="searchbox end">${icon('search')}<input id="rq-q" type="search" aria-label="${K.search}" placeholder="${T.ph}" value="${esc(st.q)}"></div></div>
        ${ui.table({ caption: boss ? T.inbox : T.mine, rows, none: ui.empty(T.none[st.tab]), cols: [
          { t: K.course, c: course }, { t: T.when, c: r => `<span>${time(r)}<small>${esc(W.semName(W.semOf(r)))}</small></span>` }, { t: K.lecturer, c: r => esc(r.lecturer || K.none) },
          ...(boss ? [{ t: T.who, c: r => esc(r.requesterName) }] : []), { t: T.sentAt, cls: 'num', c: r => esc(ui.dateTime(r.createdAt)) }, { t: K.status, c: r => ui.chip(r.status) },
          { t: '', cls: 'act', c: r => `<span class="rowacts">${boss && r.status === 'pending' ? `<button type="button" class="compact" data-a="approve" data-id="${esc(r.id)}" aria-label="${T.approve}: ${esc(C.info(r).name)}">${T.approve}</button><button type="button" class="ghost compact" data-a="reject" data-id="${esc(r.id)}" aria-label="${T.reject}: ${esc(C.info(r).name)}">${T.reject}</button>` : ''}<button type="button" class="ghost compact" data-view="${esc(r.id)}" aria-label="${T.view}: ${esc(C.info(r).name)}">${T.view}</button></span>` }] })}`;
      el.querySelector('#new').onclick = () => ctx.go('request');
      el.querySelector('#rq-q').oninput = e => { st.q = e.target.value; App.shell.refresh(); };
      el.querySelectorAll('[data-tab]').forEach(b => { b.onclick = () => { st.tab = b.dataset.tab; App.shell.refresh(); }; });
      el.querySelectorAll('[data-a]').forEach(b => { b.onclick = () => decide(b.dataset.id, b.dataset.a === 'approve', ctx); });
      el.querySelectorAll('[data-view]').forEach(b => { b.onclick = () => details(all.find(r => r.id === b.dataset.view), ctx); });
    }
  });
})();
