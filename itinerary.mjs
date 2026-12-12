import { layout } from './server.mjs';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
})[c]);

export const CATEGORY_COLORS = {
  Preparation: '#38BDF8',
  Travel: '#A78BFA',
  Logistics: '#2DD4BF',
  Program: '#FACC15',
  Games: '#34D399',
  Recreation: '#22D3EE',
  Meal: '#FB923C',
  Documentation: '#C084FC',
  Other: '#94A3B8',
};

const toMins = t => {
  if (!t) return null;
  const m = String(t).match(/^(\d{2}):(\d{2})/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

export function formatClock(t) {
  const mins = toMins(t);
  if (mins === null) return 'Time TBD';
  const h24 = Math.floor(mins / 60);
  const mm = String(mins % 60).padStart(2, '0');
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 || 12;
  return `${h12}:${mm} ${suffix}`;
}

export function detectScheduleConflicts(items = []) {
  const conflicts = [];
  const active = items
    .filter(i => i.status !== 'Cancelled' && !i.parallel_ok && toMins(i.start_time) !== null && toMins(i.end_time) !== null)
    .map(i => ({ ...i, s: toMins(i.start_time), e: toMins(i.end_time) }))
    .sort((a, b) => a.s - b.s);
  for (let i = 0; i < active.length - 1; i++) {
    if (active[i].e > active[i + 1].s) {
      conflicts.push([active[i].title, active[i + 1].title]);
    }
  }
  return conflicts;
}

export function validateItineraryItem(form) {
  const id = String(form.get('id') ?? '').trim();
  const day_id = String(form.get('day_id') ?? '').trim();
  const title = String(form.get('title') ?? '').trim();
  const description = String(form.get('description') ?? '').trim();
  const category = String(form.get('category') ?? 'Other').trim();
  const start_time = String(form.get('start_time') ?? '').trim();
  const end_time = String(form.get('end_time') ?? '').trim();
  const duration_mins = Number(form.get('duration_mins') || 30);
  const location = String(form.get('location') ?? '').trim();
  const assigned_group = String(form.get('assigned_group') ?? '').trim();
  const materials = String(form.get('materials') ?? '').trim();
  const notes = String(form.get('notes') ?? '').trim();
  const status = String(form.get('status') ?? 'Draft').trim();
  const parallel_ok = form.has('parallel_ok');
  const visible = form.has('visible');

  if (!title || title.length > 140) return { error: 'Enter an activity title (1–140 characters).' };
  if (start_time && !/^\d{2}:\d{2}$/.test(start_time)) return { error: 'Invalid start time.' };
  if (end_time && !/^\d{2}:\d{2}$/.test(end_time)) return { error: 'Invalid end time.' };
  if (start_time && end_time && toMins(end_time) <= toMins(start_time)) {
    return { error: 'End time must be later than start time.' };
  }
  if (!Number.isInteger(duration_mins) || duration_mins < 0 || duration_mins > 720) {
    return { error: 'Duration must be between 0 and 720 minutes.' };
  }
  if (!['Draft','Proposed','Confirmed','In Progress','Completed','Cancelled'].includes(status)) {
    return { error: 'Invalid activity status.' };
  }
  return {
    ...(id && { id }),
    ...(day_id && { day_id }),
    title, description, category, start_time, end_time, duration_mins,
    location, assigned_group, materials, notes, status, parallel_ok, visible,
  };
}

export function validateSuggestion(form) {
  const title = String(form.get('title') ?? '').trim();
  const description = String(form.get('description') ?? '').trim();
  const category = String(form.get('category') ?? 'Other').trim();
  const suggested_time = String(form.get('suggested_time') ?? '').trim();
  const suggested_duration = String(form.get('suggested_duration') ?? '').trim();
  const reason = String(form.get('reason') ?? '').trim();
  if (!title || title.length > 140 || !description || description.length > 1000) {
    return { error: 'Enter an activity name and description.' };
  }
  return { title, description, category, suggested_time, suggested_duration, reason };
}

const ico = {
  cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
  pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>',
};

export function itineraryPage({ data, admin = false, canAdmin = false, saved = '', error = '' }) {
  const evt = data?.event ?? { name: 'BSIT 4D Year-End Party 2026', description: 'A year-end celebration and bonding activity for BSIT 4D students.', location: 'Marinduque', outing_date: null, registered_count: 0, confirmed_count: 0, status: 'Planning', banner_url: '' };
  const days = Array.isArray(data?.days) ? data.days : [];
  const day1 = days[0] ?? { id: '', day_number: 1, title: 'Event Day', status: 'Draft' };
  const categories = Array.isArray(data?.categories) && data.categories.length
    ? data.categories
    : Object.entries(CATEGORY_COLORS).map(([name, color]) => ({ name, color }));
  const groups = Array.isArray(data?.groups) ? data.groups : ['Food and Preparation','Games and Entertainment','Logistics and Transportation','Documentation and Cleanup'];
  const items = Array.isArray(data?.items) ? data.items : [];
  const polls = Array.isArray(data?.polls) ? data.polls : [];
  const suggestions = Array.isArray(data?.suggestions) ? data.suggestions : [];

  const activeItems = items.filter(i => i.status !== 'Cancelled');
  const confirmedCount = activeItems.filter(i => ['Confirmed','Completed'].includes(i.status)).length;
  const finalPct = activeItems.length > 0 ? Math.round((confirmedCount / activeItems.length) * 100) : 0;
  const totalMins = activeItems.reduce((s, i) => s + (Number(i.duration_mins) || 0), 0);
  const estHours = totalMins > 0 ? `~${(totalMins / 60).toFixed(1).replace(/\.0$/, '')} hr` : 'TBD';
  const conflicts = detectScheduleConflicts(items);
  const banner = evt.banner_url || '/resorts/hero-banner.svg';
  const dateLabel = evt.outing_date
    ? new Date(evt.outing_date + 'T00:00:00+08:00').toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })
    : 'To be announced';

  const catCounts = new Map();
  for (const i of items) catCounts.set(i.category, (catCounts.get(i.category) || 0) + 1);

  const timelineItems = items.map(item => {
    const color = CATEGORY_COLORS[item.category] || '#94A3B8';
    const payload = JSON.stringify({
      ...item,
      start_label: formatClock(item.start_time),
      end_label: formatClock(item.end_time),
    });
    return `<article class="tl-item" data-tl-item data-cat="${esc(item.category.toLowerCase())}" data-status="${esc(item.status.toLowerCase())}" data-item="${esc(payload)}">
      <div class="tl-time">${esc(formatClock(item.start_time))}</div>
      <div class="tl-rail" aria-hidden="true"><span class="tl-dot" style="background:${color};box-shadow:0 0 0 4px ${color}33"></span></div>
      <div class="tl-card">
        <div class="tl-card-head">
          <div>
            <button type="button" class="tl-title-btn" data-open-item-modal="${esc(item.id)}">${esc(item.title)}</button>
            <p class="tl-loc">${ico.pin} ${esc(item.location || 'Location to be announced')} · ${item.duration_mins} mins</p>
          </div>
          <span class="cat-pill" style="--cat-color:${color}">${esc(item.category)}</span>
        </div>
        <p class="tl-desc">${esc(item.description)}</p>
        <div class="tl-foot">
          <span class="badge">${esc(item.status)}</span>
          ${item.assigned_group ? `<span class="badge">${esc(item.assigned_group)}</span>` : ''}
          ${admin ? `<div class="tl-admin-btns">
            <button type="button" class="quiet" data-edit-item="${esc(item.id)}">Edit</button>
            <form method="post" action="/admin/itinerary/move"><input type="hidden" name="id" value="${esc(item.id)}"><button class="quiet" name="direction" value="up">Up</button></form>
            <form method="post" action="/admin/itinerary/move"><input type="hidden" name="id" value="${esc(item.id)}"><button class="quiet" name="direction" value="down">Down</button></form>
            <form method="post" action="/admin/itinerary/delete"><input type="hidden" name="id" value="${esc(item.id)}"><button class="quiet">Delete</button></form>
          </div>` : ''}
        </div>
      </div>
    </article>`;
  }).join('');

  const pollCards = polls.map(p => {
    const opts = Array.isArray(p.options) ? p.options : [];
    const own = Array.isArray(p.own_choices) ? p.own_choices : [];
    const tallies = p.tallies || {};
    const total = Number(p.total_votes) || 0;
    const isMulti = Number(p.max_choices) > 1;
    return `<article class="card poll-card">
      <div class="panel-head">
        <div>
          <h3>${esc(p.title)}</h3>
          <p class="panel-sub">${esc(p.question)}</p>
        </div>
        <span class="badge ${p.status === 'Open' ? 'badge-verified' : 'badge-phase'}">${esc(p.status)}</span>
      </div>
      <div class="direct-poll-meta">
        ${isMulti ? `<small class="selection-counter">Selected: <strong>${own.length}</strong> of <strong>${p.max_choices}</strong> allowed options</small>` : '<small class="selection-counter">Single-choice poll · Click any card to vote or withdraw</small>'}
      </div>
      <div class="direct-vote-grid">${opts.map(o => {
        const cnt = Number(tallies[o]) || 0;
        const pct = total > 0 ? Math.round((cnt / total) * 100) : 0;
        const isSelected = own.includes(o);
        const maxReached = isMulti && !isSelected && own.length >= p.max_choices;
        const maxVotes = Math.max(0, ...opts.map(k => Number(tallies[k]) || 0));
        const isLeading = total > 0 && cnt === maxVotes && cnt > 0;
        const btnHtml = p.status === 'Open' && !admin
          ? `<form method="post" action="/itinerary/poll-vote" class="inline-vote-form" data-direct-vote-form>
              <input type="hidden" name="id" value="${esc(p.id)}">
              <input type="hidden" name="toggle" value="${esc(o)}">
              <button class="vote-btn ${isSelected ? 'is-voted' : ''}" data-vote-btn ${maxReached ? 'disabled title="Selection limit reached — deselect another option first"' : ''}>${isSelected ? '✓ Voted' : 'Vote'}</button>
            </form>`
          : p.status === 'Closed' || p.status === 'Finalized'
            ? '<button type="button" class="vote-btn is-closed" disabled>Voting Closed</button>'
            : p.status === 'Draft'
              ? '<button type="button" class="vote-btn is-draft" disabled>Voting Not Yet Open</button>'
              : '';
        return `<div class="vote-option-card ${isSelected ? 'is-selected' : ''}">
          <div class="vote-opt-head">
            <strong>${esc(o)}</strong>
            ${isLeading ? '<span class="badge badge-verified">Leading</span>' : ''}
          </div>
          <div class="vote-opt-stats">
            <span>${cnt} ${cnt === 1 ? 'vote' : 'votes'}</span>
            <span>${pct}%${isMulti && total > 0 ? ' of voters' : ''}</span>
          </div>
          <div class="vote-bar"><span style="width:${pct}%"></span></div>
          ${btnHtml}
        </div>`;
      }).join('')}</div>
      ${admin ? `<div class="links">
        ${p.status === 'Draft' ? `<form method="post" action="/admin/itinerary/poll-phase"><input type="hidden" name="id" value="${esc(p.id)}"><button name="status" value="Open">Open Poll</button></form>` : ''}
        ${p.status === 'Open' ? `<form method="post" action="/admin/itinerary/poll-phase"><input type="hidden" name="id" value="${esc(p.id)}"><button name="status" value="Closed">Close Poll</button></form>` : ''}
        ${p.status === 'Closed' ? `<form method="post" action="/admin/itinerary/poll-phase"><input type="hidden" name="id" value="${esc(p.id)}"><button name="status" value="Finalized">Finalize</button></form><form method="post" action="/admin/itinerary/poll-phase"><input type="hidden" name="id" value="${esc(p.id)}"><button class="quiet" name="status" value="Open">Reopen</button></form>` : ''}
      </div>` : ''}
    </article>`;
  }).join('');

  const suggestionsMarkup = suggestions.length ? suggestions.map(s => `<article class="idea">
    <div class="panel-head"><strong>${esc(s.title)}</strong><span class="badge">${esc(s.status)}</span></div>
    <p class="idea-meta">${esc(s.author)} · ${esc(s.category)}${s.suggested_time ? ` · ${esc(s.suggested_time)}` : ''}</p>
    <p>${esc(s.description)}</p>
    ${s.admin_feedback ? `<small>Admin feedback: ${esc(s.admin_feedback)}</small>` : ''}
    ${admin ? `<form method="post" action="/admin/itinerary/suggestion-review" class="links">
      <input type="hidden" name="id" value="${esc(s.id)}">
      <button name="status" value="Approved">Approve</button>
      <button class="secondary" name="status" value="Added to Itinerary">Mark Added</button>
      <button class="quiet" name="status" value="Rejected">Reject</button>
    </form>` : ''}
  </article>`).join('') : `<div class="empty-state"><span class="kpi-icon">${ico.cal}</span><div><strong>No activity suggestions yet</strong><p>Participants can propose additional activities or schedule ideas here.</p></div></div>`;

  const modals = `
    <dialog class="att-modal" data-item-detail-modal aria-label="Activity details">
      <div class="resort-modal-shell">
        <div class="resort-modal-head">
          <div><h2 data-d-title>Activity</h2><p class="option-location" data-d-meta></p></div>
          <button type="button" class="icon-btn" data-it-modal-close aria-label="Close">${ico.close}</button>
        </div>
        <div class="resort-modal-body">
          <p class="rate-disclaimer">This activity is part of the proposed itinerary and may still change.</p>
          <p data-d-desc></p>
          <dl class="report-list" data-d-specs></dl>
        </div>
      </div>
    </dialog>

    ${admin ? `<dialog class="att-modal" data-item-edit-modal aria-label="Add or edit activity">
      <div class="resort-modal-shell">
        <div class="resort-modal-head">
          <h2 data-edit-heading>Add Itinerary Activity</h2>
          <button type="button" class="icon-btn" data-it-modal-close aria-label="Close">${ico.close}</button>
        </div>
        <form method="post" action="/admin/itinerary/save" class="resort-modal-body" data-item-form>
          <input type="hidden" name="id" value="" data-f-id>
          <input type="hidden" name="day_id" value="${esc(day1.id)}">
          <label>Activity title <input required name="title" maxlength="140" data-f-title></label>
          <div class="option-fields">
            <label>Category <select name="category" data-f-cat>${categories.map(c => `<option value="${esc(c.name)}">${esc(c.name)}</option>`).join('')}</select></label>
            <label>Status <select name="status" data-f-status>${['Draft','Proposed','Confirmed','In Progress','Completed','Cancelled'].map(s => `<option value="${s}">${s}</option>`).join('')}</select></label>
          </div>
          <div class="option-fields">
            <label>Start time <input type="time" name="start_time" data-f-start></label>
            <label>End time <input type="time" name="end_time" data-f-end></label>
            <label>Duration (mins) <input type="number" name="duration_mins" min="0" max="720" value="30" data-f-dur></label>
          </div>
          <div class="option-fields">
            <label>Location <input name="location" maxlength="180" data-f-loc></label>
            <label>Assigned group <select name="assigned_group" data-f-group><option value="">Unassigned</option>${groups.map(g => `<option value="${esc(g)}">${esc(g)}</option>`).join('')}</select></label>
          </div>
          <label>Description <textarea name="description" rows="2" maxlength="1000" data-f-desc></textarea></label>
          <label>Required materials <input name="materials" maxlength="300" data-f-mat></label>
          <label>Notes <textarea name="notes" rows="2" maxlength="500" data-f-notes></textarea></label>
          <label class="vote-choice"><input type="checkbox" name="parallel_ok" data-f-par> Allow parallel overlap with another activity</label>
          <label class="vote-choice"><input type="checkbox" name="visible" checked data-f-vis> Visible to participants</label>
          <div class="modal-footer-actions">
            <button type="button" class="quiet" data-it-modal-close>Cancel</button>
            <button type="submit">Save Activity</button>
          </div>
        </form>
      </div>
    </dialog>` : ''}

    <dialog class="att-modal" data-suggest-modal aria-label="Suggest an activity">
      <div class="resort-modal-shell">
        <div class="resort-modal-head">
          <h2>Suggest an Activity</h2>
          <button type="button" class="icon-btn" data-it-modal-close aria-label="Close">${ico.close}</button>
        </div>
        <form method="post" action="/itinerary/suggest" class="resort-modal-body">
          <label>Activity name <input required name="title" maxlength="140" placeholder="e.g. Bonfire & Acoustic Night"></label>
          <div class="option-fields">
            <label>Category <select name="category">${categories.map(c => `<option value="${esc(c.name)}">${esc(c.name)}</option>`).join('')}</select></label>
            <label>Suggested time <input name="suggested_time" maxlength="40" placeholder="e.g. 4:00 PM"></label>
          </div>
          <label>Description <textarea required name="description" rows="3" maxlength="1000" placeholder="Describe how this activity works…"></textarea></label>
          <label>Reason for suggestion <input name="reason" maxlength="300" placeholder="Why would the group enjoy this?"></label>
          <div class="modal-footer-actions">
            <button type="button" class="quiet" data-it-modal-close>Cancel</button>
            <button type="submit">Submit Suggestion</button>
          </div>
        </form>
      </div>
    </dialog>
    <script src="/itinerary-client.js" defer></script><script src="/voting-client.js" defer></script>`;

  const content = `
  <section class="dash-hero" style="--hero-img:url('${esc(banner)}')">
    <div class="dash-hero-inner">
      <div class="dash-hero-copy">
        <p class="dash-greeting">${esc(evt.name)}</p>
        <h1>Itinerary &amp; Schedule</h1>
        <p class="dash-desc">Plan and manage the event flow, activities, and schedule.</p>
        <div class="dash-hero-pills">
          <span class="badge badge-phase">${esc(day1.status)} Schedule</span>
          <span class="badge">${ico.cal} Date: ${esc(dateLabel)}</span>
          <span class="badge">${ico.pin} ${esc(evt.location)}</span>
          <span class="badge">${Number(evt.registered_count ?? 0)} Registered · ${Number(evt.confirmed_count ?? 0)} Going</span>
        </div>
      </div>
    </div>
  </section>

  ${saved ? `<p role="status" class="att-toast">${esc(saved)}</p>` : ''}
  ${error ? `<p role="alert" class="error">${esc(error)}</p>` : ''}
  ${conflicts.length ? `<p role="alert" class="error">Schedule conflict detected: ${conflicts.map(([a, b]) => `${esc(a)} overlaps with ${esc(b)}`).join('; ')}.</p>` : ''}

  <div class="resort-filter-bar">
    <div class="resort-tabs" role="tablist" data-it-tabs>
      <button type="button" class="resort-tab is-active" data-it-tab="schedule">Schedule</button>
      <button type="button" class="resort-tab" data-it-tab="polls">Activity Polls (${polls.length})</button>
      <button type="button" class="resort-tab" data-it-tab="suggestions">${admin ? 'Suggestions' : 'My Suggestions'} (${suggestions.length})</button>
    </div>
    <div class="links" style="margin-top:0">
      <div class="resort-tabs" role="group" aria-label="View mode">
        <button type="button" class="resort-tab is-active" data-view-mode="timeline">Timeline</button>
        <button type="button" class="resort-tab" data-view-mode="list">List</button>
      </div>
      ${admin ? `<button type="button" data-open-add-item>${ico.plus} Add Activity</button>` : `<button type="button" class="secondary" data-open-suggest>${ico.plus} Suggest Activity</button>`}
    </div>
  </div>

  <div class="dash-bento" data-it-panel="schedule">
    <div class="dash-bento-main">
      <section class="card">
        <div class="panel-head">
          <div>
            <h2>${esc(day1.title)} (${esc(day1.status)} Schedule)</h2>
            <p class="panel-sub">All suggested times (7:30 AM – 6:00 PM) are provisional until confirmed by the organizer.</p>
          </div>
          ${admin ? `<form method="post" action="/admin/itinerary/day-status" class="links" style="margin-top:0">
            <input type="hidden" name="id" value="${esc(day1.id)}">
            ${day1.status === 'Draft' ? '<button class="secondary" name="status" value="Proposed">Share Proposed</button>' : ''}
            ${day1.status !== 'Published' ? '<button name="status" value="Published">Publish Schedule</button>' : ''}
            ${day1.status !== 'Finalized' ? '<button class="quiet" name="status" value="Finalized">Finalize</button>' : ''}
          </form>` : ''}
        </div>
        ${items.length ? `<div class="it-timeline" data-it-timeline>${timelineItems}</div>` : `<div class="empty-state">
          <span class="kpi-icon">${ico.cal}</span>
          <div>
            <strong>Schedule is still being prepared</strong>
            <p>The organizer is reviewing the draft itinerary. Once shared or published, the full timeline will appear here.</p>
          </div>
        </div>`}
      </section>
    </div>

    <aside class="dash-bento-side">
      <section class="card">
        <div class="panel-head"><h2>Schedule Overview</h2></div>
        <div class="att-grid">
          <div class="att-tile"><strong>${items.length}</strong><span>Activities</span></div>
          <div class="att-tile"><strong>${estHours}</strong><span>Est. Duration</span></div>
          <div class="att-tile"><strong>${days.length || 1}</strong><span>Event Days</span></div>
          <div class="att-tile"><strong>${esc(day1.status)}</strong><span>Status</span></div>
        </div>
        <div class="vote-meter" style="margin-top:0.85rem">
          <div class="vote-meter-head"><strong>Finalization Progress</strong><span>${confirmedCount}/${activeItems.length} (${finalPct}%)</span></div>
          <div class="vote-bar"><span style="width:${finalPct}%"></span></div>
        </div>
      </section>

      <section class="card">
        <div class="panel-head">
          <h2>Activity Categories</h2>
          <button type="button" class="quiet" data-cat-reset style="min-height:32px;padding:0.2rem 0.6rem;font-size:0.78rem">Reset</button>
        </div>
        <div class="cat-filter-list">
          ${categories.map(c => `<button type="button" class="cat-filter-btn" data-cat-filter="${esc(c.name.toLowerCase())}">
            <span class="cat-swatch" style="background:${esc(c.color)}"></span>
            <span>${esc(c.name)}</span>
            <strong>${catCounts.get(c.name) || 0}</strong>
          </button>`).join('')}
        </div>
      </section>

      <section class="card">
        <div class="panel-head"><h2>Planning Tips</h2></div>
        <ul class="tips-list">
          <li>Keep transitions realistic with 15–30 min buffers.</li>
          <li>Adjust travel durations once the resort is finalized.</li>
          <li>Assign preparation groups to each major activity.</li>
        </ul>
      </section>
    </aside>
  </div>

  <section data-it-panel="polls" hidden>
    <div class="activity-grid">${pollCards || '<section class="card"><p>No activity polls open yet.</p></section>'}</div>
  </section>

  <section class="card" data-it-panel="suggestions" hidden>
    <div class="panel-head">
      <h2>${admin ? 'Participant Suggestions' : 'My Activity Suggestions'}</h2>
      <button type="button" class="secondary" data-open-suggest>${ico.plus} Suggest Activity</button>
    </div>
    ${suggestionsMarkup}
  </section>

  ${modals}`;

  return layout('Itinerary & Schedule', content, admin ? 'admin' : 'app', true, canAdmin || admin);
}
