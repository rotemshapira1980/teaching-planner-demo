// Page: the availability rules with on/off switches, the shape of the week, light or dark.
// The switches are kept per browser, so they work only where the files are (local mode).
(() => {
  const { esc } = App.util, ui = App.ui, T = App.t.settings, W = App.week;
  App.features.register({
    id: 'settings', title: T.title, route: 'settings', icon: 'settings', roles: ['manager'], nav: true, order: 50,
    render(el, ctx) {
      const S = W.slots(), canSwitch = App.sync.mode() === 'file', slot = s => ui.ltr(`${s.start}–${s.end}`);
      el.innerHTML = `${ui.page({ title: T.title, sub: T.sub })}<div class="cols"><div>
        <section class="panel"><h2>${T.rules}</h2><p class="muted">${T.rulesSub}${canSwitch ? '' : ' ' + T.readOnly}</p><ul class="rows">${ctx.rules.all().map(r => `<li><div><h3 id="r-${esc(r.id)}">${esc(r.label)}</h3><p>${esc(r.description)}</p></div>
          ${canSwitch ? `<label class="check"><input type="checkbox" data-rule="${esc(r.id)}" aria-labelledby="r-${esc(r.id)}"${ctx.rules.isOn(r) ? ' checked' : ''}><span>${ctx.rules.isOn(r) ? T.on : T.off}</span></label>` : `<span class="chip ${ctx.rules.isOn(r) ? 'approved' : ''}">${ctx.rules.isOn(r) ? T.on : T.off}</span>`}</li>`).join('')}</ul></section></div>
        <div><section class="panel"><h2>${T.params}</h2><dl class="facts"><dt>${T.days}</dt><dd>${esc(W.days().map(W.dayName).join(', '))}</dd><dt>${T.slots}</dt><dd>${S.length}</dd><dt>${T.first}</dt><dd>${slot(S[0])}</dd><dt>${T.last}</dt><dd>${slot(S[S.length - 1])}</dd></dl></section>
        <section class="panel"><h2>${T.blocked}</h2><ul class="rows">${App.config.blockedTimes.map(b => `<li><div><h3>${esc(W.dayName(b.day))} ${ui.ltr(b.from + '–' + b.to)}</h3><p>${esc((b.types || [T.allTypes]).join(', '))}</p></div></li>`).join('')}</ul></section>
        <section class="panel"><h2>${T.look}</h2>${ui.seg('theme', [['light', App.t.app.light], ['dark', App.t.app.dark]], App.shell.theme(), T.look)}</section></div></div>`;
      el.querySelectorAll('[data-rule]').forEach(i => { i.onchange = () => { ctx.store.setRule(i.dataset.rule, i.checked); App.shell.refresh(); }; });
      el.querySelectorAll('[data-theme]').forEach(b => { b.onclick = () => { App.shell.setTheme(b.dataset.theme); App.shell.refresh(); }; });
    }
  });
})();
