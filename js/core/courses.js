// Course helpers: validation, normalising values typed in Excel, and the
// course details shown for a booking or request.
// A booking stores courseCode (+ a copy of courseName / credits from the CSV);
// the catalog (App.store.courses()) is the source of truth when it knows the code.
App.courses = (() => {
  const cfg = () => App.config;

  // "3101", "003101", " 003101.0 " → "003101". Anything else is returned trimmed.
  function normCode(v) {
    let s = String(v ?? '').trim().replace(/\.0+$/, '');
    if (/^\d{1,6}$/.test(s)) s = s.padStart(6, '0');
    return s;
  }
  const validCode = c => cfg().courseCodePattern.test(String(c || ''));

  // "3,5" / "3.5" / "3.5 נק"ז" → 3.5; empty or unreadable → null.
  function normCredits(v) {
    const s = String(v ?? '').trim().replace(',', '.').replace(/[^\d.]/g, '');
    if (!s) return null;
    const n = Number(s);
    return Number.isFinite(n) && n >= 0 && n <= 30 ? n : null;
  }
  const fmtCredits = c => (c == null || c === '' ? '?' : String(c));

  // Session type: exact match, or a close spelling (with/without ה, English names).
  const EN = { lecture: 'הרצאה', tutorial: 'תרגול', recitation: 'תרגול', exercise: 'תרגול', lab: 'מעבדה', laboratory: 'מעבדה', project: 'פרויקט', 'תרגיל': 'תרגול', 'פרוייקט': 'פרויקט' };
  function normType(v) {
    const t = String(v ?? '').trim();
    if (!t) return '';
    const types = cfg().sessionTypes;
    if (types.includes(t)) return t;
    const bare = t.replace(/^ה/, '');
    const hit = types.find(x => x.replace(/^ה/, '') === bare) || EN[t.toLowerCase()];
    return hit || t;
  }
  const validType = t => cfg().sessionTypes.includes(t);

  const requestType = t => (cfg().requestTypeNames || {})[t] || t;

  const find = code => App.store.courses().find(c => c.code === normCode(code)) || null;

  // Tutorials and labs don't need a lecturer's name (for now).
  const needsLecturer = type => !['תרגול', 'מעבדה'].includes(type);

  // Everything shown for a booking or request, and which details are missing.
  function info(x) {
    const cat = x.courseCode ? find(x.courseCode) : null;
    const out = {
      code: x.courseCode || '',
      name: (cat && cat.name) || x.courseName || '',
      credits: cat && cat.credits != null ? cat.credits : (x.credits ?? null),
      type: x.type || '',
      lecturer: x.lecturer || '',
      inCatalog: !!cat
    };
    const missing = [];
    if (!validCode(out.code)) missing.push('מספר קורס');
    if (!out.name) missing.push('שם קורס');
    if (!out.lecturer && needsLecturer(out.type)) missing.push('מרצה');
    if (!validType(out.type)) missing.push('סוג');
    if (out.credits == null) missing.push('נק"ז');
    out.missing = missing;
    return out;
  }

  // When an elective course is given: 'winter', 'spring' or '' (not marked).
  function normOffered(v) {
    const t = String(v ?? '').trim().toLowerCase();
    if (!t) return '';
    const s = cfg().seasons.find(x => x.id === t || x.name === t || t.includes(x.name) || t.includes(x.id));
    return s ? s.id : '';
  }
  const offered = code => { const c = find(code); return (c && c.offered) || ''; };
  // An unmarked course shows in every season.
  const offeredIn = (code, seasonId) => { const o = offered(code); return !o || o === seasonId; };
  // Two courses can meet in the same season unless they are marked for different ones.
  const sameSeason = (a, b) => { const x = offered(a), y = offered(b); return !x || !y || x === y; };

  return { normCode, validCode, normCredits, fmtCredits, normType, validType, requestType, needsLecturer, find, info, normOffered, offered, offeredIn, sameSeason };
})();
