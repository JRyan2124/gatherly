import {layout} from './server.mjs';
import {e,peso} from './event-tools.mjs';
import {financeUuid as uuid} from './finance.mjs';
const f=(form,n)=>String(form.get(n)??'').trim();
const text=(s,n)=>s.length>0&&s.length<=n;
const local=s=>/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'Z'))&&new Date(s+'Z').toISOString().slice(0,16)===s;
const scopes=['All','Going','Undecided','No response','Unpaid','Activity','Committee','Selected'];
const destinations=['Reminders','RSVP','Wallet','Activities','Preparation'];
const priorities=['Low','Normal','High'];
export const links={activities:'Activities',consultation:'Polls and forms',rides:'Rides',food:'Food groups',preparation:'Preparation',
  gallery:'Gallery and recap','event-tools':'Drinks, games and prizes',tournaments:'Tournaments',live:'Live outing'};
const saved=x=>x?'<p role="status">Saved.</p>':'';
const hidden=(k,v)=>`<input type="hidden" name="${k}" value="${e(v)}">`;
const button=(label,name,value)=>`<button${name?` name="${name}" value="${e(value)}"`:''}>${label}</button>`;
const moneyFields=new Set(['Expected contributions','Verified before refunds','Paid refunds','Net collections after refunds','Outstanding before refunds','Pending verification','Personal shared expenses']);
const grid=body=>`<div class="option-fields">${body}</div>`;
const input=(label,n,max,value='',required=true)=>`<label>${label}<input name="${n}" maxlength="${max}" value="${e(value)}" ${required?'required':''}></label>`;
const area=(label,n,max,value='',required=false)=>`<label>${label}<textarea name="${n}" maxlength="${max}" rows="3" ${required?'required':''}>${e(value)}</textarea></label>`;
const select=(label,n,values,{empty=false,selected='',prefix=''}={})=>`<label>${label}<select name="${n}" ${empty?'':'required'}>
  ${empty?'<option value="">None</option>':''}${values.map(x=>`<option value="${e(prefix+(x.id??x))}"${selected===prefix+(x.id??x)?' selected':''}>${e(x.name??x)}</option>`).join('')}</select></label>`;
const picker=(people,chosen=[])=>`<fieldset><legend>Selected members</legend><div class="choices">
  ${people.map(m=>`<label><input type="checkbox" name="member" value="${m.id}" ${chosen.includes(m.id)?'checked':''}> ${e(m.name)}</label>`).join('')||'No approved members.'}</div></fieldset>`;
