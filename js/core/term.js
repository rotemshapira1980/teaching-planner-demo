// The academic year and semester the whole app works on ("חורף תשפ"ח"), chosen at the top right.
// Every booking and request belongs to one term: { year: '2027-28', season: 'winter' | 'spring' }.
// App.store.events() and requests() give only the chosen term, so a new semester starts empty;
// allEvents() / allRequests() give the whole file and are for the sync only. Blocked times and
// the course catalog are the same in every term.
// Rows saved before terms existed have none and belong to App.config.firstTerm.
App.term = (() => {
  const KEY = 'demo.scheduler.term', first = App.config.firstTerm, seasons = App.config.seasons;
  const at = s => seasons.findIndex(x => x.id === s);
  const yearOf = n => `${n}-${String((n + 1) % 100).padStart(2, '0')}`;       // 2027 → '2027-28'
  const id = t => `${t.year}-${t.season}`, order = t => t.year + at(t.season);
  const seasonName = s => (seasons.find(x => x.id === s) || { name: '' }).name;

  // '2027-28' → תשפ"ח
  function hebrew(year) {
    let n = (+year.slice(0, 4) + 3761) % 1000, s = '';
    while (n >= 400) { s += 'ת'; n -= 400; }
    if (n >= 100) { s += 'קרש'[Math.floor(n / 100) - 1]; n %= 100; }
    if (n === 15 || n === 16) s += n === 15 ? 'טו' : 'טז';
    else {
      if (n >= 10) s += (n % 10 ? 'יכלמנסעפצ' : 'יךלםןסעףץ')[Math.floor(n / 10) - 1];
      if (n % 10) s += 'אבגדהוזחט'[n % 10 - 1];
    }
    return s.slice(0, -1) + '"' + s.slice(-1);
  }
  const longYear = y => `${hebrew(y)} (${y.replace('-', '/')})`;
  const name = (t = current()) => `${seasonName(t.season)} ${hebrew(t.year)}`;
  // '2027-28', '2027/28', '2027' or תשפ"ח → '2027-28'; anything else → ''.
  function normYear(v) {
    const s = String(v ?? '').trim(), m = s.match(/^20\d\d/);
    if (m) return yearOf(+m[0]);
    const letters = x => x.replace(/["'׳״]/g, '');
    for (let n = 2020; s && n < 2070; n++) if (letters(hebrew(yearOf(n))) === letters(s)) return yearOf(n);
    return '';
  }
  // Puts a known year and season on a booking or a request read from a file.
  function stamp(x) {
    const s = App.week.semOf(x);
    x.year = normYear(x.year) || first.year;
    x.season = App.courses.normOffered(x.season) || (App.week.semesters().includes(s) ? App.week.seasonOf(s).id : first.season);
    return x;
  }

  // ---- which semesters are open for requests ----
  let opened = null;                               // null: no such list here, so every term is open
  const isOpen = (t = current()) => !opened || opened.has(id(t));
  const openTerms = () => [...(opened || [])].map(k => ({ year: k.slice(0, 7), season: k.slice(8) })).sort((a, b) => order(a).localeCompare(order(b)));
  // The manager can always enter requests.
  const canSend = () => isOpen() || App.can('request.decide');

  // ---- the chosen term ----
  let chosen = null;
  function today() {
    const d = new Date(), m = d.getMonth();        // October to February: winter
    return { year: yearOf(d.getFullYear() - (m >= 9 ? 0 : 1)), season: m >= 9 || m <= 1 ? 'winter' : 'spring' };
  }
  // Until one is chosen: the nearest term open for requests, or the nearest one with a schedule.
  function byDefault() {
    const near = list => list.find(t => order(t) >= order(today())) || list[list.length - 1];
    const seen = new Map(App.store.allEvents().map(e => [id(e), { year: e.year, season: e.season }]));
    const full = [...seen.values()].sort((a, b) => order(a).localeCompare(order(b)));
    return (App.can('request.create') && near(openTerms())) || near(full) || today();
  }
  function current() { return chosen || byDefault(); }
  const is = (x, t = current()) => x.year === t.year && x.season === t.season;

  const boss = () => App.can('request.decide');
  const read = box => { try { const t = JSON.parse(box.getItem(KEY)); return t && normYear(t.year) && at(t.season) >= 0 ? t : null; } catch (e) { return null; } };
  function set(t) {
    const was = current(), next = { year: was.year, season: was.season, ...t };
    chosen = next;
    // The manager comes back to the same semester next time; others only in this tab.
    try { (boss() ? localStorage : sessionStorage).setItem(KEY, JSON.stringify(next)); } catch (e) { /* this page only */ }
    if (id(was) === id(next)) return;
    const st = App.state;
    Object.assign(st, { season: null, semester: undefined, f: {}, prefill: null });
    if (st.draft && was.season !== next.season) delete st.draft.semester;
    App.bus.emit('term', next);
  }
  App.bus.on('auth', u => {
    if (u) { chosen = chosen || read(sessionStorage) || (boss() ? read(localStorage) : null); return; }
    chosen = null;
    [sessionStorage, localStorage].forEach(b => { try { b.removeItem(KEY); } catch (e) { /* nothing saved */ } });
  });

  // ---- the years offered ----
  // From the first year with anything in it to the last one. The manager also gets the year
  // after it, so planning one year opens the next.
  const more = [];                                 // functions that give more years in use (the yearly plan)
  function years() {
    const used = [first.year, today().year, current().year, ...openTerms().map(t => t.year), ...App.store.allEvents().map(e => e.year), ...App.store.allRequests().map(r => r.year), ...more.flatMap(f => f())].map(y => +y.slice(0, 4));
    const from = Math.min(...used), to = Math.max(...used) + (boss() ? 1 : 0);
    return Array.from({ length: to - from + 1 }, (_, i) => yearOf(to - i));    // the newest first
  }

  return { id, name, hebrew, longYear, seasonName, normYear, stamp, is, current, set, years, isOpen, canSend, openTerms, year: () => current().year,
    addYears: f => { more.push(f); }, gated: () => !!opened, setOpened: list => { opened = new Set(list); },
    toggle: null };                                // planb/web/terms.js: opens or closes the chosen term
})();
