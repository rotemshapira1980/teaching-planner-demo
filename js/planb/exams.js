// Exams ("מבחנים"): one more button in the semester bar of the weekly schedule, under winter
// and under spring. It shows that season's exams (exams-data.js) in place of the week grid.
// The admin's Excel report (plan.js) has them on a sheet of their own.
App.exams = (() => {
  const { esc, parseYmd } = App.util;
  const seasons = App.config.seasons;
  // → [{ code, name, date, day }] by date; exams with no date yet come last.
  const list = season => (App.examList[season] || [])
    .map(([code, name, date]) => ({ code, name, date, day: date ? App.config.dayNames[parseYmd(date).getDay()] : '' }))
    .sort((a, b) => (a.date || '9').localeCompare(b.date || '9') || a.code.localeCompare(b.code));
  const count = () => seasons.reduce((n, s) => n + list(s.id).length, 0);
  const show = date => date.split('-').reverse().join('/');

  const table = s => {
    const rows = list(s.id);
    return `<section class="exams" dir="rtl"><h2>מבחנים · סמסטר ${esc(s.name)}${rows.length ? ` (${rows.length})` : ''}</h2>${rows.length ? `
      <div class="scroll"><table class="stack"><thead><tr><th>שם הקורס</th><th>מספר הקורס</th><th>יום</th><th>תאריך</th></tr></thead>
        <tbody>${rows.map(r => `<tr><td>${esc(r.name)}</td><td>${esc(r.code)}</td><td>${esc(r.day)}</td><td>${r.date ? esc(show(r.date)) : 'טרם נקבע'}</td></tr>`).join('')}</tbody></table></div>`
      : '<p class="muted">רשימת המבחנים של הסמסטר הזה עוד לא הוזנה.</p>'}</section>`;
  };

  const page = App.features.find('schedule'), draw = page.render;
  page.render = (el, ctx) => {
    draw(el, ctx);
    const bar = el.querySelector('.sems'), sems = bar && bar.querySelector('.seg:not(.season)');
    if (!sems) return;                              // one lecturer's view, or "no semester"
    const st = ctx.state, on = !!st.exams;
    sems.insertAdjacentHTML('beforeend', `<button type="button" class="${on ? 'on' : 'ghost'}" data-exams aria-pressed="${on}">מבחנים</button>`);
    sems.querySelector('[data-exams]').onclick = () => { st.exams = true; App.shell.render(page); };
    // Runs before the bar's own buttons draw the page again. Changing season stays on the exams.
    bar.addEventListener('click', e => { if (e.target.closest('[data-sem], [data-nosem]')) st.exams = false; }, true);
    if (!on) return;
    sems.querySelectorAll('[data-sem]').forEach(b => { b.className = 'ghost'; b.setAttribute('aria-pressed', 'false'); });
    for (let x = bar.nextElementSibling; x; x = x.nextElementSibling) if (x.tagName !== 'DIALOG') x.style.display = 'none';
    bar.insertAdjacentHTML('afterend', table(seasons.find(s => s.id === bar.querySelector('.season .on').dataset.season)));
  };
  App.bus.on('auth', u => { if (!u) App.state.exams = false; });

  return { list, count };
})();
