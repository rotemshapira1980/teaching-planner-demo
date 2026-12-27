// Page: the first page after signing in. For the manager: what waits for an answer or needs
// fixing, each line leading to the right page already filtered. For lecturers and TAs: their
// week, their yearly plan and their requests. Every number is counted from the data.
(() => {
  const { esc } = App.util, ui = App.ui, { icon, ltr } = ui;
  const T = App.t.home, W = App.week, C = App.courses, S = App.scheduling;
  const ago = (a, b) => String(b.at).localeCompare(String(a.at));

  function boss(el, ctx) {
    const items = S.items(), issues = S.issues(items), plan = App.plan && App.plan.summary(), st = ctx.state;
    const n = { requests: ctx.store.requests().filter(r => r.status === 'pending').length, planWaiting: plan ? plan.waiting : 0, multi: plan ? plan.multi : 0, unplaced: ctx.store.unplaced().length };
    ['banned', 'clash', 'lecturer', 'missing'].forEach(k => { n[k] = items.filter(x => issues.get(x.id)?.[k]).length; });
    // Opens the schedule on the season that has the problem.
    const toIssue = k => () => { const x = items.find(i => issues.get(i.id)?.[k]); Object.assign(st, { season: S.seasonOf(x) || 'winter', semester: W.semOf(x) === W.NONE ? W.NONE : 'all', f: { issue: k } }); ctx.go('schedule'); };
    const go = { requests: () => { st.rq = { tab: 'pending' }; ctx.go('requests'); }, planWaiting: () => { st.pl = { status: 'waiting' }; ctx.go('plan'); }, multi: () => { st.pl = { status: 'multi' }; ctx.go('plan'); }, unplaced: () => ctx.go('schedule'),
      banned: toIssue('banned'), clash: toIssue('clash'), lecturer: toIssue('lecturer'), missing: toIssue('missing') };
    const todo = ['requests', 'planWaiting', 'banned', 'clash', 'lecturer', 'missing', 'multi', 'unplaced'].filter(k => n[k]);
    const all = App.catalog.courses(), sess = S.sessionCount(), runs = S.runs(items.filter(x => x.kind === 'booked'));
    const noTeacher = new Set(items.filter(x => x.kind === 'booked' && x.c.type === 'הרצאה' && !x.c.lecturer).map(x => x.courseCode)).size;
    const log = [...ctx.store.requests().map(r => (r.decidedAt ? { at: r.decidedAt, text: T.gotReq(C.info(r).name, App.t.status[r.status]) } : { at: r.createdAt, text: T.sentReq(r.requesterName, C.info(r).name) })), ...(plan ? plan.sent.map(p => ({ at: p.at, text: T.sentPlan(p.name) })) : [])].filter(x => x.at).sort(ago).slice(0, 6);
    el.innerHTML = `${ui.page({ title: T.title })}<div class="cols"><div>
      <section class="panel"><h2>${T.todo}</h2>${todo.length ? `<ul class="todo">${todo.map(k => `<li><button type="button" data-go="${k}" class="${k === 'banned' || k === 'clash' ? 'bad' : ''}"><b>${n[k]}</b><span>${T.items[k]}</span>${icon('next')}</button></li>`).join('')}</ul>` : `<p class="muted">${T.nothing}</p>`}</section>
      ${plan ? `<section class="panel"><div class="phead"><h2>${T.planProgress}</h2><button type="button" class="link" data-go="plan">${T.openPlan}</button></div><p>${T.planSent(plan.submitted, plan.lecturers)}</p><div class="meter" role="img" aria-label="${T.planSent(plan.submitted, plan.lecturers)}"><i style="width:${plan.lecturers ? Math.round(100 * plan.submitted / plan.lecturers) : 0}%"></i></div>
        ${plan.missing.length ? `<details><summary class="muted">${T.missing(plan.missing.length)}</summary><p class="names">${plan.missing.map(x => `<span>${esc(x)}</span>`).join('')}</p></details>` : ''}</section>` : ''}</div>
      <div><section class="panel"><h2>${T.state}</h2><ul class="todo">${[['sessions', runs.length], ['scheduled', all.filter(c => sess.has(c.code)).length], ['unscheduled', all.filter(c => !sess.has(c.code)).length], ['noTeacher', noTeacher]].map(([k, v]) => `<li><button type="button" data-go="${k}"><b>${v}</b><span>${T[k]}</span>${icon('next')}</button></li>`).join('')}</ul></section>
      <section class="panel"><h2>${T.recent}</h2>${log.length ? `<ul class="log">${log.map(x => `<li>${esc(x.text)}<small>${esc(ui.dateTime(x.at))}</small></li>`).join('')}</ul>` : `<p class="muted">${T.noRecent}</p>`}</section></div></div>`;
    Object.assign(go, { plan: () => ctx.go('plan'), sessions: () => ctx.go('schedule'), scheduled: () => { st.co = { sched: 'yes' }; ctx.go('courses'); }, unscheduled: () => { st.co = { sched: 'no' }; ctx.go('courses'); }, noTeacher: () => (n.missing ? toIssue('missing')() : ctx.go('schedule')) });
    el.querySelectorAll('[data-go]').forEach(b => { b.onclick = go[b.dataset.go]; });
  }

  function own(el, ctx) {
    const u = ctx.user, me = u.lecturer || u.name, st = ctx.state, now = App.config.seasons;
    const items = S.items().filter(x => x.kind === 'booked' && S.names(x.lecturer).includes(me)), codes = new Set(items.map(x => x.courseCode));
    const season = st.hs || (now.find(s => items.some(x => S.inSeason(x, s.id))) || now[0]).id;
    const runs = S.runs(items.filter(x => S.inSeason(x, season))).sort((a, b) => a.day - b.day || a.start - b.start);
    const mine = ctx.store.requests().filter(r => r.requesterId === u.id).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    const plan = App.can('plan.submit') && App.plan ? App.plan.mine(u) : null, exams = App.exams ? App.exams.all().filter(x => codes.has(x.code) && x.date) : [];
    el.innerHTML = `${ui.page({ title: T.hello(u.name), actions: `<button type="button" data-go="request">${icon('plus')}${T.newReq}</button>` })}<div class="cols"><div>
      <section class="panel"><div class="phead"><h2>${T.myWeek}</h2>${ui.seg('hs', now.map(s => [s.id, s.name]), season, App.t.schedule.season)}</div>
        ${W.days().filter(d => runs.some(r => r.day === d)).map(d => `<div class="dayrow"><h3>${esc(W.dayName(d))}</h3><div>${runs.filter(r => r.day === d).map(r => `<p>${ltr(S.runTime(r))} · <b>${esc(r.items[0].c.name)}</b> <span class="muted">${esc([r.items[0].c.type, S.roomName(r.items[0].resourceId)].join(' · '))}</span></p>`).join('')}</div></div>`).join('') || `<p class="muted">${T.noMyWeek}</p>`}
        <p style="margin-top:12px"><button type="button" class="link" data-go="schedule">${T.fullWeek}</button></p></section></div>
      <div>${plan ? `<section class="panel"><h2>${T.myPlan}</h2><p>${plan.draft ? T.planDraft : plan.rows.length ? T.planState(plan.rows.filter(r => r.status === 'approved').length, plan.rows.filter(r => !r.status).length, plan.rows.filter(r => r.status === 'rejected').length) : T.planNone}</p><p style="margin-top:12px"><button type="button" class="${plan.rows.length && !plan.draft ? 'ghost' : ''}" data-go="plan">${T.openPlan}</button></p></section>` : ''}
        <section class="panel"><h2>${T.myReq}</h2>${mine.length ? `<ul class="log">${mine.slice(0, 4).map(r => `<li>${ui.chip(r.status)} ${esc(C.info(r).name)}<small>${esc(W.dayName(r.day))} ${ltr(r.start)}</small></li>`).join('')}</ul><p style="margin-top:12px"><button type="button" class="link" data-go="requests">${T.allReq}</button></p>` : `<p class="muted">${T.noReq}</p>`}</section>
        ${codes.size && App.exams ? `<section class="panel"><h2>${T.myExams}</h2>${exams.length ? `<ul class="log">${exams.map(x => `<li><b>${esc(x.name)}</b><small>${esc(x.day)}, ${ltr(x.shown)}</small></li>`).join('')}</ul>` : `<p class="muted">${T.noExams}</p>`}</section>` : ''}</div></div>`;
    el.querySelectorAll('[data-go]').forEach(b => { b.onclick = () => ctx.go(b.dataset.go); });
    el.querySelectorAll('[data-hs]').forEach(b => { b.onclick = () => { st.hs = b.dataset.hs; App.shell.refresh(); }; });
  }

  App.features.register({
    id: 'home', title: T.title, route: 'home', icon: 'home', roles: ['manager', 'requester'], nav: true, order: 5, live: true,
    render(el, ctx) { if (ctx.user.roles.includes('manager')) boss(el, ctx); else own(el, ctx); }
  });
})();
