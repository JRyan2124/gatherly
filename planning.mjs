const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
})[c]);
const value = (form, field) => String(form.get(field) ?? '').trim();
const dateOK = date => /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10) === date;

export async function venueInput(form) {
  const venue = value(form,'venue'), details = value(form,'details'), date = value(form,'outing_date');
  if (!venue || venue.length > 180 || details.length > 1500 || (date && !dateOK(date))) return {error:'Enter a venue and a valid date.'};
  const result = {venue, details, outing_date:date || null};
  const upload = form.get('photo');
  if (upload && typeof upload !== 'string' && upload.size) {
    if (upload.size > 1048576) return {error:'Choose a photo of 1 MB or less.'};
    const bytes = Buffer.from(await upload.arrayBuffer());
    const type = bytes.subarray(0,3).toString('hex') === 'ffd8ff' ? 'image/jpeg'
      : bytes.subarray(0,8).toString('hex') === '89504e470d0a1a0a' ? 'image/png'
      : bytes.subarray(0,4).toString() === 'RIFF' && bytes.subarray(8,12).toString() === 'WEBP' ? 'image/webp' : null;
    if (!type) return {error:'Upload a JPG, PNG, or WebP photo.'};
    Object.assign(result, {photo:bytes.toString('base64'), photo_type:type});
  } else if (form.has('remove_photo')) Object.assign(result, {photo:null, photo_type:null});
  return result;
}

export function itineraryInput(form) {
  const starts = value(form,'starts'), title = value(form,'title');
  const location = value(form,'location'), notes = value(form,'notes');
  if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(starts) ||
      !dateOK(starts.slice(0,10)) || !title || title.length > 120 || location.length > 180 || notes.length > 800) {
    return {error:'Enter a valid date, time, and activity title.'};
  }
  return {starts,title,location,notes};
}

export function planning({event, items, hasPhoto, notice}, edit) {
  const photo = hasPhoto ? '<img class="venue-photo" src="/venue-photo" alt="Outing venue photo">' : '';
  const venue = edit ? `${photo}<form action="/admin/venue" method="post" enctype="multipart/form-data">
    <label>Venue name <input required name="venue" maxlength="180" value="${esc(event.venue)}"></label>
    <label>Outing date <input type="date" name="outing_date" value="${esc(event.outing_date)}"></label>
    <label>Venue details <textarea name="details" maxlength="1500" rows="3">${esc(event.details)}</textarea></label>
    <label>Venue photo <input type="file" name="photo" accept="image/jpeg,image/png,image/webp"></label><small>JPG, PNG or WebP, up to 1 MB.</small>
    ${hasPhoto ? '<label><input type="checkbox" name="remove_photo"> Remove current photo</label>' : ''}
    <button>Save venue</button></form>` : `<h3>${esc(event.venue || 'Venue to be decided')}</h3>
    <p>${esc(event.outing_date || 'Date to be decided')}</p>${photo}<p>${esc(event.details)}</p>`;
  const schedule = items.length ? `<ol class="schedule">${items.map(item => `<li>
    <time datetime="${esc(item.starts)}">${esc(item.starts.replace('T',' ').slice(0,16))}</time>
    <strong>${esc(item.title)}</strong><p>${esc(item.location)}</p><p>${esc(item.notes)}</p>
    ${edit ? `<form method="post" action="/admin/itinerary/remove"><input type="hidden" name="id" value="${esc(item.id)}"><button class="quiet">Remove ${esc(item.title)}</button></form>` : ''}
    </li>`).join('')}</ol>` : '<p>No itinerary items yet.</p>';
  const form = edit ? `<form method="post" action="/admin/itinerary">
    <label>Activity <input required name="title" maxlength="120"></label>
    <label>Start time <input required type="datetime-local" name="starts"></label>
    <label>Location <input name="location" maxlength="180"></label>
    <label>Notes <textarea name="notes" maxlength="800" rows="3"></textarea></label>
    <button>Add activity</button></form>` : '';
  return `${notice ? `<p role="status">${esc(notice)}</p>` : ''}
  <div class="columns"><section class="card"><h2>Venue</h2>${venue}</section>
  <section class="card"><h2>Itinerary</h2><p>Philippine time</p>${schedule}${form}</section></div>`;
}

