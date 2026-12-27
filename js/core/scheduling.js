// The schedule's own logic, with no page in it: sessions, conflicts, credits, and the checks
// made before a booking is saved. Used by the schedule, the overview, the requests and the tests.
App.scheduling = (() => {
  const W = App.week, C = App.courses, T = App.t.schedule;
  const lecturerOf = x => (x.lecturer || '').trim();
  // One booking may name several lecturers: "name, name".
  const names = s => String(s || '').split(',').map(n => n.trim().replace(/\s+/g, ' ')).filter(Boolean);
  const roomName = id => (App.config.resources.find(r => r.id === id) || { name: id }).name;

  // Bookings and waiting requests, each with its course details (c) and kind.
  const items = () => [
    ...App.store.events().map(e => ({ ...e, kind: 'booked', c: C.info(e) })),
    ...App.store.requests().filter(r => r.status === 'pending').map(r => ({ ...r, kind: 'pending', c: C.info(r) }))];

  // The season something is surely in, or '' (an elective not marked, or no semester).
  const seasonOf = x => (W.semOf(x) === W.ELECTIVE ? C.offered(x.courseCode) : W.semOf(x) === W.NONE ? '' : W.seasonOf(W.semOf(x)).id);
  // Is it shown under this season? One with no known season is shown under both.
  const inSeason = (x, id) => W.semOf(x) !== W.NONE && (!seasonOf(x) || seasonOf(x) === id);

  const at = x => x.day + '|' + x.start;
  const groupBy = (list, key) => { const m = new Map(); list.forEach(x => { const k = key(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); }); return m; };

  // What is wrong with each hour: id → { banned: blocked time | null, clash, lecturer, missing }.
  //   clash     the same room, hour and semester twice. Electives clash only when they can be
  //             in the same season. "No room" is not a real room and never clashes.
  //   lecturer  the same person twice in one hour, both surely in the same season.
  function issues(list = items()) {
    const out = new Map(), noRoom = App.resources.noRoomId();
    const cells = groupBy(list, at);
    list.forEach(x => {
      const same = cells.get(at(x)).filter(y => y !== x), who = names(x.lecturer), season = seasonOf(x);
      const r = {
        banned: W.blockedAt(x.day, x.start, x.c.type),
        clash: x.resourceId !== noRoom && same.some(y => y.resourceId === x.resourceId && W.semOf(y) === W.semOf(x) && (W.semOf(x) !== W.ELECTIVE || C.sameSeason(x.courseCode, y.courseCode))),
        lecturer: x.kind === 'booked' && !!season && same.some(y => y.kind === 'booked' && seasonOf(y) === season && names(y.lecturer).some(n => who.includes(n))),
        missing: x.kind === 'booked' && x.c.missing.length > 0
      };
      if (r.banned || r.clash || r.lecturer || r.missing) out.set(x.id, r);
    });
    return out;
  }

  // Back-to-back hours of one session are one run: { day, start: slot index, len, items }.
  const runKey = x => [x.kind, W.semOf(x), x.courseCode, x.c.type, lecturerOf(x), x.resourceId, x.kind === 'booked' ? x.group || x.id : x.id].join('|');
  function runs(list) {
    const out = [], cells = groupBy(list, at);
    W.days().forEach(d => {
      let open = new Map();                        // runKey → run still growing at the previous slot
      W.slots().forEach(s => {
        const next = new Map();
        (cells.get(d + '|' + s.start) || []).forEach(x => {
          const k = runKey(x), r = open.get(k);
          if (r && !next.has(k)) { r.items.push(x); r.len++; next.set(k, r); }
          else { const n = { day: d, start: s.i, len: 1, items: [x] }; out.push(n); next.set(k, n); }
        });
        open = next;
      });
    });
    return out;
  }
  const runTime = r => `${r.items[0].start}–${r.items[r.items.length - 1].end}`;
  // Runs that overlap in time on one day sit side by side: sets r.lane, returns lanes per day.
  function lanes(list) {
    const out = {};
    W.days().forEach(d => {
      const ends = [];
      list.filter(r => r.day === d).sort((a, b) => a.start - b.start || b.len - a.len).forEach(r => {
        let l = ends.findIndex(e => e <= r.start);
        if (l < 0) { l = ends.length; ends.push(0); }
        ends[l] = r.start + r.len; r.lane = l;
      });
      out[d] = Math.max(1, ends.length);
    });
    return out;
  }

  // Credits per lecturer: each course counted once per group (winter / spring / electives).
  // Lectures, labs and projects count; tutorials don't, so tutors are left out.
  const COUNTED = ['הרצאה', 'מעבדה', 'פרויקט'];
  function credits() {
    const all = {};
    App.store.events().forEach(e => {
      const name = lecturerOf(e), c = C.info(e), s = W.semOf(e);
      if (!name || !COUNTED.includes(c.type)) return;
      const L = all[name] = all[name] || { name, groups: {} };
      const g = s === W.ELECTIVE ? 'elective' : s === W.NONE ? 'none' : W.seasonOf(s).id;
      (L.groups[g] = L.groups[g] || new Map()).set(c.code || c.name, +c.credits || 0);
    });
    return Object.values(all).map(L => {
      const groups = Object.fromEntries(Object.entries(L.groups).map(([k, m]) => [k, [...m.values()].reduce((a, b) => a + b, 0)]));
      return { name: L.name, groups, total: Object.values(groups).reduce((a, b) => a + b, 0) };
    }).sort((a, b) => a.name.localeCompare(b.name, 'he'));
  }

  // `len` slots from slot number `first`, or null when they run past the end of the day.
  const span = (first, len) => { const s = W.slots(); return first >= 0 && first + len <= s.length ? s.slice(first, first + len) : null; };
  const label = x => { const c = C.info(x); return `${x.status === 'pending' ? T.pending + ': ' : ''}${c.name || c.code || T.noName}${c.type ? ` (${c.type})` : ''}`; };

  // Checks a booking before it is saved, moved or approved.
  //   b     { day, first, len, semester, courseCode, resourceId, type, lecturer }
  //   skip  ids left out: the session being changed, or the request being approved
  // → { error } stops it: past the end of the day, a blocked time, or a taken room.
  //   { warning } the manager decides: the lecturer is, or may be, busy.
  function check(b, skip = []) {
    const slots = span(b.first, b.len);
    if (!slots) return { error: T.past };
    for (const s of slots) { const no = W.blockedAt(b.day, s.start, b.type); if (no) return { error: T.banned(b.type, W.dayName(b.day), no) }; }
    const others = [...App.store.events(), ...App.store.requests().filter(r => r.status === 'pending')].filter(x => !skip.includes(x.id) && x.day === b.day);
    const noRoom = App.resources.noRoomId();
    for (const s of slots) {
      const hit = b.resourceId !== noRoom && others.find(x => x.start === s.start && x.resourceId === b.resourceId && W.semOf(x) === W.semOf(b) && (W.semOf(b) !== W.ELECTIVE || C.sameSeason(b.courseCode, x.courseCode)));
      if (hit) return { error: T.busy(label(hit)) };
    }
    const ctx = { ...App.rules.context(), events: others.filter(x => !x.status), requests: others.filter(x => x.status) };
    for (const s of slots) {
      const r = App.rules.evaluate({ ...b, start: s.start, end: s.end }, ctx).find(x => x.id === 'lecturer');
      if (r && r.message && r.state !== 'off') return { warning: r.message };
    }
    return {};
  }

  // Course number → how many sessions it has in the week.
  function sessionCount() {
    const m = new Map();
    runs(items().filter(x => x.kind === 'booked')).forEach(r => m.set(r.items[0].courseCode, (m.get(r.items[0].courseCode) || 0) + 1));
    return m;
  }

  return { items, issues, runs, runTime, lanes, credits, span, check, label, names, lecturerOf, roomName, seasonOf, inSeason, sessionCount };
})();
