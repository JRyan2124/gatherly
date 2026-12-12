import { layout } from './server.mjs';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
})[c]);
const choices = ['Yes','Undecided','No'];
const scopes = ['Event','Group'];
const topics = ['General','Venue','Activities','Food','Transport','Budget'];
const states = ['Submitted','Under Review','Approved','Declined','Implemented'];
const options = (list, current) => list.map(i => `<option${i === current ? ' selected' : ''}>${esc(i)}</option>`).join('');
const text = (form, field) => String(form.get(field) ?? '').trim();

export function consultationAction(path, form) {
  if (path === '/consultation/faculty') {
    const answer = text(form,'answer'), explanation = text(form,'explanation');
    if (!choices.includes(answer) || (answer !== 'Yes' && (!explanation || explanation.length > 500)))
      return {error:'Pumili ng sagot at maglagay ng dahilan kung Undecided o No.'};
    return {name:'faculty_vote', body:{answer,explanation:answer === 'Yes' ? '' : explanation}};
  }
  if (path === '/consultation/suggestions') {
    const board = text(form,'board'), topic = text(form,'topic'), message = text(form,'message');
    if (!scopes.includes(board) || !topics.includes(topic) || !message || message.length > 1500)
      return {error:'Enter a suggestion and select its board and category.'};
    return {name:'suggest', body:{board,topic,message,hide_name:form.has('hide_name')}};
  }
  if (path === '/admin/consultation/faculty-phase') {
    const target = text(form,'target');
    return ['open','closed'].includes(target) ? {name:'faculty_phase', body:{target}} : {error:'Invalid voting status.'};
  }
  if (path === '/admin/consultation/faculty-decision') {
    const outcome = text(form,'outcome'), assigned = text(form,'assigned');
    return ['Invite','Do not invite'].includes(outcome) && assigned.length <= 120
      ? {name:'faculty_decide', body:{outcome,assigned}} : {error:'Enter a valid decision and coordinator.'};
  }
  if (path === '/admin/consultation/suggestions') {
    const target = text(form,'target'), next_status = text(form,'next_status'), reply = text(form,'reply');
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(target) || !states.includes(next_status) || reply.length > 1000)
      return {error:'Enter a valid review status and reply.'};
    return {name:'review_suggestion', body:{target,next_status,reply}};
  }
  return null;
}

function facultyCard(poll, admin) {
  const vote = poll.state === 'open' && !poll.voted && !admin ? `<form method="post" action="/consultation/faculty">
    <fieldset><legend>Your anonymous vote</legend><div class="choices">${choices.map(choice => `<label><input required type="radio" name="answer" value="${choice}"> ${choice}</label>`).join('')}</div></fieldset>
    <label>Reason for Undecided or No <textarea name="explanation" maxlength="500" rows="3"></textarea></label>
    <small>Tagalog or Taglish is welcome. Individual votes and reasons are private.</small>
    <button>Submit vote</button></form>` : '';
  const controls = !admin ? '' : poll.state !== 'closed'
    ? `<form method="post" action="/admin/consultation/faculty-phase"><button name="target" value="${poll.state === 'draft' ? 'open' : 'closed'}">${poll.state === 'draft' ? 'Open faculty poll' : 'Close faculty poll'}</button></form>`
    : `<form method="post" action="/admin/consultation/faculty-decision">
      <label>Final decision <select name="outcome">${options(['Invite','Do not invite'],poll.decision)}</select></label>
      <label>Invitation coordinator <input name="assigned" maxlength="120" value="${esc(poll.coordinator)}"></label>
      <button>Save decision</button></form>`;
  const result = poll.state !== 'closed' ? '' : poll.counts
    ? `<dl class="stats faculty-stats">${choices.map(choice => `<div><dt>${choice}</dt><dd>${poll.counts[choice]}</dd></div>`).join('')}</dl>`
    : '<p>Totals stay private when fewer than three people voted.</p>';
  return `<section class="card"><h2>Faculty invitation</h2><h3>Gusto mo bang mag-invite tayo ng faculty members sa outing?</h3>
    <p>${poll.state === 'draft' ? 'Voting has not started.' : poll.state === 'closed' ? 'Voting closed.' : poll.voted ? 'Your anonymous vote is saved.' : 'Voting is open.'}</p>
    ${vote}${result}${poll.decision ? `<p>Final decision: <strong>${esc(poll.decision)}</strong></p>` : ''}
    ${poll.coordinator ? `<p>Coordinator: ${esc(poll.coordinator)}</p>` : ''}${controls}</section>`;
}

export function consultationPage(data, admin, {filter, saved}) {
  const portal = admin ? '/admin/consultation' : '/consultation';
  const suggestionForm = admin ? '' : `<form method="post" action="/consultation/suggestions">
    <div class="option-fields"><label>Board <select name="board">${options(scopes)}</select></label>
    <label>Category <select name="topic">${options(topics)}</select></label></div>
    <label>Your suggestion <textarea required name="message" maxlength="1500" rows="4"></textarea></label>
    <label class="vote-choice"><input type="checkbox" name="hide_name"> Post anonymously</label>
    <small>Approved members can read suggestions. Leave identifying details out if you want to stay anonymous.</small>
    <button>Post suggestion</button></form>`;
  const list = data.suggestions.filter(idea => !filter || idea.scope === filter);
  const entries = list.map(idea => `<article class="idea"><p class="idea-meta">${esc(idea.scope)} · ${esc(idea.category)} · ${esc(idea.status)}</p>
    <p class="option-details">${esc(idea.idea)}</p>${idea.author ? `<p>From ${esc(idea.author)}</p>` : '<p>Anonymous</p>'}
    ${idea.response ? `<p><strong>Admin response</strong> ${esc(idea.response)}</p>` : ''}
    ${admin ? `<form method="post" action="/admin/consultation/suggestions">
      <input type="hidden" name="target" value="${esc(idea.id)}">
      <label>Status <select name="next_status">${options(states,idea.status)}</select></label>
      <label>Public reply <textarea name="reply" maxlength="1000" rows="2">${esc(idea.response)}</textarea></label>
      <button>Save review</button></form>` : ''}</article>`).join('');
  return layout('Polls and suggestions', `<section class="hero"><h1>Polls and suggestions</h1>
    ${saved ? '<p role="status">Saved.</p>' : ''}</section>
    ${facultyCard(data.faculty,admin)}
    <section class="card" id="suggestions"><h2>Suggestions</h2>${suggestionForm}
    <nav aria-label="Suggestion board"><a href="${portal}#suggestions" ${!filter ? 'aria-current="page"' : ''}>All</a>
    ${scopes.map(scope => `<a href="${portal}?board=${scope}#suggestions" ${scope === filter ? 'aria-current="page"' : ''}>${scope}</a>`).join('')}</nav>
    ${entries || '<p>No suggestions on this board yet.</p>'}</section>`, admin ? 'admin' : 'app', true);
}
