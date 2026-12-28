// Page: the first page after signing in, made of cubes; each one opens the right page, already
// filtered. For the manager: what waits for an answer or needs fixing, the yearly plan and the
// courses. For lecturers and TAs: their next lesson, their plan, their requests and exams.
// Every number is counted from the data. The looks are the .cubes classes in css/app.css.
(() => {
  const { esc, ymd } = App.util, ui = App.ui, { icon, ltr } = ui;
  const T = App.t.home, K = App.t.common, W = App.week, C = App.courses, S = App.scheduling;
  const two = n => String(n).padStart(2, '0');

  const cube = (cls, go, body) => `<button type="button" class="cube ${cls}" data-go="${go}">${body}</button>`;
  const num = (n, label) => `<b class="fig">${n}</b><span class="lab">${label}</span>`;
  // The part that is done, as a ring; the words under it say the same.
  const ring = (a, b) => {
    const c = 2 * Math.PI * 52;
    return `<svg class="ring" viewBox="0 0 128 128" aria-hidden="true"><circle cx="64" cy="64" r="52"/>${a && b ? `<circle class="on" cx="64" cy="64" r="52" stroke-dasharray="${c * a / b} ${c}" transform="rotate(-90 64 64)"/>` : ''}<text x="64" y="74">${b ? `${a}/${b}` : '0'}</text></svg>`;
  };
  // A small cube for each page of the side menu.
  const shortcuts = (u, skip) => `<nav class="quick" aria-label="${T.quick}">${App.features.all().filter(f => f.id !== 'home' && !f.public && !skip.includes(f.id) && (typeof f.nav === 'function' ? f.nav(u) : f.nav) && App.features.allowed(f, u))
    .map(f => `<button type="button" class="cube" data-quick="${esc(f.route)}">${icon(f.icon)}<span class="lab">${esc(typeof f.title === 'function' ? f.title(u) : f.title)}</span></button>`).join('')}</nav>`;
  const sub = () => (App.planbConfig ? esc(App.t.app.year(App.planbConfig.planYearName)) : '');
  function wire(el, ctx, go) {
    el.querySelectorAll('[data-go]').forEach(b => { b.onclick = go[b.dataset.go] || (() => ctx.go(b.dataset.go)); });
    el.querySelectorAll('[data-quick]').forEach(b => { b.onclick = () => ctx.go(b.dataset.quick); });
  }

  function boss(el, ctx) {
    const items = S.items(), issues = S.issues(items), plan = App.plan && App.plan.summary(), st = ctx.state;
    const n = { requests: ctx.store.requests().filter(r => r.status === 'pending').length, planWaiting: plan ? plan.waiting : 0, multi: plan ? plan.multi : 0, unplaced: ctx.store.unplaced().length };
    ['banned', 'clash', 'lecturer', 'missing'].forEach(k => { n[k] = items.filter(x => issues.get(x.id)?.[k]).length; });
    // Opens the schedule on the season that has the problem.
    const toIssue = k => () => { const x = items.find(i => issues.get(i.id)?.[k]); Object.assign(st, { season: S.seasonOf(x) || 'winter', semester: W.semOf(x) === W.NONE ? W.NONE : 'all', f: { issue: k } }); ctx.go('schedule'); };
    const go = { requests: () => { st.rq = { tab: 'pending' }; ctx.go('requests'); }, planWaiting: () => { st.pl = { status: 'waiting' }; ctx.go('plan'); }, multi: () => { st.pl = { status: 'multi' }; ctx.go('plan'); }, unplaced: () => ctx.go('schedule'),
      banned: toIssue('banned'), clash: toIssue('clash'), lecturer: toIssue('lecturer'), missing: toIssue('missing'), unscheduled: () => { st.co = { sched: 'no' }; ctx.go('courses'); } };
    const todo = ['requests', 'planWaiting', 'banned', 'clash', 'lecturer', 'missing', 'multi', 'unplaced'].filter(k => n[k]);
    const all = App.catalog.courses(), sess = S.sessionCount(), runs = S.runs(items.filter(x => x.kind === 'booked')).length, placed = all.filter(c => sess.has(c.code)).length;
    el.innerHTML = `${ui.page({ title: T.title, sub: sub() })}<div class="cubebox"><div class="cubes">
      <section class="cube big${App.plan ? '' : ' full'}"><h2>${T.todo}</h2><b class="fig">${todo.reduce((k, x) => k + n[x], 0)}</b>${todo.length ? `<div class="in">${todo.map(k => `<button type="button" data-go="${k}">${num(n[k], T.items[k](n[k]))}</button>`).join('')}</div>` : `<p>${T.nothing}</p>`}</section>
      ${App.plan ? cube('sky tall', 'plan', `<h2>${T.planProgress}</h2>${plan ? `${ring(plan.submitted, plan.lecturers)}<span class="lab">${T.planSent(plan.submitted, plan.lecturers)}</span>` : `<span class="lab">${K.loading}</span>`}`) : ''}
      ${cube('w2', 'schedule', num(runs, T.sessions))}
      ${cube('w4', 'unscheduled', `<span class="pair"><span>${num(placed, T.scheduled)}</span><span>${num(all.length - placed, T.unscheduled)}</span></span><span class="split" aria-hidden="true"><i style="flex:${placed}"></i><i style="flex:${all.length - placed}"></i></span>`)}
      ${shortcuts(ctx.user, ['requests', 'settings'])}</div></div>`;
    wire(el, ctx, go);
  }

  // The first lesson that did not end yet; the week repeats, so after the last one comes the first.
  function nextOf(runs) {
    const now = new Date(), key = (d, t) => d + t, at = key(now.getDay(), `${two(now.getHours())}:${two(now.getMinutes())}`);
    return runs.find(r => key(r.day, r.items[r.items.length - 1].end) > at) || runs[0];
  }

  function own(el, ctx) {
    const u = ctx.user, me = u.lecturer || u.name, seasons = App.config.seasons, spring = [2, 3, 4, 5, 6, 7].includes(new Date().getMonth());
    const items = S.items().filter(x => x.kind === 'booked' && S.names(x.lecturer).includes(me)), codes = new Set(items.map(x => x.courseCode));
    // This time of the year's lessons, or the other season's when there are none.
    const bySeason = id => items.filter(x => S.inSeason(x, id)), order = seasons.slice().sort((a, b) => ((b.id === 'spring') === spring) - ((a.id === 'spring') === spring));
    const season = order.find(s => bySeason(s.id).length) || order[0], mine = bySeason(season.id);
    const runs = S.runs(mine).sort((a, b) => a.day - b.day || a.start - b.start), next = nextOf(runs);
    const waiting = ctx.store.requests().filter(r => r.requesterId === u.id && r.status === 'pending').length;
    const plan = App.can('plan.submit') && App.plan ? App.plan.mine(u) : null, showPlan = App.can('plan.submit') && App.plan, count = s => plan.rows.filter(r => (r.status || '') === s).length;
    const exam = App.exams && App.exams.all().filter(x => codes.has(x.code) && x.date >= ymd(new Date())).sort((a, b) => a.date.localeCompare(b.date))[0];
    el.innerHTML = `${ui.page({ title: T.hello(u.name), sub: sub() })}<div class="cubebox"><div class="cubes">
      <section class="cube big${showPlan ? '' : ' full'}"><h2>${T.next}</h2>${next ? `<div><b class="name">${esc(next.items[0].c.name)}</b><p>${esc(T.onDay(W.dayName(next.day)))}, ${ltr(S.runTime(next))}, ${esc(S.roomName(next.items[0].resourceId))} · ${esc(App.t.schedule.seasonName(season.name))}</p></div>
        <div class="in"><div>${num(runs.length, T.lessons(runs.length))}</div><div>${num(mine.length, T.hours(mine.length))}</div><div>${num(new Set(mine.map(x => x.courseCode)).size, T.courses(new Set(mine.map(x => x.courseCode)).size))}</div></div>` : `<p>${T.noMyWeek}</p>`}</section>
      ${showPlan ? cube('sky tall', 'plan', `<h2>${T.myPlan}</h2>${plan ? `${ring(count('approved'), plan.rows.length)}<span class="lab">${plan.draft ? T.planDraft : plan.rows.length ? T.planState(count('approved'), count(''), count('rejected')) : T.planNone}</span>` : `<span class="lab">${K.loading}</span>`}`) : ''}
      ${cube(App.exams ? 'w3' : 'w6', 'requests', num(waiting, T.reqWait(waiting)))}
      ${App.exams ? cube('w3', 'exams', exam ? num(ltr(exam.shown.slice(0, 5)), `${T.nextExam}: ${esc(exam.name)}`) : num(0, T.noExams)) : ''}
      ${shortcuts(u, [])}</div></div>`;
    wire(el, ctx, {});
  }

  App.features.register({
    id: 'home', title: T.title, route: 'home', icon: 'home', roles: ['manager', 'requester'], nav: true, order: 5, live: true,
    render(el, ctx) { if (ctx.user.roles.includes('manager')) boss(el, ctx); else own(el, ctx); }
  });
})();
