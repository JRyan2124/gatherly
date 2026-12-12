import { layout } from './server.mjs';
import { financeUuid as uuid } from './finance.mjs';
const e=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const read=(f,k)=>String(f.get(k)??'').trim();
const bounded=(x,max)=>x.length>0&&x.length<=max;
const qty=x=>/^\d{1,5}$/.test(x)&&+x>=1&&+x<=10000;
const local=x=>/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'Z'))&&new Date(x+'Z').toISOString().slice(0,16)===x;
const priorities=['Low','Normal','High'];
const bad={error:'Check the required details and try again.'};

export function prepAction(path,f){
  const label=read(f,'label'),target=read(f,'target'),next_step=read(f,'step');
  if(path==='/admin/preparation/equipment'){
    const needed=read(f,'needed'),instructions=read(f,'instructions');
    return bounded(label,120)&&qty(needed)&&instructions.length<=1000
      ? {name:'equipment_add',body:{label,needed:+needed,instructions}}:bad;
  }
  if(path==='/preparation/offer'){
    const amount=read(f,'amount'),condition=read(f,'condition'),available=read(f,'available');
    return uuid.test(target)&&qty(amount)&&bounded(condition,300)&&bounded(available,300)
      ? {name:'equipment_offer',body:{target,amount:+amount,condition,available}}:bad;
  }
  if(path==='/preparation/equipment-step'||path==='/admin/preparation/equipment-step'){
    return uuid.test(target)&&['Assigned','Delivered','Returned','Cancelled'].includes(next_step)
      ? {name:'equipment_step',body:{target,next_step}}:bad;
  }
  if(path==='/admin/preparation/task'){
    const instructions=read(f,'instructions'),urgency=read(f,'urgency'),deadline=read(f,'deadline'),person=read(f,'person');
    return bounded(label,120)&&instructions.length<=1000&&priorities.includes(urgency)&&
      (!deadline||local(deadline))&&(!person||uuid.test(person))
      ? {name:'task_add',body:{label,instructions,urgency,deadline:deadline||null,person:person||null,confirm_required:f.has('confirm')}}:bad;
  }
  if(path==='/preparation/task-step'||path==='/admin/preparation/task-step'){
    const message=read(f,'message'),person=read(f,'person');
    return uuid.test(target)&&['Assign','Accepted','In Progress','Completed','Reassignment Requested'].includes(next_step)&&
      (next_step!=='Assign'||uuid.test(person))&&message.length<=500&&(next_step!=='Reassignment Requested'||message.length>0)
      ? {name:'task_step',body:{target,next_step,message,person:person||null}}:bad;
  }
  if(path==='/preparation/packing'){
    const kind=read(f,'kind'),note=read(f,'note'),mark=read(f,'complete');
    if (kind==='Create' ? !bounded(label,120)||note.length>500 :
      !['Personal','Remove','Activity'].includes(kind)||!uuid.test(target)||(kind!=='Remove'&&!['yes','no'].includes(mark))) return bad;
    return {name:'prep_mark',body:{kind,target:target||null,label,note,complete:mark==='yes'}};
  }
  return null;
}
const hidden=(name,value)=>`<input type="hidden" name="${name}" value="${e(value)}">`;
const people=(members,optional=false)=>`<label>Assignee <select name="person" ${optional?'':'required'}>
  <option value="">${optional?'Leave unassigned':'Select a member'}</option>${members.map(m=>`<option value="${m.id}">${e(m.name)}</option>`).join('')}</select></label>`;
