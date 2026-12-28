// Two-way sync between the schedule and data/events.csv.
// Works when the page is served by server/sync_server.py:
//   - every few seconds it asks the server whether the file changed (ETag) and reloads it;
//   - every edit, drag, delete, approval or import is written back to the file.
// Anywhere else (e.g. the published artifact) it stays in "browser" mode and the
// schedule offers Import CSV / Export CSV instead.
App.sync = (() => {
  const T = App.t.sync;
  let mode = 'detecting';             // 'detecting' | 'file' | 'browser'
  let rev = null;                     // ETag of the file version we last saw
  let info = { state: 'wait', text: App.t.sync.wait };
  let file = 'data/events.csv';
  const dirty = new Set();            // ids changed here, not yet written to the file
  let pushing = false, again = false, timer = 0, debounce = 0;

  const url = () => App.config.syncUrl;
  const time = () => new Date().toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' });
  function set(state, text) { info = { state, text }; App.bus.emit('sync', info); }

  // Remote file wins, except for events edited here that are not saved yet.
  function merge(text) {
    const { events, errors, courses } = App.csv.parse(text);
    if (courses.length) App.store.upsertCourses(courses, { onlyNew: true });
    const local = new Map(App.store.allEvents().map(e => [e.id, e]));
    // A dirty id missing here was deleted here: keep it deleted.
    const out = events.filter(e => !dirty.has(e.id) || local.has(e.id))
      .map(e => (dirty.has(e.id) ? local.get(e.id) : e));
    dirty.forEach(id => { if (!out.some(e => e.id === id) && local.has(id)) out.push(local.get(id)); });
    App.store.replaceEvents(out);
    return errors;
  }

  function report(errors, verb) {
    if (errors.length) set('warn', T.skipped(errors.length, errors[0]));
    else set('ok', verb(time()));
  }

  async function pull(first) {
    if (pushing || App.state.dragging) return;
    const res = await fetch(url(), { cache: 'no-store', headers: rev ? { 'If-None-Match': rev } : {} });
    if (res.status === 304) return;
    if (res.status === 404 && first) { App.store.allEvents().forEach(e => dirty.add(e.id)); return push(); }
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const text = await res.text();
    rev = res.headers.get('ETag');
    report(merge(text), first ? T.loaded : T.updated);
    if (dirty.size) push();
  }

  async function push() {
    if (pushing) { again = true; return; }
    pushing = true;
    set('saving', T.saving);
    try {
      for (let tries = 0; tries < 3; tries++) {
        const body = '﻿' + App.csv.stringify(App.store.allEvents());
        const res = await fetch(url(), {
          method: 'PUT', body,
          headers: { 'Content-Type': 'text/csv; charset=utf-8', ...(rev ? { 'If-Match': rev } : {}) }
        });
        if (res.status === 409) {               // file was changed in Excel meanwhile: merge, then retry
          rev = res.headers.get('ETag');
          merge(await res.text());
          continue;
        }
        if (res.status === 423) {               // Excel holds a lock on the file
          set('locked', T.locked);
          clearTimeout(timer); timer = setTimeout(push, 3000);
          return;
        }
        if (!res.ok) throw new Error('HTTP ' + res.status);
        rev = res.headers.get('ETag');
        dirty.clear();
        set('ok', T.saved(time()));
        return;
      }
      set('error', T.changing);
      clearTimeout(timer); timer = setTimeout(push, 3000);
    } catch (e) {
      set('error', T.unreachable);
      clearTimeout(timer); timer = setTimeout(push, 4000);
    } finally {
      pushing = false;
      if (again) { again = false; push(); }
    }
  }

  async function start() {
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 2000);
      const res = await fetch('api/health', { cache: 'no-store', signal: ctl.signal });
      clearTimeout(t);
      const j = res.ok ? await res.json() : null;
      if (!j || !j.ok) throw new Error('no server');
      file = j.file || file;
      mode = 'file';
      await pull(true);
      setInterval(() => pull(false).catch(() => set('error', T.unreachable)), App.config.syncPollMs);
    } catch (e) {
      mode = 'browser';
      set('off', T.off);
    }
  }

  App.bus.on('events-changed', ids => {
    if (mode !== 'file') return;
    (ids || []).forEach(id => dirty.add(id));
    clearTimeout(debounce); debounce = setTimeout(push, 250);
  });

  return { start, mode: () => mode, info: () => info, file: () => file };
})();
