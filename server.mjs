import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const members = [
  { id: 'demo', name: 'Alex Rivera' },
  { id: 'maya', name: 'Maya Santos' },
  { id: 'nico', name: 'Nico Reyes' },
  { id: 'sam', name: 'Sam Cruz' },
];
const votes = new Map([
  ['maya', { status: 'Going', visibility: 'members', reason: '' }],
  ['nico', { status: 'Going', visibility: 'private', reason: '' }],
  ['sam', { status: 'Undecided', visibility: 'private', reason: 'May klase pa ako.' }],
]);
const statuses = ['Going', 'Undecided', 'Pass'];
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

export function summarize(roster, responses) {
  const counts = { Going: 0, Undecided: 0, Pass: 0, 'No response': 0 };
  const publicGoing = [];
  for (const member of roster) {
    const response = responses.get(member.id);
    counts[response?.status ?? 'No response']++;
    if (response?.status === 'Going' && response.visibility === 'members') {
      publicGoing.push(member.name);
    }
  }
  return { counts, publicGoing };
}

export function validateResponse(form) {
  const status = form.get('status');
  const visibility = form.get('visibility');
  const reason = (form.get('reason') ?? '').trim();
  if (!statuses.includes(status)) return { error: 'Choose an attendance option.' };
  if (!['private', 'members'].includes(visibility)) return { error: 'Choose who can see your RSVP.' };
  if (status !== 'Going' && (!reason || reason.length > 500)) {
    return { error: 'Enter a reason between 1 and 500 characters. Tagalog is welcome.' };
  }
  return { status, visibility, reason: status === 'Going' ? '' : reason };
}

const icons = {
  brand: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>',
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5"/></svg>',
  compass: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>',
  wallet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="3"/><path d="M16 12h4"/></svg>',
  camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h3l2-2h6l2 2h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  radio: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="2"/><path d="M16.24 7.76a6 6 0 0 1 0 8.49m-8.48-.01a6 6 0 0 1 0-8.49m11.31-2.82a10 10 0 0 1 0 14.14m-14.14 0a10 10 0 0 1 0-14.14"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6l8-4z"/></svg>',
  menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
  chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>',
  logout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>',
};

function navSections(portal, live, canAdmin = false) {
  const isAdmin = portal === 'admin';
  if (!live) {
    return [
      {
        title: 'Demo portals',
        items: [
          { href: '/app', label: 'My outing', icon: icons.home },
          { href: '/admin', label: 'Admin demo', icon: icons.shield },
        ],
      },
    ];
  }
  const sections = [
    {
      title: 'Overview',
      items: [
        ...(isAdmin
          ? [{ href: '/admin', label: 'Admin dashboard', icon: icons.shield }]
          : [{ href: '/app', label: 'My outing', icon: icons.home }]),
        { href: isAdmin ? '/admin/attendance' : '/attendance', label: 'Attendance & Participants', icon: icons.home },
        { href: isAdmin ? '/admin/venues' : '/venues', label: 'Venue & Voting', icon: icons.compass },
        { href: isAdmin ? '/admin/itinerary' : '/itinerary', label: 'Itinerary & Schedule', icon: icons.compass },
        { href: isAdmin ? '/admin/reminders' : '/reminders', label: 'Reminders & inbox', icon: icons.radio },
        { href: isAdmin ? '/admin/live' : '/live', label: 'Live outing', icon: icons.radio },
      ],
    },
    {
      title: 'Planning & Activities',
      items: [
        { href: isAdmin ? '/admin/consultation' : '/consultation', label: 'Polls & suggestions', icon: icons.compass },
        { href: isAdmin ? '/admin/forms' : '/forms', label: 'Forms & surveys', icon: icons.compass },
        { href: isAdmin ? '/admin/activities' : '/activities', label: 'Activities', icon: icons.compass },
        { href: isAdmin ? '/admin/activity-plans' : '/activity-plans', label: 'Overnight & videoke', icon: icons.compass },
        { href: isAdmin ? '/admin/event-tools' : '/event-tools', label: 'Drinks, games & prizes', icon: icons.compass },
        { href: isAdmin ? '/admin/tournaments' : '/tournaments', label: 'Tournaments', icon: icons.compass },
      ],
    },
    {
      title: 'Logistics & Prep',
      items: [
        { href: '/rides', label: 'Rides & pasakay', icon: icons.compass },
        { href: '/food', label: 'Food groups', icon: icons.compass },
        { href: isAdmin ? '/admin/preparation' : '/preparation', label: 'Preparation & gear', icon: icons.compass },
      ],
    },
    {
      title: 'Finance',
      items: [
        { href: isAdmin ? '/admin/finance' : '/finance', label: 'Budget & Finance', icon: icons.wallet },
        { href: isAdmin ? '/admin/wallet' : '/wallet', label: isAdmin ? 'GCash collections' : 'My wallet', icon: icons.wallet },
        { href: '/expenses', label: 'Shared expenses', icon: icons.wallet },
        { href: '/settlements', label: 'Settlements', icon: icons.wallet },
        { href: isAdmin ? '/admin/refunds' : '/refunds', label: 'Refunds', icon: icons.wallet },
        ...(isAdmin ? [{ href: '/admin/cash', label: 'Cash ledger', icon: icons.wallet }] : []),
      ],
    },
    {
      title: 'Memories',
      items: [
        { href: '/gallery', label: 'Gallery', icon: icons.camera },
        { href: '/recap', label: 'Recap studio', icon: icons.camera },
        { href: isAdmin ? '/admin/archive' : '/archive', label: 'Event archive', icon: icons.camera },
      ],
    },
  ];
  if (isAdmin) {
    sections.push({
      title: 'Administration',
      items: [
        { href: '/admin/event-settings', label: 'Event settings', icon: icons.shield },
        { href: '/admin/assignments', label: 'Committees & tasks', icon: icons.shield },
        { href: '/admin/targeted', label: 'Targeted alerts', icon: icons.shield },
        { href: '/admin/reports', label: 'Reports & CSV', icon: icons.shield },
        { href: '/app', label: 'Participant view', icon: icons.home },
      ],
    });
  } else if (canAdmin) {
    sections.push({
      title: 'Organizer',
      items: [{ href: '/admin', label: 'Switch to Admin portal', icon: icons.shield }],
    });
  }
  return sections;
}

