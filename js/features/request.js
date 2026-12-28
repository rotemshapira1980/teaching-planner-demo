// Page: ask for a weekly hour. Course, type and semester, day and hour, lecturer. The rules
// (js/rules/rules.js) are checked while typing; what is wrong is shown beside the field that
// fixes it, with other hours that fit. No room is asked for: the manager sets it.
(() => {
  const { esc, uid } = App.util, ui = App.ui, { icon } = ui;
  const T = App.t.request, K = App.t.common, W = App.week, C = App.courses;
  // Which field fixes a rule that is not met.
  const FIELD = { slot: 'rq-slot', workday: 'rq-day', blocked: 'rq-slot', conflict: 'rq-slot', lecturer: 'rq-slot' };

  App.features.register({
    id: 'request', title: T.title, route: 'request', icon: 'plus', roles: ['requester', 'manager'], nav: u => !u.roles.includes('manager'), order: 20,
    render(el, ctx) {
      if (!App.term.canSend()) {
        el.innerHTML = ui.page({ title: T.title }) + ui.empty(App.t.term.isClosed(App.term.name()), App.t.term.openOnes(App.term.openTerms().length), App.term.openTerms().map(t => `<button type="button" class="ghost" data-term="${App.term.id(t)}">${esc(App.term.name(t))}</button>`).join(' '));
        return;
      }
      const cfg = ctx.config, st = ctx.state, slots = W.slots(), days = W.days(), first = cfg.seasons.find(s => s.id === App.term.current().season).semesters[0];
      const q = Object.assign({ semester: first, day: days[0], start: slots[0].start, courseCode: '', type: cfg.sessionTypes[0], lecturer: ctx.user.lecturer || ctx.user.name, purpose: '' }, st.draft || {}, st.prefill || {});
      st.prefill = null;
      const opts = (list, v) => list.map(([a, t]) => `<option value="${esc(a)}"${String(a) === String(v) ? ' selected' : ''}>${esc(t)}</option>`).join('');
      el.innerHTML = `${ui.page({ title: T.title, sub: `${esc(App.t.term.head(App.term.name()))}. ${T.sub}` })}
        <div class="req"><form id="rq" class="panel" autocomplete="off" novalidate>
          <fieldset><legend>${T.s1}</legend>
            <div class="field"><label for="rq-course">${K.course}</label><div id="rq-pick"></div><p class="ferr" id="rq-course-err" hidden></p></div>
            <div id="rq-other" class="fields"${q.other ? '' : ' hidden'}><div class="two">${ui.field('rq-code', K.courseNo, `<input id="rq-code" inputmode="numeric" maxlength="8" dir="ltr" placeholder="00340010" value="${esc(q.typedCode || '')}">`)}
              ${ui.field('rq-credits', K.credits, `<input id="rq-credits" inputmode="decimal" maxlength="5" placeholder="3.5" value="${esc(q.typedCredits || '')}">`)}</div>
              ${ui.field('rq-name', K.courseName, `<input id="rq-name" maxlength="120" value="${esc(q.other ? q.courseName : '')}">`)}</div></fieldset>
          <fieldset><legend>${T.s2}</legend><div class="two">${ui.field('rq-type', K.type, `<select id="rq-type">${opts(cfg.sessionTypes.map(t => [t, C.requestType(t)]), q.type)}</select>`)}
            ${ui.field('rq-sem', K.semester, `<select id="rq-sem">${opts(W.allSemesters().map(n => [n, W.semName(n)]), W.semOf(q))}</select>`)}</div></fieldset>
          <fieldset><legend>${T.s3}</legend><div class="two">${ui.field('rq-day', T.day, `<select id="rq-day">${opts(days.map(d => [d, W.dayName(d)]), q.day)}</select>`)}
            ${ui.field('rq-slot', T.slot, `<select id="rq-slot">${opts(slots.map(s => [s.i, `${s.start}–${s.end}`]), (W.slotOf(q.start) || slots[0]).i)}</select>`)}</div></fieldset>
          <fieldset><legend>${T.s4}</legend>${ui.field('rq-lecturer', K.lecturer, `<input id="rq-lecturer" value="${esc(q.lecturer || '')}">`)}
            ${ui.field('rq-purpose', `${T.purpose} (${K.optional})`, `<textarea id="rq-purpose" rows="2">${esc(q.purpose || '')}</textarea>`)}</fieldset>
        </form>
        <aside class="panel" aria-label="${T.check}"><h2>${T.check}</h2><div id="verdict" role="status"></div><div id="alts" class="alts"></div><button type="submit" form="rq" id="send" disabled>${T.send}</button></aside></div>`;
      const $ = s => el.querySelector(s), val = s => $(s).value;
      let code = q.other ? '' : q.courseCode, other = !!q.other, touched = !!(code || other), sending = false;

      const read = () => {
        const s = slots[+val('#rq-slot')], c = other ? null : App.catalog.find(code);
        const course = other ? { other, typedCode: val('#rq-code'), typedCredits: val('#rq-credits'), courseCode: C.normCode(val('#rq-code')), courseName: val('#rq-name').trim(), credits: C.normCredits(val('#rq-credits')) }
          : { courseCode: code, courseName: c ? c.name : '', credits: c ? c.credits ?? null : null };
        return { resourceId: App.resources.noRoomId(), semester: +val('#rq-sem'), day: +val('#rq-day'), start: s.start, end: s.end, ...course,
          type: val('#rq-type'), lecturer: val('#rq-lecturer').trim(), purpose: val('#rq-purpose'), requesterId: ctx.user.id };
      };
      // The next hours that pass every rule, from the chosen one on.
      function others(x) {
        const all = days.flatMap(day => slots.map(s => ({ ...x, day, start: s.start, end: s.end }))), from = all.findIndex(c => c.day === x.day && c.start === x.start);
        return [...all.slice(from + 1), ...all.slice(0, Math.max(from, 0))].filter(c => ctx.rules.available(ctx.rules.evaluate(c))).slice(0, 3);
      }
      const courseField = r => (/מרצה/.test(r.message) ? 'rq-lecturer' : !other ? 'rq-course' : /נק"ז/.test(r.message) ? 'rq-credits' : /שם קורס/.test(r.message) ? 'rq-name' : 'rq-code');

      function update() {
        const x = read(), res = ctx.rules.evaluate(x), bad = res.filter(r => !r.ok), warn = res.filter(r => r.state === 'warn');
        // A course of the other season: allowed, but easy to do by mistake.
        const usual = !other && code ? App.catalog.semesterOf(code) : 0, season = W.semesters().includes(usual) ? W.seasonOf(usual) : null;
        if (season && season.id !== App.term.current().season) warn.push({ label: K.semester, message: T.otherSeason(season.name, App.term.name()) });
        st.draft = x;
        const twice = !bad.length && App.actions.isDuplicate(x), ok = !bad.length && !twice;
        const partial = bad.length && bad.every(r => r.id === 'course');
        ['rq-course', 'rq-code', 'rq-credits', 'rq-name', 'rq-slot', 'rq-day', 'rq-lecturer'].forEach(id => ui.fieldError(el, id, ''));
        // An empty form is not yet a mistake: the course is marked once something was chosen.
        bad.forEach(r => { const id = r.id === 'course' ? courseField(r) : FIELD[r.id]; if (id && (r.id !== 'course' || touched)) ui.fieldError(el, id, r.message); });
        const list = l => `<ul class="rules">${l.map(r => `<li><b>${esc(r.label)}</b>${esc(r.message)}</li>`).join('')}</ul>`;
        $('#verdict').innerHTML = ok ? `<div class="note ok">${icon('check')}<div><b>${T.ok}</b>${esc(T.okSub(W.label(x), W.semName(x.semester)))}</div></div>${warn.length ? `<div class="note warn" style="margin-top:8px">${icon('warn')}<div>${list(warn)}</div></div>` : ''}`
          : twice ? `<div class="note warn">${icon('warn')}<p>${T.twice}</p></div>`
          : partial ? `<div class="note">${icon('edit')}<div><b>${T.partial}</b>${esc(bad[0].message)}</div></div>`
          : `<div class="note bad">${icon('warn')}<div><b>${T.no}</b>${list(bad.filter(r => r.id !== 'course'))}</div></div>`;
        // Other hours can be offered before the course is chosen too.
        const alts = bad.some(r => FIELD[r.id]) ? (code || other ? others(x) : days.flatMap(day => slots.map(s => ({ ...x, day, start: s.start, end: s.end }))).filter(c => ctx.rules.evaluate(c).every(r => r.ok || r.id === 'course')).filter(c => c.day === x.day).slice(0, 3)) : [];
        $('#alts').innerHTML = alts.length ? `<h3>${T.alts}</h3>${alts.map((a, i) => `<button type="button" class="ghost" data-i="${i}">${esc(W.dayName(a.day))} ${ui.ltr(a.start + '–' + a.end)}</button>`).join('')}` : '';
        $('#alts').querySelectorAll('button').forEach(b => { b.onclick = () => { const a = alts[+b.dataset.i]; $('#rq-day').value = a.day; $('#rq-slot').value = W.slotOf(a.start).i; update(); $('#rq-slot').focus(); }; });
        $('#send').disabled = !ok || sending;
        return { x, ok };
      }
      ui.picker($('#rq-pick'), { id: 'rq-course', courses: App.catalog.courses(), value: code, other: true, onPick: c => {
        touched = true; other = c === 'other'; code = other ? '' : c.code;
        $('#rq-other').hidden = !other;
        if (!other) $('#rq-sem').value = App.catalog.semesterOf(code) || first;
        update();
        if (other) $('#rq-code').focus();
      } });
      $('#rq').addEventListener('input', e => { if (e.target.id !== 'rq-course') update(); });
      $('#rq').onsubmit = async e => {
        e.preventDefault();
        const { x, ok } = update();
        if (!ok || sending) return;
        const { other: o, typedCode, typedCredits, ...rest } = x, u = ctx.user;
        sending = true; $('#send').disabled = true; $('#send').textContent = T.sending;
        try {
          await App.actions.sendRequest({ id: uid('rq').toLowerCase(), ...rest, purpose: x.purpose.trim() });
        } catch (err) {
          sending = false; ctx.toast(T.failed(err.message));
          if (el.contains($('#send'))) { $('#send').textContent = T.send; update(); }
          return;
        }
        if (App.auth.user() !== u) return;
        st.draft = null; st.rq = null;
        ctx.toast(T.sent);
        ctx.go('requests');
      };
      update();
    }
  });
})();
