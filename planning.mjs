import sharp from 'sharp';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
})[c]);
const value = (form, field) => String(form.get(field) ?? '').trim();
const dateOK = date => /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10) === date;

const money = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });

const resortIcons = {
  pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>',
  pool: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 16c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 4-2"/><path d="M2 20c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 4-2"/><path d="M6 12V6a2 2 0 0 1 4 0"/><path d="M14 12V6a2 2 0 0 1 4 0"/></svg>',
  cottage: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/></svg>',
  sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2"/></svg>',
  leaf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/></svg>',
  users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>',
  external: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
  prev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>',
  next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>',
  calc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="8" y1="6" x2="16" y2="6"/><line x1="8" y1="12" x2="8.01" y2="12"/><line x1="12" y1="12" x2="12.01" y2="12"/><line x1="16" y1="12" x2="16.01" y2="12"/><line x1="8" y1="16" x2="8.01" y2="16"/><line x1="12" y1="16" x2="12.01" y2="16"/><line x1="16" y1="16" x2="16.01" y2="16"/></svg>',
};

function amenityIcon(label) {
  const s = String(label).toLowerCase();
  if (s.includes('pool') || s.includes('beach')) return resortIcons.pool;
  if (s.includes('cottage') || s.includes('cabana')) return resortIcons.cottage;
  if (s.includes('sunset')) return resortIcons.sun;
  if (s.includes('garden') || s.includes('nature')) return resortIcons.leaf;
  return resortIcons.users;
}

function placeholderFor(title) {
  const s = String(title ?? '').toLowerCase();
  if (s.includes('freedom')) return '/resorts/freedom-eco.svg';
  if (s.includes('pinky') || s.includes('taha')) return '/resorts/pinkys-taha.svg';
  if (s.includes('sunflower')) return '/resorts/sunflower-farm.svg';
  if (s.includes('aml')) return '/resorts/amls-resort.svg';
  return '/resorts/freedom-eco.svg';
}

export function estimateResortBudget({
  entrance = 0,
  cottagePrice = 0,
  cottages = 2,
  participants = 32,
  totalBudget = 11000,
}) {
  const p = Math.max(0, Math.round(Number(participants) || 0));
  const e = Math.max(0, Number(entrance) || 0);
  const cPrice = Math.max(0, Number(cottagePrice) || 0);
  const cQty = Math.max(0, Math.round(Number(cottages) || 0));
  const budget = Math.max(0, Number(totalBudget) || 0);

  const entranceTotal = Math.round(p * e * 100) / 100;
  const cottageTotal = Math.round(cPrice * cQty * 100) / 100;
  const totalExpenses = Math.round((entranceTotal + cottageTotal) * 100) / 100;
  const costPerParticipant = p > 0 ? Math.round((totalExpenses / p) * 100) / 100 : 0;
  const remainingBudget = Math.round((budget - totalExpenses) * 100) / 100;

  return {
    participants: p,
    entrance: e,
    cottagePrice: cPrice,
    cottages: cQty,
    totalBudget: budget,
    entranceTotal,
    cottageTotal,
    totalExpenses,
    costPerParticipant,
    remainingBudget,
  };
}

export function parseCottageOptions(raw, fallbackPrice = 0) {
  const text = String(raw ?? '').trim();
  if (!text) {
    const p = Number(fallbackPrice);
    return Number.isFinite(p) && p > 0 ? [{ label: 'Standard Cottage', price: p, capacity: 10 }] : [];
  }
  const items = [];
  for (const part of text.split(/[,\r\n]+/).map(x => x.trim()).filter(Boolean)) {
    const match = part.match(/^(?:([^:]+):\s*)?₱?\s*(\d{1,7}(?:\.\d{1,2})?)(?:\s*\((\d{1,3})\s*(?:pax|guests)?\))?$/i);
    if (!match) return null;
    const price = Number(match[2]);
    const capacity = match[3] ? Number(match[3]) : null;
    const label = match[1]?.trim() || `Cottage (₱${price.toLocaleString('en-PH')})`;
    items.push({ label, price, ...(capacity ? { capacity } : {}) });
  }
  return items.length <= 12 ? items : null;
}