export function layout(title, content, portal = '', live = false, canAdmin = portal === 'admin') {
  const isAdmin = portal === 'admin';
  const sections = navSections(portal, live, canAdmin);

  const desktopNav = live
    ? `<nav class="desktop-nav" aria-label="Portal navigation">
        <a class="nav-link" href="${isAdmin ? '/admin' : '/app'}" ${portal ? 'aria-current="page"' : ''}>${isAdmin ? icons.shield : icons.home}<span>${isAdmin ? 'Admin' : 'Home'}</span></a>
        <a class="nav-link" href="${isAdmin ? '/admin/attendance' : '/attendance'}">${icons.radio}<span>Attendance</span></a>
        <a class="nav-link" href="${isAdmin ? '/admin/venues' : '/venues'}">${icons.compass}<span>Venues</span></a>
        <a class="nav-link" href="${isAdmin ? '/admin/itinerary' : '/itinerary'}">${icons.compass}<span>Itinerary</span></a>
        <details class="nav-group"><summary>${icons.compass}<span>Plan</span>${icons.chevron}</summary>
          <div class="nav-dropdown">
            <span class="nav-dropdown-label">Planning &amp; Fun</span>
            <a href="${isAdmin ? '/admin/consultation' : '/consultation'}">Polls &amp; suggestions</a>
            <a href="${isAdmin ? '/admin/forms' : '/forms'}">Forms &amp; surveys</a>
            <a href="${isAdmin ? '/admin/activities' : '/activities'}">Activities</a>
            <a href="${isAdmin ? '/admin/activity-plans' : '/activity-plans'}">Overnight &amp; videoke</a>
            <a href="${isAdmin ? '/admin/event-tools' : '/event-tools'}">Drinks, games &amp; prizes</a>
            <a href="${isAdmin ? '/admin/tournaments' : '/tournaments'}">Tournaments</a>
            <span class="nav-dropdown-label">Logistics</span>
            <a href="/rides">Rides &amp; pasakay</a>
            <a href="/food">Food groups</a>
            <a href="${isAdmin ? '/admin/preparation' : '/preparation'}">Preparation &amp; gear</a>
          </div>
        </details>
        <details class="nav-group"><summary>${icons.wallet}<span>${isAdmin ? 'Finance' : 'Wallet'}</span>${icons.chevron}</summary>
          <div class="nav-dropdown">
            <span class="nav-dropdown-label">Money &amp; Ledger</span>
            <a href="${isAdmin ? '/admin/finance' : '/finance'}">Budget &amp; Finance</a>
            <a href="${isAdmin ? '/admin/wallet' : '/wallet'}">${isAdmin ? 'GCash collections' : 'My wallet'}</a>
            <a href="/expenses">Shared expenses</a>
            <a href="/settlements">Settlements</a>
            <a href="${isAdmin ? '/admin/refunds' : '/refunds'}">Refunds</a>
            ${isAdmin ? '<a href="/admin/cash">Cash ledger</a><a href="/admin/reports">Reports &amp; CSV</a>' : ''}
          </div>
        </details>
        <details class="nav-group"><summary>${icons.camera}<span>Event</span>${icons.chevron}</summary>
          <div class="nav-dropdown">
            <span class="nav-dropdown-label">Live &amp; Memories</span>
            <a href="${isAdmin ? '/admin/live' : '/live'}">Live outing</a>
            <a href="${isAdmin ? '/admin/reminders' : '/reminders'}">Reminders &amp; inbox</a>
            <a href="/gallery">Gallery</a>
            <a href="/recap">Recap studio</a>
            <a href="${isAdmin ? '/admin/archive' : '/archive'}">Event archive</a>
            ${isAdmin ? '<span class="nav-dropdown-label">Admin Tools</span><a href="/admin/event-settings">Event settings</a><a href="/admin/assignments">Committees &amp; tasks</a><a href="/admin/targeted">Targeted alerts</a>' : ''}
          </div>
        </details>
        ${isAdmin ? `<a class="nav-link" href="/app">${icons.home}<span>User view</span></a>` : canAdmin ? `<a class="nav-link" href="/admin">${icons.shield}<span>Admin</span></a>` : ''}
      </nav>`
    : `<nav class="desktop-nav" aria-label="Portal navigation">
        <a class="nav-link" href="/app" ${portal === 'app' ? 'aria-current="page"' : ''}>${icons.home}<span>My outing</span></a>
        <a class="nav-link" href="/admin" ${portal === 'admin' ? 'aria-current="page"' : ''}>${icons.shield}<span>Admin demo</span></a>
      </nav>`;

  const mobileDock = live
    ? `<nav class="mobile-dock" aria-label="Mobile navigation">
        <a class="dock-item" href="${isAdmin ? '/admin' : '/app'}">${isAdmin ? icons.shield : icons.home}<span>${isAdmin ? 'Admin' : 'Home'}</span></a>
        <a class="dock-item" href="${isAdmin ? '/admin/attendance' : '/attendance'}">${icons.radio}<span>Attendance</span></a>
        <a class="dock-item" href="${isAdmin ? '/admin/venues' : '/venues'}">${icons.compass}<span>Venue</span></a>
        <a class="dock-item" href="${isAdmin ? '/admin/finance' : '/finance'}">${icons.wallet}<span>Finance</span></a>
        <button type="button" class="dock-item" data-drawer-open aria-expanded="false" aria-controls="mobile-drawer">${icons.menu}<span>More</span></button>
      </nav>`
    : `<nav class="mobile-dock" aria-label="Mobile navigation">
        <a class="dock-item" href="/">${icons.brand}<span>Start</span></a>
        <a class="dock-item" href="/app">${icons.home}<span>Outing</span></a>
        <a class="dock-item" href="/admin">${icons.shield}<span>Admin</span></a>
        <button type="button" class="dock-item" data-theme-toggle data-compact="true" aria-label="Toggle theme"></button>
        <button type="button" class="dock-item" data-drawer-open aria-expanded="false" aria-controls="mobile-drawer">${icons.menu}<span>Menu</span></button>
      </nav>`;

  const drawerMarkup = `<div class="nav-backdrop" data-nav-backdrop></div>
    <aside id="mobile-drawer" class="nav-drawer" data-nav-drawer aria-label="All modules" aria-hidden="true">
      <div class="drawer-head">
        <span class="drawer-title">Gatherly navigation</span>
        <button type="button" class="icon-btn" data-drawer-close aria-label="Close menu">${icons.close}</button>
      </div>
      <div class="drawer-body">
        ${sections.map(section => `<div class="drawer-section">
          <span class="drawer-section-title">${section.title}</span>
          ${section.items.map(item => `<a class="drawer-link" href="${item.href}">${item.icon}<span>${item.label}</span></a>`).join('')}
        </div>`).join('')}
      </div>
      <div class="drawer-foot">
        <button type="button" class="icon-btn" data-theme-toggle>Theme</button>
        ${live ? `<form action="/logout" method="post"><button class="icon-btn">${icons.logout}<span>Sign out</span></button></form>` : ''}
      </div>
    </aside>`;

  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
  <title>${title} | Gatherly</title><link rel="stylesheet" href="/style.css">
  <link rel="manifest" href="/manifest.webmanifest"><script src="/theme.js"></script><link id="tailwind" rel="stylesheet" href="/tailwind.generated.css"></head>
  <body><header class="site-header ${isAdmin ? 'is-admin-header' : ''}"><a href="${isAdmin ? '/admin' : live ? '/app' : '/'}" class="brand"><span class="brand-mark">${icons.brand}</span><span>gatherly<span class="brand-dot" aria-hidden="true">.</span></span>${isAdmin && live ? '<span class="portal-pill">Admin</span>' : ''}</a>
  ${desktopNav}
  <div class="header-actions">
    <button type="button" class="icon-btn theme-toggle" data-theme-toggle>Dark</button>
    ${live ? `<form class="desktop-only" action="/logout" method="post"><button class="icon-btn">${icons.logout}<span>Sign out</span></button></form>` : ''}
    <button type="button" class="icon-btn menu-trigger" data-drawer-open aria-label="Open menu" aria-expanded="false" aria-controls="mobile-drawer">${icons.menu}</button>
  </div></header>
  ${drawerMarkup}
  <main>${live ? '' : '<div class="demo">Local demo · Sample event and members · Changes reset on restart</div>'}
  ${content}</main>${mobileDock}</body></html>`;
}

function counters(counts) {
  return `<dl class="stats">${Object.entries(counts).map(([status, count]) =>
    `<div><dt>${status}</dt><dd>${count}</dd></div>`).join('')}</dl>`;
}

export function participant(error = '', saved = false, draft, data) {
  const { counts, publicGoing } = data?.summary ?? summarize(data?.roster ?? members, data?.responses ?? votes);
  const own = draft ?? (data ? data.responses.get(data.viewer.id) : votes.get('demo'));
  const topHero = data?.dashboard ?? `<section class="hero"><h1>Weekend getaway</h1>
  <p>${escape(data?.venueLabel || 'Date and venue to be decided')}</p>${counters(counts)}</section>`;
  return layout('My outing', `
  ${topHero}
  <div class="columns" id="rsvp-card"><section class="card"><h2>Sasama ka ba?</h2>
  ${error ? `<p role="alert" class="error">${escape(error)}</p>` : ''}
  ${saved ? '<p role="status">RSVP saved.</p>' : ''}
  <form method="post" action="/app/rsvp">
  <fieldset><legend>Your response</legend><div class="choices">
  ${statuses.map(status => `<label><input type="radio" name="status" value="${status}" required
  ${own?.status === status ? 'checked' : ''}> ${status}</label>`).join('')}</div></fieldset>
  <label for="reason">Reason for Undecided or Pass</label>
  <textarea id="reason" name="reason" maxlength="500" rows="3" aria-describedby="reason-help">${escape(own?.reason)}</textarea>
  <small id="reason-help">Tagalog or Taglish is welcome. Your reason is private to you and authorized admins.</small>
  <label for="visibility">Who can see your response?</label>
  <select id="visibility" name="visibility">
    <option value="private" ${own?.visibility !== 'members' ? 'selected' : ''}>Only me and authorized admins</option>
    <option value="members" ${own?.visibility === 'members' ? 'selected' : ''}>Share with event members</option>
  </select>
  <button>Save RSVP</button></form></section>
  <section class="card"><h2>Members sharing their attendance</h2>
  <p>Going includes members who keep their attendance private.</p>
  ${publicGoing.length ? `<ul class="member-pills">${publicGoing.map(name => `<li>${escape(name)}</li>`).join('')}</ul>`
  : '<p>Some attendees may have chosen private attendance.</p>'}</section></div>${data?.planning ?? ''}`, 'app', Boolean(data), Boolean(data?.viewer?.role === 'admin'));
}

export function admin(data) {
  const { counts } = data?.summary ?? summarize(data?.roster ?? members, data?.responses ?? votes);
  const topHero = data?.dashboard ?? `<section class="hero"><h1>Attendance overview</h1>
  <p>${data ? 'Organizer portal' : 'Sample organizer portal'} · Weekend getaway</p>${counters(counts)}</section>`;
  return layout(data ? 'Admin' : 'Admin demo', `${topHero}
  ${data?.planning ?? ''}<section class="card" id="event-roster"><h2>Event roster</h2><div class="table"><table><thead><tr><th scope="col">Member</th>
  <th scope="col">RSVP</th><th scope="col">Visibility</th><th scope="col">Reason</th>${data ? '<th scope="col">Access</th>' : ''}</tr></thead><tbody>
  ${(data?.all ?? members).map(member => {
    const response = (data?.responses ?? votes).get(member.id);
    return `<tr><th scope="row">${escape(member.name)}</th><td>${response?.status ?? 'No response'}</td>
    <td>${response?.visibility ?? '—'}</td><td>${escape(response?.reason || '—')}</td>${data ? accessCell(member) : ''}</tr>`;
  }).join('')}</tbody></table></div></section>`, 'admin', Boolean(data));
}

export function send(res, status, content, type = 'text/html') {
  res.writeHead(status, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'" });
  res.end(content);
}

const styles = new Set([
  '/style.css', '/tailwind.generated.css', '/theme.js', '/forms-client.js', '/resorts-client.js', '/onboarding-client.js', '/dashboard-client.js', '/attendance-client.js', '/itinerary-client.js', '/finance-client.js', '/voting-client.js',
  '/push-client.js', '/sw.js', '/manifest.webmanifest', '/gatherly-icon.png', '/gatherly-icon-512.png',
  '/data/marinduque-locations.json',
  '/resorts/hero-banner.svg', '/resorts/freedom-eco.svg', '/resorts/pinkys-taha.svg', '/resorts/sunflower-farm.svg', '/resorts/amls-resort.svg',
]);

export async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  if (req.method === 'GET' && styles.has(url.pathname)) {
    if(url.pathname.endsWith('.png')){
      const bytes=await readFile(new URL('./public'+url.pathname,import.meta.url));
      res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'public, max-age=86400','X-Content-Type-Options':'nosniff'});
      return res.end(bytes);
    }
    const css = await readFile(new URL(`./public${url.pathname}`, import.meta.url), 'utf8').catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return '';
    });
    const mime = url.pathname.endsWith('.js')
      ? 'text/javascript'
      : url.pathname.endsWith('.webmanifest')
        ? 'application/manifest+json'
        : url.pathname.endsWith('.json')
          ? 'application/json'
          : url.pathname.endsWith('.svg')
            ? 'image/svg+xml'
            : 'text/css';
    return send(res, 200, css, mime);
  }
  if (req.method === 'GET' && url.pathname === '/') {
    return send(res, 200, layout('Gatherly', `<section class="hero intro">
    <h1>Plan your next outing together.</h1>
    <p>Good plans. Great company. Better memories. Open the participant view to respond, or explore how an organizer manages the roster.</p>
    <div class="links"><a class="button" href="/app">Open my outing</a>
    <a class="secondary" href="/admin">View admin demo</a></div></section>`));
  }
  if (req.method === 'GET' && url.pathname === '/app') return send(res, 200, participant('', url.searchParams.get('saved') === '1'));
  if (req.method === 'GET' && url.pathname === '/admin') return send(res, 200, admin());
  if (req.method === 'POST' && url.pathname === '/app/rsvp') {
    const origin = req.headers.origin;
    if (origin && origin !== `http://${req.headers.host}`) return send(res, 403, 'Forbidden', 'text/plain');
    if (!req.headers['content-type']?.startsWith('application/x-www-form-urlencoded')) {
      return send(res, 415, 'Unsupported form type', 'text/plain');
    }
    let body = '';
    for await (const chunk of req) {
      body += chunk;
      if (Buffer.byteLength(body) > 8192) return send(res, 413, 'Form too large', 'text/plain');
    }
    const form = new URLSearchParams(body);
    const result = validateResponse(form);
    if (result.error) return send(res, 422, participant(result.error, false, Object.fromEntries(form)));
    votes.set('demo', result);
    res.writeHead(303, { Location: '/app?saved=1' });
    return res.end();
  }
  return send(res, 404, layout('Page not found', '<section class="card"><h1>Page not found</h1><a href="/">Go home</a></section>'));
}

export function createDemoServer() {
  return createServer((req, res) => handle(req, res).catch(error => {
    console.error(error);
    if (!res.headersSent) send(res, 500, 'Something went wrong.', 'text/plain');
    else res.end();
  }));
}


function accessCell(member) {
  if (member.role === 'admin') return '<td>Admin</td>';
  return `<td><form action="/admin/access" method="post">
    <input type="hidden" name="id" value="${member.id}">
    <label for="access-${member.id}">Access for ${escape(member.name)}</label>
    <select id="access-${member.id}" name="state">${['pending','active','blocked'].map(state =>
      `<option ${state === member.state ? 'selected' : ''}>${state}</option>`).join('')}</select>
    <button>Update access</button></form></td>`;
}










