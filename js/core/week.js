// The fixed week: working days and time slots, read from App.config.
// Every booking and request is { day: 0-6, start, end } where start/end is a slot.
App.week = (() => {
  const { toMin } = App.util;
  const days = () => App.config.workDays;
  const slots = () => App.config.slots.map(([start, end], i) => ({ i, start, end }));
  const dayName = d => App.config.dayNames[d] ?? String(d);
  const slotOf = start => slots().find(s => s.start === start) || null;
  // The slot a time falls in: the last slot that starts at or before it.
  function slotAt(t) {
    if (!t) return null;
    const m = toMin(t);
    let hit = null;
    for (const s of slots()) if (toMin(s.start) <= m) hit = s;
    return hit;
  }
  const label = x => `${dayName(x.day)} ${x.start}–${x.end}`;
  // Semesters: every booking and request also carries `semester` (1, 2, 3…).
  const semesters = () => App.config.seasons.flatMap(s => s.semesters);
  // Two more groups besides the numbered semesters:
  //   0 = not assigned yet ("ללא שיוך סמסטר");
  //   9 = elective courses ("קורסי בחירה"), one group shown under winter and spring.
  //       Older data in semesters 7 and 8 counts as electives.
  // A booking with no semester at all counts as the first semester.
  const NONE = 0, noneName = 'ללא שיוך סמסטר';
  const ELECTIVE = 9, electiveName = 'קורסי בחירה';
  const ELECTIVE_WORDS = /בחירה|elective/i;
  function norm(v) {
    if (v === 0 || v === '0') return NONE;
    if (ELECTIVE_WORDS.test(String(v ?? ''))) return ELECTIVE;
    const n = +v;
    if (semesters().includes(n)) return n;
    if (n >= 7 && n <= 9) return ELECTIVE;
    return semesters()[0];
  }
  const semOf = x => norm(x.semester);
  // Everything a booking can be put in: the semesters, electives, not assigned.
  const allSemesters = () => [...semesters(), ELECTIVE];
  const seasonOf = n => App.config.seasons.find(s => s.semesters.includes(+n)) || App.config.seasons[0];
  const semName = n => (+n === NONE ? noneName : +n === ELECTIVE ? electiveName : `סמסטר ${n} (${seasonOf(n).name})`);
  // The blocked time (App.config.blockedTimes) a slot falls in, or null.
  // With a type, only rules for that type count; without one, any rule.
  function blockedAt(day, start, type) {
    const m = toMin(start);
    return (App.config.blockedTimes || []).find(b => b.day === day && m >= toMin(b.from) && m < toMin(b.to)
      && (!type || !b.types || b.types.includes(type))) || null;
  }

  // Sessions: back-to-back hours of one course, type, lecturer, room and semester
  // are one session (shown as one block) when they share `group`. Bookings without
  // a group get one here. A tutorial or lab hour joins the hour before it only when
  // their ids are numbered one after the other (ev-034, ev-035), so two labs in a
  // row (ev-034…036, ev-040…042) stay two sessions. Returns the number given.
  function assignGroups(events) {
    const key = e => [e.year, e.season, semOf(e), e.day, e.courseCode, e.type, (e.lecturer || '').trim(), e.resourceId].join('|');
    const num = id => { const m = String(id).match(/-(\d+)$/); return m ? +m[1] : null; };
    const next = (a, b) => {
      if (!['תרגול', 'מעבדה'].includes(b.type)) return true;
      const x = num(a.id), y = num(b.id);
      return x === null || y === null || Math.abs(x - y) === 1;
    };
    const todo = events.filter(e => !e.group);
    if (!todo.length) return 0;
    const ix = e => (slotOf(e.start) || { i: -9 }).i;
    const sorted = events.slice().sort((a, b) => key(a).localeCompare(key(b)) || ix(a) - ix(b));
    let prev = null;
    for (const e of sorted) {
      if (!e.group) e.group = prev && key(prev) === key(e) && ix(prev) + 1 === ix(e) && next(prev, e) ? prev.group : e.id;
      prev = e;
    }
    return todo.length;
  }

  return { days, slots, dayName, slotOf, slotAt, label, semesters, allSemesters, norm, semOf, seasonOf, semName, NONE, noneName, ELECTIVE, electiveName, blockedAt, assignGroups };
})();
