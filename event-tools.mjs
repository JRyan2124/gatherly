import {layout} from './server.mjs';
import {centavos,financeUuid as uuid} from './finance.mjs';
export const e=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const peso=c=>new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP'}).format(Number(c)/100);
const read=(f,k)=>String(f.get(k)??'').trim();
const str=(x,max)=>!!x&&x.length<=max;
const num=(x,min,max)=>/^-?\d{1,8}$/.test(x)&&+x>=min&&+x<=max;
const cash=x=>Number.isInteger(x)&&x>=0&&x<=100000000;
const kinds=['Non-alcoholic drink','Ice','Cups','Snacks'];
const cats=['Materials','Prizes','Contingency'];
export function funInput(action,f){
  const r=k=>read(f,k),target=r('target'),title=r('title');
  if(action==='drink_add'){
    const kind=r('kind'),units=r('units'),quantity=r('quantity'),buyer=r('buyer');
    if(uuid.test(target)&&str(title,120)&&kinds.includes(kind)&&str(units,80)&&num(quantity,1,10000)&&(!buyer||uuid.test(buyer)))
      return {target,title,kind,units,quantity:+quantity,buyer:buyer||null};
  }
  if(action==='drink_choice'&&uuid.test(target)&&num(r('servings'),0,20)) return {target,servings:+r('servings')};
  if(action==='drink_obtained'&&uuid.test(target)) return {target};
  if(action==='game_add'){
    const instructions=r('instructions'),materials=r('materials'),safety=r('safety'),minutes=r('minutes'),min=r('min'),max=r('max');
    if(str(title,120)&&str(instructions,1500)&&materials.length<=600&&safety.length<=600&&num(minutes,1,1200)&&num(min,1,1000)&&num(max,+min,1000))
      return {title,instructions,materials,safety,minutes:+minutes,min:+min,max:+max};
  }
  if(action==='game_phase'&&['Open','Closed'].includes(r('phase'))&&num(r('limit')||'1',1,10)) return {phase:r('phase'),limit:+(r('limit')||1)};
  if(action==='game_vote'){
    const choices=[...new Set(f.getAll('choice'))];if(choices.length&&choices.length<=10&&choices.every(id=>uuid.test(id))) return {choices};
  }
  if(action==='game_finalize'&&uuid.test(target)&&(!r('itinerary')||uuid.test(r('itinerary')))) return {target,itinerary:r('itinerary')||null};
  if(action==='game_score'&&uuid.test(target)&&str(r('team'),80)&&num(r('points'),-10000,10000)&&+r('points')!==0&&str(r('note'),300))
    return {target,team:r('team'),points:+r('points'),note:r('note')};
  if(action==='prize_budget'){
    const values=Object.fromEntries(cats.map(k=>[k.toLowerCase(),centavos(r(k.toLowerCase()))]));
    if(Object.values(values).every(cash)) return values;
  }
  if(action==='prize_add'&&str(title,120)&&cats.includes(r('category'))&&cash(centavos(r('amount'))))
    return {title,category:r('category'),cents:centavos(r('amount'))};
  if(action==='prize_step'&&uuid.test(target)&&['Purchased','Awarded'].includes(r('state'))&&r('recipient').length<=120&&
    (r('state')==='Purchased'||str(r('recipient'),120))) return {target,state:r('state'),recipient:r('recipient')};
  return null;
}
const h=(name,value)=>`<input type="hidden" name="${name}" value="${e(value)}">`;
const form=(admin,action,body)=>`<form method="post" action="${admin?'/admin':''}/event-tools/${action}">${body}</form>`;
const input=(name,label,max)=>`<label>${label}<input name="${name}" maxlength="${max}" required></label>`;
const field=(name,label,max,required=false)=>`<label>${label}<textarea name="${name}" maxlength="${max}" rows="2" ${required?'required':''}></textarea></label>`;
const integer=(name,label,min,max,value='')=>`<label>${label}<input name="${name}" type="number" min="${min}" max="${max}" value="${e(value)}" required></label>`;
const pesos=(name,label,value='')=>`<label>${label}<input name="${name}" type="number" step="0.01" min="0" max="1000000" value="${e(value)}" required></label>`;
const select=(name,label,rows,allowEmpty=false)=>`<label>${label}<select name="${name}" ${allowEmpty?'':'required'}>${allowEmpty?'<option value="">None</option>':''}
  ${rows.map(x=>`<option value="${e(x.id??x)}">${e(x.title??x.name??x)}</option>`).join('')}</select></label>`;
const button=label=>`<button>${label}</button>`;
const collapse=(label,content)=>`<details><summary>${label}</summary>${content}</details>`;

function drinks(data,admin){
  const items=data.drinks.map(x=>`<article class="idea"><h3>${e(x.title)}</h3>
    <p>${e(x.activity)} · ${e(x.kind)} · ${x.quantity} ${e(x.units)} planned · ${x.obtained?'Purchased':'Needed'}</p>
    ${x.buyer?`<p>Buyer: ${e(x.buyer)}</p>`:''}${Number.isInteger(x.demand)?`<p>Requested servings: ${x.demand}</p>`:''}
    ${!x.obtained&&(admin||x.mine)?form(admin,'drink_obtained',h('target',x.id)+button('Mark purchased')):''}
    ${!admin&&x.joined&&x.kind==='Non-alcoholic drink'?form(false,'drink_choice',h('target',x.id)+
      integer('servings','Your requested servings (0 to clear)',0,20,x.servings)+button('Save preference')):''}</article>`).join('');
  const setup=admin&&data.activities.length?collapse('Add drink or supplies',form(true,'drink_add',
    select('target','Optional activity',data.activities)+input('title','Item',120)+select('kind','Category',kinds)+
    integer('quantity','Planned quantity',1,10000)+input('units','Units (e.g. bottles)',80)+select('buyer','Buyer',data.members,true)+button('Add item'))):'';
  return `<section class="card"><h2>Drinks and supplies</h2>
    <p>Choose non-alcoholic drinks after joining the related optional activity. Preferences do not create a charge.</p>
    ${setup}${items||'<p>No drink items or supplies planned yet.</p>'}</section>`;
}

