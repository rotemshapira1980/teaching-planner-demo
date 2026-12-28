// CSV <-> events. One module used by the file sync, the importer and the exporter.
// Columns (one row = one weekly slot):
//   id, resource, semester, day, start, end, courseCode, courseName, credits, type, lecturer, group, year, season
// `year` ('2027-28') and `season` (חורף / אביב) say which term the row belongs to (App.term).
// `group` ties the hours of one session (App.week.assignGroups fills it in when empty).
// Headers may also be in Hebrew (מספר קורס, שם קורס, נק"ז, סוג, מרצה, סמסטר, יום, משעה …),
// and older files with `title` / `owner` still load (as course name / lecturer).
// `semester` is the study semester (1-6), or "בחירה" for the electives tab.
// A row without one takes its semester from App.catalog (required courses of
// semesters 1-6), else goes to electives; with no course number it goes to
// "ללא שיוך סמסטר". 0038 courses always go to electives. A row without a
// resource goes to the "ללא חדר" room; unknown rooms are added (App.resources).
// Rows with a missing or wrong course number, lecturer or type are kept but
// reported in `warnings`, and the schedule marks them.
// Tolerant of what Excel does when it saves a CSV: ; or , separators,
// times as 9:00, 09:00:00 or 9:00 AM, course numbers without leading zeros.
// `day` may be Sun / Sunday / 1-7 (1 = Sunday) or Hebrew (ראשון, יום ראשון, א').
// An older file with a `date` column instead of `day` is read too.
// A start time inside a slot snaps to that slot; `end` is taken from the slot.
App.csv = (() => {
  const { pad, parseYmd } = App.util;
  const C = () => App.courses, T = () => App.t.csv;
  const COLS = ['id', 'resource', 'semester', 'day', 'start', 'end', 'courseCode', 'courseName', 'credits', 'type', 'lecturer', 'group', 'year', 'season'];
  const EN = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const HE = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

  // Header names accepted for each column, compared after normHead().
  const ALIASES = {
    id: ['id', 'מזהה'],
    resource: ['resource', 'room', 'משאב', 'חדר', 'מיקום'],
    semester: ['semester', 'סמסטר'],
    day: ['day', 'יום'],
    date: ['date', 'תאריך'],
    start: ['start', 'from', 'משעה', 'התחלה', 'שעתהתחלה'],
    end: ['end', 'to', 'עדשעה', 'סיום', 'שעתסיום'],
    courseCode: ['coursecode', 'coursenumber', 'code', 'מספרקורס', 'מסקורס', 'מספרהקורס'],
    courseName: ['coursename', 'name', 'title', 'שםקורס', 'שםהקורס', 'קורס'],
    credits: ['credits', 'points', 'נקז', 'נקודות', 'נקודותזכות'],
    type: ['type', 'sessiontype', 'סוג', 'סוגהרצאה', 'סוגמפגש'],
    lecturer: ['lecturer', 'owner', 'instructor', 'מרצה', 'שםהמרצה', 'מרצהמתרגל'],
    offered: ['offered', 'season', 'עונה', 'עוברב', 'מועבר', 'ניתןב'],
    group: ['group', 'session', 'קבוצה', 'מפגש'],
    year: ['year', 'שנה', 'שנתלימודים'],
    season: ['season', 'עונה']
  };
  const normHead = h => String(h).trim().toLowerCase().replace(/[\s"'׳״_.\-/]/g, '');
  const indexes = head => {
    const h = head.map(normHead);
    return Object.fromEntries(Object.entries(ALIASES).map(([k, names]) => [k, h.findIndex(x => names.includes(x))]));
  };

  function rows(text, sep) {
    const out = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
        else if (c === '"') q = false;
        else cell += c;
      } else if (c === '"' && cell === '') q = true;   // a quote mid-cell (נק"ז) is just a character
      else if (c === sep) { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); out.push(row); row = []; cell = '';
      } else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); out.push(row); }
    return out.filter(r => r.some(x => x.trim() !== ''));
  }

  function table(text) {
    text = text.replace(/^﻿/, '');
    const first = text.split(/\r?\n/, 1)[0] || '';
    const sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ',';
    return rows(text, sep);
  }

  function normDate(s) {
    s = s.trim();
    let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (m) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
    m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
    if (m) {
      const y = m[3].length === 2 ? '20' + m[3] : m[3];
      const [d, mo] = App.config.csvDateOrder === 'mdy' ? [m[2], m[1]] : [m[1], m[2]];
      return `${y}-${pad(+mo)}-${pad(+d)}`;
    }
    return null;
  }

  function normDay(s) {
    const t = s.trim().toLowerCase().replace(/^יום\s+/, '').replace(/['"׳״]/g, '');
    if (/^[1-7]$/.test(t)) return +t - 1;
    let i = HE.indexOf(t);
    if (i < 0 && t.length === 1) i = 'אבגדהוש'.indexOf(t);
    if (i < 0 && t.length >= 2) i = EN.findIndex(n => n.startsWith(t));
    if (i < 0) i = App.config.dayNames.findIndex(n => n.toLowerCase() === t);
    return i >= 0 ? i : null;
  }

  function normTime(s) {
    const m = s.trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?$/i);
    if (!m) return null;
    let h = +m[1];
    if (m[3]) { const pm = m[3].toLowerCase() === 'pm'; if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12; }
    return h < 24 && +m[2] < 60 ? `${pad(h)}:${m[2]}` : null;
  }

  // Stable id for rows typed into Excel without one.
  function hashId(s) { let h = 5381; for (const c of s) h = ((h << 5) + h + c.charCodeAt(0)) >>> 0; return 'x' + h.toString(36); }

  // A room the config does not list is added (App.resources) and reported in `added`.
  function resourceId(v, added) {
    const before = App.config.resources.length;
    const r = App.resources.ensure(v);
    if (r && App.config.resources.length > before) added.push(r.name);
    return r ? r.id : null;
  }

  // `terms`: the terms the file itself names.
  // Bookings file → { events, courses, errors (rows skipped), warnings (rows kept, details missing), added (new rooms) }
  function parse(text) {
    const all = table(text);
    const errors = [], warnings = [], added = [];
    if (!all.length) return { events: [], courses: [], errors: [T().empty], warnings, added, skipped: [], terms: [] };
    const idx = indexes(all[0]);
    const missing = ['resource', 'start'].filter(c => idx[c] < 0);
    if (idx.day < 0 && idx.date < 0) missing.push('day');
    if (missing.length) return { events: [], courses: [], errors: [T().columns(missing.map(c => ALIASES[c].find(a => /[א-ת]/.test(a)) || c).join(', '))], warnings, added, skipped: [], terms: [] };

    const sems = App.week.semesters();
    const events = [], courses = new Map(), seen = new Set(), cells = new Set(), terms = new Set();
    // Rows with a course that could not be placed in the week (no day or time):
    // the schedule asks whether to place them (App.store.unplaced).
    const skipped = [];
    all.slice(1).forEach((r, i) => {
      const get = c => (idx[c] >= 0 ? (r[idx[c]] || '').trim() : '');
      const line = i + 2;
      let day = idx.day >= 0 ? normDay(get('day')) : null;
      if (day === null && idx.date >= 0) { const d = normDate(get('date')); day = d ? parseYmd(d).getDay() : null; }
      const slot = App.week.slotAt(normTime(get('start')));
      const courseCode = C().normCode(get('courseCode'));
      const skip = he => {
        errors.push(T().row(line, he));
        if (!courseCode && !get('courseName')) return;
        if (C().validCode(courseCode) && get('courseName') && !courses.has(courseCode)) courses.set(courseCode, { code: courseCode, name: get('courseName'), credits: C().normCredits(get('credits')) });
        skipped.push({ id: 'un-' + line + '-' + hashId(r.join('|')), line, why: he, courseCode, courseName: get('courseName'), credits: C().normCredits(get('credits')),
          type: C().normType(get('type')), lecturer: get('lecturer'), room: get('resource'), semester: get('semester'), day, start: slot ? slot.start : '' });
      };
      if (day === null) return skip(T().badDay(get('day') || get('date')));
      if (!slot) return skip(T().badTime(get('start')));
      // No room → the "ללא חדר" room.
      const res = resourceId(get('resource') || App.config.noRoomName, added);

      // No semester → from the catalog (App.catalog.semesterOf). 0038 courses are always electives.
      const W = App.week, semText = get('semester'), semDigits = semText.replace(/\D/g, '');
      const given = semText && (+semDigits || /בחירה|elective/i.test(semText)) ? W.norm(/\d/.test(semText) ? +semDigits : semText) : null;
      const semester = App.catalog.alwaysElective(courseCode) ? W.ELECTIVE : given ?? App.catalog.semesterOf(courseCode);
      if (given !== null && +semDigits && !W.semesters().includes(+semDigits) && given !== W.ELECTIVE)
        warnings.push(T().row(line, T().semester(semText, W.semName(semester))));

      const courseName = get('courseName');
      const credits = C().normCredits(get('credits'));
      const type = C().normType(get('type'));
      const lecturer = get('lecturer');
      if (!C().validCode(courseCode)) warnings.push(T().row(line, T().noCode));
      if (!lecturer && C().needsLecturer(type)) warnings.push(T().row(line, T().noLecturer));
      if (!C().validType(type)) warnings.push(T().row(line, T().badType(get('type'), App.config.sessionTypes.join(' / '))));
      if (C().validCode(courseCode) && courseName && !courses.has(courseCode)) courses.set(courseCode, { code: courseCode, name: courseName, credits });

      const ev = { resourceId: res, semester, day, start: slot.start, end: slot.end, courseCode, courseName, credits, type, lecturer };
      if (get('group')) ev.group = get('group');
      Object.assign(ev, { year: get('year'), season: get('season') });
      const named = !!ev.year;
      App.term.stamp(ev);
      if (named) terms.add(App.term.id(ev));
      // A dated file can hold the same weekly booking several times: keep one.
      // Parallel groups (same course and hour, another lecturer) are kept.
      const cell = [res, semester, day, slot.start, courseCode || courseName, type, lecturer, ...(named ? [App.term.id(ev)] : [])].join('|');
      if (cells.has(cell)) return;
      cells.add(cell);
      let id = get('id') || hashId(cell);
      while (seen.has(id)) id += '-2';
      seen.add(id);
      events.push({ id, ...ev });
    });
    App.week.assignGroups(events);
    return { events, courses: [...courses.values()], errors, warnings, added, skipped, terms: [...terms] };
  }

  // Courses file → { courses, errors }. Needs a course number and a name; credits optional.
  function parseCourses(text) {
    const all = table(text);
    if (!all.length) return { courses: [], errors: [T().empty] };
    const idx = indexes(all[0]);
    if (idx.courseCode < 0 || idx.courseName < 0) return { courses: [], errors: [T().courseColumns] };
    const courses = [], errors = [], seen = new Set();
    all.slice(1).forEach((r, i) => {
      const get = c => (idx[c] >= 0 ? (r[idx[c]] || '').trim() : '');
      const code = C().normCode(get('courseCode')), name = get('courseName');
      if (!C().validCode(code)) return errors.push(T().row(i + 2, T().noCode));
      if (!name) return errors.push(T().row(i + 2, T().noName));
      if (seen.has(code)) return errors.push(T().row(i + 2, T().twice(code)));
      seen.add(code);
      courses.push({ code, name, credits: C().normCredits(get('credits')), ...(idx.offered >= 0 ? { offered: C().normOffered(get('offered')) } : {}) });
    });
    return { courses, errors };
  }

  const cell = v => { const s = String(v ?? ''); return /[",\n\r;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const resName = id => (App.config.resources.find(r => r.id === id) || { name: id }).name;

  // Electives are written as "בחירה", not as a number.
  const semCell = e => (App.week.semOf(e) === App.week.ELECTIVE ? 'בחירה' : App.week.semOf(e));

  function stringify(events) {
    const key = e => e.year + e.season + App.week.semOf(e) + '|' + e.day + e.start + e.resourceId;
    const sorted = events.slice().sort((a, b) => key(a).localeCompare(key(b)));
    return [COLS.join(','), ...sorted.map(e => {
      const c = C().info(e);
      return [e.id, resName(e.resourceId), semCell(e), App.week.dayName(e.day), e.start, e.end,
        c.code, c.name, c.credits ?? '', c.type, c.lecturer, e.group || '', e.year, App.term.seasonName(e.season)].map(cell).join(',');
    })].join('\r\n') + '\r\n';
  }

  function stringifyCourses(list) {
    const season = id => (App.config.seasons.find(s => s.id === id) || { name: '' }).name;
    return ['courseCode,courseName,credits,offered', ...list.map(c => [c.code, c.name, c.credits ?? '', season(c.offered)].map(cell).join(','))].join('\r\n') + '\r\n';
  }

  return { parse, parseCourses, stringify, stringifyCourses, COLS };
})();
