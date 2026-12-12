const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
})[c]);

const php = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });

const ico = {
  cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
  users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  wallet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="3"/><path d="M16 12h4"/></svg>',
  pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>',
  bolt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
  bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
  list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>',
  utensils: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2v0a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/></svg>',
  sparkles: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3z"/></svg>',
};

function firstName(fullName) {
  return String(fullName ?? '').trim().split(/\s+/)[0] || 'there';
}

function placeholderThumb(title) {
  const s = String(title ?? '').toLowerCase();
  if (s.includes('freedom')) return '/resorts/freedom-eco.svg';
  if (s.includes('pinky') || s.includes('taha')) return '/resorts/pinkys-taha.svg';
  if (s.includes('sunflower')) return '/resorts/sunflower-farm.svg';
  if (s.includes('aml')) return '/resorts/amls-resort.svg';
  return '/resorts/freedom-eco.svg';
}

export function dashboardOverview({ viewer, summary, overview, poll, adminView = false }) {
  const evt = overview?.event ?? {
    name: 'BSIT 4D Year-End Party 2026',
    description: 'A year-end celebration and bonding activity for BSIT 4D students.',
    outing_date: null,
    location: 'Marinduque',
    venue: '',
    status: 'Planning',
    budget: null,
    contribution: null,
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
  const confirmed = Number(counts.Going) || 0;
  const responseRate = registered > 0 ? Math.round(((counts.Going + counts.Undecided + counts.Pass) / registered) * 100) : 0;

  const hasBudget = evt.budget !== null && evt.budget !== undefined && evt.budget !== '';
  const budgetLabel = hasBudget ? php.format(Number(evt.budget)) : 'Not yet set';
  const collected = Number(overview?.collected_cents ?? 0) / 100;
  const expenses = Number(overview?.expenses_cents ?? 0) / 100;
  const availableCash = Math.round((collected - expenses) * 100) / 100;

  const milestones = Array.isArray(overview?.milestones) ? overview.milestones : [];
  const milestonePct = Number(overview?.milestone_pct ?? 0) || 0;
  const ringCircumference = 2 * Math.PI * 44;
  const ringOffset = ringCircumference * (1 - milestonePct / 100);

  const announcements = Array.isArray(overview?.announcements) ? overview.announcements : [];
  const options = Array.isArray(poll?.options) ? poll.options : [];
  const resultsAvailable = Boolean(poll?.results_available);
  const totalVotes = Number(poll?.total_votes ?? 0) || 0;

  const hasDate = Boolean(evt.outing_date);
  const formattedDate = hasDate
    ? new Date(evt.outing_date + 'T00:00:00+08:00').toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', weekday: 'short' })
    : 'To be announced';
  const countdownIso = hasDate ? `${evt.outing_date}T${evt.start_time || '08:00:00'}+08:00` : '';

  const bannerSrc = evt.banner_url || '/resorts/hero-banner.svg';
  const name = firstName(viewer?.name);

  const quickActions = [
    { href: '#venue-options', icon: ico.pin, title: 'Vote for Venue', desc: `${options.length || 4} Marinduque resorts`, highlight: true },
    { href: adminView ? '/admin/attendance' : '/attendance', icon: ico.check, title: 'Confirm Attendance', desc: `${counts.Going} Going so far` },
    { href: adminView ? '/admin/itinerary' : '/itinerary', icon: ico.cal, title: 'View Itinerary', desc: `${overview?.counts?.itinerary ?? 15} draft activities` },
    { href: '/food', icon: ico.utensils, title: 'Food Planning', desc: `${overview?.counts?.food ?? 17} menu options` },
    { href: adminView ? '/admin/finance' : '/finance', icon: ico.wallet, title: 'Budget & Finance', desc: hasBudget ? budgetLabel : 'Budget not yet set' },
    { href: adminView ? '/admin/preparation' : '/preparation', icon: ico.list, title: 'Tasks & Checklist', desc: `${overview?.counts?.tasks_pending ?? 17} pending tasks` },
  ];

  const venueSummaryRows = options.slice(0, 4).map(opt => {
    const thumb = opt.photo_available ? `/venue-option-photo?id=${esc(opt.id)}` : placeholderThumb(opt.title);
    const v = resultsAvailable ? (Number(opt.votes) || 0) : 0;
    const pct = resultsAvailable && totalVotes > 0 ? Math.round((v / totalVotes) * 100) : 0;
    return `<li class="rank-item">
      <img class="rank-thumb" src="${esc(thumb)}" alt="${esc(opt.title)}" loading="lazy">
      <div class="rank-meta">
        <div class="rank-meta-top"><strong>${esc(opt.title)}</strong><span>${resultsAvailable ? `${v} votes · ${pct}%` : `${php.format(opt.entrance)}/pax`}</span></div>
        <div class="vote-bar"><span style="width:${pct}%"></span></div>
      </div>
    </li>`;
  }).join('');

  return `
  <section class="dash-hero" style="--hero-img:url('${esc(bannerSrc)}')">
    <div class="dash-hero-inner">
      <div class="dash-hero-copy">
        <p class="dash-greeting" data-live-greeting data-first-name="${esc(name)}">Welcome back, ${esc(name)}</p>
        <h1>${esc(evt.name)}</h1>
        <p class="dash-tagline">Plan · Vote · Prepare · Celebrate Together</p>
        <p class="dash-desc">${esc(evt.description)}</p>
        <div class="dash-hero-pills">
          <span class="badge badge-phase">${esc(evt.status || 'Planning')}</span>
          <span class="badge">${ico.pin} ${esc(evt.venue || evt.location || 'Marinduque')}</span>
        </div>
      </div>
      <div class="dash-date-chip">
        <span class="kpi-icon">${ico.cal}</span>
        <div>
          <span class="kpi-label">Event Date</span>
          <strong>${esc(formattedDate)}</strong>
        </div>
      </div>
    </div>
  </section>

  <section class="dash-kpi-grid" aria-label="Event overview statistics">
    <div class="resort-kpi-card">
      <span class="kpi-icon">${ico.users}</span>
      <div class="kpi-copy">
        <strong class="kpi-value">${registered}</strong>
        <span class="kpi-label">Registered · ${confirmed} Going (${responseRate}% responded)</span>
      </div>
    </div>
    <div class="resort-kpi-card">
      <span class="kpi-icon">${ico.wallet}</span>
      <div class="kpi-copy">
        <strong class="kpi-value">${esc(budgetLabel)}</strong>
        <span class="kpi-label">Event Budget</span>
      </div>
    </div>
    <div class="resort-kpi-card">
      <span class="kpi-icon">${ico.pin}</span>
      <div class="kpi-copy">
        <strong class="kpi-value">${options.length}</strong>
        <span class="kpi-label">Venue Options (${esc(poll?.state || 'draft')})</span>
      </div>
    </div>
    <div class="resort-kpi-card">
      <span class="kpi-icon">${ico.check}</span>
      <div class="kpi-copy">
        <strong class="kpi-value">${milestonePct}%</strong>
        <span class="kpi-label">Preparation Progress</span>
      </div>
    </div>
  </section>

  <div class="dash-bento">
    <div class="dash-bento-main">
      <section class="card dash-countdown-card">
        <div class="panel-head">
          <h2>${ico.cal} Event Countdown</h2>
          ${adminView && !hasDate ? '<a class="secondary" href="#final-venue">Set Event Date</a>' : ''}
        </div>
        ${hasDate ? `
          <div class="countdown-boxes" data-countdown-target="${esc(countdownIso)}">
            <div><strong data-cd-days>00</strong><span>Days</span></div>
            <div><strong data-cd-hours>00</strong><span>Hours</span></div>
            <div><strong data-cd-mins>00</strong><span>Minutes</span></div>
            <div><strong data-cd-secs>00</strong><span>Seconds</span></div>
          </div>` : `
          <div class="empty-state">
            <span class="kpi-icon">${ico.cal}</span>
            <div>
              <strong>Event date to be announced</strong>
              <p>The live countdown will activate automatically once the organizer sets the official outing schedule.</p>
            </div>
          </div>`}
      </section>

      <section class="card">
        <div class="panel-head">
          <h2>${ico.bolt} Quick Actions</h2>
        </div>
        <div class="quick-actions-grid">
          ${quickActions.map(a => `<a class="quick-action-tile ${a.highlight ? 'is-primary' : ''}" href="${esc(a.href)}">
            <span class="qa-icon">${a.icon}</span>
            <strong>${esc(a.title)}</strong>
            <small>${esc(a.desc)}</small>
          </a>`).join('')}
        </div>
      </section>

      <section class="card">
        <div class="panel-head">
          <h2>${ico.bell} Recent Announcements</h2>
          <a href="${adminView ? '/admin/reminders' : '/reminders'}">View all →</a>
        </div>
        ${announcements.length ? `<ul class="schedule">${announcements.map(a => `<li>
          <strong>${esc(a.title)}</strong>
          <p>${esc(a.body)}</p>
        </li>`).join('')}</ul>` : `<div class="empty-state">
          <span class="kpi-icon">${ico.bell}</span>
          <div>
            <strong>No announcements published yet</strong>
            <p>${adminView ? 'Draft announcements are ready for review. Publish updates anytime from Reminders.' : 'Official outing updates from the organizer will appear here.'}</p>
          </div>
        </div>`}
      </section>

      <section class="card">
        <div class="panel-head">
          <h2>${ico.pin} Venue Voting Summary</h2>
          <a href="#venue-options">View all resorts →</a>
        </div>
        ${options.length ? `<ul class="rank-list">${venueSummaryRows}</ul>` : '<p>No venue options available yet.</p>'}
      </section>
    </div>

    <aside class="dash-bento-side">
      <section class="card">
        <div class="panel-head">
          <h2>${ico.check} Preparation Progress</h2>
        </div>
        <div class="progress-ring-wrap">
          <svg class="progress-ring" viewBox="0 0 100 100" aria-label="Preparation progress ${milestonePct}%">
            <circle class="ring-track" cx="50" cy="50" r="44"/>
            <circle class="ring-fill" cx="50" cy="50" r="44" stroke-dasharray="${ringCircumference.toFixed(1)}" stroke-dashoffset="${ringOffset.toFixed(1)}"/>
          </svg>
          <div class="ring-center"><strong>${milestonePct}%</strong><span>Prepared</span></div>
        </div>
        ${milestones.length ? `<ul class="milestone-list">${milestones.slice(0, 6).map(m => `<li class="${m.completed ? 'is-done' : ''}">
          ${adminView ? `<form method="post" action="/admin/milestone-toggle"><input type="hidden" name="id" value="${esc(m.id)}"><input type="hidden" name="done" value="${m.completed ? 'false' : 'true'}"><button class="milestone-btn" type="submit">${m.completed ? ico.check : '<span class="ms-dot"></span>'}<span>${esc(m.title)}</span></button></form>`
          : `<span class="milestone-row">${m.completed ? ico.check : '<span class="ms-dot"></span>'}<span>${esc(m.title)}</span></span>`}
        </li>`).join('')}</ul>` : '<small>Milestones initialize after migration 022.</small>'}
      </section>

      <section class="card">
        <div class="panel-head">
          <h2>${ico.wallet} Budget &amp; Finance</h2>
          ${adminView ? '<a href="/admin/finance">Manage Finance →</a>' : '<a href="/finance">View Finance →</a>'}
        </div>
        ${hasBudget ? `<dl class="report-list">
          <div><dt>Event budget</dt><dd>${esc(budgetLabel)}</dd></div>
          <div><dt>Verified collected</dt><dd>${php.format(collected)}</dd></div>
          <div><dt>Actual expenses</dt><dd>${php.format(expenses)}</dd></div>
          <div><dt>Available cash</dt><dd>${php.format(availableCash)}</dd></div>
        </dl>` : `<div class="empty-state">
          <span class="kpi-icon">${ico.wallet}</span>
          <div>
            <strong>Budget not yet configured</strong>
            <p>Contribution to be announced · Collected ${php.format(collected)} · Expenses ${php.format(expenses)} · Available Cash ${php.format(availableCash)}</p>
          </div>
        </div>`}
      </section>

      <section class="card">
        <div class="panel-head">
          <h2>${ico.users} Attendance Overview</h2>
          <a href="${adminView ? '#event-roster' : '#rsvp-card'}">Details →</a>
        </div>
        <div class="att-grid">
          <div class="att-tile att-going"><strong>${counts.Going}</strong><span>Going</span></div>
          <div class="att-tile att-undecided"><strong>${counts.Undecided}</strong><span>Undecided</span></div>
          <div class="att-tile att-pass"><strong>${counts.Pass}</strong><span>Pass</span></div>
          <div class="att-tile att-none"><strong>${counts['No response']}</strong><span>No Response</span></div>
        </div>
      </section>
    </aside>
  </div>
  <script src="/dashboard-client.js" defer></script>`;
}
