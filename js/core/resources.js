// Rooms added by importing a CSV file with names the config does not list.
// They are kept in this browser and merged into App.config.resources at load,
// so they show in the schedule and request pages like the configured ones.
App.resources = (() => {
  const KEY = 'demo.scheduler.resources.v1';
  const list = App.config.resources;

  function saved() { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } }
  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify(list.filter(r => r.added))); } catch (e) { /* memory only */ }
  }
  saved().forEach(r => { if (r && r.id && r.name && !list.some(x => x.id === r.id)) list.push({ id: r.id, name: r.name, added: true }); });

  // Stable id from the name, so the same room always gets the same id.
  function idFor(name) {
    let h = 5381;
    for (const c of name.toLowerCase()) h = ((h << 5) + h + c.charCodeAt(0)) >>> 0;
    return 'r-' + h.toString(36);
  }

  // Finds a room by id or name (case ignored); adds it when unknown. Returns the room or null.
  function ensure(value) {
    const name = String(value || '').trim().replace(/\s+/g, ' ');
    if (!name) return null;
    const t = name.toLowerCase();
    const found = list.find(x => x.id.toLowerCase() === t || x.name.toLowerCase() === t);
    if (found) return found;
    const r = { id: idFor(name), name, added: true };
    list.push(r);
    persist();
    return r;
  }

  // The "no room" room: requests go there, and bookings in it never clash.
  const noRoomId = () => ensure(App.config.noRoomName).id;
  noRoomId();

  return { ensure, noRoomId, added: () => list.filter(r => r.added) };
})();
