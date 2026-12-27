// Feature: requests list. Managers see everyone's requests and approve/reject;
// requesters see their own.
App.features.register({
  id: 'requests', route: 'requests', roles: ['requester', 'manager'], nav: true, order: 30, live: true,
  title: u => (u && u.roles.includes('manager') ? 'Manager inbox' : 'My requests'),
  render(el, ctx) {
    const { esc } = ctx.util;
    const W = App.week;
    const cfg = ctx.config;
    const isMgr = ctx.user.roles.includes('manager');
    const resName = id => (cfg.resources.find(r => r.id === id) || { name: id }).name;
    const all = ctx.store.requests().slice().sort((a, b) => W.semOf(a) - W.semOf(b) || (a.day + a.start).localeCompare(b.day + b.start));
    const rows = isMgr ? all : all.filter(r => r.requesterId === ctx.user.id);
    const pending = rows.filter(r => r.status === 'pending').length;

    el.innerHTML = `
      <section class="band head"><div>
        <h1>${isMgr ? 'Manager inbox' : 'My requests'}</h1>
        <p class="muted">${pending} pending${isMgr ? ' · approving adds the booking to the weekly schedule' : ''}</p>
      </div></section>
      <div class="scroll"><table class="stack">
        <thead><tr><th>When</th><th>Resource</th><th>קורס</th><th>מרצה</th>${isMgr ? '<th>Requested by</th>' : ''}<th>Status</th>${isMgr ? '<th></th>' : ''}</tr></thead>
        <tbody>${rows.length ? rows.map(r => `
          <tr>
            <td>${esc(W.dayName(r.day))}<br><small>${esc(r.start)}–${esc(r.end)} · <span dir="rtl">${esc(W.semName(W.semOf(r)))}</span></small></td>
            <td>${esc(resName(r.resourceId))}</td>
            <td dir="rtl">${(c => `<b>${esc(c.name || '–')}</b><br><small>${esc(c.code)} · ${esc(App.courses.requestType(c.type))} · ${esc(App.courses.fmtCredits(c.credits))} נק"ז</small>${r.purpose ? `<br><small>${esc(r.purpose)}</small>` : ''}`)(App.courses.info(r))}</td>
            <td dir="rtl">${esc(r.lecturer || '–')}</td>
            ${isMgr ? `<td>${esc(r.requesterName)}</td>` : ''}
            <td><span class="chip ${esc(r.status)}">${esc(r.status)}</span></td>
            ${isMgr ? `<td class="act">${r.status === 'pending'
              ? `<button data-a="approve" data-id="${esc(r.id)}">Approve</button><button class="ghost" data-a="reject" data-id="${esc(r.id)}">Reject</button>` : ''}</td>` : ''}
          </tr>`).join('') : `<tr><td colspan="7" class="muted">No requests yet.</td></tr>`}
        </tbody></table></div>
      ${isMgr ? `<section class="outbox"><h2>Sent notifications</h2><p class="small muted">Simulated. Production sends these through Microsoft Graph (Outlook / Teams).</p>
        ${ctx.store.outbox().slice(0, 5).map(m => `<article class="mail"><b>${esc(m.subject)}</b><span>To ${esc(m.to)}</span><p>${esc(m.body)}</p></article>`).join('') || '<p class="muted">Nothing sent yet.</p>'}
      </section>` : ''}`;

    el.querySelectorAll('button[data-a]').forEach(b => b.onclick = () => {
      const r = ctx.store.requests().find(x => x.id === b.dataset.id);
      if (!r) return;
      if (b.dataset.a === 'approve') {
        // Re-check against confirmed bookings before approving (server does this too).
        const res = ctx.rules.evaluate({ ...r, ignoreId: r.id }).find(x => x.id === 'conflict');
        if (res && !res.ok) { ctx.toast('אי אפשר לאשר. ' + res.message); return; }
        const c = App.courses.info(r);
        ctx.store.addEvent({ id: 'ev-' + r.id, semester: W.semOf(r), day: r.day, start: r.start, end: r.end, resourceId: r.resourceId,
          courseCode: c.code, courseName: c.name, credits: c.credits, type: c.type, lecturer: c.lecturer || r.requesterName }, { record: false });
        ctx.store.updateRequest(r.id, { status: 'approved' });
      } else {
        ctx.store.updateRequest(r.id, { status: 'rejected' });
      }
      ctx.store.sendMail({ to: r.requesterName, subject: `Your request was ${b.dataset.a}d`, body: `${resName(r.resourceId)}, every ${W.label(r)}, ${W.semName(W.semOf(r))}: ${App.courses.info(r).name} (${r.type})` });
      ctx.toast(`Request ${b.dataset.a}d`);
    });
  }
});
