import { layout } from './server.mjs';
import { PASS_REASONS, UNDECIDED_REASONS } from './attendance.mjs';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[c]);

const ico = {
  cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
  users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  wallet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="3"/><path d="M16 12h4"/></svg>',
  pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 1 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.2"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9 12l2 2 4-4"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
  help: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
  bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
  utensils: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3zm0 0v7"/></svg>',
  sparkles: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/></svg>',
  list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>',
  poll: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v18h18"/><rect x="7" y="10" width="3" height="7" rx="1"/><rect x="13" y="6" width="3" height="11" rx="1"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6l8-4z"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
};

function firstName(full) {
  const s = String(full ?? '').trim();
  return s ? s.split(/\s+/)[0] : 'Friend';
}

function attendanceModals(ownRsvp) {
  const isAnon = ownRsvp?.visibility === 'private';
  return `
  <dialog class="att-modal modal-going" data-att-modal="Going" aria-label="Confirm Going">
    <div class="resort-modal-shell">
      <div class="resort-modal-head">
        <div class="modal-title-row"><span class="modal-accent-ico is-going">${ico.check}</span><h2>You're joining the event!</h2></div>
        <button type="button" class="icon-btn" data-att-modal-close aria-label="Close">${ico.close}</button>
      </div>
      <form method="post" action="/attendance/submit" class="resort-modal-body">
        <input type="hidden" name="status" value="Going">
        <p class="panel-sub">Confirm your attendance so we can include you in the event preparations.</p>
        <label class="anon-toggle-row"><input type="checkbox" name="anonymous" ${isAnon ? 'checked' : ''}><span><strong>Respond anonymously</strong><small>Hidden from other participants. Authorized administrators can still view your response.</small></span></label>
        <div class="modal-footer-actions">
          <button type="button" class="quiet" data-att-modal-close>Cancel</button>
          <button type="submit" class="btn-going">Confirm Attendance</button>
        </div>
      </form>
    </div>
  </dialog>
  <dialog class="att-modal modal-pass" data-att-modal="Pass" aria-label="Confirm Pass">
    <div class="resort-modal-shell">
      <div class="resort-modal-head">
        <div class="modal-title-row"><span class="modal-accent-ico is-pass">${ico.x}</span><h2>Can't make it?</h2></div>
        <button type="button" class="icon-btn" data-att-modal-close aria-label="Close">${ico.close}</button>
      </div>
      <form method="post" action="/attendance/submit" class="resort-modal-body" data-reason-form="Pass">
        <input type="hidden" name="status" value="Pass">
        <input type="hidden" name="reason_category" value="" data-cat-input>
        <p class="panel-sub">Please let us know why you won't be able to attend.</p>
        <div class="reason-chips">${PASS_REASONS.map(r => `<button type="button" class="reason-chip" data-chip="${esc(r)}">${esc(r)}</button>`).join('')}</div>
        <label><span>Your reason <strong style="color:var(--danger)">*</strong></span><textarea name="reason" rows="3" maxlength="500" placeholder="Please tell us why you won't be able to attend…" data-reason-text></textarea></label>
        <div class="reason-meta"><small data-reason-hint>Select a reason chip or enter a custom reason.</small><small data-char-count>0 / 500</small></div>
        <label class="anon-toggle-row"><input type="checkbox" name="anonymous" ${isAnon ? 'checked' : ''}><span><strong>Respond anonymously</strong><small>Hidden from other participants; visible to authorized administrators.</small></span></label>
        <div class="modal-footer-actions">
          <button type="button" class="quiet" data-att-modal-close>Cancel</button>
          <button type="submit" class="btn-pass" data-reason-submit disabled>Confirm Pass</button>
        </div>
      </form>
    </div>
  </dialog>
  <dialog class="att-modal modal-undecided" data-att-modal="Undecided" aria-label="Confirm Undecided">
    <div class="resort-modal-shell">
      <div class="resort-modal-head">
        <div class="modal-title-row"><span class="modal-accent-ico is-undecided">${ico.help}</span><h2>Still deciding?</h2></div>
        <button type="button" class="icon-btn" data-att-modal-close aria-label="Close">${ico.close}</button>
      </div>
      <form method="post" action="/attendance/submit" class="resort-modal-body" data-reason-form="Undecided">
        <input type="hidden" name="status" value="Undecided">
        <input type="hidden" name="reason_category" value="" data-cat-input>
        <p class="panel-sub">Let us know what's keeping you from confirming so we can plan accordingly.</p>
        <div class="reason-chips">${UNDECIDED_REASONS.map(r => `<button type="button" class="reason-chip" data-chip="${esc(r)}">${esc(r)}</button>`).join('')}</div>
        <label><span>Your reason <strong style="color:var(--warn)">*</strong></span><textarea name="reason" rows="3" maxlength="500" placeholder="Tell us what's keeping you from deciding…" data-reason-text></textarea></label>
        <div class="reason-meta"><small data-reason-hint>Select a reason chip or enter a custom reason.</small><small data-char-count>0 / 500</small></div>
        <label class="anon-toggle-row"><input type="checkbox" name="anonymous" ${isAnon ? 'checked' : ''}><span><strong>Respond anonymously</strong><small>Hidden from other participants; visible to authorized administrators.</small></span></label>
        <div class="modal-footer-actions">
          <button type="button" class="quiet" data-att-modal-close>Cancel</button>
          <button type="submit" class="btn-undecided" data-reason-submit disabled>Confirm Undecided</button>
        </div>
      </form>
    </div>
  </dialog>`;
}

