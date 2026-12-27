// Hash router: #schedule, #request, #requests, #rules, #login.
App.router = (() => {
  function go(route) {
    if (location.hash !== '#' + route) location.hash = route;
    else render();
  }
  function render() {
    const user = App.auth.user();
    const all = App.features.all();
    let f = App.features.find(location.hash.slice(1));
    if (!user) f = App.features.find('login');
    else if (!f || f.public || !App.features.allowed(f, user)) f = all.find(x => x.nav && App.features.allowed(x, user));
    App.shell.render(f);
  }
  window.addEventListener('hashchange', render);
  App.bus.on('auth', () => render());
  return { go, render };
})();
