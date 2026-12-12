import { layout } from './server.mjs';
import { financeUuid as uuid } from './finance.mjs';
const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const v=(form,key)=>String(form.get(key)??'').trim();
const legs=['Outbound','Return'],vehicles=['Motorcycle','Car','Van'],costs=['Free','Shared fuel','To discuss'];
const meals=['Breakfast','AM snack','Lunch','PM snack','Dinner','Midnight snack','Next-day breakfast'];
const jobs=['Purchase','Cook','Prepare','Deliver'],steps=['Assigned','Accepted','Preparing','Ready','Delivered'];
const options=items=>items.map(x=>`<option>${e(x)}</option>`).join('');
const select=(label,name,items)=>`<label>${label}<select name="${name}">${options(items)}</select></label>`;
const hidden=(key,value)=>`<input type="hidden" name="${key}" value="${e(value)}">`;
const valid=(s,max)=>s.length>0&&s.length<=max;
const whole=(s,max)=>/^\d{1,3}$/.test(s)&&+s>=1&&+s<=max;
const local=s=>/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'Z'))&&new Date(s+'Z').toISOString().slice(0,16)===s;
const saved=s=>s?'<p role="status">Saved.</p>':'';

export function operationsInput(path,f) {
  const target=v(f,'target'),person=v(f,'person');
  const error={error:'Check the required fields and try again.'};
  if(path==='/rides/offer'){
    const direction=v(f,'direction'),mode=v(f,'mode'),seats=v(f,'seats'),point=v(f,'point');
    const at_time=v(f,'at_time'),fuel=v(f,'fuel'),helmet_ok=f.has('helmet');
    if(!legs.includes(direction)||!vehicles.includes(mode)||!costs.includes(fuel)||!whole(seats,15)||!valid(point,180)||
      !local(at_time)||(mode==='Motorcycle'&&(+seats!==1||!helmet_ok))) return {error:'Check the ride details. Motorcycle offers require one seat and a passenger helmet.'};
    return {name:'ride_offer',body:{direction,mode,seats_available:+seats,point,at_time,fuel,helmet_ok}};
  }
  if(path==='/rides/action'){
    const action=v(f,'action');
    if(!uuid.test(target)||!['Request','Cancel','Close','Accept','Decline'].includes(action)||
       (['Accept','Decline'].includes(action)&&!uuid.test(person))) return error;
    return {name:'ride_action',body:{target,person:person||null,action}};
  }
  if(path==='/food/create'){
    const label=v(f,'label'),slot=v(f,'slot'),cap=v(f,'cap'),dishes=v(f,'dishes');
    if(!valid(label,120)||!meals.includes(slot)||!whole(cap,200)||!valid(dishes,1000)) return error;
    return {name:'food_create',body:{label,slot,cap:+cap,dishes}};
  }
  if(path==='/food/join'){
    const join=v(f,'join');
    if(!uuid.test(target)||!['yes','no'].includes(join)) return error;
    return {name:'food_join',body:{target,joining:join==='yes'}};
  }
  if(path==='/food/assign'){
    const label=v(f,'label'),work=v(f,'work'),units=v(f,'units');
    if(!uuid.test(target)||!uuid.test(person)||!valid(label,180)||!jobs.includes(work)||!valid(units,80)) return error;
    return {name:'food_assign',body:{target,person,label,work,units}};
  }
  if(path==='/food/progress'){
    const next_step=v(f,'next_step');
    if(!uuid.test(target)||!steps.slice(1).includes(next_step)) return error;
    return {name:'food_progress',body:{target,next_step}};
  }
  return null;
}

