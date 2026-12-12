import { attendanceCsv, attendancePage, validateAttendanceSettings, validateAttendanceSubmission } from './attendance.mjs';
import { itineraryPage, validateItineraryItem, validateSuggestion } from './itinerary.mjs';
import { budgetFinancePage, financeReportCsv, parsePhpToCentavos, validateBudgetConfig, validateExpenseInput, validatePaymentInput } from './budget-finance.mjs';
import { simplifiedDashboardPage } from './dashboard.mjs';
import { archivePage, assignmentsAction, assignmentsPage, eventAction, moduleFor, privateInbox, settingsPage, targetAction, targetedPage } from './admin-event.mjs';
import { ballotAnswers, formDraft, formsPage } from './forms-builder.mjs';
import { cashCsv, cashPage, controlInput, livePage, tournamentsPage } from './live-tools.mjs';
import { pushEndpoint, startPushWorker } from './push.mjs';
import { recapJob, recapPage, startRecap } from './recap.mjs';
import { randomUUID } from 'node:crypto';
import { calendar, galleryFields, galleryPage, optimizeGalleryPhoto, remindersPage, reportCsv, reportPage } from './event-records.mjs';
import { funInput, funPage } from './event-tools.mjs';
import { plansInput, plansPage } from './activity-plans.mjs';
import { prepAction, prepPage } from './preparation.mjs';
import { foodPage, operationsInput, ridesPage } from './operations.mjs';
import { recordAction, refundsPage, settlementsPage } from './records.mjs';
import { expenseInput, expensesPage } from './expenses.mjs';
import { financeUuid, financesInput, walletPage } from './finance.mjs';
import { activitiesPage, activityReply, createActivity } from './activities.mjs';
import { consultationAction, consultationPage } from './consultation.mjs';
import { itineraryInput, optionInput, planning, resortPhotoUploadInput, resortSettingsInput, resortUpsertInput, venueInput, venuePoll } from './planning.mjs';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { handle, layout, send, validateResponse } from './server.mjs';

try { process.loadEnvFile(); } catch (error) { if (error.code !== 'ENOENT') throw error; }
const { SUPABASE_URL: project, SUPABASE_PUBLISHABLE_KEY: key } = process.env;
if (project && !/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(project)) {
  throw new Error('SUPABASE_URL must be the HTTPS Supabase project URL.');
}

