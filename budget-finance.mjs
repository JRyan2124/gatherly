import { layout } from './server.mjs';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[c]);

const php = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 2 });
export const formatCentavos = c => php.format((Number(c) || 0) / 100);

const ico = {
  wallet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="3"/><path d="M16 12h4"/></svg>',
  coins: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="9" r="6"/><path d="M15 9a6 6 0 1 1-6 6"/></svg>',
  receipt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 2v20l3-2 3 2 3-2 3 2 3-2V2l-3 2-3-2-3 2-3-2-3 2Z"/><path d="M8 9h8M8 13h6"/></svg>',
  chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v18h18"/><path d="M7 14l4-4 4 3 5-6"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6l8-4z"/></svg>',
  users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
};

const FUNDING_OPTIONS = [
  'Participant contributions',
  'Existing class funds',
  'Sponsorship',
  'Donations',
  'Other funding sources',
];

const PAYMENT_METHODS = ['Cash', 'GCash', 'Maya', 'Bank transfer', 'Other'];

export function parsePhpToCentavos(raw, { allowNull = false, allowZero = true } = {}) {
  const s = String(raw ?? '').trim().replaceAll(',', '');
  if (!s) return allowNull ? { value: null } : { error: 'Enter a valid PHP amount.' };
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(s)) return { error: 'Amount must be a non-negative PHP number.' };
  const [whole, frac = ''] = s.split('.');
  const centavos = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  if (!allowZero && centavos <= 0) return { error: 'Amount must be greater than ₱0.' };
  return { value: centavos };
}

export function calculateDynamicContribution({
  plannedBudgetCentavos = null,
  nonParticipantCentavos = 0,
  goingCount = 0,
  undecidedCount = 0,
}) {
  const going = Math.max(0, Math.round(Number(goingCount) || 0));
  const undecided = Math.max(0, Math.round(Number(undecidedCount) || 0));
  const nonPart = Math.max(0, Math.round(Number(nonParticipantCentavos) || 0));

  if (plannedBudgetCentavos === null || plannedBudgetCentavos === undefined) {
    return { configured: false, waitingForAttendees: going === 0, going, undecided, remainingNeedCentavos: null, suggestedCentavos: null, projectedWithUndecidedCentavos: null };
  }
  const remainingNeedCentavos = Math.max(0, Number(plannedBudgetCentavos) - nonPart);
  if (going === 0) {
    return {
      configured: true,
      waitingForAttendees: true,
      going: 0,
      undecided,
      remainingNeedCentavos,
      suggestedCentavos: null,
      projectedWithUndecidedCentavos: undecided > 0 ? Math.ceil(remainingNeedCentavos / undecided) : null,
    };
  }
  return {
    configured: true,
    waitingForAttendees: false,
    going,
    undecided,
    remainingNeedCentavos,
    suggestedCentavos: Math.ceil(remainingNeedCentavos / going),
    projectedWithUndecidedCentavos: undecided > 0 ? Math.ceil(remainingNeedCentavos / (going + undecided)) : null,
  };
}

export function calculateVenueEstimate({ entrance = 0, cottagePrice = 0, cottages = 1, goingCount = 0 }) {
  const g = Math.max(0, Math.round(Number(goingCount) || 0));
  const e = Math.max(0, Number(entrance) || 0);
  const c = Math.max(0, Number(cottagePrice) || 0);
  const qty = Math.max(0, Math.round(Number(cottages) || 0));
  const entranceTotal = Math.round(g * e * 100) / 100;
  const cottageTotal = Math.round(c * qty * 100) / 100;
  return {
    hasAttendees: g > 0,
    goingCount: g,
    entranceTotal,
    cottageTotal,
    total: Math.round((entranceTotal + cottageTotal) * 100) / 100,
  };
}

export function validateBudgetConfig(form) {
  const budgetRes = parsePhpToCentavos(form.get('planned_budget'), { allowNull: true, allowZero: true });
  if (budgetRes.error) return { error: budgetRes.error };
  const contribRes = parsePhpToCentavos(form.get('finalized_contribution'), { allowNull: true, allowZero: true });
  if (contribRes.error) return { error: contribRes.error };
  const nonPartRes = parsePhpToCentavos(form.get('non_participant_funding') || '0', { allowNull: false, allowZero: true });
  if (nonPartRes.error) return { error: nonPartRes.error };

  const calc_method = String(form.get('calc_method') ?? 'tbd');
  if (!['tbd', 'equal', 'fixed', 'custom', 'none'].includes(calc_method)) {
    return { error: 'Invalid contribution calculation method.' };
  }
  const visibility = String(form.get('visibility') ?? 'summary');
  if (!['summary', 'detailed', 'admin_only'].includes(visibility)) {
    return { error: 'Invalid visibility option.' };
  }
  const funding_sources = form.getAll('funding_sources').map(v => String(v).trim()).filter(v => FUNDING_OPTIONS.includes(v));
  return {
    planned_budget_centavos: budgetRes.value,
    finalized_contribution_centavos: contribRes.value,
    non_participant_funding_centavos: nonPartRes.value,
    budget_description: String(form.get('budget_description') ?? '').trim().slice(0, 300),
    funding_sources: funding_sources.length ? funding_sources : ['Participant contributions'],
    calc_method,
    collection_open: form.has('collection_open'),
    payment_instructions: String(form.get('payment_instructions') ?? '').trim().slice(0, 600),
    visibility,
    notes: String(form.get('notes') ?? '').trim().slice(0, 400),
  };
}

