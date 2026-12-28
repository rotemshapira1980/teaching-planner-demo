// Everything a page can do that others see: send a request, answer one, change bookings and
// courses. Each checks the permission first. Where the result is kept is decided outside:
// `App.actions.remote` (planb/web/features.js) sends requests and answers to GitHub when the
// site is online; without it they are saved in the store, which App.sync writes to the files.
App.actions = (() => {
  const T = App.t, W = App.week;
  const need = p => { if (!App.can(p)) throw new Error(T.common.noPermission); };
  const api = {
    remote: () => null,

    // The same person, course and hour, still waiting: a second click or a second tab.
    isDuplicate: q => App.store.requests().some(r => r.status === 'pending' && r.requesterId === q.requesterId && r.courseCode === q.courseCode && r.type === q.type
      && r.day === q.day && r.start === q.start && W.semOf(r) === W.semOf(q)),

    async sendRequest(built) {
      need('request.create');
      if (!App.term.canSend()) throw new Error(T.term.isClosed(App.term.name()));
      const { year, season } = App.term.current();
      built = { ...built, year, season };
      if (api.isDuplicate(built)) throw new Error(T.request.twice);
      const u = App.auth.user(), remote = api.remote();
      const r = { ...built, requesterName: u.name, status: 'pending', createdAt: new Date().toISOString() };
      if (remote) await remote.request(built, r);
      App.store.addRequest(remote ? { ...r, sending: true } : r);
    },

    bookingFrom(r) {
      const c = App.courses.info(r);
      return { id: 'ev-' + r.id, year: r.year, season: r.season, semester: W.semOf(r), day: r.day, start: r.start, end: r.end, resourceId: r.resourceId,
        courseCode: c.code, courseName: c.name, credits: c.credits, type: c.type, lecturer: c.lecturer || r.requesterName };
    },
    // Is a request still fine to approve? → { error } | { warning } | {}
    checkRequest: r => App.scheduling.check({ day: r.day, first: (W.slotOf(r.start) || { i: -1 }).i, len: 1, semester: W.semOf(r), courseCode: r.courseCode,
      resourceId: r.resourceId, type: r.type, lecturer: r.lecturer }, [r.id]),

    async decide(id, approve) {
      need('request.decide');
      const r = App.store.requests().find(x => x.id === id);
      if (!r || r.status !== 'pending') throw new Error(T.requests.gone);
      if (approve) { const { error } = api.checkRequest(r); if (error) throw new Error(error); }
      const booking = approve ? api.bookingFrom(r) : null, remote = api.remote();
      if (remote) await remote.decide(r, booking);
      else if (booking) App.store.addEvent(booking, { record: false });
      App.store.updateRequest(id, { status: approve ? 'approved' : 'rejected', decidedAt: new Date().toISOString(), ...(remote ? { sending: true } : {}) });
    },

    changeBookings(patches, remove, add) { need('schedule.edit'); App.store.changeEvents(patches, remove, add); },
    undo() { need('schedule.edit'); if (App.store.undo()) App.shell.toast(T.schedule.undone); },
    saveCourse(c) { need('courses.edit'); App.store.upsertCourses([c]); },
    saveCourses(list) { need('courses.edit'); return App.store.upsertCourses(list); },
    removeCourse(code) { need('courses.edit'); App.store.removeCourse(code); }
  };
  return api;
})();
