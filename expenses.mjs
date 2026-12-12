import { layout } from './server.mjs';
import { centavos, financeUuid } from './finance.mjs';
import { venueInput } from './planning.mjs';
const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const peso = cents => new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP'}).format(cents/100);
const field = (form,name) => String(form.get(name) ?? '').trim();
const methods=['Equal','Exact','Percentage'];
const valid = n => Number.isInteger(n)&&n>=0&&n<=100000000;

export function allocateShares(total, method, shares) {
  const rows = [...shares].sort((a,b)=>a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  if (!valid(total) || !total || !rows.length ||
      new Set(rows.map(r=>r.id)).size!==rows.length) return null;
  if (method==='Equal') return new Map(rows.map(({id},index)=>[id,Math.floor(total/rows.length)+(index<total%rows.length?1:0)]));
  if (!rows.every(r=>valid(r.value)&&r.value>0)) return null;
  const sum=rows.reduce((acc,r)=>acc+r.value,0);
  if (method==='Exact') return sum===total ? new Map(rows.map(r=>[r.id,r.value])) : null;
  if (method!=='Percentage'||sum!==10000) return null;
  const amounts=rows.map(r=>({id:r.id,cents:Math.floor(total*r.value/10000),remainder:total*r.value%10000}));
  const left=total-amounts.reduce((acc,r)=>acc+r.cents,0);
  amounts.sort((a,b)=>b.remainder-a.remainder || (a.id<b.id?-1:1));
  return new Map(amounts.map((r,i)=>[r.id,r.cents+(i<left?1:0)]));
}

export async function expenseInput(form,viewer) {
  const label=field(form,'label'),tag=field(form,'tag'),spent=field(form,'spent'),split=field(form,'split');
  const total=centavos(field(form,'total'));
  if (!label||label.length>120||!tag||tag.length>60||!/^\d{4}-\d{2}-\d{2}$/.test(spent)||
      !Number.isFinite(Date.parse(spent))||new Date(spent).toISOString().slice(0,10)!==spent||
      !methods.includes(split)||!valid(total)||!total) return {error:'Check the expense name, category, date, and amount.'};
  const pays=new Map(),shares=[];
  for (const [key,value] of form) {
    const [kind,id]=key.split(':');
    if (!['paid','owed','include'].includes(kind) || !String(value).trim()) continue;
    if (!financeUuid.test(id)) return {error:'Invalid expense member.'};
    if (kind==='paid') {
      if (pays.has(id) || !valid(centavos(String(value).trim()))) return {error:'Check the amounts paid.'};
      pays.set(id,centavos(String(value).trim()));
    } else if (kind==='include' && split==='Equal') shares.push({id});
    else if (kind==='owed' && split!=='Equal') shares.push({id,value:centavos(String(value).trim())});
  }
  if ([...pays.values()].reduce((a,b)=>a+b,0)!==total) return {error:'The amounts paid must add up to the expense total.'};
  if (viewer.role!=='admin' && !pays.get(viewer.id)) return {error:'Include the amount you paid to record this expense.'};
  const owed=allocateShares(total,split,shares);
  if (!owed) return {error:'Select members for equal split, enter exact shares that total the expense, or enter percentages that total 100.'};
  const parts=[...new Set([...pays.keys(),...owed.keys()])].map(member_id=>({member_id,paid:pays.get(member_id)??0,owed:owed.get(member_id)??0}));
  const imageForm=new FormData();
  const photo=form.get('photo');
  if (photo) imageForm.set('photo',photo);
  imageForm.set('venue','Expense receipt');
  const receipt=await venueInput(imageForm);
  if (receipt.error) return receipt;
  return {label,tag,spent,total,split,parts,image:receipt.photo??null,image_type:receipt.photo_type??null};
}

export function expensesPage(data,saved) {
  let paid=0,owed=0;
  for (const expense of data.expenses) for (const part of expense.parts) {
    if (part.self) { paid+=part.paid; owed+=part.owed; }
  }
  const roster=data.members.map(member=>`<tr><th scope="row">${esc(member.name)}${member.self?' (you)':''}</th>
    <td><input type="number" step="0.01" min="0" name="paid:${member.id}" aria-label="Paid by ${esc(member.name)}"></td>
    <td><input type="checkbox" name="include:${member.id}" aria-label="Include ${esc(member.name)} in equal split"></td>
    <td><input type="number" step="0.01" min="0" name="owed:${member.id}" aria-label="Exact amount or percentage for ${esc(member.name)}"></td></tr>`).join('');
  const history=data.expenses.map(e=>`<article class="idea"><h3>${esc(e.title)} · ${peso(e.cents)}</h3>
    <p>${esc(e.date)} · ${esc(e.category)} · ${esc(e.method)} split</p>
    <ul>${e.parts.map(p=>`<li>${esc(p.name)} · Paid ${peso(p.paid)} · Share ${peso(p.owed)}</li>`).join('')}</ul>
    ${e.has_receipt?`<p><a href="/expenses/receipt?id=${e.id}" target="_blank" rel="noopener">View receipt</a></p>`:''}</article>`).join('');
  return layout('Shared expenses',`<section class="hero"><h1>Shared expenses</h1><p>Personal expenses shared with other members.</p><a class="secondary" href="/settlements">Settlements</a>
    ${saved?'<p role="status">Expense recorded.</p>':''}
    <dl class="stats wallet-stats"><div><dt>Net share</dt><dd>${peso(paid-owed)}</dd></div>
    <div><dt>You paid</dt><dd>${peso(paid)}</dd></div><div><dt>Your share</dt><dd>${peso(owed)}</dd></div></dl></section>
    <section class="card"><h2>Record an expense</h2>
      <p>Confirm the payers and shares with the people involved before recording.</p>
      <form method="post" action="/expenses" enctype="multipart/form-data">
      <div class="option-fields"><label>Description <input required name="label" maxlength="120"></label>
      <label>Category <input required name="tag" maxlength="60"></label><label>Date <input required name="spent" type="date"></label>
      <label>Total (PHP) <input required name="total" type="number" min="0.01" max="1000000" step="0.01"></label>
      <label>Split method <select name="split">${methods.map(m=>`<option>${m}</option>`).join('')}</select></label></div>
      <p>Enter the amounts paid. For Equal, check each member included. For Exact or Percentage, enter those values in the last column.</p>
      <div class="table"><table><thead><tr><th scope="col">Member</th><th scope="col">Paid (PHP)</th>
        <th scope="col">Equal split</th><th scope="col">Exact (PHP) or %</th></tr></thead><tbody>${roster}</tbody></table></div>
      <label>Receipt (optional) <input type="file" name="photo" accept="image/jpeg,image/png,image/webp"></label>
      <button>Record expense</button></form></section>
    <section class="card"><h2>Your shared expenses</h2>${history||'<p>No shared expenses yet.</p>'}</section>`,'app',true);
}

