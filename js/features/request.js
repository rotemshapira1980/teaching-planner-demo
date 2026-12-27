// Feature: request a weekly slot, with live availability check.
// "Send to manager" is enabled only when every active rule passes, including
// the course rule: a course from the list (or "אחר", typed by hand), a lecturer and a
// session type. No room is asked for: the manager sets it on the schedule.
App.features.register({
  id: 'request', title: 'New request', route: 'request', roles: ['requester', 'manager'], nav: true, order: 20,
  render(el, ctx) {
    const { esc, uid } = ctx.util;
    const W = App.week, cfg = ctx.config, st = ctx.state;
    const S = W.slots(), days = W.days();

    const draft = Object.assign(
      { semester: W.semesters()[0], day: days[0], start: S[0].start, courseCode: '', type: cfg.sessionTypes[0], lecturer: ctx.user.lecturer || ctx.user.name, purpose: '' },
      st.draft || {}, st.prefill || {});
    st.prefill = null;

    // Courses in groups: mechanical engineering, graduate (0038), other faculties.
    const OTHER = 'other';
    const courses = App.catalog.courses();
    const groups = [['הנדסת מכונות', []], ['קורסי מוסמכים (0038)', []], ['פקולטות אחרות', []]];
    courses.forEach(c => groups[App.catalog.alwaysElective(c.code) ? 1 : App.catalog.technionWide(c.code) ? 2 : 0][1].push(c));
    const option = c => `<option value="${esc(c.code)}">${esc(c.code)} · ${esc(c.name)} · ${esc(App.courses.fmtCredits(c.credits))} נק"ז</option>`;

    el.innerHTML = `
      <section class="band head"><div><h1>New request</h1>
        <p class="muted">Ask for a slot in the weekly schedule. It can be sent to the manager only when the slot passes every rule.</p></div></section>
      <div class="req">
        <form id="rq" class="card" autocomplete="off" novalidate>
          <label for="rq-type">סוג</label>
          <select id="rq-type" dir="rtl">${cfg.sessionTypes.map(t => `<option value="${esc(t)}">${esc(App.courses.requestType(t))}</option>`).join('')}</select>
          <label for="rq-sem">Semester</label>
          <select id="rq-sem" dir="rtl">${W.allSemesters().map(n => `<option value="${n}">${esc(W.semName(n))}</option>`).join('')}</select>
          <div class="two">
            <div><label for="rq-day">Day</label>
              <select id="rq-day">${days.map(d => `<option value="${d}">${esc(W.dayName(d))}</option>`).join('')}</select></div>
            <div><label for="rq-slot">Time slot</label>
              <select id="rq-slot">${S.map(s => `<option value="${s.i}">${esc(s.start)}–${esc(s.end)}</option>`).join('')}</select></div>
          </div>
          <label for="rq-course">קורס</label>
          <select id="rq-course" dir="rtl"><option value="">בחירת קורס</option><option value="${OTHER}">אחר (הקלדה ידנית)</option>
            ${groups.filter(g => g[1].length).map(([name, list]) => `<optgroup label="${esc(name)}">${list.map(option).join('')}</optgroup>`).join('')}</select>
          <div id="rq-other" dir="rtl" hidden>
            <div class="two">
              <div><label for="rq-code">מספר קורס</label><input id="rq-code" inputmode="numeric" maxlength="8" placeholder="00340010"></div>
              <div><label for="rq-credits">נק"ז</label><input id="rq-credits" inputmode="decimal" maxlength="5" placeholder="3.5"></div>
            </div>
            <label for="rq-name">שם קורס</label><input id="rq-name" maxlength="120">
          </div>
          <label for="rq-lecturer">מרצה</label>
          <input id="rq-lecturer" dir="rtl">
          <label for="rq-purpose">הערות (לא חובה)</label>
          <textarea id="rq-purpose" dir="rtl" rows="2"></textarea>
          <button id="send" type="submit" disabled>Send to manager</button>
          <p id="why" class="small muted" dir="rtl"></p>
        </form>
        <aside class="card check" dir="rtl" aria-live="polite">
          <div id="verdict" class="verdict"></div>
          <ul id="list" class="rules"></ul>
          <div id="alts"></div>
        </aside>
      </div>`;

    const $ = s => el.querySelector(s);
    const f = { semester: $('#rq-sem'), day: $('#rq-day'), slot: $('#rq-slot'), courseCode: $('#rq-course'), type: $('#rq-type'), lecturer: $('#rq-lecturer'), purpose: $('#rq-purpose'),
      code: $('#rq-code'), name: $('#rq-name'), credits: $('#rq-credits') };
    f.semester.value = W.semOf(draft);
    if (days.includes(draft.day)) f.day.value = draft.day;
    f.slot.value = (W.slotOf(draft.start) || S[0]).i;
    f.courseCode.value = draft.other ? OTHER : courses.some(c => c.code === draft.courseCode) ? draft.courseCode : '';
    if (draft.other) { f.code.value = draft.typedCode; f.name.value = draft.courseName; f.credits.value = draft.typedCredits; }
    f.type.value = App.courses.validType(draft.type) ? draft.type : cfg.sessionTypes[0];
    f.lecturer.value = draft.lecturer || '';
    f.purpose.value = draft.purpose || '';

    const read = () => {
      const s = S[+f.slot.value], C = App.courses;
      const other = f.courseCode.value === OTHER, c = other ? null : App.catalog.find(f.courseCode.value);
      const course = other
        ? { other, typedCode: f.code.value, typedCredits: f.credits.value, courseCode: C.normCode(f.code.value), courseName: f.name.value.trim(), credits: C.normCredits(f.credits.value) }
        : { courseCode: f.courseCode.value, courseName: c ? c.name : '', credits: c ? c.credits ?? null : null };
      return { resourceId: App.resources.noRoomId(), semester: +f.semester.value, day: +f.day.value, start: s.start, end: s.end, ...course,
        type: f.type.value, lecturer: f.lecturer.value.trim(), purpose: f.purpose.value, requesterId: ctx.user.id };
    };

    // The next free slots in the week, starting from the chosen one.
    function suggest(q) {
      const all = days.flatMap(day => S.map(s => ({ ...q, day, start: s.start, end: s.end })));
      const from = all.findIndex(c => c.day === q.day && c.start === q.start);
      const order = [...all.slice(from + 1), ...all.slice(0, Math.max(from, 0))];
      return order.filter(c => ctx.rules.available(ctx.rules.evaluate(c))).slice(0, 3);
    }

    function update() {
      const q = read();
      st.draft = q;
      $('#rq-other').hidden = !q.other;
      const res = ctx.rules.evaluate(q);
      const ok = ctx.rules.available(res);
      // Only course details missing: nothing is wrong yet, the form is just not complete.
      const open = res.filter(r => !r.ok), partial = open.length && open.every(r => r.id === 'course');
      $('#verdict').className = 'verdict ' + (ok ? 'yes' : partial ? 'wait' : 'no');
      $('#verdict').innerHTML = ok ? `<b>אפשר לשלוח</b><span>${esc(W.label(q))}, כל שבוע · ${esc(W.semName(q.semester))}</span>`
        : partial ? '<b>חסרים פרטים</b><span>השלימו את הפרטים כדי לשלוח</span>'
        : '<b>אי אפשר לשלוח</b><span>יש לתקן את מה שמופיע כאן</span>';
      // Only what needs attention is listed.
      $('#list').innerHTML = res.filter(r => ['fail', 'wait', 'warn'].includes(r.state)).map(r => `
        <li class="${r.state}"><i aria-hidden="true"></i><div><b>${esc(r.label)}</b>${r.message ? `<span>${esc(r.message)}</span>` : ''}</div>
        <em class="sr">${r.state}</em></li>`).join('');

      const alts = ok ? [] : suggest(q);
      $('#alts').innerHTML = alts.length ? `<p class="small muted">שעות אחרות שאפשר לבקש</p>` +
        alts.map((a, i) => `<button type="button" class="alt" data-i="${i}">${esc(W.label(a))}</button>`).join('') : '';
      $('#alts').querySelectorAll('.alt').forEach(b => b.onclick = () => {
        const a = alts[+b.dataset.i];
        f.day.value = a.day; f.slot.value = W.slotOf(a.start).i; update();
      });

      $('#send').disabled = !ok;
      $('#why').textContent = ok ? '' : 'הכפתור ייפתח כשכל הפרטים יהיו תקינים.';
      return { q, ok };
    }

    Object.values(f).forEach(i => i.addEventListener('input', update));

    // The request to send, or null while a rule is not met. planb/web/features.js uses it too.
    App.requestForm = { build() {
      const { q, ok } = update();
      if (!ok) return null;
      const { other, typedCode, typedCredits, ...rest } = q;
      return { id: uid('rq'), ...rest, purpose: q.purpose.trim() };
    } };

    $('#rq').onsubmit = e => {
      e.preventDefault();
      const built = App.requestForm.build();
      // Production: POST /api/requests; the Function re-runs the same rules.
      if (!built) return;
      const r = { ...built, requesterName: ctx.user.name, status: 'pending', createdAt: new Date().toISOString() };
      ctx.store.addRequest(r);
      ctx.store.sendMail({
        to: cfg.managerEmail,
        subject: `Schedule request: ${r.courseName}, ${W.semName(r.semester)}, ${W.label(r)}`,
        body: `${r.requesterName} asks for every ${W.label(r)}, ${W.semName(r.semester)}: ${r.courseCode} ${r.courseName} (${App.courses.requestType(r.type)}, ${App.courses.fmtCredits(r.credits)} נק"ז), מרצה: ${r.lecturer}.${r.purpose ? ' Notes: ' + r.purpose : ''} All availability rules passed.`
      });
      st.draft = null;
      ctx.toast('Request sent to the manager');
      ctx.go('requests');
    };

    update();
  }
});
