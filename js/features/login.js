// Page: sign-in of the app on its own (made-up accounts, for development).
// The real site and the demo use the sign-in of planb/web/features.js instead.
App.features.register({
  id: 'login', title: 'כניסה', route: 'login', public: true, nav: false, order: 0,
  render(el, ctx) {
    const { esc } = ctx.util, ui = App.ui;
    el.innerHTML = `<section class="login"><div class="panel"><h1>${esc(ctx.config.appName)}</h1><p class="muted">סביבת פיתוח עם חשבונות לדוגמה.</p>
      <div class="stackv">${ctx.config.demoAccounts.map(a => `<button type="button" class="ghost" data-id="${esc(a.id)}">${esc(a.name)}</button>`).join('')}</div>
      <div class="or">או</div><form id="codeForm" autocomplete="off">${ui.field('code', 'קוד גישה', '<input id="code" dir="ltr" required>')}<button>כניסה</button></form></div></section>`;
    el.querySelectorAll('[data-id]').forEach(b => { b.onclick = () => App.auth.loginMicrosoft(b.dataset.id); });
    el.querySelector('#codeForm').onsubmit = e => {
      e.preventDefault();
      if (!App.auth.loginCode(el.querySelector('#code').value)) ui.fieldError(el, 'code', 'הקוד לא נכון או שפג תוקפו.');
    };
  }
});
