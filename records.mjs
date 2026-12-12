import { layout } from './server.mjs';
import { centavos, financeUuid } from './finance.mjs';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const peso=c=>new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP'}).format(c/100);
const read=(form,key)=>String(form.get(key)??'').trim();

export function recordAction(path,form) {
  const target=read(form,'target'), amount=centavos(read(form,'amount'));
  const validAmount=amount>0&&amount<=100000000;
  const error={error:'Check the amount, reference, and notes.'};
  if (!financeUuid.test(target)) return error;
  if (path==='/settlements/submit') {
    const recipient=read(form,'recipient'),proof=read(form,'proof');
    if (!financeUuid.test(recipient)||!validAmount||!proof||proof.length>100) return error;
    return {name:'settlement_submit',body:{target,recipient,amount,proof}};
  }
  if (path==='/settlements/review') {
    const result=read(form,'result');
    return ['Confirmed','Declined'].includes(result)?{name:'settlement_review',body:{target,result}}:error;
  }
  if (path==='/admin/refunds/approve') {
    const due=read(form,'due'),explanation=read(form,'explanation');
    if (!financeUuid.test(due)||!validAmount||!explanation||explanation.length>500) return error;
    return {name:'refund_approve',body:{target,due,amount,explanation}};
  }
  if (path==='/admin/refunds/complete') {
    const outcome=read(form,'outcome'),ref=read(form,'ref'),note=read(form,'note');
    if (!['Paid','Cancelled'].includes(outcome)||!note||note.length>500||ref.length>80||
        (outcome==='Paid'&&!/^[A-Z0-9]{6,40}$/.test(ref.toUpperCase().replace(/[^A-Z0-9]/g,'')))) return error;
    return {name:'refund_complete',body:{target,outcome,ref,note}};
  }
  return null;
}

const hidden=(key,value)=>`<input type="hidden" name="${key}" value="${esc(value)}">`;
const notice=saved=>saved?'<p role="status">Saved.</p>':'';
export function settlementsPage(data,saved) {
  const balances=data.pairs.map(row=>{
    const available=row.amount-row.confirmed-row.pending;
    return `<article class="idea"><h3>${esc(row.expense)}</h3>
      <p>${row.outgoing?'You owe '+esc(row.creditor):esc(row.debtor)+' owes you'}: <strong>${peso(row.amount-row.confirmed)}</strong></p>
      ${row.pending?`<p>${peso(row.pending)} awaiting confirmation</p>`:''}
      ${row.outgoing&&available>0?`<form method="post" action="/settlements/submit">
      ${hidden('target',row.expense_id)}${hidden('recipient',row.creditor_id)}
      <label>Amount paid (PHP) <input type="number" name="amount" required min="0.01" step="0.01" max="${(available/100).toFixed(2)}"></label>
      <label>Transfer reference or cash note <input required name="proof" maxlength="100"></label>
      <button>Record settlement</button></form>`:''}</article>`;
  }).join('');
  const history=data.settlements.map(s=>`<article class="idea"><h3>${esc(s.expense)} · ${peso(s.amount)} · ${esc(s.status)}</h3>
    <p>${esc(s.reference)}</p>${s.can_review&&s.status==='Pending'?`<form method="post" action="/settlements/review">
    ${hidden('target',s.id)}<div class="links"><button name="result" value="Confirmed">Confirm received</button>
    <button class="quiet" name="result" value="Declined">Decline</button></div></form>`:''}</article>`).join('');
  return layout('Settlements',`<section class="hero"><h1>Settlements</h1>
    <p>Record a payment after you pay another member. The recipient confirms it here.</p>${notice(saved)}</section>
    <section class="card"><h2>Balances by expense</h2>${balances||'<p>No shared balances yet.</p>'}</section>
    <section class="card"><h2>Settlement history</h2>${history||'<p>No settlements recorded yet.</p>'}</section>`,'app',true);
}
export function refundsPage(data,admin,saved) {
  const candidates=data.eligible.map(row=>`<article class="idea"><h3>${esc(row.title)} · ${peso(row.amount)} refundable</h3>
    <p>${esc(row.payer)} · Payment reference ${esc(row.reference)}</p>
    <form method="post" action="/admin/refunds/approve">${hidden('target',row.payment)}${hidden('due',row.due)}
      <label>Refund amount (PHP) <input required type="number" min="0.01" step="0.01" max="${(row.amount/100).toFixed(2)}" name="amount"></label>
      <label>Reason <textarea required name="explanation" maxlength="500" rows="2"></textarea></label>
      <button>Approve refund</button></form></article>`).join('');
  const history=data.refunds.map(r=>`<article class="idea"><h3>${esc(r.title)} · ${peso(r.cents)} · ${esc(r.status)}</h3>
    ${r.payer?`<p>Refund to ${esc(r.payer)}</p>`:''}<p>${esc(r.reason)}</p>
    ${r.payout_reference?`<p>Payout reference: ${esc(r.payout_reference)}</p>`:''}
    ${r.note?`<p>${esc(r.note)}</p>`:''}
    ${admin&&r.status==='Approved'?`<form method="post" action="/admin/refunds/complete">${hidden('target',r.id)}
    <label>Refund transfer reference (required when marking paid) <input name="ref" maxlength="80"></label>
    <label>Completion or cancellation note <textarea required name="note" maxlength="500" rows="2"></textarea></label>
    <div class="links"><button name="outcome" value="Paid">Record paid refund</button><button class="quiet" name="outcome" value="Cancelled">Cancel approval</button></div></form>`:''}</article>`).join('');
  const returned=data.refunds.filter(r=>r.status==='Paid').reduce((sum,r)=>sum+r.cents,0);
  return layout('Refunds',`<section class="hero"><h1>Refunds</h1>
    <p>${admin?'Approve a return, send it outside Gatherly, then record the actual transfer.':'Track returns related to your contribution payments.'}</p><p>Paid refunds: <strong>${peso(returned)}</strong></p>
    ${notice(saved)}</section>
    ${admin?`<section class="card"><h2>Verified payments eligible for refund</h2>${candidates||'<p>No verified payments available for refund.</p>'}</section>`:''}
    <section class="card"><h2>Refund history</h2>${history||'<p>No refunds recorded yet.</p>'}</section>`,admin?'admin':'app',true);
}
