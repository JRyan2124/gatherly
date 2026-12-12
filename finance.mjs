import { layout } from './server.mjs';
import { venueInput } from './planning.mjs';
const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const currency = new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP'});
const peso = cents => currency.format(Number(cents)/100);
const val = (form,name) => String(form.get(name) ?? '').trim();
export const financeUuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export function centavos(value) {
  return /^\d{1,7}(?:\.\d{1,2})?$/.test(value) ? Number(value.split('.')[0])*100+Number((value.split('.')[1]??'').padEnd(2,'0')) : NaN;
}
const dateOK = date => /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) &&
  new Date(date).toISOString().slice(0,10)===date;
const validAmount = amount => Number.isInteger(amount) && amount>0 && amount<=100000000;
const statuses = ['Verified','Rejected','Reversed'];

export async function financesInput(path,form) {
  if (path==='/admin/wallet/charge') {
    const label=val(form,'label'), deadline=val(form,'deadline');
    const amount=centavos(val(form,'amount')), beneficiary=val(form,'beneficiary');
    if (!label || label.length>120 || !validAmount(amount) || (deadline&&!dateOK(deadline)) ||
      (beneficiary&&!financeUuid.test(beneficiary))) return {error:'Check the contribution details and amount.'};
    return {rpc:'finance_charge',body:{label,amount,deadline:deadline||null,beneficiary:beneficiary||null}};
  }
  if (path==='/admin/wallet/review') {
    const target=val(form,'id'), outcome=val(form,'outcome'), note=val(form,'note');
    if (!financeUuid.test(target) || !statuses.includes(outcome) || !note || note.length>500) return {error:'Choose a review decision and enter a note.'};
    return {rpc:'finance_review',body:{target,outcome,note}};
  }
  if (path!=='/wallet/submit') return null;
  const ref=val(form,'reference').toUpperCase().replace(/[^A-Z0-9]/g,'');
  const paid_date=val(form,'paid_on'),amount=centavos(val(form,'amount'));
  if (!/^[A-Z0-9]{6,40}$/.test(ref) || !dateOK(paid_date) || !validAmount(amount)) return {error:'Check the GCash reference, payment date, and amount.'};
  const allocations=[];
  for (const [field,value] of form.entries()) {
    if (!field.startsWith('allocation:') || !String(value).trim()) continue;
    const due_id=field.slice('allocation:'.length), cents=centavos(String(value).trim());
    if (!financeUuid.test(due_id) || !validAmount(cents)) return {error:'Check each contribution allocation.'};
    allocations.push({due_id,cents});
  }
  if (!allocations.length || allocations.length>30 ||
    new Set(allocations.map(a=>a.due_id)).size!==allocations.length ||
    allocations.reduce((sum,a)=>sum+a.cents,0)!==amount) return {error:'The allocated amounts must add up to the amount sent.'};
  const upload = form.get('photo');
  if (!upload || typeof upload==='string' || !upload.size) return {error:'Attach a GCash receipt image.'};
  const imageForm = new FormData();
  imageForm.set('photo',upload);
  imageForm.set('venue','GCash receipt');
  const image = await venueInput(imageForm);
  if (image.error) return image;
  return {rpc:'finance_submit',body:{ref,paid_date,amount,image:image.photo,mime:image.photo_type,allocations}};
}

