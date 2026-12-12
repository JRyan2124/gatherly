import { layout } from './server.mjs';
import { centavos, financeUuid as uuid } from './finance.mjs';
const e=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const read=(f,k)=>String(f.get(k)??'').trim();
const text=(value,max)=>value.length>0&&value.length<=max;
const integer=(value,max)=>/^\d{1,3}$/.test(value)&&+value>0&&+value<=max;
const phases=['Planning','Reserved','Completed'];
const money=new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP'});
const error={error:'Check the details and select a valid activity.'};

export function plansInput(path,f){
  const target=read(f,'target');
  if(!uuid.test(target)) return error;
  if(path==='/admin/activity-plans/space'){
    const label=read(f,'label'),type=read(f,'type'),cap=read(f,'cap'),details=read(f,'details');
    return text(label,120)&&['Room','Tent'].includes(type)&&integer(cap,100)&&details.length<=600
      ? {name:'space_add',body:{target,label,type,cap:+cap,details}}:error;
  }
  if(path==='/activity-plans/book'){
    const action=read(f,'action');
    return ['book','cancel'].includes(action)?{name:'space_book',body:{target,taking:action==='book'}}:error;
  }
  if(path==='/admin/activity-plans/karaoke'){
    const vendor=read(f,'vendor'),phone=read(f,'phone'),fee=centavos(read(f,'fee'));
    const duration=read(f,'duration'),phase=read(f,'phase'),logistics=read(f,'logistics');
    return text(vendor,120)&&phone.length<=100&&Number.isInteger(fee)&&fee>=0&&fee<=100000000&&integer(duration,48)&&
      phases.includes(phase)&&logistics.length<=500?{name:'karaoke_save',body:{target,vendor,phone,fee,duration:+duration,phase,logistics}}:error;
  }
  if(path==='/activity-plans/song'){
    const song=read(f,'song'),performer=read(f,'performer');
    return text(song,120)&&performer.length<=120?{name:'song_add',body:{target,song,performer}}:error;
  }
  if(path==='/activity-plans/song-status'||path==='/admin/activity-plans/song-status'){
    const outcome=read(f,'outcome');
    return ['Removed','Sung'].includes(outcome)?{name:'song_finish',body:{target,outcome}}:error;
  }
  return null;
}
const hidden=(key,value)=>`<input type="hidden" name="${key}" value="${e(value)}">`;
const activities=(rows,selected)=>`<label>Linked activity <select name="target" required><option value="">Choose an activity</option>
  ${rows.map(a=>`<option value="${a.id}"${a.id===selected?' selected':''}>${e(a.title)}</option>`).join('')}</select></label>`;
function rentalForm(rows,entry={}){
  return `<form method="post" action="/admin/activity-plans/karaoke">
    <div class="option-fields">${activities(rows,entry.activity)}
    <label>Supplier <input name="vendor" required maxlength="120" value="${e(entry.supplier)}"></label>
    <label>Supplier contact <input name="phone" maxlength="100" value="${e(entry.contact)}"></label>
    <label>Rental cost (PHP) <input type="number" name="fee" required min="0" max="1000000" step="0.01" value="${entry.rental===undefined?'':(entry.rental/100).toFixed(2)}"></label>
    <label>Rental hours <input required type="number" name="duration" min="1" max="48" value="${e(entry.hours)}"></label>
    <label>Reservation status <select name="phase">${phases.map(p=>`<option${p===entry.reservation?' selected':''}>${p}</option>`).join('')}</select></label></div>
    <label>Delivery and pickup notes <textarea name="logistics" maxlength="500" rows="2">${e(entry.delivery)}</textarea></label>
    <button>Save rental</button></form>`;
}
export function plansPage(data,admin,saved){
  const spaces=data.spaces.map(s=>`<article class="idea"><h3>${e(s.name)} · ${e(s.type)}</h3>
    <p>${e(s.activity)} · ${s.count}/${s.capacity} places booked</p>${s.notes?`<p>${e(s.notes)}</p>`:''}
    ${admin&&s.occupants.length?`<p>Occupants: ${e(s.occupants.join(', '))}</p>`:''}
    ${!admin&&(s.booked||s.eligible)?`<form method="post" action="/activity-plans/book">${hidden('target',s.id)}
      <button name="action" value="${s.booked?'cancel':'book'}"${!s.booked&&s.count>=s.capacity?' disabled':''}>${s.booked?'Cancel my booking':s.count>=s.capacity?'Fully booked':'Book a place'}</button></form>`:''}</article>`).join('');
  const videos=data.karaoke.map(k=>`<article class="idea"><h3>${e(k.title)}</h3>
    <p>${e(k.supplier)} · ${money.format(k.rental/100)} total rental · ${k.hours} hours · ${e(k.reservation)}</p>
    ${k.contact?`<p>Supplier contact: ${e(k.contact)}</p>`:''}${k.delivery?`<p>${e(k.delivery)}</p>`:''}
    ${admin&&data.activities.some(a=>a.id===k.activity)?`<details><summary>Edit rental details</summary>${rentalForm(data.activities,k)}</details>`:''}
    ${admin||k.joined?`<h4>Song queue</h4><ol class="schedule">${k.songs.map(s=>`<li><strong>${e(s.title)}</strong>
      <p>${e(s.artist)} · ${e(s.name)} · ${e(s.status)}</p>
      ${s.status==='Queued'&&(admin||s.own)?`<form method="post" action="${admin?'/admin':''}/activity-plans/song-status">
      ${hidden('target',s.id)}<div class="links">${admin?'<button name="outcome" value="Sung">Mark sung</button>':''}
      <button class="quiet" name="outcome" value="Removed">Remove song</button></div></form>`:''}</li>`).join('')}</ol>`:''}
    ${!admin&&k.joined?`<form method="post" action="/activity-plans/song">${hidden('target',k.activity)}
      <label>Song title <input required name="song" maxlength="120"></label><label>Artist <input name="performer" maxlength="120"></label><button>Add to queue</button></form>`:''}</article>`).join('');
  const canConfigure=admin&&data.activities.length;
  return layout('Overnight and videoke',`<section class="hero"><h1>Overnight and videoke</h1>
    <p>${admin?'Link rooms, tents, and rentals to published optional activities.':'Join the related activity before booking a space or adding songs.'}</p>
    ${saved?'<p role="status">Saved.</p>':''}</section>
    ${admin&&!canConfigure?'<p><a href="/admin/activities">Publish an activity first</a> to configure accommodations or videoke.</p>':''}
    <section class="card"><h2>Rooms and tents</h2>
    ${canConfigure?`<details><summary>Add a room or tent</summary><form method="post" action="/admin/activity-plans/space">
      <div class="option-fields">${activities(data.activities)}
      <label>Name <input required name="label" maxlength="120"></label>
      <label>Type <select name="type"><option>Room</option><option>Tent</option></select></label>
      <label>Safe capacity <input required type="number" min="1" max="100" name="cap"></label></div>
      <label>Notes <textarea name="details" maxlength="600" rows="2"></textarea></label><button>Add space</button></form></details>`:''}
    ${spaces||'<p>No spaces configured yet.</p>'}</section>
    <section class="card"><h2>Videoke rentals</h2>
    ${canConfigure?`<details><summary>Configure a rental</summary>${rentalForm(data.activities)}</details>`:''}
    ${videos||'<p>No rental configured yet.</p>'}</section>`,admin?'admin':'app',true);
}
