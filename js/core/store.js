// Data access layer. Same method names the real API client will have, so
// swapping localStorage for fetch('/api/...') changes only this file.
App.store = (() => {
  const KEY = 'demo.scheduler.week.v1';
  const OLD = 'demo.scheduler.v1';          // date-based data saved by the first prototype
  let db = null;

  // Turn dated bookings and requests into weekly ones (weekday + slot).
  function fromDated(old) {
    const seen = new Set();
    const conv = x => {
      const s = App.week.slotAt(x.start);
      if (!s || !x.date) return null;
      const { date, ...rest } = x;
      return { ...rest, day: App.util.parseYmd(date).getDay(), start: s.start, end: s.end };
    };
    const once = (e, label) => { const k = [e.resourceId, e.day, e.start, label].join('|'); return !seen.has(k) && seen.add(k); };
    return {
      events: (old.events || []).map(conv).filter(e => e && once(e, e.title)),
      requests: (old.requests || []).map(conv).filter(Boolean),
      outbox: old.outbox || [],
      ruleState: {}
    };
  }

  function load() {
    if (db) return db;
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) db = JSON.parse(raw);
      else { const old = localStorage.getItem(OLD); if (old) db = fromDated(JSON.parse(old)); }
    } catch (e) { db = null; }
    if (!db || !Array.isArray(db.events)) db = App.seed();
    // Data saved before courses existed: title → course name, owner → lecturer.
    const upgrade = x => {
      if (x.courseName === undefined && x.title !== undefined) x.courseName = x.title;
      if (x.lecturer === undefined && x.owner !== undefined) x.lecturer = x.owner;
      delete x.title; delete x.owner;
      return x;
    };
    db.events.forEach(upgrade);
    db.courses = Array.isArray(db.courses) ? db.courses : App.seed().courses;
    db.requests = db.requests || [];
    // Drop the made-up sample courses of the first prototype, with their bookings and requests.
    const sample = new Set(App.seed.SAMPLE_CODES || []);
    db.courses = db.courses.filter(c => !sample.has(c.code));
    db.events = db.events.filter(e => !sample.has(e.courseCode));
    db.requests = db.requests.filter(r => !sample.has(r.courseCode));
    db.ruleState = db.ruleState || {};
    db.outbox = db.outbox || [];
    // Courses from an imported file that are not in the week yet (see App.csv parse → skipped).
    db.unplaced = db.unplaced || [];
    [db.events, db.requests, db.unplaced].forEach(l => l.forEach(App.term.stamp));
    // Bookings saved before sessions had a group get one (App.week.assignGroups).
    App.week.assignGroups(db.events);
    persist();
    return db;
  }
  function persist() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* memory only */ } }
  function save() { persist(); App.bus.emit('data'); }
  // A local change to events: saved here, then pushed to the CSV file by App.sync.
  function eventsChanged(ids) { save(); App.bus.emit('events-changed', ids); }

  // The chosen term (App.term): what the pages see and what a new row belongs to.
  const here = list => { const t = App.term.current(); return list.filter(x => App.term.is(x, t)); };
  const others = list => { const t = App.term.current(); return list.filter(x => !App.term.is(x, t)); };
  const own = x => (x.year && x.season ? x : Object.assign(x, { year: App.term.current().year, season: App.term.current().season }));

  // Undo keeps snapshots of the term's bookings before each change made on the schedule.
  // Each term has its own, so undoing never changes a semester that is not on the screen.
  const undo = [];
  const snap = () => { undo.push({ term: App.term.id(App.term.current()), list: JSON.stringify(here(load().events)) }); if (undo.length > 50) undo.shift(); };
  const lastUndo = () => { const t = App.term.id(App.term.current()); return undo.map(u => u.term).lastIndexOf(t); };

  return {
    events: () => here(load().events),
    yearEvents: () => { const y = App.term.year(); return load().events.filter(e => e.year === y); },
    // Every term: the whole file, for saving and syncing it.
    allEvents: () => load().events,
    allRequests: () => load().requests,
    courses: () => load().courses,
    // Add courses, or update ones with the same number. `onlyNew` keeps the
    // catalog's entry when a course is already there (used for bookings files).
    upsertCourses(list, { onlyNew = false } = {}) {
      const all = load().courses;
      let added = 0, updated = 0;
      for (const c of list) {
        const old = all.find(x => x.code === c.code);
        if (!old) { all.push({ code: c.code, name: c.name || '', credits: c.credits ?? null, offered: c.offered || '' }); added++; }
        else if (!onlyNew) {
          if (c.name) old.name = c.name;
          if (c.credits != null) old.credits = c.credits;
          if (c.offered !== undefined) old.offered = c.offered;
          updated++;
        }
      }
      all.sort((a, b) => a.code.localeCompare(b.code));
      save();
      return { added, updated };
    },
    removeCourse(code) { db.courses = load().courses.filter(c => c.code !== code); save(); },
    requests: () => here(load().requests),
    outbox: () => load().outbox,
    ruleState: () => load().ruleState,
    addEvent(e, { record = true } = {}) { if (record) snap(); if (!e.group) e.group = e.id; load().events.push(own(e)); eventsChanged([e.id]); },
    updateEvent(id, patch) {
      const e = load().events.find(x => x.id === id);
      if (!e) return null;
      snap();
      Object.assign(e, patch);
      eventsChanged([id]);
      return e;
    },
    removeEvent(id) {
      if (!load().events.some(x => x.id === id)) return;
      snap();
      db.events = db.events.filter(x => x.id !== id);
      eventsChanged([id]);
    },
    // Several changes as one step (one Undo): patches = { id: patch }, remove = [ids], add = [events].
    changeEvents(patches = {}, remove = [], add = []) {
      const ids = [...Object.keys(patches), ...remove, ...add.map(e => e.id)];
      if (!ids.length) return;
      snap();
      load().events.forEach(e => { if (patches[e.id]) Object.assign(e, patches[e.id]); });
      if (remove.length) db.events = db.events.filter(e => !remove.includes(e.id));
      db.events.push(...add.map(own));
      eventsChanged(ids);
    },
    canUndo: () => lastUndo() >= 0,
    undo() {
      const i = lastUndo();
      if (i < 0) return false;
      const prev = JSON.parse(undo.splice(i, 1)[0].list);
      const ids = new Set([...here(load().events), ...prev].map(e => e.id));
      db.events = [...others(db.events), ...prev];
      eventsChanged([...ids]);
      return true;
    },
    // Events read from the CSV file replace the local list (no push back).
    replaceEvents(list) { list.forEach(App.term.stamp); App.week.assignGroups(list); load().events = list; save(); },
    unplaced: () => here(load().unplaced),
    setUnplaced(list) { const t = App.term.current(); db.unplaced = [...others(load().unplaced), ...list.map(u => ({ ...u, year: t.year, season: t.season }))]; save(); },
    dropUnplaced(id) { const t = App.term.current(); db.unplaced = load().unplaced.filter(u => u.id !== id || !App.term.is(u, t)); save(); },
    // Events imported by the person replace the chosen term's and are pushed to the file.
    // An id that another term already uses (a schedule copied from it) gets a new one.
    importEvents(list) {
      snap();
      const t = App.term.current(), keep = others(load().events), taken = new Set(keep.map(e => e.id));
      const mine = list.map(e => ({ ...e, id: taken.has(e.id) ? App.util.uid('ev') : e.id, year: t.year, season: t.season }));
      const ids = new Set([...here(db.events), ...mine].map(e => e.id));
      db.events = [...keep, ...mine];
      eventsChanged([...ids]);
    },
    // Requests read from the shared file replace the whole list.
    replaceRequests(list) { load().requests = list.map(App.term.stamp); save(); },
    addRequest(r) { load().requests.push(own(r)); save(); },
    updateRequest(id, patch) { const r = load().requests.find(x => x.id === id); if (r) Object.assign(r, patch); save(); return r; },
    sendMail(m) { load().outbox.unshift({ id: App.util.uid('mail'), at: new Date().toISOString(), ...m }); save(); },
    setRule(id, on) { load().ruleState[id] = on; save(); },
    // Reset requests and settings. When a CSV file is connected, its events are kept.
    reset() {
      const before = load().events;
      const keep = App.sync && App.sync.mode() === 'file' ? before : null;
      const courses = load().courses;
      db = App.seed();
      if (courses.length) db.courses = courses;      // the course catalog survives a reset
      undo.length = 0;
      if (keep) { db.events = keep; save(); } else eventsChanged([...new Set([...before, ...db.events].map(e => e.id))]);
    }
  };
})();