function games(data,admin){
  const p=data.poll,mayVote=!admin&&p.state==='Open'&&!p.voted;
  const library=admin&&p.state==='Draft'?collapse('Add a game',form(true,'game_add',
    input('title','Game name',120)+field('instructions','Instructions',1500,true)+field('materials','Materials',600)+field('safety','Safety notes',600)+
    `<div class="option-fields">${integer('minutes','Duration in minutes',1,1200)}${integer('min','Minimum players',1,1000)}${integer('max','Maximum players',1,1000)}</div>`+button('Add game'))):'';
  const openClose=admin&&p.state!=='Closed'&&(p.state==='Open'||data.games.length>=2)?form(true,'game_phase',
    h('phase',p.state==='Open'?'Closed':'Open')+(p.state==='Draft'?integer('limit','Maximum selections per ballot',1,Math.min(10,data.games.length),1):'')+
    button(p.state==='Open'?'Close voting':'Open game voting')):'';
  const cards=data.games.map(g=>`<article class="idea"><h3>${e(g.title)}</h3>
    <p>${g.minutes} min · ${g.min_players}–${g.max_players} players · ${g.finalized?'Finalized':'Option'}</p><p class="option-details">${e(g.instructions)}</p>
    ${g.materials?`<p><strong>Materials</strong> ${e(g.materials)}</p>`:''}${g.safety?`<p><strong>Safety</strong> ${e(g.safety)}</p>`:''}
    ${g.itinerary?`<p>Itinerary: ${e(g.itinerary)}</p>`:''}
    ${p.results?`<p>${g.votes} selections</p>`:''}
    ${mayVote?`<label class="vote-choice"><input type="checkbox" name="choice" value="${g.id}"> Choose ${e(g.title)}</label>`:''}
    ${admin&&p.state!=='Open'?collapse(g.finalized?'Update itinerary link':'Finalize game',
      form(true,'game_finalize',h('target',g.id)+select('itinerary','Itinerary item',data.itinerary,true)+button('Save finalized game'))):''}
    ${g.scores.length?`<h4>Scoreboard</h4><ol>${g.scores.map(row=>`<li>${e(row.team)} · ${row.points}</li>`).join('')}</ol>`:''}
    ${admin&&g.finalized?collapse('Record points',form(true,'game_score',h('target',g.id)+input('team','Team',80)+
      integer('points','Points to add or subtract',-10000,10000)+field('note','Reason',300,true)+button('Record points'))):''}
    ${admin&&g.history.length?collapse('Score history',`<ul>${g.history.map(r=>`<li>${e(r.team)} · ${r.points} · ${e(r.reason)}</li>`).join('')}</ul>`):''}
    </article>`).join('');
  return `<section class="card"><h2>Games</h2><p><a href="${admin?'/admin/tournaments':'/tournaments'}">Tournament brackets and standings</a></p><p>${p.state==='Open'?p.voted?'Your anonymous ballot is saved.':`Voting is open. Pick up to ${p.limit}.`:
    p.state==='Closed'?(p.results?'Voting closed. Aggregate results appear below.':'Voting closed. Totals stay private below three ballots.'):'Voting has not started.'}</p>
    ${library}${openClose}${mayVote?form(false,'game_vote',cards+button('Submit anonymous ballot')):cards||'<p>No games added yet.</p>'}</section>`;
}
function prizes(data,admin){
  const planned=cat=>data.prizes.filter(x=>x.category===cat).reduce((sum,x)=>sum+x.cents,0);
  const budget=`<dl class="stats wallet-stats">${cats.map(k=>`<div><dt>${k} unplanned</dt><dd>${peso(data.budget[k.toLowerCase()]-planned(k))}</dd></div>`).join('')}</dl>`;
  const controls=admin?collapse('Set budget',form(true,'prize_budget',cats.map(k=>pesos(k.toLowerCase(),k,(data.budget[k.toLowerCase()]/100).toFixed(2))).join('')+button('Save budget')))+
    collapse('Plan an item',form(true,'prize_add',input('title','Item',120)+select('category','Budget category',cats)+pesos('amount','Planned cost (PHP)')+button('Add planned item'))):'';
  const rows=data.prizes.map(x=>`<article class="idea"><h3>${e(x.title)} · ${peso(x.cents)}</h3>
    <p>${e(x.category)} · ${e(x.state)}${x.recipient?' · Awarded to '+e(x.recipient):''}</p>
    ${admin&&x.state==='Planned'?form(true,'prize_step',h('target',x.id)+h('state','Purchased')+button('Mark purchased')):''}
    ${admin&&x.state==='Purchased'&&x.category==='Prizes'?form(true,'prize_step',h('target',x.id)+h('state','Awarded')+input('recipient','Recipient',120)+button('Record award')):''}</article>`).join('');
  return `<section class="card"><h2>Games and prize fund plan</h2><p>These are planning limits and item costs. Official payments are tracked in Collections.</p>
    ${budget}${controls}${rows||'<p>No planned items yet.</p>'}</section>`;
}
export function funPage(data,admin,saved){
  return layout('Drinks, games and prizes',`<section class="hero"><h1>Drinks, games and prizes</h1>
    ${saved?'<p role="status">Saved.</p>':''}</section>${drinks(data,admin)}${games(data,admin)}${prizes(data,admin)}`,admin?'admin':'app',true);
}