function rideAction(id,buttons,person=''){
  return `<form method="post" action="/rides/action">${hidden('target',id)}${person?hidden('person',person):''}
    <div class="links">${buttons.map(([action,label])=>`<button name="action" value="${action}">${label}</button>`).join('')}</div></form>`;
}
export function ridesPage(rides,updated){
  const cards=rides.map(r=>{
    const open=r.open&&Date.parse(r.departure+'+08:00')>Date.now();
    const requests=r.mine?`<h3>Requests</h3>${r.requests.map(q=>`<div class="idea"><p>${e(q.name)} · ${e(q.status)}${q.phone?' · '+e(q.phone):''}</p>
      ${open&&['Pending','Waitlisted'].includes(q.status)?rideAction(r.id,[['Accept','Accept'],['Decline','Decline']],q.id):''}</div>`).join('')||'<p>No requests yet.</p>'}`:'';
    const actions=!open?'':r.mine?rideAction(r.id,[['Close','Cancel ride offer']]):
     ['Accepted','Pending','Waitlisted'].includes(r.my_status)?rideAction(r.id,[['Cancel','Cancel request']]):
      rideAction(r.id,[['Request',r.remaining?'Request seat':'Join waitlist']]);
    return `<section class="card"><h2>${e(r.leg)} · ${e(r.vehicle)}</h2>
      <p>${e(r.driver)} · ${e(r.cost)} · ${open?r.remaining+' seats available':'Closed'}</p>
      <p><strong>Pickup</strong> ${e(r.pickup)}<br><strong>Departure</strong> ${e(r.departure.replace('T',' ').slice(0,16))} PHT</p>
      ${r.my_status?`<p>Your request: <strong>${e(r.my_status)}</strong></p>`:''}
      ${r.phone?`<p>Driver contact: ${e(r.phone)}</p>`:''}${actions}${requests}</section>`;
  }).join('');
  return layout('Ridesharing',`<section class="hero"><h1>Ridesharing</h1><p>Arrange a seat for the outbound or return trip.</p>${saved(updated)}</section>
    <section class="card"><details><summary>Offer a ride</summary><p>Offer only seats that you can safely provide.</p>
    <form method="post" action="/rides/offer"><div class="option-fields">${select('Trip leg','direction',legs)}
    ${select('Vehicle','mode',vehicles)}${select('Fuel contribution','fuel',costs)}
    <label>Available seats <input required type="number" min="1" max="15" name="seats"></label>
    <label>Pickup point <input required name="point" maxlength="180"></label>
    <label>Departure (Philippine time) <input required name="at_time" type="datetime-local"></label></div>
    <label class="vote-choice"><input type="checkbox" name="helmet"> I can provide a passenger helmet for a motorcycle ride.</label>
    <button>Publish offer</button></form></details></section><div class="activity-grid">${cards||'<section class="card"><p>No ride offers yet.</p></section>'}</div>`,'app',true);
}

export function foodPage(groups,updated){
  const groupCards=groups.map(g=>`<section class="card"><h2>${e(g.name)}</h2>
    <p>${e(g.meal)} · ${e(g.leader)} · ${g.count}/${g.capacity} members</p><p class="option-details">${e(g.menu)}</p>
    ${!g.leader_self?`<form method="post" action="/food/join">${hidden('target',g.id)}
      <button name="join" value="${g.joined?'no':'yes'}"${!g.joined&&g.count>=g.capacity?' disabled':''}>${g.joined?'Leave group':g.count>=g.capacity?'Group full':'Join food group'}</button></form>`:''}
    ${g.joined||g.can_assign?`<h3>Prep and grocery list</h3>${g.tasks.map(t=>{
      const next=steps[steps.indexOf(t.status)+1];
      return `<div class="idea"><strong>${e(t.job)} · ${e(t.label)}</strong><p>${e(t.quantity)} · ${e(t.assignee)} · ${e(t.status)}</p>
        ${t.mine&&next?`<form method="post" action="/food/progress">${hidden('target',t.id)}
        <button name="next_step" value="${next}">${next==='Accepted'?'Accept assignment':'Mark '+next.toLowerCase()}</button></form>`:''}</div>`;
    }).join('')||'<p>No assignments yet.</p>'}`:''}
    ${g.can_assign&&g.members.length?`<details><summary>Assign food or groceries</summary>
    <form method="post" action="/food/assign">${hidden('target',g.id)}<div class="option-fields">
    <label>Item or dish <input required name="label" maxlength="180"></label>
    <label>Quantity or servings <input required name="units" maxlength="80"></label>${select('Responsibility','work',jobs)}
    <label>Assign to <select name="person">${g.members.map(m=>`<option value="${m.id}">${e(m.name)}</option>`).join('')}</select></label></div>
    <button>Assign</button></form></details>`:''}</section>`).join('');
  return layout('Food groups',`<section class="hero"><h1>Food groups</h1><p>Join a meal group and see who will bring, cook, or deliver each item.</p>${saved(updated)}</section>
    <section class="card"><details><summary>Create a food group</summary><form method="post" action="/food/create">
    <div class="option-fields"><label>Group name <input required name="label" maxlength="120"></label>
    ${select('Meal','slot',meals)}<label>Group capacity <input required type="number" min="1" max="200" name="cap"></label></div>
    <label>Menu or food to bring <textarea required name="dishes" maxlength="1000" rows="3"></textarea></label>
    <button>Create group</button></form></details></section><div class="activity-grid">${groupCards||'<section class="card"><p>No food groups yet.</p></section>'}</div>`,'app',true);
}
