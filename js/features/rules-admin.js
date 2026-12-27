// Feature: manager view of the availability rules, with on/off switches.
App.features.register({
  id: 'rules', title: 'Rules', route: 'rules', roles: ['manager'], nav: true, order: 40, live: true,
  render(el, ctx) {
    const { esc } = ctx.util;
    const p = ctx.config.rules, W = App.week, S = W.slots();
    el.innerHTML = `
      <section class="band head"><div><h1>Availability rules</h1>
        <p class="muted">Every request is checked against the rules switched on here, in the form and again on the server.</p></div>
        <div class="tools"><button id="reset" class="ghost">Reset demo data</button></div></section>
      <div class="params">
        ${[['Days', W.days().map(W.dayName).join(', ')], ['Slots', S.length + ' a day'],
          ['First slot', `${S[0].start}–${S[0].end}`], ['Last slot', `${S[S.length - 1].start}–${S[S.length - 1].end}`],
          ['Quota', p.weeklyQuota + ' per person']]
          .map(([k, v]) => `<div><span>${k}</span><b>${esc(v)}</b></div>`).join('')}
      </div>
      <ul class="ruleadmin" dir="rtl">
        ${ctx.rules.all().map(r => `
          <li><div><b>${esc(r.label)}</b><span>${esc(r.description)}</span></div>
          <label class="sw"><input type="checkbox" id="rule-${esc(r.id)}" data-id="${esc(r.id)}"${ctx.rules.isOn(r) ? ' checked' : ''}><span></span><em class="sr">${esc(r.label)}</em></label></li>`).join('')}
      </ul>
      <p class="small muted">Parameters live in js/config/app.config.js. Adding a rule is one register() call in js/rules/.</p>`;
    el.querySelectorAll('.sw input').forEach(i => i.onchange = () => ctx.store.setRule(i.dataset.id, i.checked));
    el.querySelector('#reset').onclick = () => { ctx.store.reset(); ctx.toast('Demo data reset'); };
  }
});