export function dashboardOverview({
  viewer,
  summary,
  overview,
  ownRsvp = null,
  openPolls = [],
  pendingItems = [],
  adminView = false,
  saved = '',
}) {
  const evt = overview?.event ?? {
    name: 'BSIT 4D Year-End Party 2026',
    outing_date: null,
    start_time: null,
    location: 'Marinduque',
    venue: '',
    status: 'Planning',
    budget: null,
    banner_url: '',
  };

  const ssot = overview?.stats;
  const counts = ssot ? {
    Going: Number(ssot.going) || 0,
    Undecided: Number(ssot.undecided) || 0,
    Pass: Number(ssot.pass) || 0,
    'No response': Number(ssot.no_response) || 0,
  } : (summary?.counts ?? { Going: 0, Undecided: 0, Pass: 0, 'No response': 0 });
  const registered = Number(ssot?.registered ?? overview?.registered_members ?? (counts.Going + counts.Undecided + counts.Pass + counts['No response'])) || 0;

  const hasDate = Boolean(evt.outing_date);
  const formattedDate = hasDate
    ? new Date(evt.outing_date + 'T00:00:00+08:00').toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })
    : 'To be announced';
  const countdownIso = hasDate ? `${evt.outing_date}T${evt.start_time || '08:00:00'}+08:00` : '';
  const venueDisplay = evt.venue ? evt.venue : 'To be announced';
  const hasBudget = evt.budget !== null && evt.budget !== undefined && evt.budget !== '';

  const bannerSrc = evt.banner_url || '/resorts/hero-banner.svg';
  const name = firstName(viewer?.name);
  const announcements = Array.isArray(overview?.announcements) ? overview.announcements.slice(0, 3) : [];
  const activePolls = Array.isArray(openPolls) ? openPolls.slice(0, 2) : [];

  const shortcuts = [
    { href: adminView ? '/admin/venues' : '/venues', icon: ico.pin, label: 'Venue & Voting', tag: evt.venue ? 'Finalized' : '4 resorts' },
    { href: adminView ? '/admin/itinerary' : '/itinerary', icon: ico.cal, label: 'Itinerary & Schedule', tag: 'Draft' },
    { href: adminView ? '/admin/finance' : '/finance', icon: ico.wallet, label: 'Budget & Finance', tag: hasBudget ? 'Configured' : 'Not yet set' },
    { href: '/food', icon: ico.utensils, label: 'Food & Meals', tag: 'Planning' },
    { href: adminView ? '/admin/activities' : '/activities', icon: ico.sparkles, label: 'Games & Activities', tag: 'Ideas' },
    { href: adminView ? '/admin/preparation' : '/preparation', icon: ico.list, label: 'Tasks & Checklist', tag: 'Checklist' },
  ];

  const ownStatus = ownRsvp?.status || null;
  const myAttendanceCard = `
    <section class="card simple-my-att">
      <div class="panel-head">
        <h2>My Attendance</h2>
        ${ownStatus ? `<span class="badge ${ownStatus === 'Going' ? 'badge-verified' : 'badge-estimated'}">${esc(ownStatus)}</span>` : ''}
      </div>
      ${ownStatus ? `
        <p class="simple-att-status">
          ${ownStatus === 'Going' ? "You're confirmed to join the event!" : ownStatus === 'Pass' ? 'Your Pass response has been recorded.' : 'Still deciding — update anytime while open.'}
          ${ownRsvp?.visibility === 'private' ? '<span class="badge" style="margin-left:0.35rem">Anonymous</span>' : ''}
        </p>
        ${ownRsvp?.reason ? `<p class="panel-sub">Reason: ${esc(ownRsvp.reason)}</p>` : ''}
        <div class="simple-choice-row" style="margin-top:0.75rem">
          <button type="button" class="secondary" data-att-choose="Going">${ico.check} Going</button>
          <button type="button" class="secondary" data-att-choose="Pass">${ico.x} Pass</button>
          <button type="button" class="secondary" data-att-choose="Undecided">${ico.help} Undecided</button>
        </div>
      ` : `
        <p class="simple-att-prompt">Will you be joining us?</p>
        <div class="simple-choice-row">
          <button type="button" class="simple-choice choice-going" data-att-choose="Going">${ico.check}<span>Going</span></button>
          <button type="button" class="simple-choice choice-pass" data-att-choose="Pass">${ico.x}<span>Pass</span></button>
          <button type="button" class="simple-choice choice-undecided" data-att-choose="Undecided">${ico.help}<span>Undecided</span></button>
        </div>
      `}
    </section>`;

  const attendanceOverviewCard = `
    <section class="card simple-att-overview">
      <div class="panel-head">
        <h2>Attendance Overview</h2>
        <a href="${adminView ? '/admin/attendance' : '/attendance'}">View Attendance →</a>
      </div>
      <div class="simple-att-stats">
        <div class="simple-stat"><strong>${registered}</strong><span>Registered</span></div>
        <div class="simple-stat is-going"><strong>${counts.Going}</strong><span>Going</span></div>
        <div class="simple-stat is-pass"><strong>${counts.Pass}</strong><span>Pass</span></div>
        <div class="simple-stat is-undecided"><strong>${counts.Undecided}</strong><span>Undecided</span></div>
        <div class="simple-stat"><strong>${counts['No response']}</strong><span>No Response</span></div>
      </div>
    </section>`;

  const adminStrip = adminView ? `
    <section class="card simple-admin-bar">
      <div class="panel-head">
        <h2>${ico.shield} Admin Quick Actions</h2>
      </div>
      <div class="simple-admin-actions">
        <a class="button secondary" href="/admin/attendance">${ico.users} Manage Participants</a>
        <a class="button secondary" href="/admin/forms">${ico.poll} Create Poll</a>
        <a class="button secondary" href="/admin/reminders">${ico.bell} Post Announcement</a>
        <a class="button secondary" href="/admin/event-settings">${ico.cal} Manage Event</a>
      </div>
      ${pendingItems.length ? `<div class="simple-attention-list">${pendingItems.map(item => `<a class="simple-attention-pill" href="${esc(item.href)}"><strong>${esc(item.label)}</strong><span>Review →</span></a>`).join('')}</div>` : ''}
    </section>` : '';

  const announcementsCard = `
    <section class="card">
      <div class="panel-head">
        <h2>${ico.bell} Announcements</h2>
        <a href="${adminView ? '/admin/reminders' : '/reminders'}">View All →</a>
      </div>
      ${announcements.length ? `<ul class="simple-ann-list">${announcements.map(a => `<li>
        <div class="simple-ann-top">
          <strong>${esc(a.title)}</strong>
          <time>${a.published ? esc(new Date(a.published).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })) : ''}</time>
        </div>
        <p>${esc(String(a.body ?? '').slice(0, 140))}${String(a.body ?? '').length > 140 ? '…' : ''}</p>
      </li>`).join('')}</ul>` : `<p class="panel-sub" style="margin:0">No announcements published yet.</p>`}
    </section>`;

  const activePollsCard = activePolls.length ? `
    <section class="card">
      <div class="panel-head">
        <h2>${ico.poll} Active Polls</h2>
      </div>
      <ul class="simple-poll-list">${activePolls.map(p => `<li>
        <div>
          <strong>${esc(p.title)}</strong>
          <small>${p.deadline ? `Closes ${esc(p.deadline)}` : 'Voting open'} · ${p.voted ? 'Voted' : 'Not yet voted'}</small>
        </div>
        <a class="button ${p.voted ? 'secondary' : ''}" href="${esc(p.href)}">${p.voted ? 'View Poll' : 'Vote'}</a>
      </li>`).join('')}</ul>
    </section>` : '';

  return `
  <section class="dash-hero simple-hero" style="--hero-img:url('${esc(bannerSrc)}')">
    <div class="dash-hero-inner">
      <div class="dash-hero-copy">
        <p class="dash-greeting" data-live-greeting data-first-name="${esc(name)}">Welcome back, ${esc(name)}</p>
        <h1>${esc(evt.name)}</h1>
        <div class="dash-hero-pills">
          <span class="badge badge-phase">${esc(evt.status || 'Planning')}</span>
          <span class="badge">${ico.cal} ${esc(formattedDate)}</span>
          <span class="badge">${ico.pin} ${esc(venueDisplay)}</span>
        </div>
      </div>
      ${hasDate ? `<div class="countdown-boxes simple-countdown" data-countdown-target="${esc(countdownIso)}">
        <div><strong data-cd-days>00</strong><span>Days</span></div>
        <div><strong data-cd-hours>00</strong><span>Hrs</span></div>
        <div><strong data-cd-mins>00</strong><span>Min</span></div>
        <div><strong data-cd-secs>00</strong><span>Sec</span></div>
      </div>` : ''}
    </div>
  </section>

  ${saved ? `<p role="status" class="att-toast">${esc(saved)}</p>` : ''}

  <div class="simple-top-row">
    ${attendanceOverviewCard}
    ${myAttendanceCard}
  </div>

  ${adminStrip}

  <section class="card">
    <div class="panel-head"><h2>Quick Navigation</h2></div>
    <div class="simple-nav-grid">
      ${shortcuts.map(s => `<a class="simple-nav-tile" href="${esc(s.href)}">
        <span class="qa-icon">${s.icon}</span>
        <div class="simple-nav-text">
          <strong>${esc(s.label)}</strong>
          <small>${esc(s.tag)}</small>
        </div>
      </a>`).join('')}
    </div>
  </section>

  <div class="${activePolls.length ? 'columns' : ''}">
    ${announcementsCard}
    ${activePollsCard}
  </div>

  ${attendanceModals(ownRsvp)}
  <script src="/dashboard-client.js" defer></script>
  <script src="/attendance-client.js" defer></script>`;
}

export function simplifiedDashboardPage(opts) {
  const title = opts.adminView ? 'Admin Dashboard' : 'Dashboard';
  return layout(title, dashboardOverview(opts), opts.adminView ? 'admin' : 'app', true, Boolean(opts.canAdmin ?? opts.adminView));
}