const ids=form=>[...new Set(form.getAll('member'))].filter(x=>typeof x==='string'&&uuid.test(x));
export function eventAction(form){
  const action=f(form,'action');
  if(action!=='draft')return ['publish','complete','archive','restore'].includes(action)?{action,settings:{}}:null;
  const title=f(form,'title'),description=f(form,'description'),modules=[...new Set(form.getAll('module'))];
  if(!text(title,120)||description.length>1500||!modules.every(x=>typeof x==='string'&&Object.hasOwn(links,x)))return null;
  if(modules.includes('event-tools')&&!modules.includes('activities')||modules.includes('tournaments')&&!modules.includes('event-tools'))return null;
  return {action,settings:{title,description,modules}};
}
export function assignmentsAction(path,form){
  const people=ids(form),label=f(form,'label');
  if(!text(label,120))return null;
  if(path.endsWith('/committee')){
    const lead=f(form,'lead');
    return uuid.test(lead)?{name:'committee_create',body:{label,lead,roster:people}}:null;
  }
  if(path.endsWith('/batch')){
    const team=f(form,'team'),due=f(form,'due'),details=f(form,'details'),urgency=f(form,'urgency');
    if((!team&&!people.length)||(team&&!uuid.test(team))||(due&&!local(due))||details.length>1000||!priorities.includes(urgency))return null;
    return {name:'assign_batch',body:{label,details,urgency,due:due||null,confirmation:form.has('confirmation'),team:team||null,people}};
  }
  return null;
}
export function targetAction(form){
  const scope=f(form,'scope'),target=f(form,scope==='Activity'?'activity':'committee'),people=ids(form);
  const heading=f(form,'heading'),body=f(form,'body'),destination=f(form,'destination'),when=f(form,'when');
  if(!scopes.includes(scope)||!destinations.includes(destination)||!text(heading,120)||!text(body,1500)||
    (['Activity','Committee'].includes(scope)&&!uuid.test(target))||(scope==='Selected'&&!people.length)||(when&&!local(when)))return null;
  return {scope,target:['Activity','Committee'].includes(scope)?target:null,people,heading,body,destination,when};
}
export function moduleFor(path){
  const name=path.replace(/^\/admin(?=\/)/,'').split('/')[1];
  if(['venue-option-photo','venue-vote','venue-options','forms'].includes(name))return 'consultation';
  if(name==='recap')return 'gallery';
  if(name==='activity-plans')return 'activities';
  if(name==='assignments')return 'preparation';
  return Object.hasOwn(links,name)?name:null;
}
export function settingsPage(data,changed){
  const edit=data.draft??data;
  const form=`<form method="post" action="/admin/event-settings">${input('Outing title','title',120,edit.title)}
    ${area('Description','description',1500,edit.description)}<fieldset><legend>Participant modules</legend><div class="choices">
    ${Object.entries(links).map(([k,v])=>`<label><input name="module" type="checkbox" value="${k}" ${edit.modules.includes(k)?'checked':''}> ${v}</label>`).join('')}</div></fieldset>
    <small>Drinks and games require Activities. Tournaments require Drinks and games. Wallet, RSVP and reminders remain available.</small>
    ${button('Save draft','action','draft')}</form>`;
  const actions=data.state==='Archived'?`<p>Restore the outing to publish changes.</p>${button('Restore outing','action','restore')}`:
    data.state==='Completed'?button('Create archive snapshot','action','archive'):button('Mark outing completed','action','complete');
  return layout('Event settings',`<section class="hero"><h1>Event settings</h1><p>${e(data.title)} · ${e(data.state)}</p>${saved(changed)}
    <div class="links"><a href="/admin/archive">Event archive</a><a href="/admin/assignments">Central assignments</a>
    <a href="/admin/targeted">Targeted notifications</a><a href="/admin/forms">Poll and form builder</a></div></section>
    <div class="columns"><section class="card"><h2>Event configuration</h2>${form}</section>
    <section class="card"><h2>Published modules</h2><ul>${data.modules.map(x=>`<li>${e(links[x])}</li>`).join('')}</ul>
    ${data.draft?`<h3>Draft preview</h3><p>${e(data.draft.title)}</p><p>${e(data.draft.description)}</p>
      <ul>${data.draft.modules.map(x=>`<li>${e(links[x])}</li>`).join('')}</ul>
      ${data.state==='Archived'?'':`<form method="post" action="/admin/event-settings">${button('Publish draft','action','publish')}</form>`}`:''}
    <h3>Event lifecycle</h3><form method="post" action="/admin/event-settings">${actions}</form></section></div>`,'admin',true);
}

export function archivePage(rows,admin){
  const list=rows.map(x=>`<article class="idea"><h3>${e(x.title)}</h3>
    <p>${e(x.date||'Date not set')} · ${e(x.venue||'Venue not set')} · Archived ${e(x.captured.slice(0,10))}</p>
    ${Object.entries(x.report).map(([heading,values])=>`<h4>${e(heading)}</h4><dl class="report-list">${Object.entries(values).map(([metric,value])=>
      `<div><dt>${e(metric)}</dt><dd>${moneyFields.has(metric)?peso(value):e(value)}</dd></div>`).join('')}</dl>`).join('')}
    ${x.cash?`<p>Remaining cash at archive: <strong>${peso(x.cash.remaining)}</strong></p>`:''}</article>`).join('');
  return layout('Archive',`<section class="hero"><h1>Event archive</h1><p>Snapshots captured when the outing was archived.</p>
    ${admin?'<a href="/admin/event-settings">Event settings</a>':''}</section><section class="card"><h2>History</h2>
    ${list||'<p>No archived snapshots yet.</p>'}</section>`,admin?'admin':'app',true);
}
export function assignmentsPage(data,changed){
  return layout('Central assignments',`<section class="hero"><h1>Central assignments</h1>
    <p>Create committees and assign a task to several people at once. Each member tracks progress in Preparation.</p>${saved(changed)}</section>
    <div class="columns"><section class="card"><h2>Committees</h2><form method="post" action="/admin/assignments/committee">
    ${input('Committee name','label',120)}${select('Coordinator','lead',data.members)}${picker(data.members)}${button('Create committee')}</form>
    <ul class="schedule">${data.committees.map(c=>`<li><strong>${e(c.name)}</strong><p>${e(c.coordinator)} · ${c.count} members</p></li>`).join('')}</ul></section>
    <section class="card"><h2>Assign a task</h2><form method="post" action="/admin/assignments/batch">${input('Task title','label',120)}
    ${area('Instructions','details',1000)}${grid(select('Priority','urgency',priorities,{selected:'Normal'})+
    '<label>Deadline (Philippine time) <input name="due" type="datetime-local"></label>'+select('Committee','team',data.committees,{empty:true}))}
    ${picker(data.members)}<label class="vote-choice"><input name="confirmation" type="checkbox"> Admin confirms completion</label>
    ${button('Assign task')}</form></section></div><section class="card"><h2>Assignment history</h2>
    ${data.batches.map(b=>`<article class="idea"><h3>${e(b.title)}</h3>${b.committee?`<p>${e(b.committee)}</p>`:''}
    <ul>${(b.tasks??[]).map(t=>`<li>${e(t.name||'Unassigned')} · ${e(t.status)}</li>`).join('')}</ul></article>`).join('')||'<p>No batches yet.</p>'}</section>`,'admin',true);
}

