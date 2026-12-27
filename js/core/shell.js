// App shell: top bar, navigation built from the registry, toast messages.
App.shell = (() => {
  const { esc } = App.util;
  let current = null;
  let toastTimer = 0;

  function nav(user) {
    if (!user) return '';
    return App.features.all()
      .filter(f => f.nav && App.features.allowed(f, user))
      .map(f => {
        const t = typeof f.title === 'function' ? f.title(user) : f.title;
        return `<a href="#${f.route}" class="${current === f ? 'on' : ''}">${esc(t)}</a>`;
      }).join('');
  }

  function render(f) {
    current = f;
    const user = App.auth.user();
    document.getElementById('nav').innerHTML = nav(user);
    document.getElementById('who').innerHTML = user
      ? `<span>${esc(user.name)} <small>${esc(({ code: 'access code', microsoft: 'Microsoft', key: 'מפתח כניסה', admin: 'מנהלת', local: 'מחשב מקומי' })[user.method] || '')}</small></span><button id="logout" class="ghost">Sign out</button>`
      : '';
    const out = document.getElementById('logout');
    if (out) out.onclick = () => App.auth.logout();
    App.bus.emit('shell', user);                    // the top bar was drawn (planb/web/features.js adds to it)
    const main = document.getElementById('main');
    main.innerHTML = '';
    if (f) f.render(main, App.ctx());
  }

  function toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
  }

  // Re-render the current page when data changes (e.g. after approve/reject).
  // (Not while a booking is being dragged or edited; the drop or the dialog re-renders.)
  App.bus.on('data', () => { if (current && current.live && !App.state.dragging && !App.state.editing) render(current); });

  return { render, toast, current: () => current };
})();
