import {createHash} from 'node:crypto';
import sharp from 'sharp';
import {layout} from './server.mjs';
import {e,peso} from './event-tools.mjs';
const albumNames=['Travel','Food','Activities','Group photos','Other'];
const f=(form,k)=>String(form.get(k)??'').trim();
const manilaDate=new Intl.DateTimeFormat('en-PH',{dateStyle:'medium',timeZone:'Asia/Manila'});
export async function optimizeGalleryPhoto(file){
  if(!file||typeof file==='string'||!file.size||file.size>5*1024*1024) return null;
  try{
    const image=sharp(Buffer.from(await file.arrayBuffer()),{limitInputPixels:30000000,failOn:'error'});
    const meta=await image.metadata();
    if(!['jpeg','png','webp'].includes(meta.format)||(meta.pages??1)!==1) return null;
    const bytes=await image.rotate().resize({width:1600,height:1600,fit:'inside',withoutEnlargement:true}).webp({quality:80}).toBuffer();
    if(bytes.length>2097152) return null;
    return {bytes,checksum:createHash('sha256').update(bytes).digest('hex')};
  }catch{return null;}
}
export function galleryFields(form){
  const label=f(form,'caption'),collection=f(form,'album');
  return label.length<=300&&albumNames.includes(collection)&&form.has('consent')?{label,collection}:null;
}

export function galleryPage(entries,album,saved){
  const rows=entries.filter(row=>!album||row.album===album);
  return layout('Gallery',`<section class="hero"><h1>Gallery</h1>
    <p>Photos shared with approved outing members.</p><a class="secondary" href="/recap">Recap Studio</a>${saved?'<p role="status">Gallery updated.</p>':''}</section>
    <section class="card"><details><summary>Share a photo</summary><form method="post" action="/gallery/upload" enctype="multipart/form-data">
    <label>Photo <input type="file" name="photo" required accept="image/jpeg,image/png,image/webp"></label>
    <small>JPG, PNG, or WebP, up to 5 MB. Photos are resized and location metadata is removed.</small>
    <label>Album <select name="album">${albumNames.map(x=>`<option>${e(x)}</option>`).join('')}</select></label>
    <label>Caption <input name="caption" maxlength="300"></label>
    <label class="vote-choice"><input type="checkbox" required name="consent"> I have permission to share this photo with Gatherly members.</label>
    <button>Share photo</button></form></details><nav aria-label="Photo albums">
    <a href="/gallery" ${!album?'aria-current="page"':''}>All photos</a>${albumNames.map(x=>`<a href="/gallery?album=${encodeURIComponent(x)}" ${album===x?'aria-current="page"':''}>${e(x)}</a>`).join('')}</nav>
    <div class="venue-grid">${rows.map(x=>`<article class="venue-option"><img src="/gallery/image?id=${x.id}" loading="lazy" alt="${e(x.caption||x.album+' photo')}">
    <div class="option-body"><h3>${e(x.caption||x.album)}</h3>
    <p>${e(x.by)} · ${manilaDate.format(new Date(x.added))}</p>
    <p><a href="/gallery/image?id=${x.id}&amp;download=1">Download</a></p>
    ${x.can_hide?`<form action="/gallery/hide" method="post"><input type="hidden" name="id" value="${x.id}"><button class="quiet">Remove from gallery</button></form>`:''}</div></article>`).join('')}</div>
    ${rows.length?'':'<p>No photos in this album yet.</p>'}</section>`,'app',true);
}

