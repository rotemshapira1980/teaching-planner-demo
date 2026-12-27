// Availability rules engine. Shared by the browser (live feedback in the form)
// and, in production, by the Azure Function that re-checks every request.
//
// Rule contract:
//   { id, label, description, enabled?: boolean,
//     check(req, ctx) => { ok: boolean, message?: string, warn?: boolean } }
//   (warn: passes, but the message is still shown to the requester)
// req = { resourceId, day: 0-6, start: 'HH:MM', end: 'HH:MM' (a slot), requesterId, ignoreId? }
// ctx = { now, config, events, requests, user }
App.rules = (() => {
  const list = [];

  const isOn = r => {
    const s = App.store.ruleState();
    return s[r.id] !== undefined ? s[r.id] : r.enabled !== false;
  };

  function context() {
    return {
      now: new Date(),
      config: App.config,
      events: App.store.events(),
      requests: App.store.requests(),
      user: App.auth.user()
    };
  }

  function evaluate(req, ctx = context()) {
    const ready = req.resourceId && Number.isInteger(req.day) && req.start && req.end;
    return list.map(r => {
      const base = { id: r.id, label: r.label };
      if (!isOn(r)) return { ...base, ok: true, state: 'off', message: 'הכלל כבוי' };
      if (!ready) return { ...base, ok: false, state: 'wait', message: 'בחרו יום ושעה' };
      let res;
      try { res = r.check(req, ctx) || { ok: false }; } catch (e) { res = { ok: false, message: 'שגיאה בכלל: ' + e.message }; }
      return { ...base, ok: !!res.ok, state: !res.ok ? 'fail' : res.warn ? 'warn' : 'pass', message: res.message || '' };
    });
  }

  return {
    register(rule) { list.push(rule); },
    all: () => list.slice(),
    isOn,
    context,
    evaluate,
    available: results => results.length > 0 && results.every(r => r.ok)
  };
})();
