// Who may do what, in one table. Pages ask App.can('schedule.edit'); App.actions asks again
// before it changes anything. In the browser this is for clarity, not for security: the
// GitHub job checks every change by itself (planb/actions/apply.py).
App.permissions = {
  'schedule.edit': ['manager'],
  'schedule.export': ['manager', 'requester'],
  'request.create': ['requester', 'manager'],
  'request.decide': ['manager'],
  'courses.edit': ['manager'],
  'plan.submit': ['lecturer'],
  'plan.decide': ['manager'],
  'users.edit': ['manager'],
  'reports.view': ['manager'],
  'settings.view': ['manager']
};
App.can = (action, user = App.auth.user()) => !!user && (App.permissions[action] || []).some(r => user.roles.includes(r));
