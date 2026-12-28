// The frame around every page: side menu, top bar, save status, messages.
// Pages are drawn by render(); refresh() draws the open page again (new data) and keeps
// the focus, the text cursor and the scroll position where they were.
App.shell = (() => {
  const { esc } = App.util, { icon } = App.ui, T = App.t;
  const $ = id => document.getElementById(id);
  let current = null, toastTimer = 0;

  // ---- light / dark, and the narrow side menu: remembered in this browser ----
  const KEY = 'demo.scheduler.look';
  const look = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } })();
  function setLook(patch) {
    Object.assign(look, patch);
    try { localStorage.setItem(KEY, JSON.stringify(look)); } catch (e) { /* this visit only */ }
    applyLook();
  }
  function applyLook() {
    document.documentElement.dataset.theme = look.theme === 'dark' ? 'dark' : 'light';
    document.body.classList.toggle('narrow', !!look.narrow);
  }

  const titleOf = (f, user) => (typeof f.title === 'function' ? f.title(user) : f.title);
  const inNav = (f, user) => (typeof f.nav === 'function' ? f.nav(user) : f.nav) && App.features.allowed(f, user);
  const roleName = u => T.role[['manager', 'lecturer', 'ta', 'student', 'requester', 'pending'].find(r => u.roles.includes(r))] || '';

  // Added from outside (planb/web/features.js):
  //   account(user) → [{ id, icon, label, run }]   lines in the account menu
  //   banner(user)  → { text, id, label, run }      a strip under the top bar, or null
  const extra = { account: () => [], banner: () => null };
  const extend = x => { Object.assign(extra, x); };

  // Written only when it changed, so an open menu or a focused link is left alone.
  function put(el, html) { if (el.drawn === html) return false; el.drawn = html; el.innerHTML = html; return true; }

  // The year and semester (App.term): which one is on the screen, and whether it takes requests.
  function termBox() {
    const t = App.term, X = T.term, now = t.current(), boss = App.can('request.decide'), open = t.isOpen();
    const waits = x => (boss ? App.store.allRequests().filter(r => r.status === 'pending' && t.is(r, x)).length : 0);
    const cell = x => { const k = waits(x); return `<button type="button" data-term="${t.id(x)}" aria-pressed="${t.is(x, now)}" aria-label="${esc(t.name(x))}">${esc(t.seasonName(x.season))}${k ? ` <b class="n">${k}</b><span class="sr"> ${X.waiting}</span>` : ''}${t.gated() && t.isOpen(x) ? `<small>${X.open}</small>` : ''}</button>`; };
    const toggle = (id, cls) => (boss && t.toggle ? `<button type="button" class="${cls}" id="${id}" data-term-toggle>${icon(open ? 'lock' : 'check')}${open ? X.close : X.openGo}</button>` : '');
    return `<details class="menu" id="termmenu"><summary class="btn ghost" aria-label="${X.choose}: ${esc(t.name(now))}">${icon('calendar')}<b>${esc(t.name(now))}</b>${icon('down')}</summary>
      <div class="menulist terms">${t.years().map(y => `<div class="yr" role="group" aria-label="${esc(X.year(t.longYear(y)))}"><span>${esc(t.hebrew(y))}<small>${esc(y.replace('-', '/'))}</small></span>${App.config.seasons.map(s => cell({ year: y, season: s.id })).join('')}</div>`).join('')}${toggle('term-toggle-m', 'only-small')}</div></details>
      ${t.gated() ? `<span class="chip only-big${open ? ' approved' : ''}">${open ? X.isOpen : X.isShut}</span>` : ''}${toggle('term-toggle', 'ghost compact only-big')}`;
  }
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-term],[data-term-toggle]');
    if (!b) return;
    if (b.dataset.term) { App.term.set({ year: b.dataset.term.slice(0, 7), season: b.dataset.term.slice(8) }); const s = $('term').querySelector('summary'); if (s) s.focus(); } else App.term.toggle();
  });

  function frame(user) {
    document.body.classList.toggle('in', !!user);
    put($('term'), user ? termBox() : '');
    put($('nav'), !user ? '' : App.features.all().filter(f => inNav(f, user)).map(f => {
      const n = f.badge ? f.badge(user) : 0;
      return `<a href="#${f.route}" data-nav="${f.route}"${current === f ? ' aria-current="page"' : ''} title="${esc(titleOf(f, user))}">${icon(f.icon || 'list')}<span>${esc(titleOf(f, user))}</span>${n ? `<b class="n">${n}</b>` : ''}</a>`;
    }).join(''));
    $('collapse').innerHTML = `${icon(look.narrow ? 'next' : 'prev')}<span>${look.narrow ? T.app.expand : T.app.collapse}</span>`;
    $('collapse').setAttribute('aria-label', look.narrow ? T.app.expand : T.app.collapse);
    const lines = user ? extra.account(user) : [], strip = user && extra.banner(user);
    if (put($('banner'), strip ? `<div class="banner"><span>${esc(strip.text)}</span><button type="button" class="compact" id="${strip.id}">${icon('swap')}${esc(strip.label)}</button></div>` : '') && strip) $(strip.id).onclick = strip.run;
    const fresh = put($('who'), !user ? '' : `<details class="menu" id="account"><summary class="btn ghost" aria-label="${T.app.account}: ${esc(user.name)}">${icon('user')}<span class="name"><b>${esc(user.name)}</b><small>${esc(roleName(user))}</small></span>${icon('down')}</summary>
      <div class="menulist">${lines.map(l => `<button type="button" id="${l.id}">${icon(l.icon)}${esc(l.label)}</button>`).join('')}<button type="button" id="theme">${icon('sun')}${look.theme === 'dark' ? T.app.light : T.app.dark}</button><button type="button" id="logout">${icon('out')}${T.app.logout}</button></div></details>`);
    if (!user || !fresh) return;
    lines.forEach(l => { $(l.id).onclick = l.run; });
    $('theme').onclick = () => { setLook({ theme: look.theme === 'dark' ? 'light' : 'dark' }); frame(App.auth.user()); $('account').querySelector('summary').focus(); };
    $('logout').onclick = () => App.auth.logout();
  }

  function draw() {
    const main = $('main'), user = App.auth.user();
    main.innerHTML = '';
    if (current) current.render(main, App.ctx());
    document.title = `${current && user ? titleOf(current, user) + ' · ' : ''}${App.config.appName}`;
  }

  function render(f) {
    const other = f !== current;
    current = f;
    drawer(false);
    frame(App.auth.user());
    if (!other) return refresh();
    draw();
    window.scrollTo(0, 0);
    // A screen reader starts reading the new page at its heading.
    const h = $('main').querySelector('h1');
    if (h && App.auth.user()) h.focus({ preventScroll: true });
  }

  // How to find the focused control again after the page was drawn anew.
  function pathOf(el) {
    if (!el || !$('main').contains(el)) return null;
    if (el.id) return '#' + CSS.escape(el.id);
    const a = [...el.attributes].filter(x => x.name.startsWith('data-') && x.value);
    return a.length ? el.tagName + a.map(x => `[${x.name}="${CSS.escape(x.value)}"]`).join('') : null;
  }
  function refresh() {
    const was = document.activeElement, path = pathOf(was), y = window.scrollY;
    const sel = was && was.selectionStart != null ? [was.selectionStart, was.selectionEnd] : null;
    const boxes = [...document.querySelectorAll('#main [data-keep]')].map(b => [b.dataset.keep, b.scrollLeft, b.scrollTop]);
    draw();
    boxes.forEach(([k, x, t]) => { const b = document.querySelector(`#main [data-keep="${k}"]`); if (b) { b.scrollLeft = x; b.scrollTop = t; } });
    window.scrollTo(0, y);
    const to = path && $('main').querySelector(path);
    if (!to) return;
    to.focus({ preventScroll: true });
    if (sel) try { to.setSelectionRange(...sel); } catch (e) { /* not a text field */ }
  }

  // The year or semester changed: everything on the screen belongs to another one.
  function redraw() {
    if (!App.auth.user() || !current) return;
    frame(App.auth.user());
    refresh();
  }
  App.bus.on('term', () => { $('toast').classList.remove('show'); redraw(); });

  // ---- messages ----
  // action: { label, run } adds a button, for example "undo".
  function toast(msg, action) {
    const t = $('toast');
    t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action.label)}</button>` : ''}`;
    if (action) t.querySelector('button').onclick = () => { t.classList.remove('show'); action.run(); };
    // A message raised while a dialog is open must sit above it.
    const d = [...document.querySelectorAll('dialog[open]')].pop();
    (d || document.body).append(t);
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.classList.remove('show'); if (t.parentNode !== document.body) document.body.append(t); }, action ? 9000 : 5000);
  }

  // ---- save and connection status ----
  function status() {
    const s = navigator.onLine === false && App.sync.mode() !== 'file' ? { state: 'error', text: T.sync.offline } : App.sync.info();
    const el = $('sync');
    el.className = 'sync ' + s.state;
    el.title = s.text;
    el.querySelector('span').textContent = s.text;
  }

  // ---- the menu on small screens ----
  function drawer(open) {
    document.body.classList.toggle('drawer', open);
    $('burger').setAttribute('aria-expanded', String(open));
    if (open) { const a = $('nav').querySelector('a'); if (a) a.focus(); }
  }

  function start() {
    applyLook();
    $('brand').innerHTML = `<b>${esc(App.config.appName)}</b><small>${esc(App.config.appSub || '')}</small>`;
    $('brand').onclick = e => { e.preventDefault(); if (App.auth.user()) { location.hash = ''; } };
    $('burger').innerHTML = icon('menu');
    $('burger').onclick = () => drawer(!document.body.classList.contains('drawer'));
    $('veil').onclick = () => { drawer(false); $('burger').focus(); };
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('drawer')) { drawer(false); $('burger').focus(); } });
    $('nav').addEventListener('click', () => drawer(false));
    $('collapse').onclick = () => { setLook({ narrow: !look.narrow }); frame(App.auth.user()); $('collapse').focus(); };
    App.bus.on('sync', status);
    ['online', 'offline'].forEach(e => window.addEventListener(e, status));
    status();
  }

  // New data: draw the open page again, unless a booking is being dragged.
  let queued = false;
  function update() {
    if (queued) return;
    queued = true;
    queueMicrotask(function go() {
      // Not under the user's hands: while a list or a menu is open, or a booking is dragged, wait.
      if (App.state.dragging || document.querySelector('#main input[aria-expanded=true], #main details.menu[open]')) return void setTimeout(go, 800);
      queued = false;
      if (!current || !App.auth.user()) return;
      frame(App.auth.user());
      if (current.live) refresh();
    });
  }
  App.bus.on('data', update);

  return { render, refresh, redraw, update, extend, toast, start, current: () => current, theme: () => look.theme || 'light', setTheme: theme => { setLook({ theme }); frame(App.auth.user()); } };
})();
