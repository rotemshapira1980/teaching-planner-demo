// Which semesters are open for requests. A new semester starts closed, so the admin can put in
// the base courses first; the button beside the semester at the top opens and closes it.
// While it is closed lecturers and TAs can look, but not send requests or a yearly plan
// (checked again by the GitHub job, planb/actions/apply.py).
//   online  the job saves terms.csv (action `term`) and data/terms.json is republished
//   local   api/terms.csv, the file in the data folder (planb/run.py)
(() => {
  const { csvRows, cell, local, soon, editCsv } = App.planb, T = App.t.term;
  const COLS = ['id', 'year', 'season', 'status', 'updatedAt'];
  const waiting = new Map();                       // changed here, not published yet: id → { open, at }
  let known = '';
  App.term.setOpened([]);                          // closed until the list is read

  const rowsOf = text => { const [head, ...rows] = csvRows(text); return head ? rows.map(r => Object.fromEntries(head.map((h, i) => [h.trim(), r[i] ?? '']))) : []; };
  function show(ids) {
    const key = [...ids].sort().join();
    if (key === known) return;
    known = key;
    App.term.setOpened(ids);
    if (App.auth.user()) App.shell.redraw();
  }
  async function load() {
    try {
      const r = await fetch(local.on ? 'api/terms.csv' : 'data/terms.json?t=' + Date.now(), { cache: 'no-store' });
      if (!r.ok && r.status !== 404) return;
      const list = !r.ok ? [] : local.on ? rowsOf(await r.text()) : await r.json();
      const open = new Set(list.filter(x => x.status === 'open').map(x => x.id));
      for (const [id, w] of waiting) {
        if (open.has(id) === w.open || Date.now() - w.at > 10 * 60 * 1000) waiting.delete(id);
        else if (w.open) open.add(id); else open.delete(id);
      }
      show(open);
    } catch (e) { /* keep what was read before */ }
  }

  async function save(t, open) {
    const id = App.term.id(t), row = { id, year: t.year, season: App.term.seasonName(t.season), status: open ? 'open' : 'closed', updatedAt: new Date().toISOString() };
    if (local.on) await editCsv('api/terms.csv', text => '\ufeff' + [COLS, ...[...rowsOf(text).filter(r => r.id !== id), row].map(r => COLS.map(k => cell(r[k])))].map(r => r.join(',')).join('\r\n') + '\r\n');
    else { await App.planb.send('term', { ...t, open }); waiting.set(id, { open, at: Date.now() }); }
  }
  let busy = false;
  App.term.toggle = async () => {
    const t = { ...App.term.current() }, open = !App.term.isOpen(t), name = App.term.name(t);
    if (busy || (open && !await App.ui.confirm({ title: T.openQ(name), text: T.openText, ok: T.openGo }))) return;
    busy = true;
    App.term.set(t);                               // stay on it, also when it was only the default
    try {
      await save(t, open);
      const ids = new Set(App.term.openTerms().map(App.term.id));
      if (open) ids.add(App.term.id(t)); else ids.delete(App.term.id(t));
      show(ids);
      App.shell.toast(soon(open ? T.opened(name) : T.closed(name)));
    } catch (e) { App.shell.toast(App.t.common.notSaved(e.message)); }
    busy = false;
  };

  const start = App.sync.start;
  App.sync.start = async () => {
    await start();                                 // decides local or online
    await load();
    setInterval(load, local.on ? 5000 : 60000);
  };
})();
