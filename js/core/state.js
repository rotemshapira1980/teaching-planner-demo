// What the pages remember while they are open: filters, drafts, the chosen semester.
// It belongs to one user, so it starts again at every sign-in, sign-out and switch.
// Loaded before the shell and the router, so it is reset before a page is drawn.
App.state = {};
App.resetState = () => {
  Object.keys(App.state).forEach(k => delete App.state[k]);
  Object.assign(App.state, { prefill: null, draft: null, f: {}, dragging: false });
};
App.resetState();
App.bus.on('auth', () => App.resetState());
