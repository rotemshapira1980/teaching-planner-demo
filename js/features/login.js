// Feature: sign-in page (Microsoft account preferred, access code as fallback).
App.features.register({
  id: 'login', title: 'Sign in', route: 'login', public: true, nav: false, order: 0,
  render(el, ctx) {
    const { esc } = ctx.util;
    el.innerHTML = `
      <section class="login">
        <div class="card">
          <h1>Sign in</h1>
          <p class="muted">Use your organisation's Microsoft account. Guests without one can use the access code the manager gave them.</p>
          <button id="ms" class="ms"><span class="mslogo" aria-hidden="true"><i></i><i></i><i></i><i></i></span>Sign in with Microsoft</button>
          <div id="picker" class="picker" hidden>
            <p class="muted small">Pick an account (simulated Microsoft sign-in)</p>
            ${ctx.config.demoAccounts.map(a => `
              <button class="acct" data-id="${esc(a.id)}"><b>${esc(a.name)}</b><span>${esc(a.email)} · ${esc(a.roles.join(', '))}</span></button>`).join('')}
          </div>
          <div class="or"><span>or</span></div>
          <form id="codeForm" autocomplete="off">
            <label for="code">Access code</label>
            <div class="row">
              <input id="code" name="code" placeholder="e.g. GUEST-2468" required>
              <button type="submit">Enter</button>
            </div>
            <p id="codeErr" class="err" role="alert"></p>
          </form>
          <p class="small muted">Demo codes: GUEST-2468 (requester), MGR-1357 (manager).</p>
        </div>
      </section>`;

    el.querySelector('#ms').onclick = () => { el.querySelector('#picker').hidden = false; };
    el.querySelectorAll('.acct').forEach(b => b.onclick = () => {
      App.auth.loginMicrosoft(b.dataset.id);
      ctx.toast('Signed in with Microsoft');
    });
    el.querySelector('#codeForm').onsubmit = e => {
      e.preventDefault();
      const ok = App.auth.loginCode(el.querySelector('#code').value);
      if (!ok) el.querySelector('#codeErr').textContent = 'That code is not valid or has expired.';
      else ctx.toast('Signed in with access code');
    };
  }
});