const clock=s=>e(s?.replace('T',' ').slice(0,16));
function remindersList(title,items,inner){
  return `<section class="card"><h2>${title}</h2>${items.length?`<ul class="schedule">${items.map(x=>`<li>${inner(x)}</li>`).join('')}</ul>`:'<p>Nothing due here.</p>'}</section>`;
}
export function remindersPage(data,admin,saved,pushKey,inboxHtml=''){
  const unread=data.announcements.filter(x=>!x.read).length;
  const announcementForm=admin?`<details><summary>Post an announcement</summary><form action="/admin/reminders/post" method="post">
    <label>Title <input required name="title" maxlength="120"></label>
    <label>Message <textarea required name="message" maxlength="1500" rows="4"></textarea></label>
    <label class="vote-choice"><input type="checkbox" name="pin"> Pin to the top</label>
    <button>Post announcement</button></form></details>`:'';
  const announcements=data.announcements.map(x=>`<article class="idea"><h3>${e(x.title)}</h3>
    <p>${x.pinned?'Pinned · ':''}${manilaDate.format(new Date(x.published))}${x.read?' · Read':''}</p><p class="option-details">${e(x.body)}</p>
    ${x.read?'':`<form method="post" action="${admin?'/admin':''}/reminders/read"><input type="hidden" name="id" value="${x.id}">
    <button class="quiet">Mark as read</button></form>`}</article>`).join('');
  return layout('Reminders and announcements',`<section class="hero"><h1>Reminders</h1><p>${unread} unread ${unread===1?'announcement':'announcements'}</p>
    ${saved?'<p role="status">Saved.</p>':''}<div class="links"><a class="secondary" href="/reminders/calendar.ics">Download itinerary calendar</a>${admin?'<a class="secondary" href="/admin/targeted">Targeted notifications</a>':''}</div></section>
    ${inboxHtml}
    ${pushKey?`<section class="card" data-push-key="${e(pushKey)}"><h2>Web Push</h2>
    <p>Enable notifications for this device. Delivery depends on browser support and the Gatherly server being online.</p>
    <div class="links"><button type="button" data-push-action="enable">Enable notifications</button>
    <button type="button" class="quiet" data-push-action="test">Send test</button>
    <button type="button" class="quiet" data-push-action="disable">Disable notifications</button></div><p role="status"></p>
    <script src="/push-client.js" defer></script></section>`:''}
    <section class="card"><h2>Announcements</h2>${announcementForm}${announcements||'<p>No announcements yet.</p>'}</section>
    ${!data.rsvp?'<section class="card"><h2>Outing RSVP</h2><p><a href="/app">Send your response</a>.</p></section>':
    data.rsvp==='Undecided'?'<section class="card"><h2>Outing RSVP</h2><p><a href="/app">Update your response</a> when you know if you can join.</p></section>':''}
    <div class="activity-grid">
    ${remindersList('Upcoming itinerary',data.schedule,x=>`<strong>${e(x.title)}</strong><p>${clock(x.starts)} PHT${x.location?' · '+e(x.location):''}</p>`)}
    ${remindersList('Your task deadlines',data.tasks,x=>`<strong>${e(x.title)}</strong><p>${clock(x.deadline)} PHT · ${e(x.status)}</p>`)}
    ${remindersList('Your pickups',data.rides,x=>`<strong>${e(x.title)}</strong><p>${clock(x.departure)} PHT · ${e(x.pickup)}</p>`)}
    ${remindersList('Your payment due dates',data.payments,x=>`<strong>${e(x.title)}</strong><p>${e(x.due)}</p>`)}
    </div>`,admin?'admin':'app',true);
}
const icsEscape=value=>String(value??'').replace(/\\/g,'\\\\').replace(/\r\n|\r|\n/g,'\\n').replace(/;/g,'\\;').replace(/,/g,'\\,');
const icsTime=date=>date.toISOString().replace(/[:-]|\.\d{3}/g,'');
function fold(line){
  const rows=[];let current='',len=0;
  for(const char of line){
    const size=Buffer.byteLength(char);
    if(len+size>75){rows.push(current);current=' ';len=1;}
    current+=char;len+=size;
  }
  return [...rows,current].join('\r\n');
}
export function calendar(schedule,now=new Date()){
  const rows=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Gatherly//Outing//EN','CALSCALE:GREGORIAN'];
  for(const x of schedule){
    const date=new Date(x.starts+'+08:00');
    if(!Number.isFinite(date.getTime()))continue;
    rows.push('BEGIN:VEVENT',`UID:${x.id}@gatherly.local`,`DTSTAMP:${icsTime(now)}`,`DTSTART:${icsTime(date)}`,
      ` SUMMARY:${icsEscape(x.title)}`.trimStart(),`LOCATION:${icsEscape(x.location)}`,'END:VEVENT');
  }
  return rows.map(fold).concat('END:VCALENDAR','').join('\r\n');
}

const groups=[['Attendance','attendance'],['Collections','finance'],['Operations','operations']];
export function reportCsv(data){
  const csv=x=>'"'+String(x).replaceAll('"','""')+'"';
  return [['Section','Metric','Value','Unit'],...groups.flatMap(([title,key])=>Object.entries(data[key]).map(([label,value])=>
    [title,label,key==='finance'?(Number(value)/100).toFixed(2):value,key==='finance'?'PHP':'count']))].map(row=>row.map(csv).join(',')).join('\r\n')+'\r\n';
}
export function reportPage(data){
  return layout('Outing report',`<section class="hero"><h1>Outing report</h1>
    <p>Attendance, collections, and operations across this outing.</p><div class="links"><a class="secondary" href="/admin/reports.csv">Download CSV</a><a class="secondary" href="/admin/cash">Cash reconciliation</a></div></section>
    <div class="activity-grid">${groups.map(([title,key])=>`<section class="card"><h2>${title}</h2><dl class="report-list">
      ${Object.entries(data[key]).map(([label,value])=>`<div><dt>${e(label)}</dt><dd>${key==='finance'?peso(value):e(value)}</dd></div>`).join('')}</dl></section>`).join('')}</div>`,'admin',true);
}