export async function optimizeResortPhoto(file) {
  if (!file || typeof file === 'string' || !file.size) return null;
  if (file.size > 5242880) return { error: 'Choose a photo of 5 MB or less.' };
  try {
    const input = Buffer.from(await file.arrayBuffer());
    const output = await sharp(input)
      .rotate()
      .resize({ width: 1280, height: 960, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
    if (output.length > 1048576) return { error: 'Optimized photo exceeds 1 MB. Choose a smaller image.' };
    return { photo: output.toString('base64'), photo_type: 'image/webp' };
  } catch {
    return { error: 'Upload a valid JPG, PNG, or WebP photo.' };
  }
}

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
    ${hasPhoto ? '<label class="vote-choice"><input type="checkbox" name="remove_photo"> Remove current photo</label>' : ''}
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
  <div class="columns"><section class="card"><h2>Final Venue &amp; Date</h2>${venue}</section>
  <section class="card"><h2>Itinerary</h2><p>Philippine time</p>${schedule}${form}</section></div>`;
}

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

const safeHttp = url => !url || /^https:\/\/[^\s]{4,400}$/i.test(url);

export async function resortUpsertInput(form) {
  const id = value(form, 'id');
  const title = value(form, 'title');
  const location = value(form, 'location');
  const details = value(form, 'details');
  const entrance = value(form, 'entrance');
  const cottageRaw = value(form, 'cottage_options');
  const fallbackCottage = value(form, 'cottage') || '0';
  const amenitiesRaw = value(form, 'amenities');
  const maps_url = value(form, 'maps_url');
  const source_url = value(form, 'source_url');
  const contact_info = value(form, 'contact_info');
  const rate_status = value(form, 'rate_status') === 'verified' ? 'verified' : 'estimated';
  const visible = form.has('visible');

  if (!title || title.length > 120 || !location || location.length > 180 || details.length > 1500) {
    return { error: 'Enter a valid resort name, location, and details.' };
  }
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(entrance)) {
    return { error: 'Enter a valid entrance fee in pesos.' };
  }
  const cottage_options = parseCottageOptions(cottageRaw, fallbackCottage);
  if (cottage_options === null) {
    return { error: 'Enter cottage prices as numbers or "Label: price (capacity)", separated by commas.' };
  }
  if (!safeHttp(maps_url) || !safeHttp(source_url) || contact_info.length > 240) {
    return { error: 'Links must start with https:// and contact info must be under 240 characters.' };
  }

  const amenities = amenitiesRaw
    .split(/[,\r\n]+/)
    .map(x => x.trim())
    .filter(Boolean)
    .slice(0, 16);

  const cottage = cottage_options.length
    ? String(Math.min(...cottage_options.map(c => c.price)))
    : /^\d{1,8}(?:\.\d{1,2})?$/.test(fallbackCottage) ? fallbackCottage : '0';

  const result = {
    ...(id && { id }),
    title,
    location,
    details,
    entrance,
    cottage,
    cottage_options,
    amenities,
    maps_url,
    source_url,
    contact_info,
    rate_status,
    visible,
  };

  const upload = form.get('photo');
  if (upload && typeof upload !== 'string' && upload.size) {
    const optimized = await optimizeResortPhoto(upload);
    if (optimized?.error) return optimized;
    if (optimized) Object.assign(result, optimized);
  }
  return result;
}

export async function resortPhotoUploadInput(form) {
  const optionId = value(form, 'option_id');
  const caption = value(form, 'caption');
  const source_url = value(form, 'source_url');
  if (caption.length > 160 || !safeHttp(source_url)) {
    return { error: 'Caption must be under 160 characters and source URL must use https://.' };
  }
  const optimized = await optimizeResortPhoto(form.get('photo'));
  if (!optimized) return { error: 'Select a photo file to upload.' };
  if (optimized.error) return optimized;
  return { optionId, caption, source_url, ...optimized };
}

export function resortSettingsInput(form) {
  const budget_php = value(form, 'budget_php');
  const default_participants = Number(value(form, 'default_participants'));
  const default_cottages = Number(value(form, 'default_cottages'));
  const deadlineRaw = value(form, 'deadline');
  const show_live_totals = form.has('show_live_totals');

  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(budget_php)) return { error: 'Enter a valid total event budget.' };
  if (!Number.isInteger(default_participants) || default_participants < 1 || default_participants > 500) {
    return { error: 'Expected participants must be between 1 and 500.' };
  }
  if (!Number.isInteger(default_cottages) || default_cottages < 0 || default_cottages > 50) {
    return { error: 'Default cottages must be between 0 and 50.' };
  }
  let deadline = '';
  if (deadlineRaw) {
    if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(deadlineRaw) || !dateOK(deadlineRaw.slice(0, 10))) {
      return { error: 'Enter a valid poll deadline.' };
    }
    deadline = deadlineRaw + ':00+08:00';
  }
  return { budget_php, default_participants, default_cottages, deadline, show_live_totals };
}

function normalizeCottages(option) {
  if (Array.isArray(option.cottage_options) && option.cottage_options.length) {
    return option.cottage_options;
  }
  const base = Number(option.cottage ?? 0);
  return base > 0 ? [{ label: 'Standard Cottage', price: base, capacity: 10 }] : [{ label: 'No cottage', price: 0 }];
}

function formatCottageInput(cottages) {
  return cottages.map(c => `${c.label}: ${c.price}${c.capacity ? ` (${c.capacity} pax)` : ''}`).join(', ');
}

function buildGallery(option) {
  const gallery = [];
  if (Array.isArray(option.gallery) && option.gallery.length) {
    for (const item of option.gallery) {
      gallery.push({
        id: item.id,
        src: `/venue-gallery-photo?id=${encodeURIComponent(item.id)}`,
        caption: item.caption || option.title,
        source_url: item.source_url || '',
        isPlaceholder: false,
      });
    }
  }
  if (option.photo_available) {
    gallery.unshift({
      id: 'cover',
      src: `/venue-option-photo?id=${encodeURIComponent(option.id)}`,
      caption: `${option.title} — Cover photo`,
      source_url: option.source_url || '',
      isPlaceholder: false,
    });
  }
  if (!gallery.length) {
    gallery.push({
      id: 'placeholder',
      src: placeholderFor(option.title),
      caption: `${option.title} — Photo pending admin upload`,
      source_url: option.source_url || '',
      isPlaceholder: true,
    });
  }
  return gallery;
}

export function venuePoll(poll, adminView, notice) {
  const {
    state = 'draft',
    options = [],
    voted = false,
    results_available: results = false,
    finalized_option_id: finalizedId = null,
    budget_php: rawBudget = 11000,
    default_participants: rawDefaultParticipants = 32,
    default_cottages: rawDefaultCottages = 2,
    going_count: rawGoingCount = 0,
    eligible_voters: rawEligibleVoters = 0,
    total_votes: rawTotalVotes = 0,
    own_choice: ownChoice = null,
    deadline = null,
    show_live_totals: showLiveTotals = false,
  } = poll ?? {};

  const budgetPhp = Number(rawBudget) || 11000;
  const defaultParticipants = Number(rawDefaultParticipants) || 32;
  const goingCount = Number(rawGoingCount) || 0;
  const eligibleVoters = Number(rawEligibleVoters) || 0;
  const initialParticipants = goingCount > 0 ? goingCount : defaultParticipants;
  const defaultCottages = Number.isFinite(Number(rawDefaultCottages)) ? Number(rawDefaultCottages) : 2;
  const totalVotes = Number(rawTotalVotes) || options.reduce((sum, o) => sum + (Number(o.votes) || 0), 0);
  const participationPct = results && eligibleVoters > 0 ? Math.min(100, Math.round((totalVotes / eligibleVoters) * 100)) : 0;
  const finalizedOption = finalizedId ? options.find(o => o.id === finalizedId) : null;

  const descriptions = {
    draft: adminView
      ? 'Review the official Marinduque resorts below, adjust rates or photos, and open voting when ready.'
      : 'Preview the official Marinduque resort options and estimated group budgets. Voting opens soon.',
    open: voted && !adminView
      ? 'Your vote is recorded. You can still switch your choice while voting stays open.'
      : 'Choose and vote for our official outing venue in Marinduque.',
    closed: finalizedOption
      ? `Official venue finalized: ${finalizedOption.title}.`
      : results
        ? 'Voting has closed. Compare the final vote totals below.'
        : 'Voting closed. Totals stay private when fewer than three people voted.',
  };

  const deadlineText = deadline
    ? `Voting deadline: ${new Date(deadline).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' })} PHT`
    : '';
  const deadlineInput = deadline
    ? new Date(new Date(deadline).getTime() + 28800000).toISOString().slice(0, 16)
    : '';

  const canVote = !adminView && state === 'open';
  const showBallotRadios = canVote && !voted;

  // Collect unique amenities for filter dropdown & compute lowest estimated cost
  const allAmenities = [...new Set(options.flatMap(o => Array.isArray(o.amenities) ? o.amenities : []))].sort();
  const estimates = options.map(o => {
    const c = normalizeCottages(o);
    return estimateResortBudget({
      entrance: o.entrance,
      cottagePrice: c[0]?.price ?? 0,
      cottages: defaultCottages,
      participants: initialParticipants,
      totalBudget: budgetPhp,
    });
  });
  const lowestCost = estimates.length ? Math.min(...estimates.map(x => x.totalExpenses)) : 0;
  const lowestPerPerson = initialParticipants > 0 && lowestCost > 0 ? Math.round((lowestCost / initialParticipants) * 100) / 100 : 0;
  const firstResort = options[0] ?? null;
  const firstEst = estimates[0] ?? estimateResortBudget({ entrance: 0, cottagePrice: 0, cottages: defaultCottages, participants: initialParticipants, totalBudget: budgetPhp });

  const rankedOptions = [...options].sort((a, b) => (Number(b.votes) || 0) - (Number(a.votes) || 0));

  const cards = options.map(option => {
    const cottages = normalizeCottages(option);
    const amenities = Array.isArray(option.amenities) ? option.amenities : [];
    const gallery = buildGallery(option);
    const cover = gallery[0];
    const isFinalized = finalizedId && finalizedId === option.id;
    const isOwnChoice = ownChoice && ownChoice === option.id;
    const rateLabel = option.rate_status === 'verified' ? 'Verified Rates' : 'Estimated Rates';
    const votesCount = Number(option.votes) || 0;
    const votePct = results && totalVotes > 0 ? Math.round((votesCount / totalVotes) * 100) : 0;
    const minCottage = cottages.length ? Math.min(...cottages.map(c => Number(c.price) || 0)) : 0;
    const maxCottage = cottages.length ? Math.max(...cottages.map(c => Number(c.price) || 0)) : 0;
    const cottageRange = minCottage === maxCottage ? money.format(minCottage) : `${money.format(minCottage)} – ${money.format(maxCottage)}`;

    const initialEst = estimateResortBudget({
      entrance: option.entrance,
      cottagePrice: cottages[0]?.price ?? 0,
      cottages: defaultCottages,
      participants: initialParticipants,
      totalBudget: budgetPhp,
    });

    const payload = JSON.stringify({
      id: option.id,
      title: option.title,
      location: option.location,
      details: option.details || '',
      entrance: Number(option.entrance) || 0,
      cottages,
      amenities,
      maps_url: option.maps_url || '',
      source_url: option.source_url || '',
      contact_info: option.contact_info || '',
      rate_status: option.rate_status || 'estimated',
      gallery,
      votes: results ? votesCount : null,
      votePct: results ? votePct : null,
      canVote,
      isOwnChoice: Boolean(isOwnChoice),
      isFinalized: Boolean(isFinalized),
    });

    const adminControls = adminView ? `
      <div class="resort-admin-actions">
        ${!isFinalized ? `<form method="post" action="/admin/venue-finalize"><input type="hidden" name="id" value="${esc(option.id)}"><button class="secondary">Finalize venue</button></form>` : ''}
        <details class="question-builder">
          <summary>Edit resort &amp; photos</summary>
          <form method="post" action="/admin/venue-options/edit" enctype="multipart/form-data">
            <input type="hidden" name="id" value="${esc(option.id)}">
            <div class="option-fields">
              <label>Resort name <input required name="title" maxlength="120" value="${esc(option.title)}"></label>
              <label>Location <input required name="location" maxlength="180" value="${esc(option.location)}"></label>
              <label>Entrance fee (PHP) <input required name="entrance" type="number" min="0" max="99999999.99" step="0.01" value="${esc(option.entrance)}"></label>
              <label>Rate status <select name="rate_status">
                <option value="estimated" ${option.rate_status !== 'verified' ? 'selected' : ''}>Estimated</option>
                <option value="verified" ${option.rate_status === 'verified' ? 'selected' : ''}>Verified</option>
              </select></label>
            </div>
            <label>Cottage options (Label: price (capacity), comma-separated)
              <input name="cottage_options" value="${esc(formatCottageInput(cottages))}" placeholder="Small: 800 (8 pax), Medium: 1200 (12 pax)"></label>
            <label>Amenities (comma-separated)
              <input name="amenities" value="${esc(amenities.join(', '))}" placeholder="Swimming pool, Cottages, Beachfront"></label>
            <div class="option-fields">
              <label>Google Maps URL <input name="maps_url" type="url" value="${esc(option.maps_url)}"></label>
              <label>Official Facebook / Source URL <input name="source_url" type="url" value="${esc(option.source_url)}"></label>
            </div>
            <label>Contact &amp; hours <input name="contact_info" maxlength="240" value="${esc(option.contact_info)}"></label>
            <label>Description <textarea name="details" maxlength="1500" rows="2">${esc(option.details)}</textarea></label>
            <label>Replace cover photo (auto-optimized to WebP) <input type="file" name="photo" accept="image/jpeg,image/png,image/webp"></label>
            <label class="vote-choice"><input type="checkbox" name="visible" ${option.visible !== false ? 'checked' : ''}> Visible to participants</label>
            <button>Save changes</button>
          </form>
          <div class="resort-photo-manager">
            <h4>Gallery photos (${Array.isArray(option.gallery) ? option.gallery.length : 0})</h4>
            <form method="post" action="/admin/venue-photos/add" enctype="multipart/form-data">
              <input type="hidden" name="option_id" value="${esc(option.id)}">
              <div class="option-fields">
                <label>Upload resort photo (WebP) <input required type="file" name="photo" accept="image/jpeg,image/png,image/webp"></label>
                <label>Caption <input name="caption" maxlength="160" placeholder="e.g., Main swimming pool"></label>
                <label>Original source URL (optional) <input name="source_url" type="url" placeholder="https://..."></label>
              </div>
              <button class="secondary">Add gallery photo</button>
            </form>
            ${Array.isArray(option.gallery) && option.gallery.length ? `<ul class="photo-manage-list">${option.gallery.map(gp => `<li>
              <img src="/venue-gallery-photo?id=${esc(gp.id)}" alt="${esc(gp.caption || option.title)}" loading="lazy">
              <span>${esc(gp.caption || 'Resort photo')}</span>
              <div class="photo-manage-btns">
                <form method="post" action="/admin/venue-photos/manage"><input type="hidden" name="id" value="${esc(gp.id)}"><button class="quiet" name="action" value="move_up">Up</button></form>
                <form method="post" action="/admin/venue-photos/manage"><input type="hidden" name="id" value="${esc(gp.id)}"><button class="quiet" name="action" value="move_down">Down</button></form>
                <form method="post" action="/admin/venue-photos/manage"><input type="hidden" name="id" value="${esc(gp.id)}"><button class="quiet" name="action" value="delete">Delete</button></form>
              </div>
            </li>`).join('')}</ul>` : '<small>No gallery photos uploaded yet. Upload real resort photos above.</small>'}
          </div>
          <form method="post" action="/admin/venue-options/delete" class="poll-control">
            <input type="hidden" name="id" value="${esc(option.id)}">
            <button class="quiet">Remove resort</button>
          </form>
        </details>
      </div>` : '';

    return `<article class="venue-option resort-card ${isFinalized ? 'is-finalized' : ''} ${isOwnChoice ? 'is-voted' : ''}" data-resort-card data-resort="${esc(payload)}" data-title="${esc(option.title.toLowerCase())}" data-amenities="${esc(amenities.join('|').toLowerCase())}" data-cost="${initialEst.totalExpenses}" data-votes="${votesCount}">
      <div class="resort-cover-wrap">
        <img src="${esc(cover.src)}" alt="${esc(option.title)}" loading="lazy" data-open-modal="${esc(option.id)}">
        <div class="resort-badges">
          <span class="badge ${option.rate_status === 'verified' ? 'badge-verified' : 'badge-estimated'}">${rateLabel}</span>
          ${isFinalized ? `<span class="badge badge-finalized">${resortIcons.check} Official Venue</span>` : ''}
          ${isOwnChoice && !isFinalized ? `<span class="badge badge-voted">${resortIcons.check} Your Vote</span>` : ''}
          ${adminView && option.visible === false ? '<span class="badge badge-hidden">Hidden</span>' : ''}
        </div>
      </div>
      <div class="option-body">
        <h3>${esc(option.title)}</h3>
        <p class="option-location resort-pin">${resortIcons.pin}<span>${esc(option.location)}</span></p>
        <dl class="option-rates">
          <div><dt>Entrance / person</dt><dd>${money.format(option.entrance)}</dd></div>
          <div><dt>Cottage options</dt><dd>${cottageRange}</dd></div>
        </dl>
        ${amenities.length ? `<ul class="amenity-list">${amenities.map(a => `<li>${amenityIcon(a)}<span>${esc(a)}</span></li>`).join('')}</ul>` : ''}
        <div class="resort-est-strip" data-card-estimate>
          <div><span>Est. total</span><strong data-est-total>${money.format(initialEst.totalExpenses)}</strong></div>
          <div><span>Remaining</span><strong data-est-rem class="${initialEst.remainingBudget < 0 ? 'over-budget' : 'within-budget'}">${money.format(initialEst.remainingBudget)}</strong></div>
        </div>
        ${results ? `<div class="vote-meter" aria-label="${votesCount} ${votesCount === 1 ? 'vote' : 'votes'} (${votePct}%)">
          <div class="vote-meter-head"><strong>${votesCount} ${votesCount === 1 ? 'vote' : 'votes'}</strong><span>${votePct}%</span></div>
          <div class="vote-bar"><span style="width:${votePct}%"></span></div>
        </div>` : ''}
        ${showBallotRadios ? `<label class="vote-choice"><input required type="radio" name="id" value="${esc(option.id)}"> Choose ${esc(option.title)}</label>` : ''}
        <div class="resort-card-actions">
          <button type="button" class="secondary" data-open-modal="${esc(option.id)}">View Details</button>
          ${canVote && voted ? `<form method="post" action="/app/venue-vote" class="inline-vote-form"><input type="hidden" name="id" value="${esc(option.id)}"><button class="${isOwnChoice ? 'quiet' : ''}">${isOwnChoice ? 'Your current vote' : 'Switch vote'}</button></form>` : ''}
        </div>
        ${adminControls}
      </div>
    </article>`;
  }).join('');

  const kpiGrid = `
    <div class="resort-kpi-grid" data-kpi-grid>
      <div class="resort-kpi-card">
        <span class="kpi-icon">${resortIcons.users}</span>
        <div class="kpi-copy"><strong class="kpi-value" data-kpi-participants>${initialParticipants}</strong><span class="kpi-label">${goingCount > 0 ? 'Confirmed Going' : 'Participants'}</span></div>
      </div>
      <div class="resort-kpi-card">
        <span class="kpi-icon">${resortIcons.calc}</span>
        <div class="kpi-copy"><strong class="kpi-value" data-kpi-budget>${money.format(budgetPhp)}</strong><span class="kpi-label">Event Budget</span></div>
      </div>
      <div class="resort-kpi-card">
        <span class="kpi-icon">${resortIcons.cottage}</span>
        <div class="kpi-copy"><strong class="kpi-value" data-kpi-lowest>${lowestCost ? money.format(lowestCost) : '—'}</strong><span class="kpi-label">${lowestPerPerson ? `Est. ${money.format(lowestPerPerson)}/pax` : 'Lowest Est. Cost'}</span></div>
      </div>
      <div class="resort-kpi-card desktop-kpi">
        <span class="kpi-icon">${resortIcons.pin}</span>
        <div class="kpi-copy"><strong class="kpi-value">${options.length}</strong><span class="kpi-label">Venue Options</span></div>
      </div>
      <div class="resort-kpi-card desktop-kpi">
        <span class="kpi-icon">${resortIcons.check}</span>
        <div class="kpi-copy"><strong class="kpi-value">${results ? totalVotes : '—'}</strong><span class="kpi-label">Total Votes</span></div>
      </div>
    </div>`;

  const filterBar = options.length ? `
    <div class="resort-filter-bar" data-resort-filters>
      <div class="resort-tabs" role="tablist" aria-label="Venue views">
        <button type="button" class="resort-tab is-active" data-view-tab="options">Resort Options</button>
        <button type="button" class="resort-tab" data-view-tab="results">Vote Results</button>
        <button type="button" class="resort-tab" data-view-tab="budget">Budget Calculator</button>
      </div>
      <div class="resort-search-controls">
        <input type="search" placeholder="Search resort…" aria-label="Search resort" data-resort-search>
        <select aria-label="Filter by amenity" data-resort-amenity>
          <option value="">All Amenities</option>
          ${allAmenities.map(a => `<option value="${esc(a.toLowerCase())}">${esc(a)}</option>`).join('')}
        </select>
        <select aria-label="Sort resorts" data-resort-sort>
          <option value="default">Sort: Featured</option>
          <option value="cost">Lowest Cost</option>
          ${results ? '<option value="votes">Most Votes</option>' : ''}
          <option value="name">Name (A–Z)</option>
        </select>
      </div>
    </div>` : '';

  const sidebar = options.length ? `
    <aside class="resort-sidebar">
      <div class="budget-summary-card" data-budget-toolbar data-going-count="${goingCount}" data-default-participants="${defaultParticipants}">
        <div class="panel-head">
          <h3>${resortIcons.calc} Budget Summary</h3>
        </div>
        <p class="panel-sub">Adjust group size, budget, or cottages to update all resort estimates live.</p>
        <div class="budget-controls">
          <label>Participants <input type="number" min="1" max="500" value="${initialParticipants}" data-calc-participants></label>
          <label>Budget (PHP) <input type="number" min="0" max="9999999" step="100" value="${budgetPhp}" data-calc-budget></label>
          <label>Cottages <input type="number" min="0" max="50" value="${defaultCottages}" data-calc-cottages></label>
        </div>
        <div class="summary-highlight">
          <span>Lowest est. resort cost</span>
          <strong data-sidebar-lowest>${money.format(lowestCost || firstEst.totalExpenses)}</strong>
        </div>
        <div class="summary-highlight ${(budgetPhp - (lowestCost || firstEst.totalExpenses)) < 0 ? 'is-over' : 'is-remaining'}" data-sidebar-rem-wrap>
          <span>Est. remaining budget</span>
          <strong data-sidebar-rem>${money.format(budgetPhp - (lowestCost || firstEst.totalExpenses))}</strong>
        </div>
        <small>Default planning baseline: ${defaultParticipants} participants · ${money.format(budgetPhp)} budget.</small>
      </div>

      <div class="voting-results-card" data-voting-panel>
        <div class="panel-head">
          <h3>${resortIcons.check} Voting Status</h3>
          <span class="badge badge-phase">${esc(state.toUpperCase())}</span>
        </div>
        ${results ? `
          <div class="vote-meter">
            <div class="vote-meter-head">
              <strong>${totalVotes}${eligibleVoters ? ` / ${eligibleVoters} voted` : ' votes'}</strong>
              <span>${eligibleVoters ? `${participationPct}%` : ''}</span>
            </div>
            <div class="vote-bar"><span style="width:${eligibleVoters ? participationPct : 100}%"></span></div>
            ${eligibleVoters ? `<small>${Math.max(0, eligibleVoters - totalVotes)} remaining eligible voters</small>` : ''}
          </div>
          <ul class="rank-list">
            ${rankedOptions.map(opt => {
              const g = buildGallery(opt);
              const v = Number(opt.votes) || 0;
              const pct = totalVotes > 0 ? Math.round((v / totalVotes) * 100) : 0;
              return `<li class="rank-item">
                <img class="rank-thumb" src="${esc(g[0].src)}" alt="${esc(opt.title)}" loading="lazy">
                <div class="rank-meta">
                  <div class="rank-meta-top"><strong>${esc(opt.title)}</strong><span>${v} · ${pct}%</span></div>
                  <div class="vote-bar"><span style="width:${pct}%"></span></div>
                </div>
              </li>`;
            }).join('')}
          </ul>` : `<p class="panel-sub">${state === 'draft' ? 'Voting is in draft mode. Participants can browse options and estimates while waiting for voting to open.' : 'Aggregate vote totals stay hidden until voting closes (with at least 3 ballots) or live totals are enabled by the organizer.'}</p>`}
      </div>
    </aside>` : '';

  const adminPanel = adminView ? `
    <div class="resort-admin-bar">
      <div class="links">
        ${state !== 'open' && options.filter(o => o.visible !== false).length >= 2 ? '<form method="post" action="/admin/venue-vote/phase"><button name="phase" value="open">Open venue voting</button></form>' : ''}
        ${state === 'open' ? '<form method="post" action="/admin/venue-vote/phase"><button name="phase" value="closed">Close voting &amp; release results</button></form>' : ''}
        <form method="post" action="/admin/venue-vote/phase"><button class="quiet" name="phase" value="reset">Reset poll &amp; votes</button></form>
      </div>
      <details class="question-builder">
        <summary>Poll &amp; budget settings</summary>
        <form method="post" action="/admin/venue-settings">
          <div class="option-fields">
            <label>Default event budget (PHP) <input required type="number" name="budget_php" min="0" max="9999999" step="100" value="${budgetPhp}"></label>
            <label>Default participants <input required type="number" name="default_participants" min="1" max="500" value="${defaultParticipants}"></label>
            <label>Default cottages <input required type="number" name="default_cottages" min="0" max="50" value="${defaultCottages}"></label>
            <label>Poll deadline (Philippine time) <input type="datetime-local" name="deadline" value="${esc(deadlineInput)}"></label>
          </div>
          <label class="vote-choice"><input type="checkbox" name="show_live_totals" ${showLiveTotals ? 'checked' : ''}> Show aggregate vote counts while poll is open (requires 3+ votes)</label>
          <button>Save poll settings</button>
        </form>
      </details>
      <details class="question-builder">
        <summary>Add another resort option</summary>
        <form method="post" action="/admin/venue-options/edit" enctype="multipart/form-data">
          <div class="option-fields">
            <label>Resort name <input required name="title" maxlength="120"></label>
            <label>Location <input required name="location" maxlength="180"></label>
            <label>Entrance fee per person (PHP) <input required name="entrance" type="number" min="0" max="99999999.99" step="0.01"></label>
            <label>Rate status <select name="rate_status"><option value="estimated">Estimated</option><option value="verified">Verified</option></select></label>
          </div>
          <label>Cottage options (e.g. Small: 500 (6 pax), Medium: 800 (10 pax)) <input name="cottage_options" placeholder="500, 800, 1200"></label>
          <label>Amenities (comma-separated) <input name="amenities" placeholder="Swimming pool, Cottages, Beachfront"></label>
          <div class="option-fields">
            <label>Google Maps URL <input name="maps_url" type="url" placeholder="https://www.google.com/maps/..."></label>
            <label>Official Facebook / Source URL <input name="source_url" type="url" placeholder="https://www.facebook.com/..."></label>
          </div>
          <label>Contact &amp; hours <input name="contact_info" maxlength="240"></label>
          <label>Details <textarea name="details" maxlength="1500" rows="3"></textarea></label>
          <label>Cover photo (JPG, PNG, or WebP) <input type="file" name="photo" accept="image/jpeg,image/png,image/webp"></label>
          <label class="vote-choice"><input type="checkbox" name="visible" checked> Visible to participants</label>
          <button>Add resort option</button>
        </form>
      </details>
    </div>` : '';

  const modalMarkup = `
    <dialog class="resort-modal" data-resort-modal aria-label="Resort details">
      <div class="resort-modal-shell">
        <div class="resort-modal-head">
          <div>
            <h2 data-modal-title>Resort Details</h2>
            <p class="option-location resort-pin" data-modal-location></p>
          </div>
          <button type="button" class="icon-btn" data-modal-close aria-label="Close modal">${resortIcons.close}</button>
        </div>
        <div class="resort-modal-body">
          <div class="resort-carousel" data-carousel>
            <img src="" alt="" data-carousel-img>
            <button type="button" class="carousel-nav carousel-prev" data-carousel-prev aria-label="Previous photo">${resortIcons.prev}</button>
            <button type="button" class="carousel-nav carousel-next" data-carousel-next aria-label="Next photo">${resortIcons.next}</button>
            <div class="carousel-caption" data-carousel-caption></div>
            <div class="carousel-dots" data-carousel-dots></div>
          </div>
          <p class="rate-disclaimer">Rates are estimated and subject to confirmation.</p>
          <p data-modal-details></p>
          <p class="resort-contact" data-modal-contact></p>
          <div class="links" data-modal-links></div>
          <div class="modal-section">
            <h3>Amenities</h3>
            <ul class="amenity-list" data-modal-amenities></ul>
          </div>
          <div class="modal-section modal-calc">
            <h3>Estimated Group Expenses</h3>
            <div class="option-fields">
              <label>Cottage tier <select data-modal-cottage-select></select></label>
              <label>Number of cottages <input type="number" min="0" max="50" value="${defaultCottages}" data-modal-cottages></label>
              <label>Participants <input type="number" min="1" max="500" value="${initialParticipants}" data-modal-participants></label>
              <label>Event budget (PHP) <input type="number" min="0" max="9999999" step="100" value="${budgetPhp}" data-modal-budget></label>
            </div>
            <dl class="report-list" data-modal-breakdown></dl>
          </div>
          <div class="modal-vote-wrap" data-modal-vote-wrap>
            <form method="post" action="/app/venue-vote">
              <input type="hidden" name="id" value="" data-modal-vote-id>
              <button data-modal-vote-btn>Vote for this resort</button>
            </form>
          </div>
        </div>
      </div>
    </dialog>
    <dialog class="resort-lightbox" data-resort-lightbox aria-label="Enlarged resort photo">
      <button type="button" class="icon-btn lightbox-close" data-lightbox-close aria-label="Close enlarged photo">${resortIcons.close}</button>
      <img src="" alt="" data-lightbox-img>
      <p data-lightbox-caption></p>
    </dialog>
    <script src="/resorts-client.js" defer></script>`;

  const finalizedBanner = finalizedOption
    ? `<div class="finalized-banner" role="status">${resortIcons.check} <strong>Official Outing Venue: ${esc(finalizedOption.title)}</strong> · ${esc(finalizedOption.location)}</div>`
    : '';

  const gridMarkup = showBallotRadios
    ? `<form action="/app/venue-vote" method="post"><div class="resort-cards-grid" data-resort-grid>${cards}</div>
       <small>Your choice is anonymous in Gatherly. You can change your vote while the poll is open.</small>
       <button>Submit venue vote</button></form>`
    : `<div class="resort-cards-grid" data-resort-grid>${cards || '<p>No venue options available yet.</p>'}</div>`;

  return `<section class="card" id="venue-options">
    <div class="resort-section-head">
      <div>
        <h2>Resort Selection &amp; Voting</h2>
        <p>${esc(descriptions[state] ?? descriptions.draft)}</p>
        ${deadlineText ? `<small>${esc(deadlineText)}</small>` : ''}
      </div>
      <span class="badge badge-phase">${esc(state.toUpperCase())}</span>
    </div>
    <p class="rate-disclaimer">Rates are estimated and subject to confirmation.</p>
    ${notice ? `<p role="status">${esc(notice)}</p>` : ''}
    ${finalizedBanner}
    ${kpiGrid}
    ${filterBar}
    <div class="resort-workspace">
      <div class="resort-main-col" data-resort-main>${gridMarkup}</div>
      ${sidebar}
    </div>
    ${adminPanel}
    ${modalMarkup}
  </section>`;
}