export function validateExpenseInput(form) {
  const description = String(form.get('description') ?? '').trim();
  if (!description || description.length > 200) return { error: 'Enter an expense title (1–200 characters).' };
  const amt = parsePhpToCentavos(form.get('amount'), { allowNull: false, allowZero: false });
  if (amt.error) return { error: amt.error };
  const category_id = String(form.get('category_id') ?? '').trim();
  const tx_date = String(form.get('tx_date') ?? '').trim();
  if (tx_date && !/^\d{4}-\d{2}-\d{2}$/.test(tx_date)) return { error: 'Enter a valid expense date.' };
  const method = String(form.get('method') ?? 'Cash').trim();
  return {
    description,
    category_id,
    amount_centavos: amt.value,
    tx_date,
    vendor: String(form.get('vendor') ?? '').trim().slice(0, 140),
    method: PAYMENT_METHODS.includes(method) ? method : 'Cash',
    notes: String(form.get('notes') ?? '').trim().slice(0, 500),
  };
}

export function validatePaymentInput(form) {
  const amt = parsePhpToCentavos(form.get('amount'), { allowNull: false, allowZero: false });
  if (amt.error) return { error: amt.error };
  const method = String(form.get('method') ?? '').trim();
  if (!PAYMENT_METHODS.includes(method)) return { error: 'Choose a valid payment method.' };
  const paid_date = String(form.get('paid_date') ?? '').trim();
  if (paid_date && !/^\d{4}-\d{2}-\d{2}$/.test(paid_date)) return { error: 'Enter a valid payment date.' };
  return {
    amount_centavos: amt.value,
    method,
    paid_date,
    reference_no: String(form.get('reference_no') ?? '').trim().slice(0, 100),
    notes: String(form.get('notes') ?? '').trim().slice(0, 400),
  };
}

export function financeReportCsv(data) {
  const q = v => '"' + String(v ?? '').replaceAll('"', '""') + '"';
  const t = data?.totals ?? {};
  const a = data?.attendance ?? {};
  const rows = [
    ['Section', 'Item', 'Amount (PHP)', 'Status / Notes'],
    ['Summary', 'Registered Participants', String(a.registered ?? 0), 'Dynamic actual registrations'],
    ['Summary', 'Confirmed Attendees (Going)', String(a.going ?? 0), 'Dynamic actual Going responses'],
    ['Summary', 'Planned Event Budget', t.planned_budget_centavos != null ? (t.planned_budget_centavos / 100).toFixed(2) : 'Not yet set', ''],
    ['Summary', 'Verified Collections', ((t.collected_centavos ?? 0) / 100).toFixed(2), ''],
    ['Summary', 'Actual Expenses', ((t.expenses_centavos ?? 0) / 100).toFixed(2), ''],
    ['Summary', 'Available Cash Balance', ((t.available_cash_centavos ?? 0) / 100).toFixed(2), 'Collected minus Expenses'],
    ['Summary', 'Remaining Planned Budget', t.remaining_budget_centavos != null ? (t.remaining_budget_centavos / 100).toFixed(2) : 'Not yet available', ''],
  ];
  for (const tx of data?.transactions ?? []) {
    rows.push(['Transaction', `${tx.tx_date} · ${tx.description} (${tx.category_name})`, (tx.amount_centavos / 100).toFixed(2), `${tx.tx_type} · ${tx.status}`]);
  }
  return rows.map(r => r.map(q).join(',')).join('\r\n') + '\r\n';
}

