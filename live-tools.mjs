import {layout} from './server.mjs';
import {e,peso} from './event-tools.mjs';
import {centavos,financeUuid as uuid} from './finance.mjs';
const read=(f,k)=>String(f.get(k)??'').trim();
const states=['On the way','Arrived','Checked in','Checked out'];
const kinds=['Opening balance','Sponsorship','Fund expense','Reimbursement'];
const n=(s,min,max)=>/^\d{1,5}$/.test(s)&&+s>=min&&+s<=max;
const validDate=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
export function controlInput(key,f){
  const target=read(f,'target'),note=read(f,'note');
  if(key==='live'){
    const next_step=read(f,'state'),person=read(f,'person');
    if((states.includes(next_step)||['Open','Close'].includes(next_step))&&(!person||uuid.test(person)))
      return {name:'live_write',body:{person:person||null,next_step}};
  }
  if(key==='tournament-create'){
    const style=read(f,'format'),teams=read(f,'teams').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
    if(uuid.test(target)&&['Elimination','Round robin'].includes(style)&&teams.length>=2&&teams.length<=16&&
      new Set(teams.map(x=>x.toLowerCase())).size===teams.length&&teams.every(x=>x.length<=80)&&
      (style==='Round robin'||[2,4,8,16].includes(teams.length)))return {name:'tournament_create',body:{target,style,teams}};
  }
  if(key==='tournament-score'){
    const round_id=read(f,'round'),slot=read(f,'slot'),a=read(f,'a'),b=read(f,'b');
    if(uuid.test(target)&&n(round_id,1,10)&&n(slot,1,120)&&n(a,0,9999)&&n(b,0,9999))
      return {name:'tournament_score',body:{target,round_id:+round_id,slot:+slot,a:+a,b:+b}};
  }
  if(key==='cash'){
    const kind=read(f,'kind'),label=read(f,'label'),ref=read(f,'ref'),occurred=read(f,'occurred'),amount=centavos(read(f,'amount'));
    if(kinds.includes(kind)&&label&&label.length<=120&&ref&&ref.length<=80&&validDate(occurred)&&amount>0&&amount<=100000000)
      return {name:'cash_write',body:{kind,label,ref,occurred,amount}};
  }
  if(key==='cash-reverse'&&uuid.test(target)&&note&&note.length<=500)return {name:'cash_reverse',body:{target,note}};
  return null;
}
const h=(k,x)=>`<input type="hidden" name="${k}" value="${e(x)}">`;
const saved=x=>x?'<p role="status">Saved.</p>':'';
const options=xs=>xs.map(x=>`<option>${e(x)}</option>`).join('');
const time=x=>e(x?.replace('T',' ').slice(0,16));
export function livePage(d,admin,changed){
  const action=admin?'/admin/live':'/live';
  const pick=(person='')=>`<form method="post" action="${action}">${h('person',person)}
    <label>Status <select name="state">${options(admin?states:
      d.own==='Checked in'?['Checked out']:d.own==='Arrived'?['Checked in']:
      d.own==='On the way'?['Arrived','Checked in']:['On the way','Arrived','Checked in'])}</select></label>
    <button>Record status</button></form>`;
  return layout('Live outing',`<section class="hero"><h1>Live outing</h1><p>${d.count} checked in · ${d.open?'Check-in open':'Check-in closed'}</p>${saved(changed)}
    ${admin?`<form method="post" action="${action}"><button name="state" value="${d.open?'Close':'Open'}">${d.open?'Close check-in':'Open check-in'}</button></form>`:''}</section>
    <section class="card"><h2>${admin?'Member check-in':'My check-in'}</h2>
    ${!admin?`<p>${e(d.own||'No status yet')}</p>${d.open&&d.going&&d.own!=='Checked out'?pick():''}
    ${d.open&&!d.going?'<p>Confirm Going in My outing to use self check-in.</p>':''}`:
    `<ul class="schedule">${d.members.map(x=>`<li><strong>${e(x.name)}</strong><p>${e(x.status||'No status')}</p>${d.open?pick(x.id):''}</li>`).join('')}</ul>`}</section>
    <section class="card"><h2>Itinerary</h2>${d.recent?`<p>Most recent scheduled item: ${e(d.recent.title)} · ${time(d.recent.starts)} PHT</p>`:''}
    ${d.schedule.length?`<ul class="schedule">${d.schedule.map(x=>`<li><strong>${e(x.title)}</strong><p>${time(x.starts)} PHT · ${e(x.location)}</p></li>`).join('')}</ul>`:'<p>No upcoming itinerary items.</p>'}
    <div class="links"><a href="/rides">Rides</a><a href="/gallery">Camera and gallery</a><a href="/expenses">Record expense</a></div></section>`,admin?'admin':'app',true);
}
function standings(matches){
  const counts=new Map();
  for(const m of matches){
    for(const team of [m.team_a,m.team_b]) if(team&&!counts.has(team))counts.set(team,{team,points:0,played:0,diff:0});
    if(m.score_a===null||m.score_b===null)continue;
    const a=counts.get(m.team_a),b=counts.get(m.team_b);
    a.played++;b.played++;a.diff+=m.score_a-m.score_b;b.diff+=m.score_b-m.score_a;
    if(m.score_a===m.score_b){a.points++;b.points++;} else (m.score_a>m.score_b?a:b).points+=3;
  }
  return [...counts.values()].sort((a,b)=>b.points-a.points||b.diff-a.diff||a.team.localeCompare(b.team));
}
export function tournamentsPage(data,admin,changed){
  const config=admin&&data.available.length?`<section class="card"><h2>Create tournament</h2><form method="post" action="/admin/tournaments/create">
    <label>Finalized game <select required name="target">${data.available.map(g=>`<option value="${g.id}">${e(g.title)}</option>`).join('')}</select></label>
    <label>Format <select name="format"><option>Elimination</option><option>Round robin</option></select></label>
    <label>Team names, one per line <textarea required name="teams" rows="5" maxlength="1320"></textarea></label>
    <small>Elimination supports 2, 4, 8, or 16 teams. Round robin supports 2–16 teams.</small><button>Create tournament</button></form></section>`:'';
  const brackets=data.events.map(t=>{
    const final=t.format==='Elimination'?t.matches.at(-1):null;
    return `<section class="card"><h2>${e(t.title)} · ${e(t.format)}</h2>
      ${final?.winner?`<p>Winner: <strong>${e(final.winner)}</strong></p>`:''}
      ${t.format==='Round robin'?`<h3>Standings</h3><ol>${standings(t.matches).map(row=>`<li>${e(row.team)} · ${row.points} points · ${row.played} played</li>`).join('')}</ol>`:''}
      <ul class="schedule">${t.matches.map(m=>`<li><p>Round ${m.round_no} · Match ${m.position}</p><strong>${e(m.team_a||'To be decided')} vs ${e(m.team_b||'To be decided')}</strong>
        ${m.score_a!==null?`<p>${m.score_a} – ${m.score_b}${m.winner?' · '+e(m.winner)+' won':' · Draw'}</p>`:''}
        ${admin&&m.score_a===null&&m.team_a&&m.team_b?`<form method="post" action="/admin/tournaments/score">${h('target',t.id)}${h('round',m.round_no)}${h('slot',m.position)}
          <div class="option-fields"><label>${e(m.team_a)} score <input required type="number" name="a" min="0" max="9999"></label>
          <label>${e(m.team_b)} score <input required type="number" name="b" min="0" max="9999"></label></div><button>Finalize match score</button></form>`:''}</li>`).join('')}</ul></section>`;
  }).join('');
  return layout('Tournaments',`<section class="hero"><h1>Tournaments</h1>${saved(changed)}</section>${config}${brackets||'<section class="card"><p>No tournaments yet. Finalize a game first to create one.</p></section>'}`,admin?'admin':'app',true);
}
const cashMetrics=[['Opening balance','opening'],['Verified collections','collections'],['Sponsorships','sponsorship'],['Paid refunds','refunds'],['Fund expenses','expenses'],['Reimbursements','reimbursements'],['Remaining cash','remaining']];
export function cashCsv(d){
  return 'Metric,PHP\r\n'+cashMetrics.map(([label,key])=>`"${label}",${(d[key]/100).toFixed(2)}`).join('\r\n')+'\r\n';
}
export function cashPage(d,changed){
  return layout('Cash reconciliation',`<section class="hero"><h1>Cash reconciliation</h1><p>Remaining official cash: <strong>${peso(d.remaining)}</strong></p>
    ${saved(changed)}<a class="secondary" href="/admin/cash.csv">Download totals CSV</a></section>
    <div class="columns"><section class="card"><h2>Cash totals</h2><dl class="report-list">${cashMetrics.map(([label,key])=>`<div><dt>${label}</dt><dd>${peso(d[key])}</dd></div>`).join('')}</dl></section>
    <section class="card"><h2>Record a cash entry</h2><p>Record only actual fund activity. Verified collections and paid refunds are included automatically.</p>
    <form method="post" action="/admin/cash"><label>Entry type <select name="kind">${options(kinds)}</select></label>
      <label>Description <input required name="label" maxlength="120"></label><label>Unique reference <input required name="ref" maxlength="80"></label>
      <label>Amount (PHP) <input required type="number" min="0.01" max="1000000" step="0.01" name="amount"></label>
      <label>Date <input required type="date" name="occurred"></label><button>Record cash entry</button></form></section></div>
    <section class="card"><h2>Cash entry history</h2>${d.entries.map(x=>`<article class="idea"><h3>${e(x.label)} · ${peso(x.cents)}</h3>
      <p>${e(x.kind)} · ${e(x.reference)} · ${e(x.occurred)}${x.reversed_at?' · Reversed':''}</p>
      ${x.reversed_at?`<p>${e(x.reversal_note)}</p>`:`<details><summary>Reverse entry</summary><form method="post" action="/admin/cash/reverse">${h('target',x.id)}
      <label>Reason <textarea required name="note" maxlength="500" rows="2"></textarea></label><button>Reverse with audit note</button></form></details>`}</article>`).join('')||'<p>No manual entries yet.</p>'}</section>`,'admin',true);
}
