// Building blocks used by every page: icons, page header, status chip, table, dialog,
// confirm, menu, course picker, file download. Looks are in css/app.css.
App.ui = (() => {
  const { esc } = App.util;
  const T = App.t;

  // 24px line icons, drawn with the text colour.
  const P = {
    home: 'M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-6h4v6', calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', plan: 'M5 4h14v17H5zM9 3h6v3H9zM8.5 11l1.5 1.5 2.5-3M8.5 17l1.5 1.5 2.5-3M15 11.5h1.5M15 17.5h1.5',
    inbox: 'M4 13l2.5-8h11L20 13v6H4zM4 13h5l1 2.5h4l1-2.5h5', book: 'M5 4h9a3 3 0 013 3v13H8a3 3 0 01-3-3zM5 17a3 3 0 013-3h9M19 7v13h-2', exam: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5', users: 'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20c.5-4 3-6 6.5-6s6 2 6.5 6M16 4.5a3.5 3.5 0 010 6M18 14.5c2 .7 3.2 2.6 3.5 5.5',
    report: 'M4 20h16M7 20v-7M12 20V5M17 20v-10', settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 7m-2 0a2 2 0 104 0 2 2 0 10-4 0M9 17m-2 0a2 2 0 104 0 2 2 0 10-4 0', plus: 'M12 5v14M5 12h14', search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM16 16l5 5', close: 'M6 6l12 12M18 6L6 18',
    menu: 'M4 7h16M4 12h16M4 17h16', dots: 'M5 12h.01M12 12h.01M19 12h.01', check: 'M5 12.5l4.5 4.5L19 7.5', warn: 'M12 4l9.5 16h-19zM12 10v4.5M12 17.5v.01', clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3.5 2', user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4.5 21c.6-4.5 3.4-7 7.5-7s6.9 2.5 7.5 7', room: 'M5 21V4h14v17M3 21h18M14.5 12v1.5',
    down: 'M6 9.5l6 6 6-6', next: 'M14.5 6l-6 6 6 6', prev: 'M9.5 6l6 6-6 6', download: 'M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14', upload: 'M12 16V5M7.5 9.5L12 5l4.5 4.5M5 20h14', undo: 'M8 5L4 9l4 4M4 9h10a6 6 0 010 12h-3', edit: 'M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19zM13.5 7l3.5 3.5', trash: 'M5 7h14M9.5 7V4h5v3M7 7l1 13h8l1-13', out: 'M10 4H5v16h5M10 12h10M16 8l4 4-4 4', swap: 'M4 8h14l-3.5-3.5M20 16H6l3.5 3.5', list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01', grid: 'M4 5h16v14H4zM4 10h16M10 10v9M15 10v9', lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 017 0v3', sun: 'M12 16a4 4 0 100-8 4 4 0 000 8zM12 3v2M12 19v2M3 12h2M19 12h2M5.5 5.5L7 7M17 17l1.5 1.5M18.5 5.5L17 7M7 17l-1.5 1.5', print: 'M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z'
  };
  const icon = name => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${P[name] || ''}"/></svg>`;

  // Numbers, codes and time ranges keep their order inside Hebrew text.
  const ltr = s => `<bdi dir="ltr">${esc(s)}</bdi>`;

  const page = ({ title, sub = '', actions = '' }) => `
    <header class="page"><div><h1 tabindex="-1">${esc(title)}</h1>${sub ? `<p class="muted">${sub}</p>` : ''}</div>${actions ? `<div class="tools">${actions}</div>` : ''}</header>`;

  const STATUS_ICON = { pending: 'clock', approved: 'check', rejected: 'close' };
  const chip = (status, text) => `<span class="chip ${esc(status)}">${icon(STATUS_ICON[status] || 'clock')}${esc(text || T.status[status] || status)}</span>`;

  const empty = (title, hint = '', action = '') => `<div class="empty"><b>${esc(title)}</b>${hint ? `<p>${esc(hint)}</p>` : ''}${action}</div>`;

  // cols: [{ t: heading, c: row → html, cls }]. On a phone each row becomes a card with the headings beside the values.
  const table = ({ cols, rows, caption, none = '', rowAttr = () => '' }) => (rows.length ? `
    <div class="tablewrap"><table class="stack"><caption class="sr">${esc(caption)}</caption>
      <thead><tr>${cols.map(c => `<th scope="col"${c.cls ? ` class="${c.cls}"` : ''}>${c.t ? esc(c.t) : `<span class="sr">${T.common.actions}</span>`}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(r => `<tr ${rowAttr(r)}>${cols.map(c => `<td${c.cls ? ` class="${c.cls}"` : ''} data-l="${esc(c.t)}">${c.c(r)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : none);

  const seg = (name, items, value, label) => `<div class="seg" role="group" aria-label="${esc(label)}">${items.map(([v, text, n]) =>
    `<button type="button" data-${name}="${esc(v)}" aria-pressed="${String(v) === String(value)}">${esc(text)}${n ? ` <span class="n">${n}</span>` : ''}</button>`).join('')}</div>`;

  const field = (id, label, control, { hint = '', cls = '' } = {}) => `<div class="field ${cls}"><label for="${id}">${esc(label)}</label>${control}${hint ? `<p class="hint">${esc(hint)}</p>` : ''}<p class="ferr" id="${id}-err" hidden></p></div>`;
  // Shows (or clears) the message under a field made by field().
  function fieldError(root, id, message) {
    const p = root.querySelector(`#${id}-err`), i = root.querySelector('#' + id);
    if (!p) return;
    p.hidden = !message; p.textContent = message || '';
    if (!i) return;
    if (message) { i.setAttribute('aria-invalid', 'true'); i.setAttribute('aria-describedby', p.id); } else { i.removeAttribute('aria-invalid'); i.removeAttribute('aria-describedby'); }
  }

  // ---- dialogs ----
  // Kept outside the page, so a page drawn again behind a dialog does not touch it.
  function dialog({ title, sub = '', body = '', foot = '', side = false, wide = false, onClose }) {
    const back = document.activeElement, key = back && back.id;
    const d = document.createElement('dialog');
    d.className = side ? 'side' : wide ? 'wide' : '';
    d.setAttribute('aria-labelledby', 'dlg-h');
    d.innerHTML = `<div class="dhead"><div><h2 id="dlg-h">${esc(title)}</h2>${sub ? `<p class="muted">${sub}</p>` : ''}</div>
      <button type="button" class="iconbtn" data-close aria-label="${T.common.close}">${icon('close')}</button></div><div class="dbody">${body}</div>${foot ? `<div class="dfoot">${foot}</div>` : ''}`;
    document.body.append(d);
    let ended = false;
    function end() {
      if (ended) return;
      ended = true;
      d.remove();
      const to = back && back.isConnected ? back : key ? document.getElementById(key) : null;
      if (to) to.focus({ preventScroll: true });
      if (onClose) onClose();
    }
    const close = () => { d.close(); end(); };
    d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-close]')) close(); });
    d.addEventListener('close', end);                // the Escape key
    d.showModal();
    return { el: d, close, $: s => d.querySelector(s) };
  }

  function confirm({ title, text = '', html = '', ok = T.common.confirm, danger = false }) {
    return new Promise(done => {
      let yes = false;
      const d = dialog({ title, body: html || `<p>${esc(text)}</p>`, onClose: () => done(yes),
        foot: `<button type="button" class="ghost" data-close>${T.common.cancel}</button><button type="button" class="${danger ? 'danger' : ''}" data-ok>${esc(ok)}</button>` });
      d.$('[data-ok]').onclick = () => { yes = true; d.close(); };
      d.$(danger ? '.dfoot [data-close]' : '[data-ok]').focus();
    });
  }

  // ---- menus (a button that opens a short list) ----
  const menu = (label, items, { ic = 'dots', cls = 'ghost', id = 'more' } = {}) => `<details class="menu" id="${id}"><summary class="btn ${cls}">${icon(ic)}<span>${esc(label)}</span></summary><div class="menulist">${items.join('')}</div></details>`;
  document.addEventListener('click', e => document.querySelectorAll('details.menu[open]').forEach(m => { if (!m.contains(e.target) || e.target.closest('.menulist button, .menulist a, .menulist label')) m.open = false; }));
  document.addEventListener('keydown', e => {
    const m = e.key === 'Escape' && e.target.closest && e.target.closest('details.menu[open]');
    if (m) { m.open = false; m.querySelector('summary').focus(); }
  });

  // ---- course picker: type part of a name or a number ----
  const bare = s => String(s).replace(/^0+/, '');
  const plain = s => String(s).toLowerCase().replace(/["'׳״.\-–]/g, ' ').replace(/\s+/g, ' ').trim();
  // Every word typed must be in the name, or in the number (leading zeros don't matter).
  function match(course, text) {
    const words = plain(text).split(' ').filter(Boolean), name = plain(course.name);
    return words.every(w => name.includes(w) || course.code.includes(w) || (/^\d+$/.test(w) && bare(course.code).startsWith(bare(w) || w)));
  }
  const groupOf = c => (App.catalog.alwaysElective(c.code) ? 1 : App.catalog.technionWide(c.code) ? 2 : 0);
  const MAX = 40;
  // Puts a picker into `host`. onPick gets the course, 'other', or null when cleared.
  function picker(host, { id, courses, value = '', other = false, clearable = false, label, onPick }) {
    const text = c => `${c.code} · ${c.name}`;
    let chosen = courses.find(c => c.code === value) || null, shown = [], at = -1;
    host.classList.add('picker');
    host.innerHTML = `<div class="pin">${icon('search')}<input id="${id}" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${id}-l" autocomplete="off" placeholder="${esc(T.picker.ph)}"${label ? ` aria-label="${esc(label)}"` : ''}>
      ${clearable ? `<button type="button" class="iconbtn" aria-label="${T.picker.clear}" hidden>${icon('close')}</button>` : ''}</div><ul id="${id}-l" role="listbox" aria-label="${T.common.course}" hidden></ul><p class="sr" role="status"></p>`;
    const inp = host.querySelector('input'), ul = host.querySelector('ul'), say = host.querySelector('[role=status]'), x = host.querySelector('button');
    const rest = () => { inp.value = chosen ? text(chosen) : ''; if (x) x.hidden = !chosen; };
    const close = () => { ul.hidden = true; inp.setAttribute('aria-expanded', 'false'); inp.removeAttribute('aria-activedescendant'); at = -1; };
    function mark(i) {
      at = i;
      ul.querySelectorAll('[role=option]').forEach((o, k) => { o.setAttribute('aria-selected', String(k === i)); if (k === i) { inp.setAttribute('aria-activedescendant', o.id); o.scrollIntoView({ block: 'nearest' }); } });
    }
    function open(q) {
      const all = courses.filter(c => match(c, q)).map(c => [groupOf(c), c]).sort((a, b) => a[0] - b[0]).map(p => p[1]);
      shown = all.slice(0, MAX);
      let g = -1;
      ul.innerHTML = shown.map((c, i) => `${groupOf(c) !== g ? `<li class="g" role="presentation">${T.picker.groups[g = groupOf(c)]}</li>` : ''}<li role="option" id="${id}-o${i}" data-i="${i}" aria-selected="false"><span>${esc(c.name)}</span><small>${ltr(c.code)} · ${esc(App.courses.fmtCredits(c.credits))} ${T.common.credits}</small></li>`).join('')
        + (all.length > MAX ? `<li class="g" role="presentation">${T.picker.more(all.length - MAX)}</li>` : '') + (all.length ? '' : `<li class="g" role="presentation">${T.picker.none}</li>`)
        + (other ? `<li role="option" id="${id}-o${shown.length}" data-i="${shown.length}" aria-selected="false" class="other">${T.picker.other}</li>` : '');
      if (other) shown.push('other');
      ul.hidden = false; inp.setAttribute('aria-expanded', 'true');
      say.textContent = T.picker.found(all.length);
      if (q && all.length) mark(0); else at = -1;
    }
    const pick = i => { const c = shown[i]; if (!c) return; chosen = c === 'other' ? null : c; close(); rest(); onPick(c); };
    inp.onfocus = () => inp.select();
    inp.onclick = () => { if (ul.hidden) open(''); };
    inp.oninput = () => open(inp.value);
    inp.onblur = () => setTimeout(() => { if (!host.contains(document.activeElement)) { close(); rest(); } }, 0);
    inp.onkeydown = e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (ul.hidden) return open(''); if (shown.length) mark(e.key === 'ArrowDown' ? (at + 1) % shown.length : at > 0 ? at - 1 : shown.length - 1); }
      else if (e.key === 'Enter') { e.preventDefault(); if (!ul.hidden && at >= 0) pick(at); }
      else if (e.key === 'Escape' && !ul.hidden) { e.preventDefault(); e.stopPropagation(); close(); rest(); }
    };
    ul.onpointerdown = e => { e.preventDefault(); const o = e.target.closest('[data-i]'); if (o) pick(+o.dataset.i); };
    if (x) x.onclick = () => { chosen = null; rest(); inp.focus(); onPick(null); };
    rest();
    return { focus: () => inp.focus(), value: () => (chosen ? chosen.code : '') };
  }

  function download(name, data, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type }));
    a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    App.shell.toast(T.common.exported(name));
  }
  const downloadCsv = (name, text) => download(name, '\ufeff' + text, 'text/csv');

  const dateTime = iso => (iso ? new Date(iso).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Jerusalem' }) : '');

  return { icon, ltr, page, chip, empty, table, seg, field, fieldError, dialog, confirm, menu, picker, match, plain, download, downloadCsv, dateTime };
})();