export function budgetFinancePage({ data, admin = false, canAdmin = admin, saved = '', error = '' }) {
  const evt = data?.event ?? { name: 'BSIT 4D Year-End Party 2026', location: 'Marinduque', outing_date: null, status: 'Planning', banner_url: '' };
  const att = data?.attendance ?? { registered: 0, going: 0, pass: 0, undecided: 0, no_response: 0, own_status: 'No Response' };
  const cfg = data?.settings ?? { planned_budget_centavos: null, finalized_contribution_centavos: null, non_participant_funding_centavos: 0, calc_method: 'tbd', collection_open: false, payment_instructions: '', visibility: 'summary', funding_sources: ['Participant contributions'] };
  const totals = data?.totals ?? { planned_budget_centavos: null, collected_centavos: 0, expenses_centavos: 0, available_cash_centavos: 0, remaining_budget_centavos: null, pending_payments_count: 0 };
  const categories = data?.categories ?? [];
  const transactions = data?.transactions ?? [];
  const ownPayments = data?.own_payments ?? [];
  const allPayments = data?.all_payments ?? [];
  const members = data?.members ?? [];
  const resorts = data?.resorts ?? [];
  const polls = data?.polls ?? [];
  const audit = data?.audit ?? [];

  const hasBudget = totals.planned_budget_centavos !== null && totals.planned_budget_centavos !== undefined;
  const hasContrib = cfg.finalized_contribution_centavos !== null && cfg.finalized_contribution_centavos !== undefined;
  const spentPct = hasBudget && totals.planned_budget_centavos > 0
    ? Math.min(100, Math.round((totals.expenses_centavos / totals.planned_budget_centavos) * 1000) / 10)
    : 0;
  const isOverspent = hasBudget && totals.expenses_centavos > totals.planned_budget_centavos;
  const ringCirc = 2 * Math.PI * 44;
  const ringOffset = ringCirc * (1 - Math.min(100, spentPct) / 100);

  const dynCalc = calculateDynamicContribution({
    plannedBudgetCentavos: totals.planned_budget_centavos,
    nonParticipantCentavos: cfg.non_participant_funding_centavos,
    goingCount: att.going,
    undecidedCount: att.undecided,
  });

  const banner = evt.banner_url || '/resorts/hero-banner.svg';
  const dateLabel = evt.outing_date
    ? new Date(evt.outing_date + 'T00:00:00+08:00').toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })
    : 'Date to be announced';

  const allocatedCategories = categories.filter(c => c.planned_centavos !== null && c.planned_centavos !== undefined);
  const totalAllocated = allocatedCategories.reduce((s, c) => s + Number(c.planned_centavos || 0), 0);
  const overAllocated = hasBudget && totalAllocated > totals.planned_budget_centavos;
  const spentCategories = categories.filter(c => Number(c.actual_centavos) > 0);

  const ownVerified = ownPayments.filter(p => p.status === 'Verified').reduce((s, p) => s + Number(p.amount_centavos), 0);
  const ownPending = ownPayments.filter(p => p.status === 'Pending Verification').reduce((s, p) => s + Number(p.amount_centavos), 0);
  const ownRequired = hasContrib && att.own_status === 'Going' ? Number(cfg.finalized_contribution_centavos) : null;
  const ownBalance = ownRequired !== null ? Math.max(0, ownRequired - ownVerified) : null;

  const txRows = transactions.length ? `<div class="fin-tx-list">${transactions.map(tx => {
    const incoming = tx.tx_type === 'Contribution' || tx.tx_type === 'Other Funding';
    const voided = tx.status === 'Voided';
    return `<div class="fin-tx-row ${voided ? 'is-voided' : ''}">
      <div class="fin-tx-main">
        <span class="cat-swatch" style="background:${esc(tx.category_color)}"></span>
        <div>
          <strong>${esc(tx.description)}</strong>
          <small>${esc(tx.category_name)} · ${esc(tx.tx_date)} · ${esc(tx.method)}${tx.vendor ? ` · ${esc(tx.vendor)}` : ''}${voided ? ` · VOIDED (${esc(tx.void_reason)})` : ''}</small>
        </div>
      </div>
      <div class="fin-tx-right">
        <strong class="${incoming ? 'amt-in' : 'amt-out'}">${incoming ? '+' : '−'}${formatCentavos(tx.amount_centavos)}</strong>
        ${admin && !voided ? `<form method="post" action="/admin/finance/tx-void" class="inline-void">
          <input type="hidden" name="id" value="${esc(tx.id)}">
          <input type="hidden" name="reason" value="Voided by organizer">
          <button class="quiet" style="min-height:28px;padding:0.15rem 0.5rem;font-size:0.74rem">Void</button>
        </form>` : ''}
      </div>
    </div>`;
  }).join('')}</div>` : `<div class="empty-state"><span class="kpi-icon">${ico.receipt}</span><div><strong>No financial transactions recorded yet.</strong><p>Verified contributions and recorded expenses will appear in the ledger automatically.</p></div></div>`;

  const categoryCards = categories.map(c => {
    const hasAlloc = c.planned_centavos !== null && c.planned_centavos !== undefined;
    const actual = Number(c.actual_centavos) || 0;
    const pct = hasAlloc && c.planned_centavos > 0 ? Math.min(100, Math.round((actual / c.planned_centavos) * 100)) : 0;
    return `<article class="fin-cat-card" style="--cat-color:${esc(c.color)}">
      <div class="panel-head">
        <strong><span class="cat-swatch" style="background:${esc(c.color)}"></span>${esc(c.name)}</strong>
        ${admin ? `<button type="button" class="quiet" style="min-height:30px;padding:0.2rem 0.55rem;font-size:0.78rem" data-edit-alloc="${esc(c.id)}" data-alloc-name="${esc(c.name)}" data-alloc-val="${hasAlloc ? (c.planned_centavos / 100).toFixed(2) : ''}" data-alloc-notes="${esc(c.notes)}">Set Allocation</button>` : ''}
      </div>
      <div class="fin-cat-nums">
        <span>Planned: <strong>${hasAlloc ? formatCentavos(c.planned_centavos) : 'Not yet set'}</strong></span>
        <span>Actual: <strong>${formatCentavos(actual)}</strong></span>
      </div>
      <div class="vote-bar"><span style="width:${pct}%;background:${esc(c.color)}"></span></div>
      ${c.notes ? `<small>${esc(c.notes)}</small>` : ''}
    </article>`;
  }).join('');

  const venuePreviewRows = resorts.map(r => {
    const firstCottage = Array.isArray(r.cottage_options) && r.cottage_options.length ? Number(r.cottage_options[0].price || 0) : Number(r.cottage || 0);
    const est = calculateVenueEstimate({ entrance: r.entrance, cottagePrice: firstCottage, cottages: 1, goingCount: att.going });
    return `<tr>
      <td><strong>${esc(r.title)}</strong><br><small>${esc(r.location)}</small></td>
      <td>${php.format(r.entrance)}/pax</td>
      <td>${php.format(firstCottage)}</td>
      <td>${est.hasAttendees ? `<strong>${php.format(est.total)}</strong> <small>(${att.going} Going + 1 cottage)</small>` : '<small>Waiting for confirmed attendees</small>'}</td>
    </tr>`;
  }).join('');

  const pollsMarkup = polls.length ? polls.map(p => {
    const opts = Array.isArray(p.options) ? p.options : [];
    const tallies = p.tallies ?? {};
    const total = Number(p.total_votes) || 0;
    return `<article class="poll-card">
      <div class="panel-head">
        <div><strong>${esc(p.title)}</strong><p class="panel-sub">${esc(p.question)}</p></div>
        <span class="badge ${p.status === 'Open' ? 'badge-verified' : 'badge-estimated'}">${esc(p.status)} · ${total} votes</span>
      </div>
      <div class="direct-vote-grid">${opts.map(o => {
        const cnt = Number(tallies[o]) || 0;
        const pct = total > 0 ? Math.round((cnt / total) * 100) : 0;
        const isSelected = p.own_choice === o;
        const maxVotes = Math.max(0, ...opts.map(k => Number(tallies[k]) || 0));
        const isLeading = total > 0 && cnt === maxVotes && cnt > 0;
        const btnHtml = p.status === 'Open' && !admin
          ? (isSelected
            ? '<button type="button" class="vote-btn is-voted" disabled>✓ Voted</button>'
            : `<form method="post" action="/finance/poll-vote" class="inline-vote-form" data-direct-vote-form data-has-voted="${p.own_choice ? '1' : '0'}">
                <input type="hidden" name="id" value="${esc(p.id)}">
                <input type="hidden" name="choice" value="${esc(o)}">
                <button class="vote-btn" data-vote-btn>Vote</button>
              </form>`)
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
            <span>${pct}%</span>
          </div>
          <div class="vote-bar"><span style="width:${pct}%"></span></div>
          ${btnHtml}
        </div>`;
      }).join('')}</div>
      ${admin ? `<div class="links">
        ${p.status === 'Draft' ? `<form method="post" action="/admin/finance/poll-phase"><input type="hidden" name="id" value="${esc(p.id)}"><button name="status" value="Open">Open Poll</button></form>` : ''}
        ${p.status === 'Open' ? `<form method="post" action="/admin/finance/poll-phase"><input type="hidden" name="id" value="${esc(p.id)}"><button name="status" value="Closed">Close Poll</button></form>` : ''}
        ${p.status === 'Closed' ? `<form method="post" action="/admin/finance/poll-phase"><input type="hidden" name="id" value="${esc(p.id)}"><button name="status" value="Finalized">Finalize</button></form><form method="post" action="/admin/finance/poll-phase"><input type="hidden" name="id" value="${esc(p.id)}"><button class="quiet" name="status" value="Open">Reopen</button></form>` : ''}
      </div>` : ''}
    </article>`;
  }).join('') : `<div class="empty-state"><span class="kpi-icon">${ico.chart}</span><div><strong>No open financial polls at the moment.</strong><p>Financial planning polls will appear here once opened by the organizer.</p></div></div>`;

  const modals = `
    ${admin ? `
    <dialog class="att-modal" data-fin-modal="budget" aria-label="Configure Event Budget">
      <div class="resort-modal-shell">
        <div class="resort-modal-head">
          <h2>Configure Event Budget</h2>
          <button type="button" class="icon-btn" data-fin-modal-close aria-label="Close">${ico.close}</button>
        </div>
        <form method="post" action="/admin/finance/budget" class="resort-modal-body">
          <p class="rate-disclaimer">Confirmed attendees (Going): <strong>${att.going}</strong> · Registered members: <strong>${att.registered}</strong> (dynamically calculated from attendance).</p>
          <div class="option-fields">
            <label>Total planned budget (PHP) <input type="number" step="0.01" min="0" name="planned_budget" placeholder="Leave blank if unset" value="${hasBudget ? (totals.planned_budget_centavos / 100).toFixed(2) : ''}"></label>
            <label>Non-participant funding (PHP) <input type="number" step="0.01" min="0" name="non_participant_funding" value="${((cfg.non_participant_funding_centavos || 0) / 100).toFixed(2)}"></label>
          </div>
          <div class="option-fields">
            <label>Contribution method <select name="calc_method">
              <option value="tbd" ${cfg.calc_method === 'tbd' ? 'selected' : ''}>To be decided later</option>
              <option value="equal" ${cfg.calc_method === 'equal' ? 'selected' : ''}>Equal sharing among confirmed attendees</option>
              <option value="fixed" ${cfg.calc_method === 'fixed' ? 'selected' : ''}>Fixed contribution per confirmed attendee</option>
              <option value="custom" ${cfg.calc_method === 'custom' ? 'selected' : ''}>Custom contribution amounts</option>
              <option value="none" ${cfg.calc_method === 'none' ? 'selected' : ''}>No participant contribution required</option>
            </select></label>
            <label>Finalized contribution / pax (PHP) <input type="number" step="0.01" min="0" name="finalized_contribution" placeholder="Optional" value="${hasContrib ? (cfg.finalized_contribution_centavos / 100).toFixed(2) : ''}"></label>
          </div>
          <fieldset><legend>Funding sources</legend><div class="choices">
            ${FUNDING_OPTIONS.map(f => `<label><input type="checkbox" name="funding_sources" value="${esc(f)}" ${(cfg.funding_sources || []).includes(f) ? 'checked' : ''}> ${esc(f)}</label>`).join('')}
          </div></fieldset>
          <label>Budget description <input name="budget_description" maxlength="300" value="${esc(cfg.budget_description)}"></label>
          <label>Payment instructions (shown to members when collection is open) <textarea name="payment_instructions" rows="2" maxlength="600">${esc(cfg.payment_instructions)}</textarea></label>
          <label>Financial visibility <select name="visibility">
            <option value="summary" ${cfg.visibility === 'summary' ? 'selected' : ''}>Summary &amp; active ledger (recommended)</option>
            <option value="detailed" ${cfg.visibility === 'detailed' ? 'selected' : ''}>Detailed transparency</option>
            <option value="admin_only" ${cfg.visibility === 'admin_only' ? 'selected' : ''}>Admin only</option>
          </select></label>
          <label class="vote-choice"><input type="checkbox" name="collection_open" ${cfg.collection_open ? 'checked' : ''}> Open payment proof submission for participants</label>
          <label>Notes <input name="notes" maxlength="400" value="${esc(cfg.notes)}"></label>
          <div class="modal-footer-actions">
            <button type="button" class="quiet" data-fin-modal-close>Cancel</button>
            <button type="submit">Save Budget</button>
          </div>
        </form>
      </div>
    </dialog>

    <dialog class="att-modal" data-fin-modal="expense" aria-label="Record an Expense">
      <div class="resort-modal-shell">
        <div class="resort-modal-head">
          <h2>Record an Expense</h2>
          <button type="button" class="icon-btn" data-fin-modal-close aria-label="Close">${ico.close}</button>
        </div>
        <form method="post" action="/admin/finance/expense" class="resort-modal-body">
          <label>Expense title <input required name="description" maxlength="200" placeholder="e.g. Resort cottage reservation"></label>
          <div class="option-fields">
            <label>Category <select name="category_id" required>${categories.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></label>
            <label>Amount (PHP) <input required type="number" step="0.01" min="0.01" name="amount" placeholder="0.00"></label>
          </div>
          <div class="option-fields">
            <label>Expense date <input type="date" name="tx_date" value="${new Date().toISOString().slice(0, 10)}"></label>
            <label>Payment method <select name="method">${PAYMENT_METHODS.map(m => `<option value="${m}">${m}</option>`).join('')}</select></label>
          </div>
          <label>Paid to / Vendor <input name="vendor" maxlength="140" placeholder="Optional"></label>
          <label>Notes <textarea name="notes" rows="2" maxlength="500"></textarea></label>
          <div class="modal-footer-actions">
            <button type="button" class="quiet" data-fin-modal-close>Cancel</button>
            <button type="submit">Save Expense</button>
          </div>
        </form>
      </div>
    </dialog>

    <dialog class="att-modal" data-fin-modal="contribution" aria-label="Record Contribution">
      <div class="resort-modal-shell">
        <div class="resort-modal-head">
          <h2>Record Contribution</h2>
          <button type="button" class="icon-btn" data-fin-modal-close aria-label="Close">${ico.close}</button>
        </div>
        <div class="resort-modal-body">
          ${members.length ? `<form method="post" action="/admin/finance/contribution">
            <label>Registered participant <select name="member_id" required>${members.map(m => `<option value="${esc(m.id)}">${esc(m.name)} (${esc(m.attendance)})</option>`).join('')}</select></label>
            <div class="option-fields">
              <label>Amount received (PHP) <input required type="number" step="0.01" min="0.01" name="amount"></label>
              <label>Method <select name="method">${PAYMENT_METHODS.map(m => `<option value="${m}">${m}</option>`).join('')}</select></label>
            </div>
            <div class="option-fields">
              <label>Date <input type="date" name="paid_date" value="${new Date().toISOString().slice(0, 10)}"></label>
              <label>Reference # <input name="reference_no" maxlength="100"></label>
            </div>
            <label>Notes <input name="notes" maxlength="400"></label>
            <div class="modal-footer-actions">
              <button type="button" class="quiet" data-fin-modal-close>Cancel</button>
              <button type="submit">Record Verified Contribution</button>
            </div>
          </form>` : `<div class="empty-state"><span class="kpi-icon">${ico.users}</span><div><strong>No registered participants available.</strong><p>Participants will appear here automatically after registering for the event.</p></div></div>`}
        </div>
      </div>
    </dialog>

    <dialog class="att-modal" data-fin-modal="alloc" aria-label="Edit Category Allocation">
      <div class="resort-modal-shell">
        <div class="resort-modal-head">
          <h2 data-alloc-title>Set Category Allocation</h2>
          <button type="button" class="icon-btn" data-fin-modal-close aria-label="Close">${ico.close}</button>
        </div>
        <form method="post" action="/admin/finance/allocation" class="resort-modal-body">
          <input type="hidden" name="id" value="" data-alloc-id>
          <label>Planned allocation (PHP) — leave blank to unset <input type="number" step="0.01" min="0" name="planned_amount" data-alloc-input></label>
          <label>Notes <input name="notes" maxlength="300" data-alloc-notes-input></label>
          <div class="modal-footer-actions">
            <button type="button" class="quiet" data-fin-modal-close>Cancel</button>
            <button type="submit">Save Allocation</button>
          </div>
        </form>
      </div>
    </dialog>

    <dialog class="att-modal" data-fin-modal="fab" aria-label="Quick Finance Actions">
      <div class="resort-modal-shell">
        <div class="resort-modal-head">
          <h2>Finance Quick Actions</h2>
          <button type="button" class="icon-btn" data-fin-modal-close aria-label="Close">${ico.close}</button>
        </div>
        <div class="resort-modal-body">
          <button type="button" data-fin-open="budget">Configure Event Budget</button>
          <button type="button" class="secondary" data-fin-open="contribution">Record Contribution</button>
          <button type="button" class="secondary" data-fin-open="expense">Record an Expense</button>
          <a class="button secondary" href="/admin/finance.csv">Export Financial Report (CSV)</a>
        </div>
      </div>
    </dialog>
    <button type="button" class="fin-fab" data-fin-open="fab" aria-label="Finance actions">${ico.plus}</button>
    ` : ''}

    <dialog class="att-modal" data-fin-modal="proof" aria-label="Submit Payment Proof">
      <div class="resort-modal-shell">
        <div class="resort-modal-head">
          <h2>Submit Payment Proof</h2>
          <button type="button" class="icon-btn" data-fin-modal-close aria-label="Close">${ico.close}</button>
        </div>
        <form method="post" action="/finance/payment-submit" class="resort-modal-body">
          ${cfg.payment_instructions ? `<p class="rate-disclaimer">${esc(cfg.payment_instructions)}</p>` : ''}
          <div class="option-fields">
            <label>Amount paid (PHP) <input required type="number" step="0.01" min="0.01" name="amount"></label>
            <label>Payment method <select name="method">${PAYMENT_METHODS.map(m => `<option value="${m}">${m}</option>`).join('')}</select></label>
          </div>
          <div class="option-fields">
            <label>Payment date <input required type="date" name="paid_date" value="${new Date().toISOString().slice(0, 10)}"></label>
            <label>Reference number <input name="reference_no" maxlength="100" placeholder="Optional for cash"></label>
          </div>
          <label>Notes <textarea name="notes" rows="2" maxlength="400"></textarea></label>
          <small>New submissions start as <strong>Pending Verification</strong> and are excluded from verified totals until approved by the organizer.</small>
          <div class="modal-footer-actions">
            <button type="button" class="quiet" data-fin-modal-close>Cancel</button>
            <button type="submit">Submit Payment Proof</button>
          </div>
        </form>
      </div>
    </dialog>
    <script src="/finance-client.js" defer></script><script src="/voting-client.js" defer></script>`;

  const content = `
  <section class="dash-hero" style="--hero-img:url('${esc(banner)}')">
    <div class="dash-hero-inner">
      <div class="dash-hero-copy">
        <p class="dash-greeting">${esc(evt.name)}</p>
        <h1>Budget &amp; Finance</h1>
        <p class="dash-desc">Manage event funds, contributions, and expenses in one place.</p>
        <div class="dash-hero-pills">
          <span class="badge badge-phase">${esc(evt.status)}</span>
          <span class="badge">${esc(dateLabel)}</span>
          <span class="badge">${esc(evt.location)}</span>
          <span class="badge">${att.registered} Registered · ${att.going} Confirmed</span>
        </div>
      </div>
      ${admin ? `<div class="links" style="margin-top:0">
        <button type="button" data-fin-open="budget">${ico.wallet} Set Budget</button>
        <button type="button" class="secondary" data-fin-open="expense">${ico.plus} Add Expense</button>
      </div>` : ''}
    </div>
  </section>

  ${saved ? `<p role="status" class="att-toast">${esc(saved)}</p>` : ''}
  ${error ? `<p role="alert" class="error">${esc(error)}</p>` : ''}
  ${overAllocated ? `<p role="alert" class="error">Warning: Total category allocations (${formatCentavos(totalAllocated)}) exceed the planned event budget (${formatCentavos(totals.planned_budget_centavos)}).</p>` : ''}

  <div class="resort-tabs att-tabs" role="tablist" data-fin-tabs>
    <button type="button" class="resort-tab is-active" data-fin-tab="overview">Overview</button>
    ${admin ? `<button type="button" class="resort-tab" data-fin-tab="transactions">Transactions (${transactions.length})</button>` : ''}
    <button type="button" class="resort-tab" data-fin-tab="contributions">${admin ? `Contributions (${totals.pending_payments_count} pending)` : 'My Contributions'}</button>
    <button type="button" class="resort-tab" data-fin-tab="budget-plan">Budget Plan</button>
    <button type="button" class="resort-tab" data-fin-tab="polls">Financial Polls (${polls.length})</button>
    <button type="button" class="resort-tab" data-fin-tab="reports">Reports</button>
    ${admin ? '<button type="button" class="resort-tab" data-fin-tab="audit">Audit Log</button>' : ''}
  </div>

  <div class="dash-bento" data-fin-panel="overview">
    <div class="dash-bento-main">
      <section class="fin-kpi-grid" aria-label="Financial overview">
        <div class="resort-kpi-card">
          <span class="kpi-icon">${ico.wallet}</span>
          <div class="kpi-copy">
            <strong class="kpi-value">${hasBudget ? formatCentavos(totals.planned_budget_centavos) : 'Not yet set'}</strong>
            <span class="kpi-label">Total Event Budget</span>
          </div>
        </div>
        <div class="resort-kpi-card">
          <span class="kpi-icon">${ico.coins}</span>
          <div class="kpi-copy">
            <strong class="kpi-value amt-in">${formatCentavos(totals.collected_centavos)}</strong>
            <span class="kpi-label">Verified Collected</span>
          </div>
        </div>
        <div class="resort-kpi-card">
          <span class="kpi-icon">${ico.receipt}</span>
          <div class="kpi-copy">
            <strong class="kpi-value amt-out">${formatCentavos(totals.expenses_centavos)}</strong>
            <span class="kpi-label">Actual Expenses</span>
          </div>
        </div>
        <div class="resort-kpi-card">
          <span class="kpi-icon">${ico.shield}</span>
          <div class="kpi-copy">
            <strong class="kpi-value">${formatCentavos(totals.available_cash_centavos)}</strong>
            <span class="kpi-label">Available Cash Balance</span>
          </div>
        </div>
      </section>

      <div class="columns">
        <section class="card">
          <div class="panel-head"><h2>Budget Utilization</h2></div>
          <div class="progress-ring-wrap">
            <svg class="progress-ring" viewBox="0 0 100 100" aria-label="Budget utilization ${spentPct}%">
              <circle class="ring-track" cx="50" cy="50" r="44"/>
              <circle class="ring-fill" cx="50" cy="50" r="44" style="stroke:${isOverspent ? 'var(--danger)' : 'var(--accent)'}" stroke-dasharray="${ringCirc.toFixed(1)}" stroke-dashoffset="${hasBudget ? ringOffset.toFixed(1) : ringCirc.toFixed(1)}"/>
            </svg>
            <div class="ring-center"><strong>${hasBudget ? `${spentPct}%` : '—'}</strong><span>${hasBudget ? 'Spent' : 'Unset'}</span></div>
          </div>
          <p style="text-align:center;margin:0;color:var(--muted);font-size:0.86rem">
            ${hasBudget ? `Remaining planned budget: <strong>${formatCentavos(totals.remaining_budget_centavos)}</strong>` : 'Budget not yet configured'}
          </p>
        </section>

        <section class="card">
          <div class="panel-head"><h2>Spending Breakdown</h2></div>
          ${spentCategories.length ? `<ul class="rank-list">${spentCategories.map(c => {
            const pct = totals.expenses_centavos > 0 ? Math.round((c.actual_centavos / totals.expenses_centavos) * 1000) / 10 : 0;
            return `<li class="poll-opt-row">
              <div class="rank-meta-top"><strong><span class="cat-swatch" style="background:${esc(c.color)}"></span>${esc(c.name)}</strong><span>${formatCentavos(c.actual_centavos)} (${pct}%)</span></div>
              <div class="vote-bar"><span style="width:${pct}%;background:${esc(c.color)}"></span></div>
            </li>`;
          }).join('')}</ul>` : `<div class="empty-state"><span class="kpi-icon">${ico.chart}</span><div><strong>No expenses recorded yet.</strong><p>Category spending breakdown updates automatically as expenses are recorded.</p></div></div>`}
        </section>
      </div>

      <section class="card">
        <div class="panel-head"><h2>Dynamic Contribution Calculator</h2><span class="badge">${att.going} Confirmed Going</span></div>
        <dl class="report-list">
          <div><dt>Planned event budget</dt><dd>${hasBudget ? formatCentavos(totals.planned_budget_centavos) : 'Not yet set'}</dd></div>
          <div><dt>Non-participant funding</dt><dd>${formatCentavos(cfg.non_participant_funding_centavos)}</dd></div>
          <div><dt>Actual confirmed attendees (Going)</dt><dd>${att.going}</dd></div>
          <div><dt>Suggested contribution per Going attendee</dt><dd>${dynCalc.suggestedCentavos !== null ? formatCentavos(dynCalc.suggestedCentavos) : (hasBudget ? 'Waiting for confirmed attendees' : 'Budget not yet configured')}</dd></div>
          ${dynCalc.projectedWithUndecidedCentavos !== null ? `<div><dt>Projection if ${att.undecided} Undecided join (preview only)</dt><dd>${formatCentavos(dynCalc.projectedWithUndecidedCentavos)}</dd></div>` : ''}
          <div><dt>Finalized contribution requirement</dt><dd>${hasContrib ? formatCentavos(cfg.finalized_contribution_centavos) : 'To be announced'}</dd></div>
        </dl>
      </section>

      <section class="card">
        <div class="panel-head"><h2>Venue Cost Estimates (Dynamic Attendance)</h2><a href="${admin ? '/admin#venue-options' : '/app#venue-options'}">Venues →</a></div>
        ${resorts.length ? `<table class="table"><thead><tr><th>Resort</th><th>Entrance</th><th>Base Cottage</th><th>Provisional Estimate</th></tr></thead><tbody>${venuePreviewRows}</tbody></table>` : '<p>No venue options available yet.</p>'}
        <small>Estimated rates — subject to confirmation. Calculations use actual confirmed Going attendees only (never assumed counts).</small>
      </section>

      <section class="card">
        <div class="panel-head"><h2>Recent Transactions</h2></div>
        ${txRows}
      </section>
    </div>

    <aside class="dash-bento-side">
      <section class="card">
        <div class="panel-head"><h2>Budget Summary</h2></div>
        <dl class="report-list">
          <div><dt>Total Budget</dt><dd>${hasBudget ? formatCentavos(totals.planned_budget_centavos) : 'Not yet set'}</dd></div>
          <div><dt>Verified Collected</dt><dd>${formatCentavos(totals.collected_centavos)}</dd></div>
          <div><dt>Actual Expenses</dt><dd>${formatCentavos(totals.expenses_centavos)}</dd></div>
          <div><dt>Available Cash</dt><dd>${formatCentavos(totals.available_cash_centavos)}</dd></div>
          <div><dt>Remaining Budget</dt><dd>${hasBudget ? formatCentavos(totals.remaining_budget_centavos) : 'Not yet available'}</dd></div>
        </dl>
      </section>

      <section class="card">
        <div class="panel-head"><h2>${admin ? 'Admin Quick Actions' : 'Quick Actions'}</h2></div>
        <div class="fin-quick-stack">
          ${admin ? `
            <button type="button" data-fin-open="budget">${ico.wallet} Configure Event Budget</button>
            <button type="button" class="secondary" data-fin-open="contribution">${ico.coins} Record Contribution</button>
            <button type="button" class="secondary" data-fin-open="expense">${ico.receipt} Record an Expense</button>
            <a class="button secondary" href="/admin/finance.csv">${ico.download} Export CSV Report</a>
          ` : `
            ${cfg.collection_open ? `<button type="button" data-fin-open="proof">${ico.coins} Submit Payment Proof</button>` : '<p class="panel-sub">Payment collection is not open yet.</p>'}
            <button type="button" class="secondary" data-fin-jump="contributions">View My Contributions</button>
            <button type="button" class="secondary" data-fin-jump="polls">Vote in Financial Polls</button>
          `}
        </div>
      </section>

      <section class="card">
        <div class="panel-head"><h2>${ico.shield} Financial Transparency</h2></div>
        <p class="panel-sub">All verified collections and active expenses are tracked using exact centavo ledger entries. Pending payment proofs are excluded until verified by the organizer, and private payment proofs remain protected.</p>
      </section>
    </aside>
  </div>

  ${admin ? `<section class="card" data-fin-panel="transactions" hidden>
    <div class="panel-head"><h2>Transaction Ledger</h2><button type="button" data-fin-open="expense">${ico.plus} Add Expense</button></div>
    ${txRows}
  </section>` : ''}

  <section class="card" data-fin-panel="contributions" hidden>
    ${admin ? `
      <div class="panel-head"><h2>Participant Contributions &amp; Payment Verification</h2><button type="button" data-fin-open="contribution">${ico.plus} Record Contribution</button></div>
      ${allPayments.length ? `<div class="fin-tx-list">${allPayments.map(p => `<div class="fin-tx-row">
        <div>
          <strong>${esc(p.member_name)} · ${formatCentavos(p.amount_centavos)}</strong>
          <small>${esc(p.method)} · ${esc(p.paid_date)}${p.reference_no ? ` · Ref: ${esc(p.reference_no)}` : ''} · <strong>${esc(p.status)}</strong></small>
          ${p.notes ? `<small>${esc(p.notes)}</small>` : ''}
        </div>
        ${p.status === 'Pending Verification' ? `<div class="links" style="margin-top:0">
          <form method="post" action="/admin/finance/payment-verify"><input type="hidden" name="id" value="${esc(p.id)}"><button class="btn-going" name="decision" value="Verified">Approve</button></form>
          <form method="post" action="/admin/finance/payment-verify" class="inline-void">
            <input type="hidden" name="id" value="${esc(p.id)}">
            <input required name="reason" placeholder="Rejection reason" style="max-width:160px">
            <button class="btn-pass" name="decision" value="Rejected">Reject</button>
          </form>
        </div>` : `<span class="badge">${esc(p.status)}</span>`}
      </div>`).join('')}</div>` : `<div class="empty-state"><span class="kpi-icon">${ico.users}</span><div><strong>No payment submissions yet.</strong><p>Waiting for participants to register and submit payment proofs once collection opens.</p></div></div>`}
    ` : `
      <div class="panel-head"><h2>My Contributions</h2>${cfg.collection_open ? `<button type="button" data-fin-open="proof">${ico.plus} Submit Payment Proof</button>` : ''}</div>
      <dl class="report-list">
        <div><dt>My attendance status</dt><dd>${esc(att.own_status)}</dd></div>
        <div><dt>Required contribution</dt><dd>${ownRequired !== null ? formatCentavos(ownRequired) : 'Contribution amount to be announced'}</dd></div>
        <div><dt>Verified paid</dt><dd class="amt-in">${formatCentavos(ownVerified)}</dd></div>
        <div><dt>Pending verification</dt><dd>${formatCentavos(ownPending)}</dd></div>
        <div><dt>Outstanding balance</dt><dd>${ownBalance !== null ? formatCentavos(ownBalance) : 'Not yet applicable'}</dd></div>
      </dl>
      ${cfg.payment_instructions ? `<p class="rate-disclaimer" style="margin-top:0.85rem"><strong>Payment instructions:</strong> ${esc(cfg.payment_instructions)}</p>` : ''}
      <h3 style="margin-top:1.1rem">My Payment History</h3>
      ${ownPayments.length ? `<div class="fin-tx-list">${ownPayments.map(p => `<div class="fin-tx-row">
        <div><strong>${formatCentavos(p.amount_centavos)} · ${esc(p.method)}</strong><small>${esc(p.paid_date)}${p.reference_no ? ` · Ref: ${esc(p.reference_no)}` : ''}${p.rejection_reason ? ` · Rejected: ${esc(p.rejection_reason)}` : ''}</small></div>
        <span class="badge">${esc(p.status)}</span>
      </div>`).join('')}</div>` : '<p class="panel-sub">No payment submissions recorded yet.</p>'}
    `}
  </section>

  <section class="card" data-fin-panel="budget-plan" hidden>
    <div class="panel-head">
      <div><h2>Budget Plan &amp; Expense Categories</h2><p class="panel-sub">${allocatedCategories.length ? `Total allocated: ${formatCentavos(totalAllocated)}` : 'Budget allocations have not been configured.'}</p></div>
    </div>
    <div class="fin-cat-grid">${categoryCards}</div>
  </section>

  <section class="card" data-fin-panel="polls" hidden>
    <div class="panel-head">
      <div><h2>Financial Planning Polls</h2><p class="panel-sub">${admin ? 'Open draft financial polls when ready to gather participant preferences.' : 'Vote on open financial planning polls.'}</p></div>
    </div>
    <div class="columns">${pollsMarkup}</div>
  </section>

  <section class="card" data-fin-panel="reports" hidden>
    <div class="panel-head">
      <h2>Financial Reports</h2>
      <div class="links" style="margin-top:0">
        ${admin ? `<a class="button" href="/admin/finance.csv">${ico.download} Export CSV</a>` : ''}
        <button type="button" class="secondary" data-fin-print>Print / Save PDF</button>
      </div>
    </div>
    ${hasBudget || transactions.length ? `<dl class="report-list">
      <div><dt>Registered Participants</dt><dd>${att.registered}</dd></div>
      <div><dt>Confirmed Attendees (Going)</dt><dd>${att.going}</dd></div>
      <div><dt>Total Planned Budget</dt><dd>${hasBudget ? formatCentavos(totals.planned_budget_centavos) : 'Not yet set'}</dd></div>
      <div><dt>Total Verified Collections</dt><dd>${formatCentavos(totals.collected_centavos)}</dd></div>
      <div><dt>Total Actual Expenses</dt><dd>${formatCentavos(totals.expenses_centavos)}</dd></div>
      <div><dt>Available Cash Balance</dt><dd>${formatCentavos(totals.available_cash_centavos)}</dd></div>
    </dl>` : `<div class="empty-state"><span class="kpi-icon">${ico.receipt}</span><div><strong>Financial reports will appear once financial information is available.</strong><p>The event budget and financial transactions have not yet been configured.</p></div></div>`}
  </section>

  ${admin ? `<section class="card" data-fin-panel="audit" hidden>
    <div class="panel-head"><h2>Financial Audit Trail</h2></div>
    ${audit.length ? `<ul class="schedule">${audit.map(a => `<li>
      <time>${esc(new Date(a.created_at).toLocaleString('en-PH', { timeZone: 'Asia/Manila' }))}</time>
      <strong>${esc(a.action)} · by ${esc(a.actor)}</strong>
      <p>${esc(a.reason)}</p>
    </li>`).join('')}</ul>` : '<p class="panel-sub">No audit entries recorded yet.</p>'}
  </section>` : ''}

  ${modals}`;

  return layout('Budget & Finance', content, admin ? 'admin' : 'app', true, canAdmin);
}
