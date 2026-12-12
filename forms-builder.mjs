import {layout} from './server.mjs';
import {e} from './event-tools.mjs';
import {financeUuid as uuid} from './finance.mjs';
const types={single:'Single choice',multiple:'Multiple choice',three:'Yes / Undecided / No',rating:'Rating (1–5)',
 ranking:'Ranking',date:'Date',budget:'Budget (PHP)',short:'Short text',long:'Long text'};
const categories=['General feedback','Venue','Faculty','Games','Date','Budget','Food','Gift'];
const audience=['All','Going','Activity'];
const f=(form,k)=>String(form.get(k)??'').trim();
const date=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const timing=s=>/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(s)&&date(s.slice(0,10));
export function formDraft(form){
  const title=f(form,'title'),intro=f(form,'intro'),category=f(form,'category'),scope=f(form,'audience');
  const activity=f(form,'activity'),opens=f(form,'opens'),closes=f(form,'closes');
  if(!title||title.length>120||intro.length>1000||!categories.includes(category)||!audience.includes(scope)||
    scope==='Activity'&&!uuid.test(activity)||(opens&&!timing(opens))||(closes&&!timing(closes))||(opens&&closes&&opens>=closes))return null;
  const entries=[];
  for(let i=1;i<=12;i++){
    const prompt=f(form,'prompt'+i);
    if(!prompt)continue;
    const type=f(form,'type'+i),raw=f(form,'options'+i),order=+(f(form,'order'+i)||i);
    if(prompt.length>200||!Object.hasOwn(types,type)||!Number.isInteger(order)||order<1||order>12)return null;
    const options=type==='three'?['Yes','Undecided','No']:
      ['single','multiple','ranking'].includes(type)?raw.split(/\r?\n/).map(x=>x.trim()).filter(Boolean):[];
    if(['single','multiple','ranking'].includes(type)&&
      (options.length<2||options.length>12||new Set(options.map(x=>x.toLowerCase())).size!==options.length||options.some(x=>x.length>100)))return null;
    const limit=type==='multiple'?+(f(form,'limit'+i)||options.length):options.length||1;
    if(!Number.isInteger(limit)||limit<1||type==='multiple'&&limit>options.length)return null;
    const prior=f(form,'depends'+i),equals=f(form,'equals'+i);
    if((prior||equals)&&(!/^(?:[1-9]|1[0-2])$/.test(prior)||!equals||equals.length>100))return null;
    entries.push({i,order,prompt,type,options,limit,required:form.has('required'+i),prior:+prior,equals});
  }
  entries.sort((a,b)=>a.order-b.order||a.i-b.i);
  if(!entries.length)return null;
  const questions=[];
  for(const [index,q] of entries.entries()){
    let condition;
    if(q.prior){
      const pos=entries.findIndex(x=>x.i===q.prior),parent=entries[pos];
      if(pos<0||pos>=index||!['single','three'].includes(parent.type)||!parent.options.includes(q.equals))return null;
      condition={question:String(pos+1),equals:q.equals};
    }
    questions.push({prompt:q.prompt,type:q.type,options:q.options,limit:q.limit,required:q.required,...(condition&&{condition})});
  }
  return {title,intro,category,audience:scope,activity:scope==='Activity'?activity:null,anonymous:category!=='General feedback'||form.has('anonymous'),
    opens:opens?opens+':00+08:00':null,closes:closes?closes+':00+08:00':null,questions};
}
export function ballotAnswers(poll,form){
  const answers={};
  for(const [i,q] of poll.questions.entries()){
    const k=String(i+1);
    if(q.condition&&answers[q.condition.question]?.value!==q.condition.equals)continue;
    let value=f(form,'q'+k);
    if(q.type==='multiple')value=form.getAll('q'+k);
    if(q.type==='ranking'){
      const ranks=q.options.map((option,j)=>({option,rank:f(form,'rank'+k+'_'+j)}));
      if(ranks.some(x=>x.rank)){
        if(ranks.some(x=>!/^(?:[1-9]|1[0-2])$/.test(x.rank)||+x.rank>ranks.length)||new Set(ranks.map(x=>x.rank)).size!==ranks.length)return null;
        value=ranks.sort((a,b)=>+a.rank-+b.rank).map(x=>x.option);
      }else value=[];
    }
    if(!value.length){if(q.required)return null;continue;}
    if(['single','three'].includes(q.type)&&!q.options.includes(value))return null;
    if(q.type==='multiple'&&(value.length>q.limit||new Set(value).size!==value.length||value.some(x=>!q.options.includes(x))))return null;
    if(q.type==='date'&&!date(value)||q.type==='rating'&&!/^[1-5]$/.test(value)||q.type==='budget'&&!/^\d{1,7}(?:\.\d{1,2})?$/.test(value))return null;
    if(q.type==='short'&&value.length>200||q.type==='long'&&value.length>1500)return null;
    const reason=q.type==='three'&&['Undecided','No'].includes(value)?f(form,'reason'+k):'';
    if(q.type==='three'&&['Undecided','No'].includes(value)&&(!reason||reason.length>500))return null;
    answers[k]=reason?{value,reason}:{value};
  }
  return answers;
}
const h=(k,v)=>`<input type="hidden" name="${k}" value="${e(v)}">`;
const opt=(v,label,current)=>`<option value="${e(v)}"${v===current?' selected':''}>${e(label)}</option>`;
const input=(label,key,max,v='',required=false)=>`<label>${label}<input name="${key}" maxlength="${max}" value="${e(v)}" ${required?'required':''}></label>`;
const area=(label,key,max,v='')=>`<label>${label}<textarea name="${key}" maxlength="${max}" rows="2">${e(v)}</textarea></label>`;
const dt=value=>value?new Date(new Date(value).getTime()+28800000).toISOString().slice(0,16):'';
function editor(p={},activities){
  const fields=Array.from({length:12},(_,i)=>{
    const k=i+1,q=p.questions?.[i];
    return `<details class="question-builder" ${q||i===0?'open':''}><summary>Question ${k}${q?' · '+e(q.prompt):''}</summary>
      ${input('Question text (blank skips this slot)','prompt'+k,200,q?.prompt)}
      <div class="option-fields"><label>Answer type <select name="type${k}">${Object.entries(types).map(([type,label])=>opt(type,label,q?.type)).join('')}</select></label>
      <label>Display order <input type="number" name="order${k}" min="1" max="12" value="${k}"></label>
      <label>Selection limit for multiple choice <input type="number" name="limit${k}" min="1" max="12" value="${q?.type==='multiple'?q.limit:''}"></label></div>
      ${area('Options, one per line for choice or ranking','options'+k,1300,q?.options?.join('\n'))}
      <label class="vote-choice"><input type="checkbox" name="required${k}" ${q?q.required?'checked':'':'checked'}> Required when shown</label>
      <div class="option-fields"><label>Show only after question slot (optional) <input name="depends${k}" type="number" min="1" max="12" value="${e(q?.condition?.question)}"></label>
      ${input('When that answer equals','equals'+k,100,q?.condition?.equals)}</div></details>`;
  }).join('');
  return `<form method="post" action="/admin/forms/save">${p.id?h('id',p.id):''}${input('Title','title',120,p.title,true)}${area('Instructions','intro',1000,p.intro)}
    <div class="option-fields"><label>Category <select name="category">${categories.map(x=>opt(x,x,p.category)).join('')}</select></label>
    <label>Audience <select name="audience">${audience.map(x=>opt(x,x,p.audience)).join('')}</select></label>
    <label>Activity for Activity audience <select name="activity"><option value="">None</option>${activities.map(x=>opt(x.id,x.name,p.activity)).join('')}</select></label>
    <label>Opens (Philippine time) <input type="datetime-local" name="opens" value="${dt(p.opens)}"></label>
    <label>Deadline (Philippine time) <input type="datetime-local" name="closes" value="${dt(p.closes)}"></label></div>
    <label class="vote-choice"><input name="anonymous" type="checkbox" ${p.anonymous===false?'':'checked'}> Anonymous responses</label>
    <small>Preference categories always stay anonymous. For General feedback, you may choose an identified form.</small>
    ${fields}<button>Save draft</button></form>`;
}
function ballot(poll,preview){
  return `<form method="post" action="/forms/vote">${h('id',poll.id)}
  ${poll.questions.map((q,i)=>{
    const k=String(i+1),label=e(q.prompt);
    let control;
    if(q.type==='single'||q.type==='three'||q.type==='rating'){
      const list=q.type==='rating'?['1','2','3','4','5']:q.options;
      control=`<div class="choices">${list.map(x=>`<label><input type="radio" name="q${k}" value="${e(x)}"> ${e(x)}</label>`).join('')}</div>`;
    }else if(q.type==='multiple')control=`<p>Choose up to ${q.limit}.</p><div class="choices">${q.options.map(x=>`<label><input name="q${k}" type="checkbox" value="${e(x)}"> ${e(x)}</label>`).join('')}</div>`;
    else if(q.type==='ranking')control=`<p>Rank all options, using each number once.</p>${q.options.map((x,j)=>`<label>${e(x)} <input type="number" min="1" max="${q.options.length}" name="rank${k}_${j}"></label>`).join('')}`;
    else if(q.type==='date'||q.type==='budget')control=`<label>Answer <input name="q${k}" type="${q.type==='date'?'date':'number'}" ${q.type==='budget'?'min="0" step="0.01"':''}></label>`;
    else control=q.type==='short'?input('Answer','q'+k,200):area('Answer','q'+k,1500);
    return `<fieldset class="idea" ${q.condition?`data-depends="${e(q.condition.question)}" data-equals="${e(q.condition.equals)}"`:''}>
      <legend>${label}${q.required?' (required)':''}</legend>${control}
      ${q.type==='three'?area('Reason if Undecided or No','reason'+k,500):''}</fieldset>`;
  }).join('')}
  ${preview?'<p>Participant preview. Responses are disabled here.</p>':'<button>Submit response</button>'}
  <script src="/forms-client.js" defer></script></form>`;
}
function results(p){
  if(!['Closed','Finalized','Archived'].includes(p.phase))return '';
  if(!p.results)return '<p>Anonymous totals remain hidden until at least three people have responded.</p>';
  return `<h3>Results</h3>${p.results.map((r,i)=>`<article class="idea"><h4>${e(p.questions[i].prompt)}</h4>
    ${p.questions[i].type==='ranking'?'<p>First-place selections</p>':''}
    <dl class="report-list">${Object.entries(r??{}).map(([v,count])=>`<div><dt>${e(v)}</dt><dd>${e(count??'No responses')}</dd></div>`).join('')}</dl></article>`).join('')}
    ${p.identified?.length?`<details><summary>Identified responses (admin only)</summary>
    ${p.identified.map(r=>`<article class="idea"><strong>${e(r.member)}</strong><dl>${Object.entries(r.answers).map(([k,a])=>
    `<dt>${e(p.questions[+k-1].prompt)}</dt><dd>${e(Array.isArray(a.value)?a.value.join(', '):a.value)}${a.reason?' · '+e(a.reason):''}</dd>`).join('')}</dl></article>`).join('')}</details>`:''}`;
}
export function formsPage({rows,admin,detail,activities,saved}){
  const base=admin?'/admin/forms':'/forms';
  let content;
  if(detail){
    const [p]=rows;
    const commands={Draft:['Publish'],Scheduled:['Close'],Open:['Close'],Closed:['Finalize'],Finalized:['Archive'],Archived:[]};
    content=`<section class="hero"><a href="${base}">Back to forms</a><h1>${e(p.title)}</h1><p>${e(p.phase)} · ${p.anonymous?'Anonymous':'Identified'}</p>
      ${p.intro?`<p>${e(p.intro)}</p>`:''}${saved?'<p role="status">Saved.</p>':''}</section>
      <section class="card">${admin?`<form method="post" action="/admin/forms/state">${h('id',p.id)}<div class="links">
      ${[...(commands[p.phase]??[]),'Duplicate'].map(x=>`<button name="action" value="${x.toLowerCase()}">${x}</button>`).join('')}</div></form>
      ${p.phase==='Draft'?`<details><summary>Edit draft</summary>${editor(p,activities)}</details>`:''}
      <details><summary>Participant preview</summary>${ballot(p,true)}</details>`:
      p.phase==='Open'&&p.eligible&&!p.voted?ballot(p,false):p.voted?'<p>Your response was submitted.</p>':'<p>Responses are not open.</p>'}
      ${results(p)}</section>`;
  }else content=`<section class="hero"><h1>Polls and forms</h1></section><section class="card"><h2>${admin?'Manage forms':'Available forms'}</h2>
    ${rows.map(p=>`<article class="idea"><a href="${base}?id=${p.id}"><strong>${e(p.title)}</strong></a>
    <p>${e(p.phase)} · ${p.anonymous?'Anonymous':'Identified'}${p.voted?' · Responded':''}</p></article>`).join('')||'<p>No forms here yet.</p>'}
    ${admin?`<details><summary>Create form</summary>${editor({},activities)}</details>`:''}</section>`;
  return layout('Polls and forms',content,admin?'admin':'app',true);
}