export function walletPage({data,members,admin,number,code,saved}) {
  const own=data.dues.filter(d=>d.own);
  const display=admin ? data.dues : own;
  const total=display.reduce((sum,d)=>sum+d.cents,0);
  const verified=display.reduce((sum,d)=>sum+d.credited,0);
  const form=admin ? `<section class="card"><h2>Publish contribution</h2><form method="post" action="/admin/wallet/charge">
    <label>Contribution name <input required maxlength="120" name="label" placeholder="e.g. Cottage fee"></label>
    <label>Pesos per member <input required name="amount" type="number" min="0.01" max="1000000" step="0.01"></label>
    <label>Due date <input name="deadline" type="date"></label>
    <label>Assign to <select name="beneficiary"><option value="">All currently approved members</option>
    ${members.map(member=>`<option value="${member.id}">${esc(member.name)}</option>`).join('')}</select></label>
    <button>Publish contribution</button></form></section>` : '';
  const open=data.dues.filter(d=>(d.own||d.id===code) && d.credited<d.cents);
  const submission=admin ? '' : `<section class="card"><h2>GCash payment</h2>
    ${number ? `<p>Send using GCash to <strong>${esc(number)}</strong>. Confirm the recipient name in GCash before sending.</p>` : '<p>The organizer has not configured the GCash number yet.</p>'}
    <p>Gatherly records your receipt for admin review after you pay.</p>
    <details><summary>Pay for someone else</summary><p>Ask the member for the contribution code and look it up here.</p>
    <form method="get" action="/wallet"><label>Contribution code <input name="code" maxlength="36" value="${esc(code)}"></label><button>Load contribution</button></form></details>
    ${code && !data.dues.some(d=>d.id===code) ? '<p role="status">Contribution code not found.</p>' : ''}
    ${number && open.length ? `<form method="post" action="/wallet/submit" enctype="multipart/form-data">
    <label>Amount sent (PHP) <input required name="amount" type="number" min="0.01" max="1000000" step="0.01"></label>
    <label>GCash reference <input required maxlength="60" name="reference" autocomplete="off"></label>
    <label>Payment date <input required name="paid_on" type="date"></label>
    <fieldset><legend>Apply this payment to</legend>
    ${open.map(d=>`<label>${esc(d.title)}${d.own?'':' (shared contribution)'} · ${peso(d.cents-d.credited)} due
      <input type="number" name="allocation:${d.id}" min="0.01" step="0.01" max="${((d.cents-d.credited)/100).toFixed(2)}"
        placeholder="Amount to apply"></label>`).join('')}</fieldset>
    <label>Receipt (JPG, PNG, or WebP, up to 1 MB) <input required name="photo" type="file" accept="image/jpeg,image/png,image/webp"></label>
    <button>Submit receipt</button></form>` : '<p>No unpaid contribution is available for payment from this view.</p>'}</section>`;
  const obligations=display.map(d=>`<li><strong>${esc(d.title)}</strong>${admin ? `<p>${esc(d.member)}</p>` : ''}
    <p>${peso(d.cents-d.credited)} due of ${peso(d.cents)}${d.pending ? ` · ${peso(d.pending)} pending review` : ''}${d.due ? ` · Due ${esc(d.due)}` : ''}</p>
    ${!admin && d.credited<d.cents ? `<details><summary>Share contribution code</summary><code>${d.id}</code></details>` : ''}</li>`).join('');
  const history=data.payments.map(p=>`<article class="idea"><h3>${peso(p.cents)} · ${esc(p.status)}</h3>
    <p>${esc(p.paid_on)}${p.reference ? ' · '+esc(p.reference):''}${p.payer ? ' · '+esc(p.payer):''}</p>
    <ul>${(p.allocations??[]).map(a=>`<li>${esc(a.title)}${a.member ? ' · '+esc(a.member):''} · ${peso(a.cents)}</li>`).join('')}</ul>
    ${p.note ? `<p>Review note: ${esc(p.note)}</p>` : ''}
    ${p.receipt_available ? `<p><a href="/wallet/receipt?id=${p.id}" target="_blank" rel="noopener">View receipt</a></p>` : ''}
    ${admin && ['Pending','Verified'].includes(p.status) ? `<form method="post" action="/admin/wallet/review">
      <input type="hidden" name="id" value="${p.id}">
      ${p.status==='Pending'?'<p>Compare reference, amount, and date with the received GCash transaction before verifying.</p>':''}
      <label>Review note <textarea required name="note" maxlength="500" rows="2"></textarea></label>
      <div class="links">${p.status==='Pending'?'<button name="outcome" value="Verified">Verify received payment</button><button class="quiet" name="outcome" value="Rejected">Reject</button>':'<button class="quiet" name="outcome" value="Reversed">Reverse credit</button>'}</div>
      </form>` : ''}</article>`).join('');
  return layout(admin?'Collections':'Wallet',`<section class="hero"><h1>${admin?'Collections':'Wallet'}</h1>
    ${saved ? '<p role="status">Saved.</p>' : ''}
    <a class="secondary" href="${admin?'/admin/refunds':'/refunds'}">Refunds</a><dl class="stats wallet-stats"><div><dt>Outstanding</dt><dd>${peso(total-verified)}</dd></div>
    <div><dt>Verified</dt><dd>${peso(verified)}</dd></div><div><dt>Expected</dt><dd>${peso(total)}</dd></div></dl></section>
    <div class="columns">${form||submission}<section class="card"><h2>Contributions</h2><ul class="schedule">${obligations||'<li>No contributions yet.</li>'}</ul></section></div>
    <section class="card"><h2>${admin?'Payment review':'Payment history'}</h2>${history||'<p>No payments submitted yet.</p>'}</section>`,admin?'admin':'app',true);
}