export function targetedPage(data,preview,changed){
  const current=preview?.draft??{};
  return layout('Targeted notifications',`<section class="hero"><h1>Targeted notifications</h1>
    <p>Preview the audience, then send now or schedule. Recipient identities stay private in the inbox.</p>${saved(changed)}</section>
    <section class="card"><h2>Compose</h2><form method="post" action="/admin/targeted/preview">
      ${input('Title','heading',120,current.heading)}${area('Message','body',1500,current.body,true)}
      ${grid(select('Audience','scope',scopes,{selected:current.scope})+select('Activity when audience is Activity','activity',data.activities,{empty:true,selected:current.target})+
      select('Committee when audience is Committee','committee',data.choices.committees,{empty:true,selected:current.target})+
      select('Inbox link','destination',destinations,{selected:current.destination})+
      `<label>Send time (Philippine time; blank sends now) <input name="when" type="datetime-local" value="${e(current.when)}"></label>`)}
      ${picker(data.choices.members,current.people)}${button('Preview recipients')}</form>
      ${preview?`<article class="idea"><h3>Preview · ${preview.count} recipients</h3><p>${e(current.heading)}</p><p class="option-details">${e(current.body)}</p>
      ${preview.count?`<form method="post" action="/admin/targeted/send">
        ${Object.entries(current).filter(([k])=>!['people','target'].includes(k)).map(([k,v])=>hidden(k,v)).join('')}
        ${hidden(current.scope==='Activity'?'activity':'committee',current.target||'')}${current.people.map(id=>hidden('member',id)).join('')}${hidden('count',preview.count)}
        ${button(current.when?'Schedule notification':'Send notification')}</form>`:'<p>No eligible recipients.</p>'}</article>`:''}</section>
    <section class="card"><h2>Delivery history</h2>${data.history.map(n=>`<article class="idea"><h3>${e(n.title)}</h3>
      <p>${e(n.scope)} · ${n.count} recipients · ${n.ack} acknowledged · ${n.sent} push sent · ${n.failed} failed or cancelled</p>
      <p>${n.cancelled?'Cancelled':n.scheduled?'Scheduled':'Released'} · ${e(new Date(n.due).toLocaleString('en-PH',{timeZone:'Asia/Manila'}))}</p>
      ${n.scheduled&&!n.cancelled?`<form method="post" action="/admin/targeted/cancel">${hidden('target',n.id)}${button('Cancel pending notification')}</form>`:''}</article>`).join('')||'<p>No targeted notifications yet.</p>'}</section>`,'admin',true);
}
const dest={RSVP:'/app',Wallet:'/wallet',Activities:'/activities',Preparation:'/preparation',Reminders:'/reminders'};
export function privateInbox(rows){
  if(!rows.length)return '';
  return `<section class="card"><h2>Updates for you</h2>${rows.map(x=>`<article class="idea"><h3>${e(x.title)}</h3>
  <p class="option-details">${e(x.body)}</p><div class="links"><a href="${dest[x.destination]}">Open ${e(x.destination)}</a>
  ${x.read?'<span>Acknowledged</span>':`<form method="post" action="/reminders/target-ack">${hidden('target',x.id)}${button('Acknowledge')}</form>`}</div></article>`).join('')}</section>`;
}
