import { layout } from './server.mjs';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
})[c]);

export const PASS_REASONS = [
  'Prior commitment',
  'Family matters',
  'Personal reasons',
  'Schedule conflict',
  'Transportation concerns',
  'Financial concerns',
  'Health concerns',
  'Other',
];

export const UNDECIDED_REASONS = [
  'Waiting for schedule confirmation',
  'Depends on the event date',
  'Depends on the selected venue',
  'Depends on the expenses',
  'Transportation concerns',
  'Family commitments',
  'Personal reasons',
  'Other',
];

export function validateAttendanceSubmission(form) {
  const status = String(form.get('status') ?? '').trim();
  const anonymous = form.has('anonymous') || form.get('visibility') === 'private';
  const visibility = anonymous ? 'private' : 'members';
  const category = String(form.get('reason_category') ?? '').trim();
  const customReason = String(form.get('reason') ?? '').trim();

  if (!['Going', 'Pass', 'Undecided'].includes(status)) {
    return { error: 'Select Going, Pass, or Undecided.' };
  }
  if (status === 'Going') {
    return { status, visibility, reason_category: '', reason: '' };
  }
  const allowed = status === 'Pass' ? PASS_REASONS : UNDECIDED_REASONS;
  const validCat = allowed.includes(category) ? category : '';
  if (validCat === 'Other' && !customReason) {
    return { error: 'Please enter a short explanation when selecting Other.' };
  }
  const finalReason = customReason || (validCat && validCat !== 'Other' ? validCat : '');
  if (!finalReason || finalReason.length > 500) {
    return { error: 'A reason (1–500 characters) is required for Pass or Undecided.' };
  }
  return { status, visibility, reason_category: validCat || 'Custom', reason: finalReason };
}

export function validateAttendanceSettings(form) {
  const is_open = form.has('is_open');
  const allow_updates = form.has('allow_updates');
  const allow_anonymous = form.has('allow_anonymous');
  const expected_target = Number(form.get('expected_target'));
  const deadlineRaw = String(form.get('deadline') ?? '').trim();

  if (!Number.isInteger(expected_target) || expected_target < 1 || expected_target > 500) {
    return { error: 'Expected participant target must be between 1 and 500.' };
  }
  let deadline = '';
  if (deadlineRaw) {
    if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(deadlineRaw)) {
      return { error: 'Enter a valid attendance deadline.' };
    }
    deadline = deadlineRaw + ':00+08:00';
  }
  return { is_open, allow_updates, allow_anonymous, expected_target, deadline };
}

export function attendanceCsv(data) {
  const q = v => '"' + String(v ?? '').replaceAll('"', '""') + '"';
  const rows = [['Name', 'Status', 'Anonymous', 'Reason Category', 'Reason', 'Origin', 'Transport', 'Updated']];
  for (const p of data?.participants ?? []) {
    rows.push([
      p.name,
      p.status || 'No Response',
      p.anonymous ? 'Yes' : 'No',
      p.reason_category || '',
      p.reason || '',
      p.origin || '',
      p.transport || '',
      p.updated_at ? new Date(p.updated_at).toISOString() : '',
    ]);
  }
  return rows.map(r => r.map(q).join(',')).join('\r\n') + '\r\n';
}

const ico = {
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
  help: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
  users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6l8-4z"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
};

function initials(name) {
  return String(name ?? '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() || '').join('') || '?';
}

function fmtDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' });
}

