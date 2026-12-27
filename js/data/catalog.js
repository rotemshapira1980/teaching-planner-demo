// Recommended semester of each required course, from the Mechanical Engineering
// study program catalog 2026/2027 (03-הנדסת-מכונות-תשפז.pdf, regular track).
// The importer uses it for rows with no semester:
//   - a required course of semesters 1-6 goes to that semester;
//   - every other course goes to "קורסי בחירה": electives, the final projects
//     (semesters 7-8), 0036 courses the catalog does not list, and always the
//     0038 (graduate) courses.
App.catalog = (() => {
  const bySemester = {
    1: ['01040041', '01040065', '01250001', '01140051', '01140071', '01140039', '03240033', '00350026'],
    2: ['00340028', '01040043', '01140052', '01140075', '01040131', '02340128', '01250013'],
    3: ['03400053', '00340053', '03140533', '00340061', '00340035', '01040228'],
    4: ['00340030', '00340010', '00340055', '00340032', '00340056'],
    5: ['00340041', '00340040', '00340054', '00340058', '00340051'],
    6: ['00340060', '00340057', '00340371'],
    7: ['00340379', '00340355', '00340353', '00340382'],
    8: ['00340380', '00340381', '00340354', '00340383']
  };
  // Compared without leading zeros, so 340010 and 00340010 are the same course.
  const key = code => String(code || '').trim().replace(/^0+/, '');
  const map = {};
  Object.entries(bySemester).forEach(([n, codes]) => codes.forEach(c => { map[key(c)] = +n; }));

  // Graduate courses (0038…, also written 38…) are always electives.
  const alwaysElective = code => key(code).startsWith('38');

  // Semester for a course number: 1-6, the electives tab, or 0 when there is no number.
  function semesterOf(code) {
    const W = App.week;
    if (!key(code)) return W.NONE;
    if (alwaysElective(code)) return W.ELECTIVE;
    return W.norm(map[key(code)] || W.ELECTIVE);
  }
  // Technion-wide courses: given by another faculty (math, physics…), not by mechanical
  // engineering (faculty 03x). The faculty is digits 2-4 of an 8-digit number
  // (0104 0031 → 104) or the first 3 digits of an old 6-digit one (104031 → 104).
  function technionWide(code) {
    const s = String(code || '').trim();
    const fac = /^\d{8}$/.test(s) ? s.slice(1, 4) : /^\d{6}$/.test(s) ? s.slice(0, 3) : '';
    return !!fac && !fac.startsWith('03');
  }
  return { semesterOf, alwaysElective, technionWide };
})();
