// Hash router: #schedule, #request, #requests, … A page the user may not open leads to
// their first page, with a message.
App.router = (() => {
  function go(route) {
    if (location.hash !== '#' + route) location.hash = route;
    else render();
  }
  function render() {
    const user = App.auth.user(), all = App.features.all();
    let f = App.features.find(location.hash.slice(1));
    if (!user) f = App.features.find('login');
    else if (!f || f.public || !App.features.allowed(f, user)) {
      if (f && !f.public) App.shell.toast(App.t.app.denied);
      f = all.find(x => x.nav && App.features.allowed(x, user));
      if (f) history.replaceState(null, '', '#' + f.route);
    }
    App.shell.render(f);
  }
  window.addEventListener('hashchange', render);
  App.bus.on('auth', () => render());
  return { go, render };
})();