export function attendancePage({ data, admin = false, canAdmin = false, saved = '', error = '', originUrl = '' }) {
  const evt = data?.event ?? { name: 'BSIT 4D Year-End Party 2026', outing_date: null, banner_url: '' };
  const cfg = data?.settings ?? { is_open: true, effective_open: true, deadline: null, allow_updates: true, allow_anonymous: true, expected_target: 32 };
  const c = data?.counts ?? { eligible: 0, going: 0, pass: 0, undecided: 0, no_response: 0, responded: 0, anonymous: 0 };
  const own = data?.own ?? null;
  const participants = Array.isArray(data?.participants) ? data.participants : [];

  const rate = c.eligible > 0 ? Math.round((c.responded / c.eligible) * 100) : 0;
  const ringC = 2 * Math.PI * 44;
  const ringOffset = ringC * (1 - rate / 100);
  const banner = evt.banner_url || '/resorts/hero-banner.svg';
  const dateLabel = evt.outing_date
    ? new Date(evt.outing_date + 'T00:00:00+08:00').toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })
    : 'Date to be announced';
  const deadlineInput = cfg.deadline
    ? new Date(new Date(cfg.deadline).getTime() + 28800000).toISOString().slice(0, 16)
    : '';

  const toastText = saved === 'Going'
    ? 'Attendance confirmed! See you at the event.'
    : saved === 'Pass'
      ? 'Your attendance response has been recorded.'
      : saved === 'Undecided'
        ? "Your response has been recorded. You can update it when you're ready."
        : saved === 'settings'
          ? 'Attendance settings saved.'
          : '';

  const canRespond = cfg.effective_open && (!own || cfg.allow_updates);

  const ownSummary = own ? `
    <div class="my-att-summary status-${esc(own.status.toLowerCase())}">
      <div class="my-att-head">
        <span class="att-badge-icon">${own.status === 'Going' ? ico.check : own.status === 'Pass' ? ico.x : ico.help}</span>
        <div>
          <h3>${own.status === 'Going' ? "You're on the list!" : own.status === 'Pass' ? 'Your response has been recorded.' : 'Still deciding?'}</h3>
          <p>${own.status === 'Undecided' ? 'You can update your response anytime while attendance collection is open.' : `Status: <strong>${esc(own.status)}</strong> · ${own.visibility === 'private' ? 'Anonymous (Admin visible)' : 'Visible to members'}`}</p>
        </div>
      </div>
      ${own.reason ? `<div class="my-att-reason"><strong>Your private reason${own.reason_category ? ` (${esc(own.reason_category)})` : ''}:</strong><p>${esc(own.reason)}</p></div>` : ''}
      <small>Last updated: ${esc(fmtDate(own.updated_at || own.submitted_at))}</small>
      ${canRespond ? '<button type="button" class="secondary" data-att-show-choices>Update Response</button>' : ''}
    </div>` : '';

  const choiceCards = `
    <div class="att-choice-grid" data-att-choices ${own ? 'hidden' : ''}>
      <button type="button" class="att-choice-card choice-going ${own?.status === 'Going' ? 'is-selected' : ''}" data-open-att-modal="Going" ${canRespond ? '' : 'disabled'}>
        <span class="att-choice-icon">${ico.check}</span>
        <strong>Going</strong>
        <small>I'll be joining the event.</small>
      </button>
      <button type="button" class="att-choice-card choice-pass ${own?.status === 'Pass' ? 'is-selected' : ''}" data-open-att-modal="Pass" ${canRespond ? '' : 'disabled'}>
        <span class="att-choice-icon">${ico.x}</span>
        <strong>Pass</strong>
        <small>I won't be able to attend.</small>
      </button>
      <button type="button" class="att-choice-card choice-undecided ${own?.status === 'Undecided' ? 'is-selected' : ''}" data-open-att-modal="Undecided" ${canRespond ? '' : 'disabled'}>
        <span class="att-choice-icon">${ico.help}</span>
        <strong>Undecided</strong>
        <small>I'm not sure yet.</small>
      </button>
    </div>`;

  // Admin Reason Breakdown Analytics
  const passList = participants.filter(p => p.status === 'Pass');
  const undecidedList = participants.filter(p => p.status === 'Undecided');
  const groupByCat = list => {
    const map = new Map();
    for (const p of list) {
      const k = p.reason_category || 'Unspecified';
      map.set(k, (map.get(k) || 0) + 1);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  };

  const inviteUrl = originUrl ? `${originUrl}/register` : '/register';

  const participantsMarkup = participants.length ? `
    <div class="att-roster-controls">
      <input type="search" placeholder="Search participant…" aria-label="Search participant" data-roster-search>
      <select aria-label="Filter by status" data-roster-status>
        <option value="">All statuses</option>
        <option value="going">Going</option>
        <option value="pass">Pass</option>
        <option value="undecided">Undecided</option>
        ${admin ? '<option value="no response">No Response</option>' : ''}
      </select>
    </div>
    <ul class="participant-cards" data-roster-list>
      ${participants.map(p => {
        const st = p.status || 'No Response';
        const cls = st === 'Going' ? 'going' : st === 'Pass' ? 'pass' : st === 'Undecided' ? 'undecided' : 'none';
        return `<li class="participant-row" data-p-name="${esc(p.name.toLowerCase())}" data-p-status="${esc(st.toLowerCase())}">
          <span class="p-avatar" aria-hidden="true">${esc(initials(p.name))}</span>
          <div class="p-info">
            <strong>${esc(p.name)}${admin && p.anonymous ? ' <span class="badge">Anonymous</span>' : ''}</strong>
            <small>${esc([p.origin, p.transport].filter(Boolean).join(' · ') || 'Registered member')}</small>
            ${admin && p.reason ? `<p class="p-reason"><em>${esc(p.reason_category ? p.reason_category + ': ' : '')}</em>${esc(p.reason)}</p>` : ''}
          </div>
          <span class="status-pill status-${cls}">${esc(st)}</span>
        </li>`;
      }).join('')}
    </ul>` : `
    <div class="empty-state att-empty">
      <span class="kpi-icon">${ico.users}</span>
      <div>
        <strong>No participants have registered yet.</strong>
        <p>Participants will appear here once they register and join the event.</p>
        ${admin ? `<button type="button" class="secondary" data-copy-invite="${esc(inviteUrl)}">${ico.copy} Invite Participants (Copy Link)</button>` : ''}
      </div>
    </div>`;

  const adminAnalyticsTab = admin ? `
    <section class="card" data-att-panel="analytics" hidden>
      <div class="panel-head">
        <h2>Attendance Analytics &amp; Private Reasons</h2>
        <a class="secondary" href="/admin/attendance.csv">Export CSV</a>
      </div>
      <div class="att-analytics-grid">
        <div class="empty-state">
          <span class="kpi-icon">${ico.shield}</span>
          <div>
            <strong>Anonymous Responses: ${c.anonymous ?? 0}</strong>
            <p>Only authorized administrators can view anonymous identities and private Pass/Undecided reasons.</p>
          </div>
        </div>
        <div class="reason-panel">
          <h3>Pass Reasons (${passList.length})</h3>
          ${passList.length ? `<dl class="report-list">${groupByCat(passList).map(([k, n]) => `<div><dt>${esc(k)}</dt><dd>${n}</dd></div>`).join('')}</dl>` : '<p>No Pass responses submitted yet.</p>'}
        </div>
        <div class="reason-panel">
          <h3>Undecided Reasons (${undecidedList.length})</h3>
          ${undecidedList.length ? `<dl class="report-list">${groupByCat(undecidedList).map(([k, n]) => `<div><dt>${esc(k)}</dt><dd>${n}</dd></div>`).join('')}</dl>` : '<p>No Undecided responses submitted yet.</p>'}
        </div>
      </div>
    </section>

    <section class="card" data-att-panel="settings" hidden>
      <h2>Attendance Settings</h2>
      <form method="post" action="/admin/attendance/settings">
        <div class="option-fields">
          <label>Expected participant target <input required type="number" name="expected_target" min="1" max="500" value="${cfg.expected_target}"></label>
          <label>Optional attendance deadline (PHT) <input type="datetime-local" name="deadline" value="${esc(deadlineInput)}"></label>
        </div>
        <label class="vote-choice"><input type="checkbox" name="is_open" ${cfg.is_open ? 'checked' : ''}> Attendance collection is open</label>
        <label class="vote-choice"><input type="checkbox" name="allow_updates" ${cfg.allow_updates ? 'checked' : ''}> Allow participants to update their response</label>
        <label class="vote-choice"><input type="checkbox" name="allow_anonymous" ${cfg.allow_anonymous ? 'checked' : ''}> Allow anonymous attendance responses</label>
        <small>Pass and Undecided always require a valid reason.</small>
        <button>Save Attendance Settings</button>
      </form>
    </section>` : '';

  // Three dedicated interactive modals (Going, Pass, Undecided) — NO permanent reason textarea on main page!
  const modals = `
    <dialog class="att-modal modal-going" data-att-modal="Going" aria-label="Confirm Going">
      <div class="resort-modal-shell">
        <div class="resort-modal-head">
          <div class="modal-title-row"><span class="att-badge-icon is-going">${ico.check}</span><div><h2>You're joining the event!</h2><p>Confirm your attendance so we can include you in the event preparations.</p></div></div>
          <button type="button" class="icon-btn" data-att-modal-close aria-label="Close">${ico.close}</button>
        </div>
        <form method="post" action="/attendance/submit" class="resort-modal-body" data-att-form="Going">
          <input type="hidden" name="status" value="Going">
          ${cfg.allow_anonymous ? `<label class="anon-toggle-row"><input type="checkbox" name="anonymous" ${own?.visibility === 'private' ? 'checked' : ''}><span><strong>Respond anonymously</strong><small>Your identity and attendance response will be hidden from other participants. Authorized administrators can still view your response.</small></span></label>` : ''}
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
          <div class="modal-title-row"><span class="att-badge-icon is-pass">${ico.x}</span><div><h2>Can't make it?</h2><p>We understand that you may have other commitments. Please let us know why you won't be able to attend.</p></div></div>
          <button type="button" class="icon-btn" data-att-modal-close aria-label="Close">${ico.close}</button>
        </div>
        <form method="post" action="/attendance/submit" class="resort-modal-body" data-att-form="Pass">
          <input type="hidden" name="status" value="Pass">
          <input type="hidden" name="reason_category" value="" data-reason-cat>
          <div class="reason-question"><strong>Why can't you attend the event?</strong> <span class="req-pill">Required</span></div>
          <div class="reason-chips" data-reason-chips>
            ${PASS_REASONS.map(r => `<button type="button" class="reason-chip" data-chip="${esc(r)}">${esc(r)}</button>`).join('')}
          </div>
          <label>Your reason <span class="req-star" aria-hidden="true">*</span>
            <textarea name="reason" maxlength="500" rows="3" placeholder="Please tell us why you won't be able to attend…" data-reason-text></textarea>
          </label>
          <div class="reason-meta"><small data-reason-hint>Select a reason above or enter your own explanation.</small><small data-char-count>0 / 500</small></div>
          ${cfg.allow_anonymous ? `<label class="anon-toggle-row"><input type="checkbox" name="anonymous" ${own?.visibility === 'private' ? 'checked' : ''}><span><strong>Respond anonymously</strong><small>Hidden from other participants. Authorized administrators can still view your identity and reason.</small></span></label>` : ''}
          <div class="modal-footer-actions">
            <button type="button" class="quiet" data-att-modal-close>Cancel</button>
            <button type="submit" class="btn-pass" data-confirm-btn disabled>Confirm Pass</button>
          </div>
        </form>
      </div>
    </dialog>

    <dialog class="att-modal modal-undecided" data-att-modal="Undecided" aria-label="Confirm Undecided">
      <div class="resort-modal-shell">
        <div class="resort-modal-head">
          <div class="modal-title-row"><span class="att-badge-icon is-undecided">${ico.help}</span><div><h2>Still deciding?</h2><p>That's okay! Let us know what's keeping you from confirming so we can plan accordingly.</p></div></div>
          <button type="button" class="icon-btn" data-att-modal-close aria-label="Close">${ico.close}</button>
        </div>
        <form method="post" action="/attendance/submit" class="resort-modal-body" data-att-form="Undecided">
          <input type="hidden" name="status" value="Undecided">
          <input type="hidden" name="reason_category" value="" data-reason-cat>
          <div class="reason-question"><strong>Why are you still undecided about attending?</strong> <span class="req-pill">Required</span></div>
          <div class="reason-chips" data-reason-chips>
            ${UNDECIDED_REASONS.map(r => `<button type="button" class="reason-chip" data-chip="${esc(r)}">${esc(r)}</button>`).join('')}
          </div>
          <label>Your reason <span class="req-star" aria-hidden="true">*</span>
            <textarea name="reason" maxlength="500" rows="3" placeholder="Tell us what's keeping you from deciding…" data-reason-text></textarea>
          </label>
          <div class="reason-meta"><small data-reason-hint>Select a reason above or enter your own explanation.</small><small data-char-count>0 / 500</small></div>
          ${cfg.allow_anonymous ? `<label class="anon-toggle-row"><input type="checkbox" name="anonymous" ${own?.visibility === 'private' ? 'checked' : ''}><span><strong>Respond anonymously</strong><small>Hidden from other participants. Authorized administrators can still view your identity and reason.</small></span></label>` : ''}
          <div class="modal-footer-actions">
            <button type="button" class="quiet" data-att-modal-close>Cancel</button>
            <button type="submit" class="btn-undecided" data-confirm-btn disabled>Confirm Undecided</button>
          </div>
        </form>
      </div>
    </dialog>
    <script src="/attendance-client.js" defer></script>`;

  const content = `
  <section class="dash-hero" style="--hero-img:url('${esc(banner)}')">
    <div class="dash-hero-inner">
      <div class="dash-hero-copy">
        <p class="dash-greeting">${esc(evt.name)}</p>
        <h1>Attendance &amp; Participants</h1>
        <p class="dash-desc">Confirm your attendance and stay updated with event participants.</p>
        <div class="dash-hero-pills">
          <span class="badge ${cfg.effective_open ? 'badge-verified' : 'badge-estimated'}">${cfg.effective_open ? 'Open' : 'Closed'}</span>
          <span class="badge">${esc(dateLabel)}</span>
          <span class="badge">${c.eligible} Registered · Target ${cfg.expected_target}</span>
        </div>
      </div>
    </div>
  </section>

  ${toastText ? `<p role="status" class="att-toast">${esc(toastText)}</p>` : ''}
  ${error ? `<p role="alert" class="error">${esc(error)}</p>` : ''}

  <div class="resort-tabs att-tabs" role="tablist" aria-label="Attendance views" data-att-tabs>
    <button type="button" class="resort-tab is-active" data-att-tab="overview">Overview</button>
    <button type="button" class="resort-tab" data-att-tab="mine">My Attendance</button>
    <button type="button" class="resort-tab" data-att-tab="participants">Participants (${c.eligible})</button>
    ${admin ? '<button type="button" class="resort-tab" data-att-tab="analytics">Analytics</button><button type="button" class="resort-tab" data-att-tab="settings">Settings</button>' : ''}
  </div>

  <div class="dash-bento" data-att-panel="overview">
    <div class="dash-bento-main">
      <section class="card">
        <div class="panel-head"><h2>Attendance Overview</h2></div>
        <div class="att-overview-4">
          <button type="button" class="att-stat-btn att-going" data-filter-status="going"><span class="att-stat-ico">${ico.check}</span><strong>${c.going}</strong><span>Going</span></button>
          <button type="button" class="att-stat-btn att-pass" data-filter-status="pass"><span class="att-stat-ico">${ico.x}</span><strong>${c.pass}</strong><span>Pass</span></button>
          <button type="button" class="att-stat-btn att-undecided" data-filter-status="undecided"><span class="att-stat-ico">${ico.help}</span><strong>${c.undecided}</strong><span>Undecided</span></button>
          <button type="button" class="att-stat-btn att-none" data-filter-status="no response"><span class="att-stat-ico">${ico.clock}</span><strong>${c.no_response}</strong><span>No Response</span></button>
        </div>
      </section>

      <section class="card" id="my-attendance" data-att-section="mine">
        <div class="panel-head">
          <h2>Will you be joining the event?</h2>
          ${!cfg.effective_open ? '<span class="badge badge-estimated">Collection Closed</span>' : ''}
        </div>
        ${ownSummary}
        ${choiceCards}
      </section>
    </div>

    <aside class="dash-bento-side">
      <section class="card">
        <div class="panel-head"><h2>Attendance Progress</h2></div>
        <div class="progress-ring-wrap">
          <svg class="progress-ring" viewBox="0 0 100 100" aria-label="Response rate ${rate}%">
            <circle class="ring-track" cx="50" cy="50" r="44"/>
            <circle class="ring-fill" cx="50" cy="50" r="44" stroke-dasharray="${ringC.toFixed(1)}" stroke-dashoffset="${ringOffset.toFixed(1)}"/>
          </svg>
          <div class="ring-center"><strong>${rate}%</strong><span>Responded</span></div>
        </div>
        <p class="att-progress-sub">${c.eligible > 0 ? `${c.responded} of ${c.eligible} registered participants responded · ${c.no_response} pending` : 'Waiting for participants.'}</p>
      </section>

      <section class="card">
        <div class="panel-head"><h2>${ico.shield} About Anonymous Attendance</h2></div>
        <p>You can choose to respond anonymously. Other participants will not see your name or private reason, while authorized administrators can still view your response for event coordination.</p>
      </section>
    </aside>
  </div>

  <section class="card" id="participants-section" data-att-panel="participants">
    <div class="panel-head">
      <h2>Participants (${participants.length})</h2>
      ${admin ? `<button type="button" class="secondary" data-copy-invite="${esc(inviteUrl)}">${ico.copy} Invite Participants</button>` : ''}
    </div>
    ${participantsMarkup}
  </section>

  ${adminAnalyticsTab}
  ${modals}`;

  return layout('Attendance & Participants', content, admin ? 'admin' : 'app', true, canAdmin || admin);
}