async function api(path, { token, body, merge = false, method } = {}) {
  const response = await fetch(project.replace(/\/$/, '') + path, {
    method: method ?? (body === undefined ? 'GET' : 'POST'),
    headers: {
      apikey: key,
      ...(token && { Authorization: 'Bearer ' + token }),
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
      ...(merge && { Prefer: 'resolution=merge-duplicates' }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) {
    const failure = await response.json().catch(() => ({}));
    const code = typeof failure.code === 'string' && /^[a-zA-Z0-9_]{1,60}$/.test(failure.code) ? failure.code : 'unknown';
    throw Object.assign(new Error('Supabase request failed (' + response.status + ', ' + code + ') at ' + path.split('?')[0]), { status: response.status });
  }
  const content = await response.text();
  return content ? JSON.parse(content) : null;
}
async function storage(token,path,bytes){
  return fetch(project.replace(/\/$/,'')+'/storage/v1/object/'+path,{
    method:bytes?'POST':'GET',
    headers:{apikey:key,Authorization:'Bearer '+token,...(bytes&&{'Content-Type':'image/webp','x-upsert':'false'})},
    ...(bytes&&{body:bytes}),signal:AbortSignal.timeout(25000),
  });
}
const rest = '/rest/v1/';
const rpc = (name, token, body = {}) => api(rest + 'rpc/gatherly_' + name, { token, body });
const cookie = (value, maxAge, secure = false) =>
  `gatherly_session=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;

function redirect(res, path, session) {
  res.writeHead(303, { Location: path, 'Cache-Control': 'no-store', ...(session && { 'Set-Cookie': session }) });
  res.end();
}
function page(res, status, title, body) {
  const mark = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>';
  return send(res, status, `<!doctype html><html lang="en"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${title} | Gatherly</title>
  <link rel="stylesheet" href="/style.css"><script src="/theme.js"></script></head><body><header class="site-header"><a class="brand" href="/"><span class="brand-mark">${mark}</span><span>gatherly<span class="brand-dot" aria-hidden="true">.</span></span></a><div class="header-actions"><button type="button" class="icon-btn theme-toggle" data-theme-toggle>Dark</button></div></header>
  <main class="auth-main"><section class="card auth-card"><h1>${title}</h1>${body}</section></main></body></html>`);
}
const eyeOpen = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
const userIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>';
const shieldIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6l8-4z"/></svg>';

const escHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' })[c]);
const closeIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';

const authForm = (mode, notice = '') => `${mode === 'login' ? `<div class="role-switcher" data-role-switcher role="tablist" aria-label="Choose portal">
    <span class="role-glider" aria-hidden="true"></span>
    <button type="button" class="role-tab is-active" role="tab" aria-selected="true" data-role-choice="user">${userIcon}<span>Member</span></button>
    <button type="button" class="role-tab" role="tab" aria-selected="false" data-role-choice="admin">${shieldIcon}<span>Admin</span></button>
  </div>` : ''}
  ${notice ? `<p role="status">${escHtml(notice)}</p>` : ''}
  <p class="auth-subtitle" data-auth-subtitle>${mode === 'register' ? 'Create your member account to join the outing.' : 'Sign in to check your outing, vote on resorts, and track your wallet.'}</p>
  <form method="post" action="/${mode}">
  ${mode === 'login' ? '<input type="hidden" name="portal" value="user" data-role-input>' : ''}
  <label>Email
  <input required name="email" type="email" maxlength="254" autocomplete="email" placeholder="you@example.com"></label>
  <label>Password
  <span class="password-wrap"><input required name="password" type="password" minlength="12" maxlength="128"
    autocomplete="${mode === 'register' ? 'new-password' : 'current-password'}" placeholder="At least 12 characters" data-password-input>
    <button type="button" class="password-toggle" data-password-toggle aria-label="Show password" aria-pressed="false">${eyeOpen}</button></span></label>
  <button class="auth-submit" data-auth-submit>${mode === 'register' ? 'Create account' : 'Sign in as Member'}</button></form>
  <p class="auth-switch" data-auth-switch>${mode === 'register' ? 'Already have an account?' : 'New to Gatherly?'} <a href="/${mode === 'register' ? 'login' : 'register'}">${mode === 'register' ? 'Sign in' : 'Create an account'}</a></p>`;

const otpModal = (email = '', notice = '', error = '') => `
  <dialog class="otp-modal" data-otp-modal="open" aria-label="Verify your email">
    <div class="resort-modal-shell">
      <div class="resort-modal-head">
        <div>
          <h2>Verify your email</h2>
          <p class="option-location">Enter the verification code sent to <strong>${escHtml(email || 'your email')}</strong>.</p>
        </div>
        <button type="button" class="icon-btn" data-otp-close aria-label="Close verification modal">${closeIcon}</button>
      </div>
      <div class="resort-modal-body">
        ${error ? `<p role="alert" class="error">${escHtml(error)}</p>` : ''}
        ${notice ? `<p role="status">${escHtml(notice)}</p>` : ''}
        <form method="post" action="/verify-email">
          <label>Email <input required name="email" type="email" maxlength="254" autocomplete="email" value="${escHtml(email)}" placeholder="you@example.com"></label>
          <label>Verification code <input required name="token" class="otp-input" inputmode="numeric" autocomplete="one-time-code" maxlength="12" pattern="[0-9]{4,12}" placeholder="123456" data-otp-input></label>
          <button class="auth-submit">Verify &amp; Go to Sign in</button>
        </form>
        <form method="post" action="/verify-email/resend" class="resend-form">
          <input type="hidden" name="email" value="${escHtml(email)}">
          <button class="quiet auth-submit">Resend verification code</button>
        </form>
      </div>
    </div>
  </dialog>`;

const signout = '<form method="post" action="/logout"><button>Sign out</button></form>';
const profile = `<p class="auth-subtitle">Complete your details first so we can coordinate rides, attendance, and updates.</p>
  <form method="post" action="/onboarding">
  <label>Full name <input required name="full_name" maxlength="120" placeholder="Juan Dela Cruz" autocomplete="name"></label>
  <label>Contact number <input required name="contact" type="tel" maxlength="120" placeholder="09XX XXX XXXX" autocomplete="tel"></label>
  <div class="location-picker" data-location-picker>
    <label>Search starting location (Marinduque)
      <input type="search" placeholder="Search barangay or municipality (e.g. Bunganay, Boac)" autocomplete="off" data-loc-search></label>
    <ul class="location-results" data-loc-results hidden></ul>
    <div class="option-fields">
      <label>Municipality <select required data-loc-mun><option value="">Loading Marinduque…</option></select></label>
      <label data-loc-brgy-wrap hidden>Barangay <select required data-loc-brgy><option value="">Select barangay</option></select></label>
    </div>
    <input type="hidden" name="starting_location" value="" data-loc-final>
    <small data-loc-preview>Select or search your Marinduque location above.</small>
  </div>
  <label>Transportation preference
    <select required name="vehicle">
      <option value="">Choose how you plan to travel</option>
      <option value="Motor">Motor (Motorcycle)</option>
      <option value="Car">Car</option>
      <option value="Van">Van</option>
      <option value="Commute">Commute</option>
      <option value="Makikisakay">Makikisakay / Need a ride</option>
      <option value="Other">Other</option>
    </select>
  </label>
  <button class="auth-submit">Save profile &amp; Continue</button></form>
  <script src="/onboarding-client.js" defer></script>`;

async function loadPlanning(token) {
  const [[event], [photo], items] = await Promise.all([
    api(rest + 'gatherly_event?id=eq.1&select=venue,details,outing_date', {token}),
    api(rest + 'gatherly_event?id=eq.1&photo_type=not.is.null&select=id', {token}),
    api(rest + 'gatherly_itinerary?select=id,starts,title,location,notes&order=starts,id', {token}),
  ]);
  return {event:event ?? {}, hasPhoto:Boolean(photo), items};
}
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
async function route(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const path = url.pathname;
  if (req.method === 'GET' && [
    '/style.css','/tailwind.generated.css','/theme.js','/forms-client.js','/resorts-client.js','/onboarding-client.js','/dashboard-client.js','/attendance-client.js','/itinerary-client.js','/finance-client.js','/voting-client.js',
    '/push-client.js','/sw.js','/manifest.webmanifest','/gatherly-icon.png','/gatherly-icon-512.png',
    '/data/marinduque-locations.json',
    '/resorts/hero-banner.svg','/resorts/freedom-eco.svg','/resorts/pinkys-taha.svg','/resorts/sunflower-farm.svg','/resorts/amls-resort.svg',
  ].includes(path)) return handle(req, res);
  if (!project || !key) {
    if (req.method === 'GET' && path === '/') {
      return page(res, 503, 'Supabase setup needed', '<p>Connect a Supabase project to enable accounts and save attendance.</p>');
    }
    return page(res, 503, 'Supabase setup needed', '<p>Accounts are unavailable until a Supabase project is connected.</p>');
  }

  let form;
  const proto = String(req.headers['x-forwarded-proto'] ?? 'http').split(',')[0].trim();
  const isHttps = proto === 'https';
  if (req.method === 'POST') {
    const allowedOrigin = `${proto}://${req.headers.host}`;
    if (req.headers.origin !== allowedOrigin) return page(res, 403, 'Request refused', '');
    const type = req.headers['content-type'] ?? '';
    const multipart = ['/admin/venue','/admin/venue-options','/admin/venue-options/edit','/admin/venue-photos/add','/wallet/submit','/expenses','/gallery/upload'].includes(path) && type.startsWith('multipart/form-data;');
    if (!multipart && !type.startsWith('application/x-www-form-urlencoded')) return page(res, 415, 'Unsupported form', '');
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      const limit = ['/gallery/upload','/admin/venue-options/edit','/admin/venue-photos/add'].includes(path) ? 5263360 : multipart ? 1064960 : 8192;
      if (size > limit) return page(res, 413, 'Form too large', '<a href="/app">Back to Gatherly</a>');
      chunks.push(chunk);
    }
    const body = Buffer.concat(chunks);
    try {
      form = multipart ? await new Response(body, {headers:{'Content-Type':type}}).formData() : new URLSearchParams(body.toString());
    } catch {
      return page(res, 400, 'Invalid form', '<a href="/app">Back to Gatherly</a>');
    }
  } else if (req.method !== 'GET') {
    return page(res, 405, 'Method not allowed', '');
  }

  const token = req.headers.cookie?.match(/(?:^|;\s*)gatherly_session=([\w.-]+)/)?.[1];
  if (path === '/logout' && form) {
    if (token) await api('/auth/v1/logout?scope=local', { token, body: {} }).catch(() => {});
    return redirect(res, '/login', cookie('', 0, isHttps));
  }
  if (['/login','/register'].includes(path)) {
    const mode = path.slice(1);
    if (!form) {
      const verifiedNotice = mode === 'login' && url.searchParams.get('verified') === '1'
        ? 'Email verified! You can now sign in to your account.'
        : '';
      const verifyEmail = mode === 'register' ? (url.searchParams.get('verify') ?? '').trim() : '';
      const resentNotice = url.searchParams.get('resent') === '1' ? 'A new verification code was sent to your email.' : '';
      return page(res, 200, mode === 'login' ? 'Sign in' : 'Create account',
        authForm(mode, verifiedNotice) + (verifyEmail ? otpModal(verifyEmail, resentNotice) : ''));
    }
    const email = (form.get('email') ?? '').trim();
    const password = form.get('password') ?? '';
    if (email.length > 254 || password.length < 12 || password.length > 128) return page(res, 422, 'Check your account details', authForm(mode));
    try {
      const session = await api(mode === 'login' ? '/auth/v1/token?grant_type=password' : '/auth/v1/signup', { body: { email, password } });
      if (session.access_token) {
        const chosenPortal = mode === 'login' && form.get('portal') === 'admin' ? '/admin' : '/app';
        let dest = mode === 'login' ? chosenPortal : '/';
        if (dest === '/admin') {
          const [acct] = await api(rest + 'gatherly_members?select=role&id=eq.' + encodeURIComponent(session.user?.id ?? ''), { token: session.access_token }).catch(() => []);
          if (acct?.role !== 'admin') dest = '/app';
        }
        return redirect(res, dest, cookie(session.access_token, Math.min(session.expires_in, 3600), isHttps));
      }
      return redirect(res, '/register?verify=' + encodeURIComponent(email));
    } catch (error) {
      if (!error.status || error.status >= 500) throw error;
      return page(res, 400, 'Could not continue', '<p>Check your credentials or try again later.</p>' + authForm(mode));
    }
  }
  if (path === '/verify-email' || path === '/verify-email/resend') {
    if (!form) {
      const email = (url.searchParams.get('email') ?? '').trim();
      return redirect(res, email ? '/register?verify=' + encodeURIComponent(email) : '/register');
    }
    const email = (form.get('email') ?? '').trim();
    if (!email || email.length > 254) return page(res, 422, 'Create account', authForm('register') + otpModal(email, '', 'Enter the email address you registered with.'));
    if (path === '/verify-email/resend') {
      try {
        await api('/auth/v1/resend', { body: { type: 'signup', email } });
        return redirect(res, '/register?verify=' + encodeURIComponent(email) + '&resent=1');
      } catch (error) {
        if (!error.status || error.status >= 500) throw error;
        return page(res, 400, 'Create account', authForm('register') + otpModal(email, '', 'Could not resend code right now. Please wait a moment and try again.'));
      }
    }
    const code = (form.get('token') ?? '').replace(/\s+/g, '');
    if (!/^\d{4,12}$/.test(code)) return page(res, 422, 'Create account', authForm('register') + otpModal(email, '', 'Enter the numeric verification code from your email.'));
    try {
      await api('/auth/v1/verify', { body: { email, token: code, type: 'signup' } });
      return redirect(res, '/login?verified=1');
    } catch (error) {
      if (!error.status || error.status >= 500) throw error;
      return page(res, 400, 'Create account', authForm('register') + otpModal(email, '', 'Invalid or expired code. Please check your email or resend a new code.'));
    }
  }
  if (!token) return redirect(res, '/login');
  const [viewer] = await api(rest + 'gatherly_members?select=id,name,state,role&id=eq.' +
    encodeURIComponent((await api('/auth/v1/user', { token })).id), { token });
  if (!viewer) {
    if (path !== '/onboarding') return redirect(res, '/onboarding');
    if (!form) return page(res, 200, 'Complete your profile', profile);
    const values = Object.fromEntries(['full_name','contact','starting_location','vehicle'].map(field => [field, (form.get(field) ?? '').trim()]));
    if (Object.values(values).some(value => !value || value.length > 120)) return page(res, 422, 'Complete all fields', profile);
    await rpc('onboard', token, values);
    return redirect(res, '/app');
  }
  if (viewer.state !== 'active') return page(res, 403, viewer.state === 'pending' ? 'Waiting for approval' : 'Access blocked', signout);
  if (path === '/' || path === '/onboarding') return redirect(res, viewer.role === 'admin' ? '/admin' : '/app');
  if ((path === '/admin' || path.startsWith('/admin/')) && viewer.role !== 'admin') {
    return page(res, 403, 'Access denied', '<p>This section is restricted to event organizers.</p><p><a class="button" href="/app">Back to my outing</a></p>');
  }
  const gatedModule = viewer.role === 'admin' ? null : moduleFor(path);
  if (gatedModule) {
    const cfg = await rpc('event_config', token).catch(() => null);
    if (cfg?.modules && !cfg.modules.includes(gatedModule)) {
      return page(res, 403, 'Module unavailable', '<p>This module is currently turned off for this outing.</p><p><a href="/app">Back to my outing</a></p>');
    }
  }
  if (path === '/attendance' || path === '/attendance/submit' || path === '/admin/attendance' || path === '/admin/attendance/settings' || path === '/admin/attendance.csv') {
    const adminView = path.startsWith('/admin/');
    if (adminView && viewer.role !== 'admin') return page(res, 403, 'Admin access required', '');
    const home = adminView ? '/admin/attendance' : '/attendance';
    const originUrl = `${proto}://${req.headers.host}`;
    if (form && path === '/attendance/submit') {
      const input = validateAttendanceSubmission(form);
      if (input.error) {
        const data = await rpc('attendance_read', token).catch(() => null);
        return send(res, 422, attendancePage({ data, admin: false, canAdmin: viewer.role === 'admin', error: input.error, originUrl }));
      }
      const outcome = await rpc('attendance_submit', token, {
        next_status: input.status,
        next_visibility: input.visibility,
        next_category: input.reason_category,
        next_reason: input.reason,
      });
      if (outcome !== 'saved') {
        const msg = outcome === 'closed'
          ? 'Attendance collection is currently closed.'
          : outcome === 'updates_locked'
            ? 'Attendance responses can no longer be updated.'
            : 'Please provide a valid reason for Pass or Undecided.';
        const data = await rpc('attendance_read', token).catch(() => null);
        return send(res, 409, attendancePage({ data, admin: false, canAdmin: viewer.role === 'admin', error: msg, originUrl }));
      }
      const ref = req.headers.referer ?? '';
      const dest = ref.endsWith('/app') || ref.includes('/app?')
        ? '/app'
        : (viewer.role === 'admin' && (ref.endsWith('/admin') || ref.includes('/admin?'))
          ? '/admin'
          : (viewer.role === 'admin' && ref.includes('/admin/attendance') ? '/admin/attendance' : '/attendance'));
      return redirect(res, dest + '?saved=' + encodeURIComponent(input.status));
    }
    if (form && path === '/admin/attendance/settings') {
      const input = validateAttendanceSettings(form);
      if (input.error) return page(res, 422, input.error, '<a href="/admin/attendance">Back to attendance</a>');
      await rpc('attendance_settings_write', token, { cfg: input });
      return redirect(res, '/admin/attendance?saved=settings');
    }
    if (!form && path === '/admin/attendance.csv') {
      const data = await rpc('attendance_read', token);
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="gatherly-attendance.csv"', 'Cache-Control': 'private, no-store' });
      return res.end('\uFEFF' + attendanceCsv(data));
    }
    if (!form && path === home) {
      const data = await rpc('attendance_read', token).catch(() => null);
      return send(res, 200, attendancePage({
        data,
        admin: adminView,
        canAdmin: viewer.role === 'admin',
        saved: url.searchParams.get('saved') ?? '',
        originUrl,
      }));
    }
    return page(res, 404, 'Page not found', '<a href="' + home + '">Back to attendance</a>');
  }
  if (path === '/itinerary' || path === '/itinerary/poll-vote' || path === '/itinerary/suggest' ||
      (!form && path === '/admin/itinerary') ||
      (form && ['/admin/itinerary/save','/admin/itinerary/delete','/admin/itinerary/move','/admin/itinerary/day-status','/admin/itinerary/poll-phase','/admin/itinerary/suggestion-review'].includes(path))) {
    const adminView = path.startsWith('/admin/');
    if (adminView && viewer.role !== 'admin') return page(res, 403, 'Admin access required', '');
    const home = adminView ? '/admin/itinerary' : '/itinerary';
    const back = '<a href="' + home + '">Back to itinerary</a>';
    if (form && path === '/itinerary/poll-vote') {
      const id = form.get('id') ?? '';
      const toggleOpt = (form.get('toggle') ?? '').trim();
      if (toggleOpt) {
        if (!uuid.test(id)) return page(res, 422, 'Invalid poll.', back);
        const outcome = await rpc('itinerary_poll_toggle', token, { target: id, opt: toggleOpt });
        if (outcome === 'closed') return page(res, 409, 'This poll is currently closed.', back);
        if (outcome === 'limit') return page(res, 409, 'Maximum selections reached. Deselect an option first.', back);
        if (outcome !== 'saved' && outcome !== 'removed') return page(res, 422, 'Invalid poll option.', back);
        return redirect(res, '/itinerary?saved=' + encodeURIComponent(outcome === 'removed' ? 'Vote removed.' : 'Your vote has been submitted successfully.'));
      }
      const chosen = form.getAll('choice').map(c => String(c).trim()).filter(Boolean);
      if (!uuid.test(id) || !chosen.length) return page(res, 422, 'Select at least one option.', back);
      const ok = await rpc('itinerary_poll_vote', token, { target: id, chosen });
      if (!ok) return page(res, 409, 'Poll is closed or selection limit exceeded.', back);
      return redirect(res, '/itinerary?saved=' + encodeURIComponent('Your vote has been submitted successfully.'));
    }
    if (form && path === '/itinerary/suggest') {
      const input = validateSuggestion(form);
      if (input.error) return page(res, 422, input.error, back);
      await rpc('itinerary_suggestion_submit', token, { doc: input });
      return redirect(res, '/itinerary?saved=' + encodeURIComponent('Activity suggestion submitted for review.'));
    }
    if (form && path === '/admin/itinerary/save') {
      const input = validateItineraryItem(form);
      if (input.error) return page(res, 422, input.error, back);
      await rpc('itinerary_item_upsert', token, { doc: input });
      return redirect(res, '/admin/itinerary?saved=' + encodeURIComponent('Activity saved to itinerary.'));
    }
    if (form && path === '/admin/itinerary/delete') {
      const id = form.get('id') ?? '';
      if (!uuid.test(id)) return page(res, 422, 'Invalid activity.', back);
      await rpc('itinerary_item_delete', token, { target: id });
      return redirect(res, '/admin/itinerary?saved=' + encodeURIComponent('Activity removed.'));
    }
    if (form && path === '/admin/itinerary/move') {
      const id = form.get('id') ?? '', direction = form.get('direction') ?? '';
      if (!uuid.test(id) || !['up','down'].includes(direction)) return page(res, 422, 'Invalid move action.', back);
      await rpc('itinerary_item_move', token, { target: id, direction });
      return redirect(res, '/admin/itinerary?saved=' + encodeURIComponent('Activity order updated.'));
    }
    if (form && path === '/admin/itinerary/day-status') {
      const id = form.get('id') ?? '', next_status = form.get('status') ?? '';
      if (!uuid.test(id) || !['Draft','Proposed','Published','Finalized'].includes(next_status)) return page(res, 422, 'Invalid schedule status.', back);
      await rpc('itinerary_day_status', token, { target: id, next_status });
      return redirect(res, '/admin/itinerary?saved=' + encodeURIComponent('Schedule status updated to ' + next_status + '.'));
    }
    if (form && path === '/admin/itinerary/poll-phase') {
      const id = form.get('id') ?? '', next_status = form.get('status') ?? '';
      if (!uuid.test(id) || !['Draft','Open','Closed','Finalized'].includes(next_status)) return page(res, 422, 'Invalid poll status.', back);
      await rpc('itinerary_poll_phase', token, { target: id, next_status });
      return redirect(res, '/admin/itinerary?saved=' + encodeURIComponent('Poll status updated to ' + next_status + '.'));
    }
    if (form && path === '/admin/itinerary/suggestion-review') {
      const id = form.get('id') ?? '', next_status = form.get('status') ?? '', feedback = (form.get('feedback') ?? '').trim();
      if (!uuid.test(id) || !['Pending Review','Approved','Rejected','Added to Itinerary'].includes(next_status)) return page(res, 422, 'Invalid review status.', back);
      await rpc('itinerary_suggestion_review', token, { target: id, next_status, feedback });
      return redirect(res, '/admin/itinerary?saved=' + encodeURIComponent('Suggestion marked as ' + next_status + '.'));
    }
    if (!form && path === home) {
      const data = await rpc('itinerary_read', token).catch(() => null);
      return send(res, 200, itineraryPage({
        data,
        admin: adminView,
        canAdmin: viewer.role === 'admin',
        saved: url.searchParams.get('saved') ?? '',
      }));
    }
    return page(res, 404, 'Page not found', back);
  }
  if (path === '/finance' || path === '/finance/payment-submit' || path === '/finance/poll-vote' ||
      path === '/admin/finance' || path === '/admin/finance.csv' ||
      (form && ['/admin/finance/budget','/admin/finance/allocation','/admin/finance/expense','/admin/finance/tx-void','/admin/finance/payment-verify','/admin/finance/contribution','/admin/finance/poll-phase'].includes(path))) {
    const adminView = path.startsWith('/admin/');
    if (adminView && viewer.role !== 'admin') return page(res, 403, 'Admin access required', '');
    const home = adminView ? '/admin/finance' : '/finance';
    const back = '<a href="' + home + '">Back to Budget &amp; Finance</a>';
    if (form && path === '/finance/payment-submit') {
      const input = validatePaymentInput(form);
      if (input.error) return page(res, 422, input.error, back);
      const id = await rpc('finance_payment_submit', token, { doc: input });
      if (!id) return page(res, 409, 'Payment collection is not currently open.', back);
      return redirect(res, '/finance?saved=' + encodeURIComponent('Payment proof submitted for verification.'));
    }
    if (form && path === '/finance/poll-vote') {
      const id = form.get('id') ?? '', chosen = (form.get('choice') ?? '').trim();
      if (!uuid.test(id) || !chosen) return page(res, 422, 'Select a poll option.', back);
      const outcome = await rpc('finance_poll_toggle', token, { target: id, opt: chosen });
      if (outcome !== 'saved' && outcome !== 'removed') return page(res, 409, 'Poll is closed or invalid option.', back);
      return redirect(res, '/finance?saved=' + encodeURIComponent(outcome === 'removed' ? 'Vote removed.' : 'Your vote has been submitted successfully.'));
    }
    if (form && path === '/admin/finance/budget') {
      const input = validateBudgetConfig(form);
      if (input.error) return page(res, 422, input.error, back);
      await rpc('finance_budget_save', token, { cfg: input });
      return redirect(res, '/admin/finance?saved=' + encodeURIComponent('Event budget configuration saved.'));
    }
    if (form && path === '/admin/finance/allocation') {
      const id = form.get('id') ?? '', notes = (form.get('notes') ?? '').trim().slice(0, 300);
      const amt = parsePhpToCentavos(form.get('planned_amount'), { allowNull: true, allowZero: true });
      if (!uuid.test(id) || amt.error) return page(res, 422, amt.error ?? 'Invalid category.', back);
      await rpc('finance_category_alloc', token, { target: id, planned: amt.value, cat_notes: notes });
      return redirect(res, '/admin/finance?saved=' + encodeURIComponent('Category allocation updated.'));
    }
    if (form && path === '/admin/finance/expense') {
      const input = validateExpenseInput(form);
      if (input.error) return page(res, 422, input.error, back);
      await rpc('finance_expense_add', token, { doc: input });
      return redirect(res, '/admin/finance?saved=' + encodeURIComponent('Expense recorded in ledger.'));
    }
    if (form && path === '/admin/finance/tx-void') {
      const id = form.get('id') ?? '', reason = (form.get('reason') ?? '').trim();
      if (!uuid.test(id) || reason.length < 2) return page(res, 422, 'Provide a reason to void this transaction.', back);
      await rpc('finance_tx_void', token, { target: id, reason });
      return redirect(res, '/admin/finance?saved=' + encodeURIComponent('Transaction voided and logged.'));
    }
    if (form && path === '/admin/finance/payment-verify') {
      const id = form.get('id') ?? '', decision = form.get('decision') ?? '', reason = (form.get('reason') ?? '').trim();
      if (!uuid.test(id) || !['Verified','Rejected'].includes(decision)) return page(res, 422, 'Invalid verification action.', back);
      if (decision === 'Rejected' && reason.length < 2) return page(res, 422, 'Rejection reason is required.', back);
      const ok = await rpc('finance_payment_verify', token, { target: id, decision, reason });
      if (!ok) return page(res, 409, 'Payment was already processed.', back);
      return redirect(res, '/admin/finance?saved=' + encodeURIComponent('Payment marked as ' + decision + '.'));
    }
    if (form && path === '/admin/finance/contribution') {
      const member_id = form.get('member_id') ?? '';
      const input = validatePaymentInput(form);
      if (!uuid.test(member_id) || input.error) return page(res, 422, input.error ?? 'Select a valid participant.', back);
      const ok = await rpc('finance_contribution_record', token, { doc: { ...input, member_id } });
      if (!ok) return page(res, 409, 'Could not record contribution.', back);
      return redirect(res, '/admin/finance?saved=' + encodeURIComponent('Verified contribution recorded.'));
    }
    if (form && path === '/admin/finance/poll-phase') {
      const id = form.get('id') ?? '', next_status = form.get('status') ?? '';
      if (!uuid.test(id) || !['Draft','Open','Closed','Finalized'].includes(next_status)) return page(res, 422, 'Invalid poll status.', back);
      await rpc('finance_poll_phase', token, { target: id, next_status });
      return redirect(res, '/admin/finance?saved=' + encodeURIComponent('Financial poll updated to ' + next_status + '.'));
    }
    if (!form && path === '/admin/finance.csv') {
      const data = await rpc('finance_read', token);
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="gatherly-finance-report.csv"', 'Cache-Control': 'private, no-store' });
      return res.end('\uFEFF' + financeReportCsv(data));
    }
    if (!form && path === home) {
      const data = await rpc('finance_read', token).catch(() => null);
      return send(res, 200, budgetFinancePage({
        data,
        admin: adminView,
        canAdmin: viewer.role === 'admin',
        saved: url.searchParams.get('saved') ?? '',
      }));
    }
    return page(res, 404, 'Page not found', back);
  }
  if (path === '/admin/event-settings' || path === '/archive' || path === '/admin/archive' ||
      path === '/admin/assignments' || path.startsWith('/admin/assignments/') ||
      path === '/admin/targeted' || path.startsWith('/admin/targeted/')) {
    const adminView = path.startsWith('/admin/');
    if (adminView && viewer.role !== 'admin') return page(res, 403, 'Admin access required', '');
    const saved = url.searchParams.get('saved') === '1';
    if (path === '/archive' || path === '/admin/archive') {
      if (form) return page(res, 405, 'Method not allowed', '');
      return send(res, 200, archivePage(await rpc('archives_read', token), adminView));
    }
    if (path === '/admin/event-settings') {
      if (form) {
        const input = eventAction(form);
        if (!input) return page(res, 422, 'Check the event settings', '<a href="/admin/event-settings">Back to event settings</a>');
        if (!await rpc('event_config_write', token, input)) return page(res, 409, 'This event update is not available', '<a href="/admin/event-settings">Back to event settings</a>');
        return redirect(res, '/admin/event-settings?saved=1');
      }
      return send(res, 200, settingsPage(await rpc('event_config', token), saved));
    }
    if (path === '/admin/assignments' || path.startsWith('/admin/assignments/')) {
      const back = '<a href="/admin/assignments">Back to assignments</a>';
      if (form) {
        const input = assignmentsAction(path, form);
        if (!input) return page(res, 422, 'Check the assignment details', back);
        if (!await rpc(input.name, token, input.body)) return page(res, 409, 'Could not save assignment', back);
        return redirect(res, '/admin/assignments?saved=1');
      }
      if (path !== '/admin/assignments') return page(res, 404, 'Page not found', back);
      return send(res, 200, assignmentsPage(await rpc('assignments_read', token), saved));
    }
    if (path === '/admin/targeted' || path.startsWith('/admin/targeted/')) {
      const back = '<a href="/admin/targeted">Back to targeted notifications</a>';
      if (form && path === '/admin/targeted/cancel') {
        const target = form.get('target') ?? '';
        if (!financeUuid.test(target)) return page(res, 422, 'Invalid notification', back);
        if (!await rpc('target_cancel', token, { target })) return page(res, 409, 'Notification can no longer be cancelled', back);
        return redirect(res, '/admin/targeted?saved=1');
      }
      if (form && (path === '/admin/targeted/preview' || path === '/admin/targeted/send')) {
        const draft = targetAction(form);
        if (!draft) return page(res, 422, 'Check the notification details', back);
        if (path === '/admin/targeted/preview') {
          const [data, count] = await Promise.all([
            rpc('target_admin', token),
            rpc('target_preview', token, { scope: draft.scope, target: draft.target, people: draft.people }),
          ]);
          return send(res, 200, targetedPage(data, { draft, count }, false));
        }
        const expected = Number(form.get('count'));
        if (!Number.isInteger(expected) || expected < 1) return page(res, 422, 'Preview recipients before sending', back);
        const sent = await rpc('target_send', token, {
          heading: draft.heading,
          body: draft.body,
          audience: draft.scope,
          target: draft.target,
          people: draft.people,
          send_at: draft.when ? draft.when + ':00+08:00' : new Date().toISOString(),
          destination: draft.destination,
          expected,
        });
        if (!sent) return page(res, 409, 'Recipient list changed; preview again before sending', back);
        return redirect(res, '/admin/targeted?saved=1');
      }
      if (path !== '/admin/targeted') return page(res, 404, 'Page not found', back);
      return send(res, 200, targetedPage(await rpc('target_admin', token), null, saved));
    }
  }
  if (path === '/forms' || path.startsWith('/forms/') || path === '/admin/forms' || path.startsWith('/admin/forms/')) {
    const adminView = path.startsWith('/admin/');
    if (adminView && viewer.role !== 'admin') return page(res, 403, 'Admin access required', '');
    const home = adminView ? '/admin/forms' : '/forms';
    const back = '<a href="' + home + '">Back to forms</a>';
    if (form && path === '/admin/forms/save') {
      const doc = formDraft(form);
      const id = form.get('id') ?? '';
      if (!doc || (id && !financeUuid.test(id))) return page(res, 422, 'Check the form questions and settings', back);
      const savedId = await rpc('forms_write', token, { action: id ? 'edit' : 'create', target: id || null, doc });
      if (!savedId) return page(res, 409, 'This form can no longer be edited', back);
      return redirect(res, '/admin/forms?id=' + savedId + '&saved=1');
    }
    if (form && path === '/admin/forms/state') {
      const id = form.get('id') ?? '', action = form.get('action') ?? '';
      if (!financeUuid.test(id) || !['publish','close','finalize','archive','duplicate'].includes(action)) return page(res, 422, 'Invalid form action', back);
      const resultId = await rpc('forms_write', token, { action, target: id, doc: {} });
      if (!resultId) return page(res, 409, 'This status change is not available', back);
      return redirect(res, '/admin/forms?id=' + resultId + '&saved=1');
    }
    if (form && path === '/forms/vote') {
      const id = form.get('id') ?? '';
      if (!financeUuid.test(id)) return page(res, 422, 'Invalid form', back);
      const [poll] = await rpc('forms_read', token, { target: id });
      if (!poll) return page(res, 404, 'Form not found', back);
      const payload = ballotAnswers(poll, form);
      if (!payload) return page(res, 422, 'Complete all required answers', '<a href="/forms?id=' + id + '">Back to form</a>');
      if (!await rpc('form_submit', token, { target: id, payload })) return page(res, 409, 'Responses are closed or already submitted', '<a href="/forms?id=' + id + '">Back to form</a>');
      return redirect(res, '/forms?id=' + id + '&saved=1');
    }
    if (path !== home || form) return page(res, 404, 'Page not found', back);
    const id = url.searchParams.get('id') ?? '';
    if (id && !financeUuid.test(id)) return page(res, 404, 'Form not found', back);
    const [rows, rawActivities] = await Promise.all([
      rpc('forms_read', token, { target: id || null }),
      adminView ? api(rest + 'gatherly_activities?select=id,title&order=title,id', { token }) : [],
    ]);
    if (id && !rows.length) return page(res, 404, 'Form not found', back);
    const activities = rawActivities.map(a => ({ id: a.id, name: a.title }));
    return send(res, 200, formsPage({ rows, admin: adminView, detail: Boolean(id), activities, saved: url.searchParams.get('saved') === '1' }));
  }
  if(path==='/push/device'&&form){
    const action=form.get('action'),endpoint=form.get('endpoint')??'';
    const key=form.get('p256dh')??'',auth=form.get('auth')??'';
    if(!['enable','disable','test'].includes(action)||!pushEndpoint(endpoint))return send(res,422,'Invalid subscription','text/plain');
    if(action==='enable'&&(!/^[\w-]{40,180}$/.test(key)||!/^[\w-]{16,100}$/.test(auth)))return send(res,422,'Invalid keys','text/plain');
    const ok=action==='test'?await rpc('push_test',token,{url:endpoint}):
      await rpc('push_device',token,{url:endpoint,key,auth,enabled:action==='enable'});
    return send(res,ok?200:409,ok?'Saved':'Could not save','text/plain');
  }
  if(path==='/live'||path==='/admin/live'||path==='/tournaments'||path==='/admin/tournaments'||path.startsWith('/admin/tournaments/')||
     path==='/admin/cash'||path==='/admin/cash/reverse'||path==='/admin/cash.csv'){
    const adminView=path.startsWith('/admin/');
    if(adminView&&viewer.role!=='admin')return page(res,403,'Admin access required','');
    const home=path.startsWith('/admin/cash')?'/admin/cash':path.includes('/tournaments')?(adminView?'/admin/tournaments':'/tournaments'):(adminView?'/admin/live':'/live');
    const back='<a href="'+home+'">Back</a>';
    if(form){
      const codes={'/live':'live','/admin/live':'live','/admin/tournaments/create':'tournament-create',
        '/admin/tournaments/score':'tournament-score','/admin/cash':'cash','/admin/cash/reverse':'cash-reverse'};
      const input=controlInput(codes[path],form);
      if(!input)return page(res,422,'Check the details',back);
      if(path==='/live'){
        if(['Open','Close'].includes(input.body.next_step))return page(res,403,'Admin access required',back);
        input.body.person=viewer.id;
      }
      if(!await rpc(input.name,token,input.body))return page(res,409,'This action is not available for the current status',back);
      return redirect(res,home+'?saved=1');
    }
    const saved=url.searchParams.get('saved')==='1';
    if(path==='/admin/cash'||path==='/admin/cash.csv'){
      const data=await rpc('cash_report',token);
      if(path.endsWith('.csv')){
        res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="gatherly-cash-totals.csv"','Cache-Control':'private, no-store'});
        return res.end('\uFEFF'+cashCsv(data));
      }
      return send(res,200,cashPage(data,saved));
    }
    if(path===home&&path.includes('/tournaments'))return send(res,200,tournamentsPage(await rpc('tournaments_read',token),adminView,saved));
    if(path===home)return send(res,200,livePage(await rpc('live_read',token),adminView,saved));
    return page(res,404,'Page not found',back);
  }
  if(path==='/recap'||path.startsWith('/recap/')){
    const back='<a href="/recap">Back to recap studio</a>';
    if(path==='/recap/consent'&&form){
      const target=form.get('target'),decision=form.get('allowed');
      if(!financeUuid.test(target??'')||!['true','false'].includes(decision))return page(res,422,'Invalid consent',back);
      if(!await rpc('recap_consent',token,{target,allowed:decision==='true'}))return page(res,403,'Photo unavailable',back);
      return redirect(res,'/recap?saved=1');
    }
    if(path==='/recap/render'&&form){
      const ids=[...new Set(form.getAll('photo'))];
      if(ids.length<1||ids.length>6||!ids.every(id=>financeUuid.test(id)))return page(res,422,'Select 1?6 recap photos',back);
      const photos=(await rpc('recap_photos',token,{mine:false})).filter(photo=>ids.includes(photo.id));
      if(photos.length!==ids.length)return page(res,403,'Photo permissions have changed',back);
      const job=startRecap(viewer.id,photos.map(photo=>photo.id),async()=>Promise.all(photos.map(async photo=>{
        if(!/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.webp$/.test(photo.path))throw Error('Invalid photo');
        const response=await storage(token,'authenticated/gatherly-photos/'+photo.path);
        if(!response.ok)throw Error('Photo unavailable');
        return Buffer.from(await response.arrayBuffer());
      })));
      if(!job)return page(res,503,'Recap Studio is busy',back);
      return redirect(res,'/recap?id='+job);
    }
    const id=url.searchParams.get('id')??'',job=financeUuid.test(id)?recapJob(viewer.id,id):null;
    if(path==='/recap/download'&&!form){
      if(job?.status!=='Ready')return page(res,404,'Recap unavailable',back);
      const current=new Set((await rpc('recap_photos',token,{mine:false})).map(photo=>photo.id));
      if(!job.selected.every(photo=>current.has(photo)))return page(res,403,'Photo permissions have changed',back);
      res.writeHead(200,{'Content-Type':'video/mp4','Content-Disposition':'attachment; filename="gatherly-recap.mp4"','Cache-Control':'private, no-store'});
      return res.end(job.bytes);
    }
    if(path==='/recap'&&!form){
      const [approved,own]=await Promise.all([rpc('recap_photos',token,{mine:false}),rpc('recap_photos',token,{mine:true})]);
      return send(res,200,recapPage(approved,own,job,url.searchParams.get('saved')==='1'));
    }
    return page(res,404,'Page not found',back);
  }
  if (path==='/gallery' || path.startsWith('/gallery/')) {
    const back='<a href="/gallery">Back to gallery</a>';
    if(path==='/push/device'&&form){
    const action=form.get('action'),endpoint=form.get('endpoint')??'';
    const key=form.get('p256dh')??'',auth=form.get('auth')??'';
    if(!['enable','disable','test'].includes(action)||!pushEndpoint(endpoint))return send(res,422,'Invalid subscription','text/plain');
    if(action==='enable'&&(!/^[\w-]{40,180}$/.test(key)||!/^[\w-]{16,100}$/.test(auth)))return send(res,422,'Invalid keys','text/plain');
    const ok=action==='test'?await rpc('push_test',token,{url:endpoint}):
      await rpc('push_device',token,{url:endpoint,key,auth,enabled:action==='enable'});
    return send(res,ok?200:409,ok?'Saved':'Could not save','text/plain');
  }
  if(path==='/live'||path==='/admin/live'||path==='/tournaments'||path==='/admin/tournaments'||path.startsWith('/admin/tournaments/')||
     path==='/admin/cash'||path==='/admin/cash/reverse'||path==='/admin/cash.csv'){
    const adminView=path.startsWith('/admin/');
    if(adminView&&viewer.role!=='admin')return page(res,403,'Admin access required','');
    const home=path.startsWith('/admin/cash')?'/admin/cash':path.includes('/tournaments')?(adminView?'/admin/tournaments':'/tournaments'):(adminView?'/admin/live':'/live');
    const back='<a href="'+home+'">Back</a>';
    if(form){
      const codes={'/live':'live','/admin/live':'live','/admin/tournaments/create':'tournament-create',
        '/admin/tournaments/score':'tournament-score','/admin/cash':'cash','/admin/cash/reverse':'cash-reverse'};
      const input=controlInput(codes[path],form);
      if(!input)return page(res,422,'Check the details',back);
      if(path==='/live'){
        if(['Open','Close'].includes(input.body.next_step))return page(res,403,'Admin access required',back);
        input.body.person=viewer.id;
      }
      if(!await rpc(input.name,token,input.body))return page(res,409,'This action is not available for the current status',back);
      return redirect(res,home+'?saved=1');
    }
    const saved=url.searchParams.get('saved')==='1';
    if(path==='/admin/cash'||path==='/admin/cash.csv'){
      const data=await rpc('cash_report',token);
      if(path.endsWith('.csv')){
        res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="gatherly-cash-totals.csv"','Cache-Control':'private, no-store'});
        return res.end('\uFEFF'+cashCsv(data));
      }
      return send(res,200,cashPage(data,saved));
    }
    if(path===home&&path.includes('/tournaments'))return send(res,200,tournamentsPage(await rpc('tournaments_read',token),adminView,saved));
    if(path===home)return send(res,200,livePage(await rpc('live_read',token),adminView,saved));
    return page(res,404,'Page not found',back);
  }
  if(path==='/recap'||path.startsWith('/recap/')){
    const back='<a href="/recap">Back to recap studio</a>';
    if(path==='/recap/consent'&&form){
      const target=form.get('target'),decision=form.get('allowed');
      if(!financeUuid.test(target??'')||!['true','false'].includes(decision))return page(res,422,'Invalid consent',back);
      if(!await rpc('recap_consent',token,{target,allowed:decision==='true'}))return page(res,403,'Photo unavailable',back);
      return redirect(res,'/recap?saved=1');
    }
    if(path==='/recap/render'&&form){
      const ids=[...new Set(form.getAll('photo'))];
      if(ids.length<1||ids.length>6||!ids.every(id=>financeUuid.test(id)))return page(res,422,'Select 1?6 recap photos',back);
      const photos=(await rpc('recap_photos',token,{mine:false})).filter(photo=>ids.includes(photo.id));
      if(photos.length!==ids.length)return page(res,403,'Photo permissions have changed',back);
      const job=startRecap(viewer.id,photos.map(photo=>photo.id),async()=>Promise.all(photos.map(async photo=>{
        if(!/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.webp$/.test(photo.path))throw Error('Invalid photo');
        const response=await storage(token,'authenticated/gatherly-photos/'+photo.path);
        if(!response.ok)throw Error('Photo unavailable');
        return Buffer.from(await response.arrayBuffer());
      })));
      if(!job)return page(res,503,'Recap Studio is busy',back);
      return redirect(res,'/recap?id='+job);
    }
    const id=url.searchParams.get('id')??'',job=financeUuid.test(id)?recapJob(viewer.id,id):null;
    if(path==='/recap/download'&&!form){
      if(job?.status!=='Ready')return page(res,404,'Recap unavailable',back);
      const current=new Set((await rpc('recap_photos',token,{mine:false})).map(photo=>photo.id));
      if(!job.selected.every(photo=>current.has(photo)))return page(res,403,'Photo permissions have changed',back);
      res.writeHead(200,{'Content-Type':'video/mp4','Content-Disposition':'attachment; filename="gatherly-recap.mp4"','Cache-Control':'private, no-store'});
      return res.end(job.bytes);
    }
    if(path==='/recap'&&!form){
      const [approved,own]=await Promise.all([rpc('recap_photos',token,{mine:false}),rpc('recap_photos',token,{mine:true})]);
      return send(res,200,recapPage(approved,own,job,url.searchParams.get('saved')==='1'));
    }
    return page(res,404,'Page not found',back);
  }
  if (path==='/gallery'&&!form) return send(res,200,galleryPage(await rpc('gallery_read',token),url.searchParams.get('album'),url.searchParams.get('saved')==='1'));
    if (path==='/gallery/hide'&&form) {
      const target=form.get('id');
      if (!financeUuid.test(target??'') || !await rpc('gallery_hide',token,{target})) return page(res,404,'Photo unavailable',back);
      return redirect(res,'/gallery?saved=1');
    }
    if (path==='/gallery/image'&&!form) {
      const id=url.searchParams.get('id')??'';
      if(!financeUuid.test(id)) return page(res,404,'Photo unavailable',back);
      const object=await rpc('gallery_object',token,{target:id});
      if(!object || !/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.webp$/.test(object)) return page(res,404,'Photo unavailable',back);
      const result=await storage(token,'authenticated/gatherly-photos/'+object);
      if(!result.ok) return page(res,404,'Photo unavailable',back);
      res.writeHead(200,{'Content-Type':'image/webp','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
        ...(url.searchParams.get('download')==='1'&&{'Content-Disposition':'attachment; filename="gatherly-photo.webp"'})});
      return res.end(Buffer.from(await result.arrayBuffer()));
    }
    if(path==='/gallery/upload'&&form){
      const fields=galleryFields(form);
      if(!fields)return page(res,422,'Choose an album and confirm sharing permission',back);
      const photo=await optimizeGalleryPhoto(form.get('photo'));
      if(!photo)return page(res,422,'Use a valid JPG, PNG or WebP photo under 5 MB',back);
      if(await rpc('gallery_duplicate',token,{hash:photo.checksum}))return page(res,409,'This photo is already in the gallery',back);
      const object=viewer.id+'/'+randomUUID()+'.webp';
      const uploaded=await storage(token,'gatherly-photos/'+object,photo.bytes);
      if(!uploaded.ok)return page(res,502,'Photo storage did not accept the upload',back);
      if(!await rpc('gallery_add',token,{path:object,checksum:photo.checksum,...fields}))return page(res,409,'This photo could not be added',back);
      return redirect(res,'/gallery?saved=1');
    }
    return page(res,404,'Page not found',back);
  }
  if(path==='/reminders'||path.startsWith('/reminders/')||path==='/admin/reminders'||path.startsWith('/admin/reminders/')){
    const adminView=path.startsWith('/admin/');
    if(adminView&&viewer.role!=='admin')return page(res,403,'Admin access required','');
    const home=adminView?'/admin/reminders':'/reminders',back='<a href="'+home+'">Back to reminders</a>';
    if(form&&path===home+'/read'){
      const target=form.get('id');
      if(!financeUuid.test(target??''))return page(res,422,'Invalid announcement',back);
      await rpc('announcement_read',token,{target});
      return redirect(res,home+'?saved=1');
    }
    if(form&&path==='/admin/reminders/post'){
      const heading=(form.get('title')??'').trim(),message=(form.get('message')??'').trim();
      if(!heading||heading.length>120||!message||message.length>1500)return page(res,422,'Enter a title and message',back);
      await rpc('announcement_write',token,{heading,message,pin:form.has('pin')});
      return redirect(res,home+'?saved=1');
    }
    if(form&&path==='/reminders/target-ack'){
      const target=form.get('target')??'';
      if(!financeUuid.test(target))return page(res,422,'Invalid notification',back);
      await rpc('target_ack',token,{target});
      return redirect(res,home+'?saved=1');
    }
    if(!form&&(path===home||path==='/reminders/calendar.ics')){
      const [data,inbox]=await Promise.all([rpc('reminders',token),rpc('target_inbox',token).catch(()=>[])]);
      if(path.endsWith('.ics')){
        res.writeHead(200,{'Content-Type':'text/calendar; charset=utf-8','Content-Disposition':'attachment; filename="gatherly-itinerary.ics"','Cache-Control':'private, no-store'});
        return res.end(calendar(data.schedule));
      }
      return send(res,200,remindersPage(data,adminView,url.searchParams.get('saved')==='1',process.env.GATHERLY_PUSH_PUBLIC,privateInbox(inbox)));
    }
    return page(res,404,'Page not found',back);
  }
  if((path==='/admin/reports'||path==='/admin/reports.csv')&&!form){
    if(viewer.role!=='admin')return page(res,403,'Admin access required','');
    const data=await rpc('report',token);
    if(path.endsWith('.csv')){
      res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="gatherly-report.csv"','Cache-Control':'private, no-store'});
      return res.end('\uFEFF'+reportCsv(data));
    }
    return send(res,200,reportPage(data));
  }
  if (path==='/event-tools' || path.startsWith('/event-tools/') || path==='/admin/event-tools' || path.startsWith('/admin/event-tools/')) {
    const adminView=path.startsWith('/admin/');
    if (adminView && viewer.role!=='admin') return page(res,403,'Admin access required','');
    const home=adminView?'/admin/event-tools':'/event-tools';
    const back='<a href="'+home+'">Back to drinks, games and prizes</a>';
    if(form){
      const action=path.slice(home.length+1);
      const input=funInput(action,form);
      if(!input) return page(res,422,'Check the details and try again',back);
      if(!await rpc('fun_write',token,{action,p:input})) return page(res,409,'This action is no longer available',back);
      return redirect(res,home+'?saved=1');
    }
    if(path!==home) return page(res,404,'Page not found',back);
    return send(res,200,funPage(await rpc('fun_read',token),adminView,url.searchParams.get('saved')==='1'));
  }
  if (path==='/activity-plans' || path.startsWith('/activity-plans/') || path==='/admin/activity-plans' || path.startsWith('/admin/activity-plans/')) {
    const adminView=path.startsWith('/admin/');
    if (adminView && viewer.role!=='admin') return page(res,403,'Admin access required','');
    const home=adminView?'/admin/activity-plans':'/activity-plans';
    const back='<a href="'+home+'">Back to overnight and videoke</a>';
    if(form){
      const input=plansInput(path,form);
      if(!input) return page(res,404,'Page not found',back);
      if(input.error) return page(res,422,input.error,back);
      if(!await rpc(input.name,token,input.body)) return page(res,409,'This booking or action is no longer available',back);
      return redirect(res,home+'?saved=1');
    }
    if(path!==home) return page(res,404,'Page not found',back);
    return send(res,200,plansPage(await rpc('activity_plans',token),adminView,url.searchParams.get('saved')==='1'));
  }
  if (path==='/preparation' || path.startsWith('/preparation/') || path==='/admin/preparation' || path.startsWith('/admin/preparation/')) {
    const adminView=path.startsWith('/admin/');
    if (adminView && viewer.role!=='admin') return page(res,403,'Admin access required','');
    const home=adminView?'/admin/preparation':'/preparation';
    const back='<a href="'+home+'">Back to preparation</a>';
    if(form){
      const input=prepAction(path,form);
      if(!input) return page(res,404,'Page not found',back);
      if(input.error) return page(res,422,input.error,back);
      if(!await rpc(input.name,token,input.body)) return page(res,409,'This task or equipment status has changed',back);
      return redirect(res,home+'?saved=1');
    }
    if(path!==home) return page(res,404,'Page not found',back);
    return send(res,200,prepPage(await rpc('preparation',token),adminView,url.searchParams.get('saved')==='1'));
  }
  if (path==='/rides' || path.startsWith('/rides/') || path==='/food' || path.startsWith('/food/')) {
    const ride=path.startsWith('/rides'), home=ride?'/rides':'/food';
    const back='<a href="'+home+'">Back</a>';
    if (form) {
      const input=operationsInput(path,form);
      if (!input) return page(res,404,'Page not found',back);
      if (input.error) return page(res,422,input.error,back);
      if (!await rpc(input.name,token,input.body)) return page(res,409,'This action is no longer available',back);
      return redirect(res,home+'?saved=1');
    }
    if (path!==home) return page(res,404,'Page not found',back);
    const data=await rpc(ride?'rides_read':'food_read',token);
    return send(res,200,(ride?ridesPage:foodPage)(data,url.searchParams.get('saved')==='1'));
  }
  if (path==='/settlements' || path.startsWith('/settlements/') || path==='/refunds' || path==='/admin/refunds' || path.startsWith('/admin/refunds/')) {
    const adminView=path.startsWith('/admin/');
    if (adminView && viewer.role!=='admin') return page(res,403,'Admin access required','');
    const settlement=path.startsWith('/settlements');
    const home=settlement ? '/settlements' : adminView ? '/admin/refunds' : '/refunds';
    const back='<a href="'+home+'">Back</a>';
    if (form) {
      const input=recordAction(path,form);
      if (!input) return page(res,404,'Page not found',back);
      if (input.error) return page(res,422,input.error,back);
      if (!await rpc(input.name,token,input.body)) return page(res,409,'The balance or status has changed',back);
      return redirect(res,home+'?saved=1');
    }
    if (path!==home) return page(res,404,'Page not found',back);
    const data=await rpc(settlement?'settlement_read':'refund_read',token);
    const saved=url.searchParams.get('saved')==='1';
    return send(res,200,settlement?settlementsPage(data,saved):refundsPage(data,adminView,saved));
  }
  if (path === '/expenses/receipt' && !form) {
    const target = url.searchParams.get('id') ?? '';
    if (!financeUuid.test(target)) return page(res,404,'Receipt unavailable','');
    const image = await rpc('expense_receipt',token,{target});
    if (!image?.photo || !['image/jpeg','image/png','image/webp'].includes(image.photo_type)) return page(res,404,'Receipt unavailable','');
    res.writeHead(200,{'Content-Type':image.photo_type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});
    return res.end(Buffer.from(image.photo,'base64'));
  }
  if (path === '/expenses') {
    if (form) {
      const input = await expenseInput(form,viewer);
      if (input.error) return page(res,422,input.error,'<a href="/expenses">Back to expenses</a>');
      await rpc('expense_create',token,input);
      return redirect(res,'/expenses?saved=1');
    }
    const data = await rpc('expense_read',token);
    return send(res,200,expensesPage(data,url.searchParams.get('saved')==='1'));
  }
  if (path === '/wallet/receipt' && !form) {
    const target = url.searchParams.get('id') ?? '';
    if (!financeUuid.test(target)) return page(res,404,'Receipt unavailable','');
    const image = await rpc('finance_receipt', token, {target});
    if (!image?.photo || !['image/jpeg','image/png','image/webp'].includes(image.photo_type)) return page(res,404,'Receipt unavailable','');
    res.writeHead(200, {'Content-Type':image.photo_type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});
    return res.end(Buffer.from(image.photo,'base64'));
  }
  if (path === '/wallet' || path === '/wallet/submit' || path === '/admin/wallet' ||
      path === '/admin/wallet/charge' || path === '/admin/wallet/review') {
    const adminView = path.startsWith('/admin/');
    if (adminView && viewer.role !== 'admin') return page(res,403,'Admin access required','');
    const home = adminView ? '/admin/wallet' : '/wallet';
    const back = '<a href="' + home + '">Back to wallet</a>';
    const number = /^09[0-9]{9}$/.test(process.env.GCASH_NUMBER ?? '') ? process.env.GCASH_NUMBER : '';
    if (form) {
      const input = await financesInput(path,form);
      if (!input) return page(res,404,'Page not found',back);
      if (input.error) return page(res,422,input.error,back);
      if (input.rpc==='finance_submit' && !number) return page(res,409,'GCash is not configured',back);
      const result = await rpc(input.rpc,token,input.body);
      if (result!=='saved' && !(typeof result==='number' && result>0)) {
        const messages = {duplicate:'That GCash reference is already recorded.',exceeds:'The allocation exceeds the remaining balance.',
          conflict:'The payment status has changed.',invalid:'Check the payment details and allocations.',missing:'Payment not found.'};
        return page(res,409,messages[result] ?? 'Could not save the payment',back);
      }
      return redirect(res,home+'?saved=1');
    }
    if (path!==home) return page(res,404,'Page not found',back);
    const candidate = url.searchParams.get('code') ?? '';
    const code = financeUuid.test(candidate) && !adminView ? candidate : null;
    const [data,members] = await Promise.all([rpc('finance_read',token,{code}),
      adminView ? api(rest+'gatherly_members?state=eq.active&select=id,name&order=name',{token}) : []]);
    return send(res,200,walletPage({data,members,admin:adminView,number,code,saved:url.searchParams.get('saved')==='1'}));
  }
  if (path === '/activities' || path === '/activities/respond' || path === '/admin/activities' || path === '/admin/activities/toggle') {
    const adminView = path.startsWith('/admin/');
    if (adminView && viewer.role !== 'admin') return page(res, 403, 'Admin access required', '');
    const home = adminView ? '/admin/activities' : '/activities';
    const back = '<a href="' + home + '">Back to activities</a>';
    if (form) {
      if (path === '/admin/activities') {
        const input = createActivity(form);
        if (input.error) return page(res, 422, input.error, back);
        await api(rest + 'gatherly_activities', {token,body:input});
      } else if (path === '/admin/activities/toggle') {
        const id = form.get('id') ?? '', enabled = form.get('enabled');
        if (!uuid.test(id) || !['true','false'].includes(enabled)) return page(res,422,'Invalid activity',back);
        await api(rest + 'gatherly_activities?id=eq.' + id,{token,method:'PATCH',body:{enabled:enabled==='true'}});
      } else if (path === '/activities/respond') {
        const target = form.get('id') ?? '', input = activityReply(form);
        if (!uuid.test(target) || input.error) return page(res,422,input.error ?? 'Invalid activity',back);
        const result = await rpc('activity_reply',token,{target,...input});
        if (result !== 'saved') return page(res,409,result==='full'?'Activity is full':'Activity RSVP is closed',back);
      } else return page(res,404,'Page not found',back);
      return redirect(res,home+'?saved=1');
    }
    if (path !== home) return page(res,404,'Page not found',back);
    const [items,replies,people] = await Promise.all([
      api(rest + 'gatherly_activities?order=starts.asc.nullslast,title,id',{token}),
      api(rest + 'gatherly_activity_replies?select=activity_id,member_id,status,reason' +
        (adminView ? '' : '&member_id=eq.' + viewer.id),{token}),
      adminView ? api(rest + 'gatherly_members?select=id,name',{token}) : [],
    ]);
    return send(res,200,activitiesPage({items,replies,roster:new Map(people.map(person=>[person.id,person.name])),
      admin:adminView,saved:url.searchParams.get('saved')==='1'}));
  }
  if (path === '/consultation' || path.startsWith('/consultation/') || path === '/admin/consultation' || path.startsWith('/admin/consultation/')) {
    const adminView = path.startsWith('/admin/');
    if (adminView && viewer.role !== 'admin') return page(res, 403, 'Admin access required', '');
    const home = adminView ? '/admin/consultation' : '/consultation';
    if (form) {
      const action = consultationAction(path, form);
      const back = '<a href="' + home + '">Back to polls and suggestions</a>';
      if (!action) return page(res, 404, 'Page not found', back);
      if (action.error) return page(res, 422, action.error, back);
      if (!await rpc(action.name, token, action.body)) return page(res, 409, 'This action is no longer available', back);
      return redirect(res, home + '?saved=1');
    }
    if (path !== home) return page(res, 404, 'Page not found', '');
    const board = url.searchParams.get('board');
    const data = await rpc('consultation', token);
    return send(res, 200, consultationPage(data, adminView, {
      filter: ['Event','Group'].includes(board) ? board : null, saved: url.searchParams.get('saved') === '1',
    }));
  }
  if ((path === '/venue-option-photo' || path === '/venue-gallery-photo') && !form) {
    const id = url.searchParams.get('id') ?? '';
    if (!uuid.test(id)) return page(res, 404, 'Photo not found', '');
    const image = await rpc(path === '/venue-gallery-photo' ? 'venue_photo_item' : 'venue_photo', token, {target:id});
    if (!image?.photo || !['image/jpeg','image/png','image/webp'].includes(image.photo_type)) return page(res, 404, 'Photo not found', '');
    res.writeHead(200, {'Content-Type':image.photo_type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});
    return res.end(Buffer.from(image.photo,'base64'));
  }
  if (form && ['/admin/venue-options','/admin/venue-options/edit','/admin/venue-options/delete','/admin/venue-photos/add','/admin/venue-photos/manage','/admin/venue-settings','/admin/venue-finalize','/admin/venue-vote/phase','/app/venue-vote'].includes(path)) {
    const adminAction = path.startsWith('/admin/');
    if (adminAction && viewer.role !== 'admin') return page(res, 403, 'Admin access required', '');
    const back = adminAction ? '/admin/venues' : '/venues';
    const link = '<a href="' + back + '">Back to venue options</a>';
    let done;
    if (path === '/admin/venue-options') {
      const input = await optionInput(form);
      if (input.error) return page(res, 422, input.error, link);
      done = await rpc('venue_add', token, {option_data:input});
    } else if (path === '/admin/venue-options/edit') {
      const input = await resortUpsertInput(form);
      if (input.error) return page(res, 422, input.error, link);
      done = Boolean(await rpc('venue_upsert', token, {option_data:input}));
    } else if (path === '/admin/venue-options/delete') {
      const id = form.get('id') ?? '';
      if (!uuid.test(id)) return page(res, 422, 'Invalid resort', link);
      done = await rpc('venue_delete', token, {target:id});
    } else if (path === '/admin/venue-photos/add') {
      const input = await resortPhotoUploadInput(form);
      if (input.error || !uuid.test(input.optionId)) return page(res, 422, input.error ?? 'Invalid resort', link);
      done = Boolean(await rpc('venue_photo_add', token, {option_target:input.optionId, photo_data:{caption:input.caption, source_url:input.source_url, photo:input.photo, photo_type:input.photo_type}}));
    } else if (path === '/admin/venue-photos/manage') {
      const id = form.get('id') ?? '', action = form.get('action') ?? '';
      if (!uuid.test(id) || !['move_up','move_down','delete'].includes(action)) return page(res, 422, 'Invalid photo action', link);
      done = await rpc('venue_photo_manage', token, {action, photo_target:id});
    } else if (path === '/admin/venue-settings') {
      const input = resortSettingsInput(form);
      if (input.error) return page(res, 422, input.error, link);
      done = await rpc('venue_settings', token, {cfg:input});
    } else if (path === '/admin/venue-finalize') {
      const id = form.get('id') ?? '';
      if (!uuid.test(id)) return page(res, 422, 'Choose a resort to finalize', link);
      done = await rpc('venue_finalize', token, {target:id});
    } else if (path === '/admin/venue-vote/phase') {
      const phase = form.get('phase');
      if (!['open','closed','reset'].includes(phase)) return page(res, 422, 'Invalid poll status', link);
      done = await rpc('venue_phase', token, {target:phase});
    } else if (form.get('withdraw') === '1') {
      done = await rpc('venue_vote_withdraw', token);
    } else {
      const id = form.get('id') ?? '';
      if (!uuid.test(id)) return page(res, 422, 'Choose a venue', link);
      done = await rpc('venue_vote', token, {target:id});
    }
    if (!done) return page(res, 409, 'Venue poll has changed', link);
    return redirect(res, back + '?venue_updated=1');
  }
  if ((path === '/venues' || path === '/admin/venues') && !form) {
    const adminView = path.startsWith('/admin/');
    if (adminView && viewer.role !== 'admin') return page(res, 403, 'Admin access required', '');
    const poll = await rpc('venue_read', token);
    const notice = url.searchParams.get('venue_updated') === '1' ? 'Venue poll updated.' : '';
    return send(res, 200, layout('Venue & Voting', venuePoll(poll, adminView, notice), adminView ? 'admin' : 'app', true, viewer.role === 'admin'));
  }
  if (path === '/venue-photo' && !form) {
    const [event] = await api(rest + 'gatherly_event?id=eq.1&select=photo,photo_type', {token});
    if (!event?.photo || !['image/jpeg','image/png','image/webp'].includes(event.photo_type)) return page(res, 404, 'No venue photo', '');
    res.writeHead(200, {'Content-Type':event.photo_type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});
    return res.end(Buffer.from(event.photo,'base64'));
  }
  if (form && ['/admin/venue','/admin/itinerary','/admin/itinerary/remove'].includes(path)) {
    if (viewer.role !== 'admin') return page(res, 403, 'Admin access required', '');
    if (path === '/admin/itinerary/remove') {
      const id = form.get('id') ?? '';
      if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return page(res, 422, 'Invalid activity', '');
      await api(rest + 'gatherly_itinerary?id=eq.' + id, {token, method:'DELETE'});
    } else {
      const venue = path === '/admin/venue';
      const input = venue ? await venueInput(form) : itineraryInput(form);
      if (input.error) return page(res, 422, input.error, '<a href="/admin">Back to admin</a>');
      await api(rest + (venue ? 'gatherly_event?id=eq.1' : 'gatherly_itinerary'),
        {token, method:venue ? 'PATCH' : 'POST', body:input});
    }
    return redirect(res, '/admin?updated=1');
  }
  if (path === '/admin/access' && form) {
    if (viewer.role !== 'admin') return page(res, 403, 'Admin access required', '');
    const id = form.get('id') ?? '';
    const state = form.get('state');
    if (!/^[0-9a-f-]{36}$/i.test(id) || !['pending','active','blocked'].includes(state)) return page(res, 422, 'Invalid access change', '');
    if (!await rpc('set_access', token, { target: id, next_state: state })) return page(res, 404, 'Participant not found', '');
    return redirect(res, '/admin');
  }
  if (path === '/admin/milestone-toggle' && form) {
    if (viewer.role !== 'admin') return page(res, 403, 'Admin access required', '');
    const id = form.get('id') ?? '', done = form.get('done') === 'true';
    if (!uuid.test(id)) return page(res, 422, 'Invalid milestone', '<a href="/admin">Back to admin</a>');
    await rpc('milestone_toggle', token, { target: id, done }).catch(() => {});
    return redirect(res, '/admin');
  }
  if (path === '/admin' && !form) {
    if (viewer.role !== 'admin') return page(res, 403, 'Admin access required', '<a href="/app">Back to my outing</a>');
    const [overview, own, poll, finData] = await Promise.all([
      rpc('home_overview', token).catch(() => null),
      api(rest + 'gatherly_rsvps?select=status,visibility,reason&member_id=eq.' + viewer.id, { token }),
      rpc('venue_read', token).catch(() => null),
      rpc('finance_read', token).catch(() => null),
    ]);
    const openPolls = [];
    if (poll?.state === 'open') {
      openPolls.push({ title: 'Official Outing Venue Poll', deadline: poll.deadline ? new Date(poll.deadline).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' }) : '', voted: Boolean(poll.voted), href: '/admin/venues' });
    }
    const pendingItems = [];
    const pendingPay = Number(finData?.totals?.pending_payments_count ?? 0);
    if (pendingPay > 0) pendingItems.push({ label: `${pendingPay} payment proof${pendingPay > 1 ? 's' : ''} pending verification`, href: '/admin/finance' });
    if (poll?.state === 'closed' && !poll?.finalized_option_id) pendingItems.push({ label: 'Venue poll closed — ready to finalize', href: '/admin/venues' });
    return send(res, 200, simplifiedDashboardPage({
      viewer,
      overview,
      ownRsvp: own[0] ?? null,
      openPolls,
      pendingItems,
      adminView: true,
      canAdmin: true,
      saved: url.searchParams.get('saved') ? 'Attendance saved.' : '',
    }));
  }
  if ((path === '/app' && !form) || (path === '/app/rsvp' && form)) {
    const result = form ? validateResponse(form) : null;
    if (result && !result.error) {
      await api(rest + 'gatherly_rsvps?on_conflict=member_id', { token, merge: true, body: { member_id: viewer.id, ...result } });
      return redirect(res, '/app?saved=1');
    }
    const [overview, own, poll] = await Promise.all([
      rpc('home_overview', token).catch(() => null),
      api(rest + 'gatherly_rsvps?select=status,visibility,reason&member_id=eq.' + viewer.id, { token }),
      rpc('venue_read', token).catch(() => null),
    ]);
    const openPolls = [];
    if (poll?.state === 'open') {
      openPolls.push({ title: 'Official Outing Venue Poll', deadline: poll.deadline ? new Date(poll.deadline).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' }) : '', voted: Boolean(poll.voted), href: '/venues' });
    }
    return send(res, result ? 422 : 200, simplifiedDashboardPage({
      viewer,
      overview,
      ownRsvp: own[0] ?? null,
      openPolls,
      adminView: false,
      canAdmin: viewer.role === 'admin',
      saved: url.searchParams.get('saved') ? 'Attendance saved.' : '',
    }));
  }
  return page(res, 404, 'Page not found', '<a href="/app">Back to my outing</a>');
}

export function appHandler(req, res) {
  const isHttps = String(req.headers['x-forwarded-proto'] ?? 'http').split(',')[0].trim() === 'https';
  return route(req, res).catch(error => {
    if (error.status === 401) return redirect(res, '/login', cookie('', 0, isHttps));
    if (error.status === 403) return page(res, 403, 'Access denied', '<a href="/app">Back to my outing</a>');
    console.error(error.message);
    return page(res, 503, 'Gatherly is unavailable', '<p>Try again shortly.</p>');
  });
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectRun) createServer(appHandler).listen(Number(process.env.PORT ?? 3000), '127.0.0.1');














if(isDirectRun&&project&&key)startPushWorker(rpc,{
  publicKey:process.env.GATHERLY_PUSH_PUBLIC,privateKey:process.env.GATHERLY_PUSH_PRIVATE,
  secret:process.env.GATHERLY_PUSH_WORKER,subject:process.env.GATHERLY_PUSH_SUBJECT||'mailto:notifications@gatherly.local',
});
