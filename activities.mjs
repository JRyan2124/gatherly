import { layout, validateResponse } from './server.mjs';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
})[c]);
const money = new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP'});
const val = (form, field) => String(form.get(field) ?? '').trim();
const localDate = s => /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(s) &&
  Number.isFinite(Date.parse(s+'Z')) && new Date(s+'Z').toISOString().slice(0,16) === s;

export function createActivity(form) {
  const title=val(form,'title'), description=val(form,'description'), requirements=val(form,'requirements');
  const coordinator=val(form,'coordinator'), starts=val(form,'starts'), deadline=val(form,'deadline');
  const estimate=val(form,'estimate'), capacity=val(form,'capacity');
  if (!title || title.length>120 || description.length>1000 || requirements.length>1000 ||
      coordinator.length>120 || (starts && !localDate(starts)) || (deadline && !localDate(deadline)) ||
      (starts && deadline && deadline>starts) || !/^\d{1,8}(?:\.\d{1,2})?$/.test(estimate) ||
      (capacity && (!/^\d{1,5}$/.test(capacity) || Number(capacity)<1 || Number(capacity)>10000))) {
    return {error:'Check the activity title, dates, capacity, and estimated cost.'};
  }
  return {title,description,requirements,coordinator,starts:starts||null,deadline:deadline||null,
    estimate,capacity:capacity ? Number(capacity) : null};
}

export function activityReply(form) {
  const status=val(form,'status');
  const reply = validateResponse(new URLSearchParams({
    status:status==='Join' ? 'Going' : status, visibility:'private', reason:val(form,'reason'),
  }));
  return reply.error || !['Join','Undecided','Pass'].includes(status)
    ? {error:'Choose Join, Undecided, or Pass. A reason is required for Undecided or Pass.'}
    : {reply:status,explanation:reply.reason};
}

export function activitiesPage({items,replies,roster,admin,saved}) {
  const own = new Map(replies.map(row => [row.activity_id,row]));
  const joined = items.filter(item=>own.get(item.id)?.status==='Join');
  const estimated = joined.reduce((sum,item)=>sum+Math.round(Number(item.estimate)*100),0)/100;
  const localTime = date => esc(date?.replace('T',' ').slice(0,16));
  const form = admin ? `<section class="card"><h2>Add an activity</h2><form method="post" action="/admin/activities">
    <div class="option-fields">
    <label>Activity name <input required name="title" maxlength="120"></label>
    <label>Coordinator <input name="coordinator" maxlength="120"></label>
    <label>Starts (Philippine time) <input type="datetime-local" name="starts"></label>
    <label>RSVP deadline (Philippine time) <input type="datetime-local" name="deadline"></label>
    <label>Capacity <input type="number" name="capacity" min="1" max="10000"></label>
    <label>Estimated cost per participant (PHP) <input required name="estimate" type="number" min="0" max="99999999.99" step="0.01"></label>
    </div><label>Description <textarea name="description" rows="2" maxlength="1000"></textarea></label>
    <label>What participants need to bring <textarea name="requirements" rows="2" maxlength="1000"></textarea></label>
    <button>Publish activity</button></form></section>` : `<section class="card"><h2>Your activity estimate</h2>
      <p><strong>${money.format(estimated)}</strong> for ${joined.length} selected ${joined.length === 1 ? 'activity' : 'activities'}. This is an estimate.</p></section>`;
  const cards = items.map(item => {
    const response=own.get(item.id);
    const list=admin ? replies.filter(reply=>reply.activity_id===item.id) : [];
    const closed=item.deadline && Date.parse(item.deadline+'+08:00')<=Date.now();
    return `<section class="card"><h2>${esc(item.title)}</h2>
      <p>${money.format(item.estimate)} estimated per participant${item.capacity ? ` · ${item.capacity} spots` : ''}</p>
      ${item.starts ? `<p>Starts ${localTime(item.starts)} PHT</p>` : ''}
      ${item.deadline ? `<p>Respond by ${localTime(item.deadline)} PHT</p>` : ''}
      ${item.coordinator ? `<p>Coordinator: ${esc(item.coordinator)}</p>` : ''}
      ${item.description ? `<p class="option-details">${esc(item.description)}</p>` : ''}
      ${item.requirements ? `<p class="option-details"><strong>Bring:</strong> ${esc(item.requirements)}</p>` : ''}
      ${admin ? `<form method="post" action="/admin/activities/toggle">
        <input type="hidden" name="id" value="${item.id}"><button class="quiet" name="enabled" value="${item.enabled ? 'false' : 'true'}">${item.enabled ? 'Hide activity' : 'Show activity'}</button></form>
        <h3>Participant responses</h3>${list.length ? `<ul>${list.map(row => `<li>${esc(roster.get(row.member_id)||'Member')}: ${esc(row.status)}${row.reason ? ' — '+esc(row.reason) : ''}</li>`).join('')}</ul>` : '<p>No responses yet.</p>'}`
      : closed ? `<p>RSVP closed.${response ? ' Your response: '+esc(response.status) : ''}</p>`
      : `<form method="post" action="/activities/respond"><input type="hidden" name="id" value="${item.id}">
        <fieldset><legend>Your participation</legend><div class="choices">${['Join','Undecided','Pass'].map(status =>
          `<label><input required type="radio" name="status" value="${status}"${response?.status===status?' checked':''}> ${status}</label>`).join('')}</div></fieldset>
        <label>Reason for Undecided or Pass <textarea name="reason" maxlength="500" rows="2">${esc(response?.reason)}</textarea></label>
        <small>Your reason is visible to you and authorized admins.</small><button>Save participation</button></form>`}
      </section>`;
  }).join('');
  return layout('Activities',`<section class="hero"><h1>Activities</h1><p>Choose which activities you want to join.</p><a class="secondary" href="${admin?'/admin/activity-plans':'/activity-plans'}">Overnight and videoke</a> <a class="secondary" href="${admin?'/admin/event-tools':'/event-tools'}">Drinks, games and prizes</a>
    ${saved ? '<p role="status">Saved.</p>' : ''}</section>${form}<div class="activity-grid">${cards || '<section class="card"><p>No activities yet.</p></section>'}</div>`,admin?'admin':'app',true);
}


