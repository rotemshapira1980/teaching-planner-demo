// Two-way sync between the schedule and data/events.csv.
// Works when the page is served by server/sync_server.py:
//   - every few seconds it asks the server whether the file changed (ETag) and reloads it;
//   - every edit, drag, delete, approval or import is written back to the file.
// Anywhere else (e.g. the published artifact) it stays in "browser" mode and the
// schedule offers Import CSV / Export CSV instead.
App.sync = (() => {
  let mode = 'detecting';             // 'detecting' | 'file' | 'browser'
  let rev = null;                     // ETag of the file version we last saw
  let info = { state: 'wait', text: 'Looking for the sync server…' };
  let file = 'data/events.csv';
  const dirty = new Set();            // ids changed here, not yet written to the file
  let pushing = false, again = false, timer = 0, debounce = 0;

  const url = () => App.config.syncUrl;
  const time = () => new Date().toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  function set(state, text) { info = { state, text }; App.bus.emit('sync', info); }

  // Remote file wins, except for events edited here that are not saved yet.
  function merge(text) {
    const { events, errors, courses } = App.csv.parse(text);
    if (courses.length) App.store.upsertCourses(courses, { onlyNew: true });
    const local = new Map(App.store.events().map(e => [e.id, e]));
    // A dirty id missing here was deleted here: keep it deleted.
    const out = events.filter(e => !dirty.has(e.id) || local.has(e.id))
      .map(e => (dirty.has(e.id) ? local.get(e.id) : e));
    dirty.forEach(id => { if (!out.some(e => e.id === id) && local.has(id)) out.push(local.get(id)); });
    App.store.replaceEvents(out);
    return errors;
  }

  function report(errors, verb) {
    if (errors.length) set('warn', `${verb} ${time()} · ${errors.length} row(s) skipped: ${errors[0]}`);
    else set('ok', `${verb} ${file} · ${time()}`);
  }

  async function pull(first) {
    if (pushing || App.state.dragging) return;
    const res = await fetch(url(), { cache: 'no-store', headers: rev ? { 'If-None-Match': rev } : {} });
    if (res.status === 304) return;
    if (res.status === 404 && first) { App.store.events().forEach(e => dirty.add(e.id)); return push(); }
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const text = await res.text();
    rev = res.headers.get('ETag');
    report(merge(text), first ? 'Loaded' : 'Updated from');
    if (dirty.size) push();
  }

  async function push() {
    if (pushing) { again = true; return; }
    pushing = true;
    try {
      for (let tries = 0; tries < 3; tries++) {
        const body = '﻿' + App.csv.stringify(App.store.events());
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
          set('locked', 'events.csv is open in Excel, so changes can\'t be saved yet. Close it in Excel; retrying…');
          clearTimeout(timer); timer = setTimeout(push, 3000);
          return;
        }
        if (!res.ok) throw new Error('HTTP ' + res.status);
        rev = res.headers.get('ETag');
        dirty.clear();
        set('ok', `Saved to ${file} · ${time()}`);
        return;
      }
      set('error', 'Could not save: the file keeps changing. Will retry.');
      clearTimeout(timer); timer = setTimeout(push, 3000);
    } catch (e) {
      set('error', 'Sync server not reachable (' + e.message + '). Retrying…');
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
      setInterval(() => pull(false).catch(e => set('error', 'Sync server not reachable (' + e.message + ')')), App.config.syncPollMs);
    } catch (e) {
      mode = 'browser';
      set('off', 'Not connected to a file. Use Import CSV / Export CSV to move bookings in and out.');
    }
  }

  App.bus.on('events-changed', ids => {
    if (mode !== 'file') return;
    (ids || []).forEach(id => dirty.add(id));
    clearTimeout(debounce); debounce = setTimeout(push, 250);
  });

  return { start, mode: () => mode, info: () => info, file: () => file };
})();
