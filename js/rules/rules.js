// The availability rules for the fixed week. To add one: append a register()
// call (or a new file loaded after engine.js). Parameters come from App.config.rules.
(() => {
  const R = App.rules;
  const W = App.week;

  R.register({
    id: 'course', label: 'פרטי הקורס',
    description: 'קורס מהרשימה (או "אחר" עם מספר, שם ונק"ז), סוג, ושם מרצה בהרצאה ובפרויקט.',
    check: q => {
      const C = App.courses, known = App.catalog.find(q.courseCode);
      // "אחר": the requester typed the course details.
      if (q.other) {
        if (!/^\d{6,8}$/.test(q.courseCode)) return { ok: false, message: 'מספר קורס: 6 עד 8 ספרות' };
        if (known) return { ok: false, message: `קורס ${known.code} · ${known.name} כבר ברשימה. בחרו אותו משם` };
        if (!q.courseName) return { ok: false, message: 'הוסיפו שם קורס' };
        if (q.credits == null) return { ok: false, message: 'נק"ז: מספר, למשל 3.5' };
      }
      const c = q.other ? { code: q.courseCode, name: q.courseName, credits: q.credits } : known;
      if (!q.courseCode) return { ok: false, message: 'בחרו קורס' };
      if (!C.validCode(q.courseCode) || !c) return { ok: false, message: `קורס ${q.courseCode} אינו בקטלוג` };
      if (!C.validType(q.type)) return { ok: false, message: `סוג: ${App.config.sessionTypes.join(' / ')}` };
      if (!String(q.lecturer || '').trim() && C.needsLecturer(q.type)) return { ok: false, message: 'הוסיפו שם מרצה' };
      return { ok: true, message: `${c.code} · ${c.name} · ${C.requestType(q.type)} · ${C.fmtCredits(c.credits)} נק"ז` };
    }
  });

  R.register({
    id: 'slot', label: 'משבצת שעה',
    description: 'ההתחלה והסיום הם אחת ממשבצות השעה שהוגדרו (למשל 08:30–09:20).',
    check: q => {
      const s = W.slotOf(q.start);
      return s && s.end === q.end ? { ok: true } : { ok: false, message: `${q.start}–${q.end} אינה משבצת שעה` };
    }
  });

  R.register({
    id: 'workday', label: 'יום לימודים',
    description: 'שיבוצים רק בימי הלימודים שהוגדרו.',
    check: (q, c) => c.config.workDays.includes(q.day) ? { ok: true }
      : { ok: false, message: `אין לימודים ביום ${W.dayName(q.day)}. ימי הלימודים: ${c.config.workDays.map(W.dayName).join(', ')}` }
  });

  R.register({
    id: 'blocked', label: 'שעות חסומות',
    description: 'אין שיבוצים ביום רביעי 12:30–14:30, אין הרצאות ותרגולים ביום שני 14:30–15:30, ואין הרצאות ביום חמישי 13:30–14:30.',
    check: q => {
      const b = W.blockedAt(q.day, q.start, q.type);
      return b ? { ok: false, message: `${b.label}: ${W.dayName(q.day)} ${b.from}–${b.to}` } : { ok: true };
    }
  });

  R.register({
    id: 'conflict', label: 'התנגשות בחדר',
    description: 'אין שיבוץ או בקשה ממתינה באותו חדר, סמסטר ושעה. בקשה בלי חדר לא נבדקת.',
    check: (q, c) => {
      if (q.resourceId === App.resources.noRoomId()) return { ok: true };
      const hit = [
        ...c.events.map(x => ({ ...x, kind: 'booked' })),
        ...c.requests.filter(x => x.status === 'pending' && x.id !== q.ignoreId).map(x => ({ ...x, kind: 'pending' }))
      ].find(x => x.resourceId === q.resourceId && W.semOf(x) === W.semOf(q) && x.day === q.day && x.start === q.start);
      if (!hit) return { ok: true };
      const h = App.courses.info(hit);
      return { ok: false, message: `החדר תפוס: ${h.name || h.code}${h.type ? ' (' + h.type + ')' : ''}${hit.kind === 'pending' ? ', בקשה ממתינה' : ''}` };
    }
  });

  // The seasons something is given in; an elective not marked for a season has none known.
  const seasonOf = x => (W.semOf(x) === W.ELECTIVE ? App.courses.offered(x.courseCode)
    : W.semOf(x) === W.NONE ? '' : W.seasonOf(W.semOf(x)).id);
  // One booking may name several lecturers: "name, name".
  const names = s => String(s || '').split(',').map(n => n.trim().replace(/\s+/g, ' ')).filter(Boolean);

  // Blocks only when both are surely in the same season. When an elective's season is
  // not known the request may be sent, with a warning.
  R.register({
    id: 'lecturer', label: 'התנגשות למרצה',
    description: 'המרצה לא משובץ, ואין לו בקשה ממתינה, באותו יום ושעה באותה עונה (חורף או אביב).',
    check: (q, c) => {
      const who = names(q.lecturer);
      if (!who.length) return { ok: true };
      const hits = [...c.events, ...c.requests.filter(x => x.status === 'pending' && x.id !== q.ignoreId)]
        .filter(x => x.day === q.day && x.start === q.start && names(x.lecturer).some(n => who.includes(n)));
      const mine = seasonOf(q);
      const text = x => {
        const i = App.courses.info(x);
        return `${i.name || i.code} · ${App.courses.requestType(i.type)} · ${W.semName(W.semOf(x))}${x.status === 'pending' ? ', בקשה ממתינה' : ''}`;
      };
      const sure = hits.find(x => mine && seasonOf(x) === mine);
      if (sure) return { ok: false, message: `${who.join(', ')} כבר ב${W.label(sure)}: ${text(sure)}` };
      const maybe = hits.find(x => !mine || !seasonOf(x));
      return maybe ? { ok: true, warn: true, message: `ייתכן שיש התנגשות עם ${text(maybe)}. לא ידוע אם שניהם באותה עונה` } : { ok: true };
    }
  });

  // Off by default: a request is one hour, so a three-hour lecture would use it all.
  R.register({
    id: 'quota', label: 'מכסת בקשות', enabled: false,
    description: `עד ${App.config.rules.weeklyQuota} בקשות פתוחות או מאושרות לאדם. כל בקשה היא שעה אחת.`,
    check: (q, c) => {
      if (!c.user) return { ok: true };
      const max = c.config.rules.weeklyQuota;
      const n = c.requests.filter(x => x.requesterId === c.user.id && x.id !== q.ignoreId && ['pending', 'approved'].includes(x.status)).length;
      return n < max ? { ok: true, message: `${n} מתוך ${max}` } : { ok: false, message: `כבר יש ${n} בקשות מתוך ${max}` };
    }
  });
})();