const taskStep={'Assigned':'Accepted','Accepted':'In Progress','In Progress':'Completed'};
const statusButton=(s,label=s)=>`<button name="step" value="${s}">${label}</button>`;
function taskCards(tasks,admin,members){
  return tasks.map(t=>{
    const next=t.own?taskStep[t.status]:null;
    const assign=admin&&['Unassigned','Assigned','Reassignment Requested'].includes(t.status);
    const confirm=admin&&t.status==='Awaiting Confirmation';
    const path=admin?'/admin/preparation/task-step':'/preparation/task-step';
    return `<article class="idea"><h3>${e(t.label)}</h3>
    <p>${e(t.priority)} priority · ${e(t.status)}${t.member?' · '+e(t.member):''}${t.deadline?' · Due '+e(t.deadline.replace('T',' ').slice(0,16))+' PHT':''}</p>
    ${t.instructions?`<p class="option-details">${e(t.instructions)}</p>`:''}
    ${t.note?`<p>Reassignment note: ${e(t.note)}</p>`:''}
    ${assign?`<form method="post" action="${path}">${hidden('target',t.id)}${people(members)}${statusButton('Assign','Assign member')}</form>`:''}
    ${next||confirm?`<form method="post" action="${path}">${hidden('target',t.id)}
      ${statusButton(confirm?'Completed':next,confirm?'Confirm completion':next==='Completed'?'Submit completion':next==='Accepted'?'Accept task':'Start task')}</form>`:''}
    ${next?`<details><summary>Request reassignment</summary><form method="post" action="${path}">${hidden('target',t.id)}
      <label>Reason <textarea required name="message" maxlength="500" rows="2"></textarea></label>
      ${statusButton('Reassignment Requested','Send request')}</form></details>`:''}</article>`;
  }).join('');
}
function equipmentCards(inventory,admin){
  return inventory.map(i=>`<article class="idea"><h3>${e(i.label)}</h3>
    <p>${i.allocated} of ${i.needed} assigned or fulfilled · ${i.needed-i.allocated} still needed</p>${i.instructions?`<p>${e(i.instructions)}</p>`:''}
    ${i.offers.map(o=>{
      const actions=o.status==='Offered'?(admin?[['Assigned','Assign offer'],['Cancelled','Cancel offer']]:[['Cancelled','Withdraw offer']]):
        o.status==='Assigned'?[['Delivered','Mark delivered'],['Cancelled','Cancel assignment']]:
        o.status==='Delivered'?[['Returned','Mark returned']]:[];
      return `<div class="idea"><p>${e(o.name)} · ${o.offered} offered · ${e(o.status)}</p>
      <p>${e(o.condition)} · ${e(o.available)}</p>${actions.length?`<form method="post" action="${admin?'/admin':''}/preparation/equipment-step">
        ${hidden('target',o.id)}<div class="links">${actions.map(([state,label])=>statusButton(state,label)).join('')}</div></form>`:''}</div>`;
    }).join('')}
    ${!admin&&i.allocated<i.needed&&!i.offers.some(o=>['Offered','Assigned','Delivered'].includes(o.status))?`<details><summary>Volunteer an item</summary>
    <form method="post" action="/preparation/offer">${hidden('target',i.id)}
    <label>Quantity <input type="number" name="amount" required min="1" max="10000"></label>
    <label>Condition <input name="condition" required maxlength="300"></label>
    <label>Availability <input name="available" required maxlength="300"></label><button>Submit offer</button></form></details>`:''}</article>`).join('');
}
function packingItems(items,kind){
  return items.map(item=>`<li><strong>${e(item.label)}</strong><p>${e(item.note)}</p>
    <form method="post" action="/preparation/packing">${hidden('target',item.id)}${hidden('kind',kind)}
      <button class="quiet" name="complete" value="${item.done?'no':'yes'}">${item.done?'Mark not packed':'Mark packed'}</button></form>
    ${kind==='Personal'?`<form method="post" action="/preparation/packing">${hidden('target',item.id)}<button class="quiet" name="kind" value="Remove">Remove item</button></form>`:''}</li>`).join('');
}
export function prepPage(data,admin,saved){
  const assigned=data.tasks.filter(t=>t.own);
  const gear=data.inventory.flatMap(i=>i.offers.filter(o=>o.own&&['Assigned','Delivered','Returned'].includes(o.status)).map(o=>({...o,label:i.label})));
  const check=[...data.packing,...data.activity_items];
  const count=check.length+assigned.length+gear.length+data.food_items.length;
  const done=check.filter(i=>i.done).length+assigned.filter(t=>t.status==='Completed').length+
    gear.filter(g=>['Delivered','Returned'].includes(g.status)).length+data.food_items.filter(f=>f.status==='Delivered').length;
  const packing=admin?'':`<section class="card"><h2>My checklist</h2><p>${count?`${done} of ${count} complete · ${Math.round(done/count*100)}%`:'Nothing assigned or packed yet.'}</p>
    <ul class="schedule">${packingItems(data.activity_items,'Activity')}${packingItems(data.packing,'Personal')}
    ${gear.map(g=>`<li>${e(g.label)} × ${g.offered} · ${e(g.status)}</li>`).join('')}
    ${data.food_items.map(f=>`<li>${e(f.label)} · ${e(f.note)} · ${e(f.status)}</li>`).join('')}
    ${assigned.map(t=>`<li>${e(t.label)} · ${e(t.status)}</li>`).join('')}</ul>
    ${data.ride_items.length?`<h3>Confirmed pickups</h3><ul class="schedule">${data.ride_items.map(r=>`<li>${e(r.label)} · ${e(r.note)} · ${e(r.departure.replace('T',' ').slice(0,16))} PHT</li>`).join('')}</ul>`:''}
    <details><summary>Add a private packing item</summary><form method="post" action="/preparation/packing">
    <label>Item <input required name="label" maxlength="120" placeholder="e.g. Towel or charger"></label>
    <label>Private note <textarea name="note" maxlength="500" rows="2"></textarea></label>
    <button name="kind" value="Create">Add item</button></form></details></section>`;
  const taskForm=admin?`<details><summary>Create a task</summary><form method="post" action="/admin/preparation/task">
    <label>Task name <input required name="label" maxlength="120"></label>
    <label>Instructions <textarea name="instructions" maxlength="1000" rows="3"></textarea></label>
    <div class="option-fields"><label>Priority <select name="urgency"><option>Normal</option><option>High</option><option>Low</option></select></label>
    <label>Deadline (Philippine time) <input type="datetime-local" name="deadline"></label>${people(data.members,true)}</div>
    <label class="vote-choice"><input type="checkbox" name="confirm"> Require admin confirmation of completion</label><button>Create task</button></form></details>`:'';
  const gearForm=admin?`<details><summary>Add equipment requirement</summary><form method="post" action="/admin/preparation/equipment">
    <label>Item to bring <input required name="label" maxlength="120"></label>
    <label>Quantity needed <input required type="number" min="1" max="10000" name="needed"></label>
    <label>Instructions <textarea name="instructions" maxlength="1000" rows="2"></textarea></label>
    <button>Add requirement</button></form></details>`:'';
  return layout('Preparation',`<section class="hero"><h1>Preparation</h1>
    <p>${admin?'Manage equipment requirements and task assignments.':'Check what to bring and what you have been assigned.'}</p>
    ${saved?'<p role="status">Saved.</p>':''}</section>${packing}
    <section class="card"><h2>${admin?'Tasks':'My assigned tasks'}</h2>${taskForm}
      ${taskCards(data.tasks,admin,data.members)||'<p>No tasks yet.</p>'}</section>
    <section class="card"><h2>Equipment and inventory</h2>${gearForm}
      ${equipmentCards(data.inventory,admin)||'<p>No equipment requirements yet.</p>'}</section>`,admin?'admin':'app',true);
}