const money = new Intl.NumberFormat('en-PH', {style:'currency',currency:'PHP'});
export async function optionInput(form) {
  const title = value(form,'title'), location = value(form,'location');
  const entrance = value(form,'entrance'), cottage = value(form,'cottage');
  if (!title || title.length > 120 || !location || location.length > 180 ||
      ![entrance,cottage].every(fee => /^\d{1,8}(?:\.\d{1,2})?$/.test(fee))) {
    return {error:'Enter a name, location, and both peso rates. Use 0 if free.'};
  }
  const fields = new FormData();
  fields.set('venue',title);
  fields.set('details',value(form,'details'));
  const photo = form.get('photo');
  if (photo) fields.set('photo',photo);
  const result = await venueInput(fields);
  if (result.error) return result;
  return {title,location,details:result.details,entrance,cottage,photo:result.photo,photo_type:result.photo_type};
}

export function venuePoll(poll, adminView, notice) {
  const {state,options,voted,results_available:results} = poll;
  const descriptions = {
    draft:adminView ? 'Add at least two places before opening the vote.' : 'Venue options will appear when voting opens.',
    open:voted && !adminView ? 'Your anonymous vote is saved.' : 'Choose one venue. Results appear after voting closes.',
    closed:results ? 'Voting has closed. Compare the final vote totals below.' : 'Voting closed. Totals stay private when fewer than three people voted.',
  };
  const controls = adminView && state === 'draft' ? `<form method="post" action="/admin/venue-options" enctype="multipart/form-data">
    <div class="option-fields">
    <label>Place name <input required name="title" maxlength="120"></label>
    <label>Location <input required name="location" maxlength="180"></label>
    <label>Entrance fee per person (PHP) <input required name="entrance" type="number" min="0" max="99999999.99" step="0.01"></label>
    <label>Cottage rate (PHP) <input required name="cottage" type="number" min="0" max="99999999.99" step="0.01"></label>
    </div><label>Details <textarea name="details" maxlength="1500" rows="3"></textarea></label>
    <label>Photo <input type="file" name="photo" accept="image/jpeg,image/png,image/webp"></label>
    <small>JPG, PNG or WebP up to 1 MB. Enter 0 for a free entrance or cottage.</small>
    <button>Add venue option</button></form>
    ${options.length >= 2 ? '<form class="poll-control" method="post" action="/admin/venue-vote/phase"><button name="phase" value="open">Open venue voting</button></form><small>Opening the vote locks the options.</small>' : ''}`
    : adminView && state === 'open' ? '<form class="poll-control" method="post" action="/admin/venue-vote/phase"><button name="phase" value="closed">Close voting and release results</button></form><small>Closing prevents more votes.</small>' : '';
  const mayVote = !adminView && state === 'open' && !voted;
  const cards = options.map(option => `<article class="venue-option">
    ${option.photo_available ? `<img src="/venue-option-photo?id=${esc(option.id)}" alt="${esc(option.title)}" loading="lazy">` : ''}
    <div class="option-body"><h3>${esc(option.title)}</h3><p class="option-location">${esc(option.location)}</p>
    <dl class="option-rates"><div><dt>Entrance / person</dt><dd>${money.format(option.entrance)}</dd></div>
    <div><dt>Cottage rate</dt><dd>${money.format(option.cottage)}</dd></div></dl>
    ${option.details ? `<p class="option-details">${esc(option.details)}</p>` : ''}
    ${results ? `<p><strong>${option.votes} ${option.votes === 1 ? 'vote' : 'votes'}</strong></p>` : ''}
    ${mayVote ? `<label class="vote-choice"><input required type="radio" name="id" value="${esc(option.id)}"> Choose ${esc(option.title)}</label>` : ''}
    </div></article>`).join('');
  return `<section class="card" id="venue-options"><h2>Venue options</h2>
    <p>${esc(descriptions[state])}</p>${notice ? `<p role="status">${esc(notice)}</p>` : ''}
    ${mayVote ? `<form action="/app/venue-vote" method="post"><div class="venue-grid">${cards}</div>
      <small>Your choice is anonymous in Gatherly. You can vote once.</small><button>Submit venue vote</button></form>`
      : `<div class="venue-grid">${cards}</div>`}
    ${controls}</section>`;
}
