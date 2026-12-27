// Feature: the course catalog. Managers add, edit and remove courses and
// import / export them as a CSV (courseCode, courseName, credits, offered — Hebrew
// headers מספר קורס, שם קורס, נק"ז, עונה work too). Everyone else can look it up.
// `offered` (optional) marks an elective as given in winter or spring.
App.features.register({
  id: 'courses', title: 'Courses', route: 'courses', roles: ['requester', 'manager'], nav: true, order: 35, live: true,
  render(el, ctx) {
    const { esc } = ctx.util;
    const C = App.courses;
    const isMgr = ctx.user.roles.includes('manager');
    const st = ctx.state;
    const list = ctx.store.courses();
    const q = (st.courseFilter || '').trim();
    // How many bookings use each course. Courses with bookings are not listed:
    // they are on the schedule already, and this page is for the rest.
    const uses = {};
    ctx.store.events().forEach(e => { if (e.courseCode) uses[e.courseCode] = (uses[e.courseCode] || 0) + 1; });
    const unscheduled = list.filter(c => !uses[c.code]);
    const shown = q ? unscheduled.filter(c => c.code.includes(q) || c.name.includes(q)) : unscheduled;
    // A course in a numbered semester (1-6) has its season fixed by that semester:
    // from the catalog, else from where its bookings are. Only the others get a winter/spring mark.
    const W = App.week, semOf = {};
    ctx.store.events().forEach(e => { const s = W.semOf(e); if (e.courseCode && W.semesters().includes(s)) semOf[e.courseCode] = semOf[e.courseCode] || s; });
    list.forEach(c => { const s = App.catalog.semesterOf(c.code); if (W.semesters().includes(s)) semOf[c.code] = s; });

    el.innerHTML = `
      <section class="band head"><div><h1>Courses</h1>
        <p class="muted" dir="rtl">${unscheduled.length} קורסים בלי שיבוץ. ${list.length - unscheduled.length} קורסים משובצים לא מוצגים כאן.</p></div>
        <div class="tools">
          <label class="sr" for="co-q">Search</label>
          <input id="co-q" dir="rtl" placeholder="חיפוש מספר או שם" value="${esc(q)}">
          ${isMgr ? `<label class="btn ghost" for="co-in">Import CSV</label><input id="co-in" type="file" accept=".csv,text/csv" hidden>` : ''}
          <button id="co-out" class="ghost">Export CSV</button>
        </div></section>
      ${isMgr ? `
      <form id="cof" class="card coform" dir="rtl" autocomplete="off" novalidate>
        <div><label for="co-code">מספר קורס</label><input id="co-code" inputmode="numeric" maxlength="12" placeholder="00340010"></div>
        <div><label for="co-name">שם קורס</label><input id="co-name"></div>
        <div><label for="co-cred">נק"ז</label><input id="co-cred" inputmode="decimal"></div>
        <button id="co-save" type="submit">הוספה</button>
        <p id="co-err" class="err" role="alert"></p>
      </form>` : ''}
      <div class="scroll"><table class="stack courses" dir="rtl">
        <thead><tr><th>מספר קורס</th><th>שם קורס</th><th>נק"ז</th><th>עובר ב</th>${isMgr ? '<th></th>' : ''}</tr></thead>
        <tbody>${shown.length ? shown.map(c => `
          <tr>
            <td class="code">${esc(c.code)}</td>
            <td>${esc(c.name)}</td>
            <td>${esc(C.fmtCredits(c.credits))}</td>
            <td>${semOf[c.code] ? `<span class="muted">${esc(W.seasonOf(semOf[c.code]).name)} · סמסטר ${semOf[c.code]}</span>`
              : isMgr ? `<select data-offer="${esc(c.code)}" aria-label="עובר ב: ${esc(c.name)}"><option value="">לא צוין</option>${ctx.config.seasons.map(s => `<option value="${esc(s.id)}"${c.offered === s.id ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select>`
              : esc((ctx.config.seasons.find(s => s.id === c.offered) || { name: '' }).name)}</td>
            ${isMgr ? `<td class="acts"><button class="ghost" data-edit="${esc(c.code)}">עריכה</button>
              <button class="ghost danger" data-del="${esc(c.code)}">מחיקה</button></td>` : ''}
          </tr>`).join('') : `<tr><td colspan="${isMgr ? 5 : 4}" class="muted">${q ? 'לא נמצאו קורסים' : 'אין קורסים בלי שיבוץ'}</td></tr>`}
        </tbody></table></div>`;

    const $ = s => el.querySelector(s);
    const qi = $('#co-q');
    qi.oninput = () => {
      st.courseFilter = qi.value;
      const pos = qi.selectionStart;
      App.shell.render(App.shell.current());
      const n = document.getElementById('co-q'); n.focus(); n.setSelectionRange(pos, pos);
    };

    $('#co-out').onclick = async () => {
      const text = '﻿' + App.csv.stringifyCourses(list);
      const name = 'courses.csv';
      try {
        const dl = window.claude && window.claude.use ? await window.claude.use('downloads') : null;
        if (dl) { await dl.save({ filename: name, data: text }); ctx.toast('Saved courses.csv'); return; }
        if (window.claude && window.claude.use) throw { code: 'unavailable' };
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
        a.download = name; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      } catch (e) {
        if (e && e.code === 'declined') return;
        try { await navigator.clipboard.writeText(text.slice(1)); ctx.toast('Download not available here: CSV copied to the clipboard'); }
        catch (e2) { ctx.toast('Could not export here'); }
      }
    };

    if (!isMgr) return;

    const inp = $('#co-in');
    inp.onchange = async () => {
      const f = inp.files[0];
      if (!f) return;
      const { courses, errors } = App.csv.parseCourses(await f.text());
      if (!courses.length) { ctx.toast(errors[0] || 'No courses found in that file'); return; }
      const { added, updated } = ctx.store.upsertCourses(courses);
      ctx.toast(`${added} added, ${updated} updated` + (errors.length ? `, ${errors.length} row(s) skipped: ${errors[0]}` : ''));
    };

    // Add, or save the course being edited (its number is then fixed).
    const code = $('#co-code'), name = $('#co-name'), cred = $('#co-cred'), err = m => { $('#co-err').textContent = m; };
    if (st.courseEdit) {
      const c = C.find(st.courseEdit);
      if (c) { code.value = c.code; code.readOnly = true; name.value = c.name; cred.value = c.credits ?? ''; $('#co-save').textContent = 'שמירה'; name.focus(); }
      else st.courseEdit = null;
    }
    $('#cof').onsubmit = e => {
      e.preventDefault();
      const c = { code: C.normCode(code.value), name: name.value.trim(), credits: C.normCredits(cred.value) };
      if (!C.validCode(c.code)) return err('הוסיפו מספר קורס');
      if (!c.name) return err('הוסיפו שם קורס');
      if (cred.value.trim() && c.credits == null) return err('נק"ז: מספר, למשל 3.5');
      const editing = st.courseEdit === c.code;
      if (!editing && C.find(c.code)) return err(`קורס ${c.code} כבר בקטלוג. לחצו "עריכה" כדי לשנות אותו.`);
      st.courseEdit = null;
      ctx.store.upsertCourses([c]);
      ctx.toast(editing ? `Course ${c.code} saved` : `Course ${c.code} added`);
    };
    // When an elective is given (optional): it then shows only under that season's electives tab.
    el.querySelectorAll('[data-offer]').forEach(s => s.onchange = () => {
      const c = C.find(s.dataset.offer);
      if (!c) return;
      ctx.store.upsertCourses([{ code: c.code, offered: s.value }]);
      ctx.toast(`${c.code}: ${s.value ? 'עובר ב' + s.selectedOptions[0].textContent : 'עונה לא צוינה'}`);
    });
    el.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => { st.courseEdit = b.dataset.edit; App.shell.render(App.shell.current()); });
    el.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
      const c = b.dataset.del, n = uses[c] || 0;
      if (n && !confirm(`${n} bookings use course ${c}. They keep their course number and name, but the course leaves the catalog. Remove it?`)) return;
      if (st.courseEdit === c) st.courseEdit = null;
      ctx.store.removeCourse(c);
      ctx.toast(`Course ${c} removed`);
    });
  }
});
