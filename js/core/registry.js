// Feature registry. A feature is one file in js/features/ that calls
// App.features.register({...}). Nothing else needs editing to add a page.
//
// Feature contract:
//   id      unique id, also the key in App.config.features (flag)
//   title   nav label (string, or function(user) => string)
//   route   hash route, e.g. 'schedule' -> #schedule
//   roles   roles allowed to open it (omit + public:true for login)
//   nav     show in the top navigation
//   order   nav position
//   render(el, ctx)  draws the page into `el`; ctx = App.ctx()
App.features = (() => {
  const list = [];
  return {
    register(f) {
      if (App.config.features[f.id] === false) return;
      list.push(f);
      list.sort((a, b) => (a.order || 0) - (b.order || 0));
    },
    all: () => list.slice(),
    find: route => list.find(f => f.route === route),
    allowed(f, user) {
      if (f.public) return true;
      return !!user && (!f.roles || f.roles.some(r => user.roles.includes(r)));
    }
  };
})();

// Shared transient UI state (e.g. a slot clicked on the schedule pre-fills the form).
App.state = { prefill: null, resourceId: null };

// The context object handed to every feature.
App.ctx = () => ({
  user: App.auth.user(),
  config: App.config,
  store: App.store,
  rules: App.rules,
  util: App.util,
  state: App.state,
  go: App.router.go,
  toast: App.shell.toast
});
