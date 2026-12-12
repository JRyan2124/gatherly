import assert from 'node:assert/strict';
import { test } from 'node:test';
import { consultationAction, consultationPage } from './consultation.mjs';
import { optionInput, venuePoll } from './planning.mjs';

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5x8AAAAASUVORK5CYII=';

test('multipart venue upload preserves PNG bytes and validates peso amounts', async () => {
  const form = new FormData();
  for (const [field,value] of Object.entries({title:'Beach',location:'Boac',details:'Pool',entrance:'50.25',cottage:'0'})) {
    form.set(field,value);
  }
  form.set('photo',new Blob([Buffer.from(png,'base64')],{type:'image/png'}),'venue.png');
  const request = new Request('http://localhost/admin/venue-options',{method:'POST',body:form});
  const parsed = await new Response(await request.arrayBuffer(), {
    headers:{'Content-Type':request.headers.get('content-type')},
  }).formData();
  assert.deepEqual(await optionInput(parsed),{
    title:'Beach',location:'Boac',details:'Pool',entrance:'50.25',cottage:'0',photo:png,photo_type:'image/png',
  });
  parsed.set('photo',new Blob(['not an image'],{type:'image/png'}),'fake.png');
  assert.match((await optionInput(parsed)).error,/Upload a JPG/);
  parsed.set('photo',new Blob([Buffer.alloc(1048577)],{type:'image/png'}),'large.png');
  assert.match((await optionInput(parsed)).error,/1 MB/);
  parsed.set('entrance','-1');
  assert.match((await optionInput(parsed)).error,/peso rates/);
});

test('venue vote UI allows voting and switching vote while open, and shows totals when closed', () => {
  const options = [{id:'1',title:'Beach',location:'Boac',photo_available:true,entrance:50,cottage:0,votes:3}];
  const open = venuePoll({state:'open',options,voted:false,results_available:false},false);
  assert.match(open,/name="id"/);
  assert.match(open,/venue-option-photo/);
  assert.doesNotMatch(open,/3 votes/);
  const switched = venuePoll({state:'open',options,voted:true,results_available:false},false);
  assert.match(switched,/data-vote-btn/);
  assert.doesNotMatch(switched,/3 votes/);
  const closed = venuePoll({state:'closed',options,voted:true,results_available:true},false);
  assert.match(closed,/3 votes/);
  assert.match(closed,/Voting Closed/);
});

test('faculty reasons and anonymous suggestion fields are validated and safe to render', () => {
  assert.ok(consultationAction('/consultation/faculty',new URLSearchParams({answer:'No'})).error);
  assert.equal(consultationAction('/consultation/faculty',new URLSearchParams({answer:'Undecided',explanation:'Hindi pa sigurado.'})).body.explanation,'Hindi pa sigurado.');
  assert.equal(consultationAction('/consultation/suggestions',new URLSearchParams({
    board:'Event',topic:'Venue',message:'My idea',hide_name:'on',
  })).body.hide_name,true);
  const markup = consultationPage({faculty:{state:'closed'},suggestions:[
    {scope:'Event',category:'Venue',status:'Submitted',idea:'<script>hidden</script>',author:null},
  ]},false,{});
  assert.match(markup,/&lt;script&gt;hidden/);
  assert.match(markup,/Anonymous/);
  assert.match(markup,/fewer than three/);
});

test('activities validate date order and require reasons for undecided or pass', async () => {
  const {createActivity,activityReply} = await import('./activities.mjs');
  const input = new URLSearchParams({title:'Videoke',estimate:'50',capacity:'10',starts:'2026-12-20T18:00',deadline:'2026-12-19T18:00'});
  assert.equal(createActivity(input).capacity,10);
  input.set('deadline','2026-12-21T18:00');
  assert.ok(createActivity(input).error);
  assert.ok(activityReply(new URLSearchParams({status:'Pass'})).error);
  assert.deepEqual(activityReply(new URLSearchParams({status:'Join',reason:'old reason'})),{reply:'Join',explanation:''});
});

test('GCash combines exact allocations with normalized reference and a receipt', async () => {
  const {centavos,financesInput}=await import('./finance.mjs');
  assert.equal(centavos('0.29'),29);
  assert.ok(Number.isNaN(centavos('0.009')));
  const ids=['10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002'];
  const form=new FormData();
  form.set('reference','ab-12 34');
  form.set('paid_on','2026-12-01');
  form.set('amount','20.05');
  form.set('allocation:'+ids[0],'10.01');
  form.set('allocation:'+ids[1],'10.04');
  form.set('photo',new Blob([Buffer.from(png,'base64')],{type:'image/png'}),'receipt.png');
  const input=await financesInput('/wallet/submit',form);
  assert.equal(input.body.ref,'AB1234');
  assert.equal(input.body.amount,2005);
  assert.deepEqual(input.body.allocations.map(row=>row.cents),[1001,1004]);
  form.set('amount','20.06');
  assert.match((await financesInput('/wallet/submit',form)).error,/add up/);
});

test('shared expenses allocate exact centavos for equal, exact and percentage splits', async () => {
  const {allocateShares}=await import('./expenses.mjs');
  const a={id:'a'},b={id:'b'},c={id:'c'};
  assert.deepEqual([...allocateShares(10,'Equal',[c,b,a])],[['a',4],['b',3],['c',3]]);
  assert.deepEqual([...allocateShares(11,'Exact',[{...a,value:2},{...b,value:9}])],[['a',2],['b',9]]);
  assert.equal(allocateShares(12,'Exact',[{...a,value:2},{...b,value:9}]),null);
  const percentage=allocateShares(101,'Percentage',[{...a,value:3333},{...b,value:3333},{...c,value:3334}]);
  assert.equal([...percentage.values()].reduce((sum,value)=>sum+value,0),101);
  assert.equal(percentage.get('c'),34);
});

test('settlement and refund inputs require exact amounts and recorded payout evidence', async () => {
  const {recordAction}=await import('./records.mjs');
  const target='10000000-0000-0000-0000-000000000001', recipient='10000000-0000-0000-0000-000000000002';
  const settlement=recordAction('/settlements/submit',new URLSearchParams({target,recipient,amount:'12.05',proof:'Cash received'}));
  assert.equal(settlement.body.amount,1205);
  const complete=new URLSearchParams({target,outcome:'Paid',note:'Returned to payer'});
  assert.ok(recordAction('/admin/refunds/complete',complete).error);
  complete.set('ref','12-3456');
  assert.equal(recordAction('/admin/refunds/complete',complete).name,'refund_complete');
});

test('ride offers require a helmet and one motorcycle seat; food tasks validate quantities',async()=>{
  const {operationsInput}=await import('./operations.mjs');
  const offer=new URLSearchParams({direction:'Return',mode:'Motorcycle',seats:'1',point:'Gate',at_time:'2027-01-01T16:00',fuel:'Free'});
  assert.ok(operationsInput('/rides/offer',offer).error);
  offer.set('helmet','on');
  assert.equal(operationsInput('/rides/offer',offer).body.helmet_ok,true);
  offer.set('seats','2');
  assert.ok(operationsInput('/rides/offer',offer).error);
  const id='10000000-0000-0000-0000-000000000001';
  const task=new URLSearchParams({target:id,person:id,label:'Fruit',work:'Purchase',units:'2 kg'});
  assert.equal(operationsInput('/food/assign',task).body.units,'2 kg');
  task.set('units','');
  assert.ok(operationsInput('/food/assign',task).error);
});

test('preparation validates reassignment reasons and a private packing item', async () => {
  const {prepAction}=await import('./preparation.mjs');
  const target='10000000-0000-0000-0000-000000000001';
  const request=new URLSearchParams({target,step:'Reassignment Requested'});
  assert.ok(prepAction('/preparation/task-step',request).error);
  request.set('message','Schedule conflict');
  assert.equal(prepAction('/preparation/task-step',request).body.message,'Schedule conflict');
  const item=prepAction('/preparation/packing',new URLSearchParams({kind:'Create',label:'Towel',note:'Private note'}));
  assert.equal(item.body.note,'Private note');
  assert.equal(item.body.target,null);
});

test('overnight booking and videoke rental validate activity, capacity and exact pesos', async () => {
  const {plansInput}=await import('./activity-plans.mjs');
  const target='10000000-0000-0000-0000-000000000001';
  assert.equal(plansInput('/activity-plans/book',new URLSearchParams({target,action:'cancel'})).body.taking,false);
  assert.ok(plansInput('/admin/activity-plans/space',new URLSearchParams({target,label:'Tent',type:'Tent',cap:'0'})).error);
  const form=new URLSearchParams({target,vendor:'Rental company',fee:'503.04',duration:'3',phase:'Reserved'});
  assert.equal(plansInput('/admin/activity-plans/karaoke',form).body.fee,50304);
  form.set('duration','49');
  assert.ok(plansInput('/admin/activity-plans/karaoke',form).error);
});

test('drinks serving bounds, anonymous game ballot limits, and prize centavos', async()=>{
  const {funInput}=await import('./event-tools.mjs');
  const id='10000000-0000-0000-0000-000000000001';
  assert.equal(funInput('drink_choice',new URLSearchParams({target:id,servings:'21'})),null);
  assert.deepEqual(funInput('game_vote',new URLSearchParams([['choice',id],['choice',id]])),{choices:[id]});
  assert.equal(funInput('prize_add',new URLSearchParams({title:'Medal',category:'Prizes',amount:'20.29'})).cents,2029);
});

test('gallery decodes and re-encodes real photos with metadata stripped', async()=>{
  const {optimizeGalleryPhoto,galleryFields}=await import('./event-records.mjs');
  const {default:sharp}=await import('sharp');
  const source=await sharp({create:{width:8,height:8,channels:3,background:'#249f73'}}).jpeg()
    .withExif({IFD0:{Copyright:'Private metadata'}}).toBuffer();
  assert.ok((await sharp(source).metadata()).exif.length);
  const photo=await optimizeGalleryPhoto(new Blob([source],{type:'image/jpeg'}));
  const metadata=await sharp(photo.bytes).metadata();
  assert.equal(metadata.format,'webp');
  assert.equal(metadata.exif,undefined);
  assert.match(photo.checksum,/^[0-9a-f]{64}$/);
  assert.equal(await optimizeGalleryPhoto(new Blob(['fake photo'],{type:'image/jpeg'})),null);
  assert.equal(galleryFields(new URLSearchParams({album:'Travel'})),null);
  assert.equal(galleryFields(new URLSearchParams({album:'Travel',consent:'on'})).collection,'Travel');
});

test('calendar uses Philippine time and CSV exports exact peso values',async()=>{
  const {calendar,reportCsv}=await import('./event-records.mjs');
  const schedule=[{id:'123',starts:'2026-12-30T08:00:00',title:'Meet, greet',location:'Hall'}];
  const ics=calendar(schedule,new Date('2026-12-12T00:00:00Z'));
  assert.match(ics,/DTSTART:20261230T000000Z/);
  assert.match(ics,/SUMMARY:Meet\\, greet/);
  assert.match(reportCsv({attendance:{Going:2},finance:{'Paid refunds':125},operations:{Photos:1}}),/"Paid refunds","1.25","PHP"/);
});

test('recap renders an actual MP4 from consent-selected photo buffers', async()=>{
  const {renderRecap}=await import('./recap.mjs');
  const {default:sharp}=await import('sharp');
  const frame=await sharp({create:{width:32,height:32,channels:3,background:'#22815a'}}).png().toBuffer();
  const output=await renderRecap([frame,frame],{width:96,height:160,seconds:1});
  assert.equal(output.subarray(4,8).toString(),'ftyp');
  assert.ok(output.includes(Buffer.from('avc1')));
  await assert.rejects(renderRecap([]));
});

test('push requests accept known service endpoints and use generic lock-screen copy', async()=>{
  const {pushEndpoint,pushPayload}=await import('./push.mjs');
  assert.ok(pushEndpoint('https://fcm.googleapis.com/fcm/send/example'));
  assert.ok(pushEndpoint('https://web.push.apple.com/example'));
  assert.equal(pushEndpoint('https://fcm.googleapis.com.local/example'),false);
  assert.equal(pushEndpoint('https://example.org@fcm.googleapis.com/example'),false);
  assert.equal(pushEndpoint('https://127.0.0.1/example'),false);
  assert.equal(JSON.parse(pushPayload('news')).url,'/reminders');
});

test('tournament validation rejects duplicate seeds and cash reconciliation exports exact PHP',async()=>{
  const {controlInput,cashCsv}=await import('./live-tools.mjs');
  const target='10000000-0000-0000-0000-000000000001';
  assert.equal(controlInput('tournament-create',new URLSearchParams({target,format:'Elimination',teams:'A\nB\nC'})),null);
  assert.equal(controlInput('tournament-create',new URLSearchParams({target,format:'Round robin',teams:'A\na\nC'})),null);
  assert.equal(controlInput('tournament-create',new URLSearchParams({target,format:'Elimination',teams:'A\nB\nC\nD'})).body.teams.length,4);
  assert.match(cashCsv({remaining:1234}),/"Remaining cash",12.34/);
});

test('live, recap, tournaments and cash dashboards render authorized controls',async()=>{
  const {livePage,tournamentsPage,cashPage}=await import('./live-tools.mjs');
  const {recapPage}=await import('./recap.mjs');
  const {remindersPage}=await import('./event-records.mjs');
  const live={open:false,count:0,own:null,going:false,members:[],schedule:[],recent:null};
  assert.match(livePage(live,true,false),/Open check-in/);
  assert.doesNotMatch(livePage(live,false,false),/Open check-in/);
  assert.match(tournamentsPage({available:[{id:'game',title:'Relay'}],events:[]},true,false),/Create tournament/);
  assert.match(cashPage({entries:[],remaining:0},false),/Remaining official cash/);
  assert.match(recapPage([],[],null,false),/No photos are approved for recaps/);
  assert.match(remindersPage({announcements:[],schedule:[],tasks:[],rides:[],payments:[]},true,false,'test-key'),/Enable notifications/);
});

test('event config, central assignments, targeted alerts and form builder validate and render', async()=>{
  const {eventAction,assignmentsAction,targetAction,moduleFor,settingsPage,archivePage}=await import('./admin-event.mjs');
  const {formDraft,ballotAnswers,formsPage}=await import('./forms-builder.mjs');
  const id='10000000-0000-0000-0000-000000000001';
  // Event config dependency validation: event-tools requires activities
  assert.equal(eventAction(new URLSearchParams([['action','draft'],['title','Beach'],['module','event-tools']])),null);
  assert.equal(eventAction(new URLSearchParams([['action','draft'],['title','Beach'],['module','activities'],['module','event-tools']])).settings.modules.length,2);
  assert.equal(moduleFor('/forms'), 'consultation');
  assert.equal(moduleFor('/admin/assignments'), 'preparation');
  // Committees and targeted alerts
  assert.equal(assignmentsAction('/admin/assignments/committee',new URLSearchParams({label:'Food',lead:id})).name,'committee_create');
  assert.equal(targetAction(new URLSearchParams({scope:'Going',heading:'Bring ID',body:'Needed at gate',destination:'Reminders'})).scope,'Going');
  // Form builder draft & conditional ballot validation
  const draft=formDraft(new URLSearchParams({
    title:'Venue timing',category:'Venue',audience:'All',
    prompt1:'Are you available?',type1:'three',required1:'on',
    prompt2:'Preferred date',type2:'date',depends2:'1',equals2:'Yes',required2:'on',
  }));
  assert.equal(draft.anonymous,true);
  assert.equal(draft.questions.length,2);
  assert.equal(ballotAnswers({questions:draft.questions},new URLSearchParams({q1:'No'})),null);
  assert.deepEqual(ballotAnswers({questions:draft.questions},new URLSearchParams({q1:'No',reason1:'Work'})),{'1':{value:'No',reason:'Work'}});
  assert.match(settingsPage({title:'Outing',description:'',state:'Published',modules:['activities'],draft:null},false),/Event configuration/);
  assert.match(archivePage([],true),/No archived snapshots yet/);
  assert.match(formsPage({rows:[],admin:true,detail:false,activities:[],saved:false}),/Create form/);
});

test('resort budget estimator, upsert validation, and rich venue modal render accurately', async()=>{
  const {estimateResortBudget,parseCottageOptions,resortSettingsInput,resortUpsertInput,venuePoll}=await import('./planning.mjs');
  // Formula: (20 * 125) + (1200 * 2) = 2500 + 2400 = 4900; remaining = 8000 - 4900 = 3100; per person = 245
  const est=estimateResortBudget({entrance:125,cottagePrice:1200,cottages:2,participants:20,totalBudget:8000});
  assert.equal(est.entranceTotal,2500);
  assert.equal(est.cottageTotal,2400);
  assert.equal(est.totalExpenses,4900);
  assert.equal(est.costPerParticipant,245);
  assert.equal(est.remainingBudget,3100);

  const cottages=parseCottageOptions('Small: 800 (8 pax), Medium: 1200 (12 pax), Large: 1500 (18 pax)');
  assert.equal(cottages.length,3);
  assert.equal(cottages[1].price,1200);
  assert.equal(cottages[1].capacity,12);

  const form=new FormData();
  form.set('title','Freedom Eco Adventure Park');
  form.set('location','Bunganay, Boac, Marinduque');
  form.set('entrance','125');
  form.set('cottage_options','Small: 800 (8 pax), Large: 1500 (18 pax)');
  form.set('amenities','Swimming pools, Cottages, Recreational areas');
  form.set('maps_url','https://www.google.com/maps/search/?api=1&query=Freedom');
  form.set('rate_status','estimated');
  form.set('visible','on');
  const parsed=await resortUpsertInput(form);
  assert.equal(parsed.entrance,'125');
  assert.equal(parsed.amenities.length,3);
  assert.equal(parsed.cottage,'800');

  assert.equal(resortSettingsInput(new URLSearchParams({budget_php:'8000',default_cottages:'2'})).default_cottages,2);
  assert.ok(resortSettingsInput(new URLSearchParams({budget_php:'-5',default_cottages:'2'})).error);

  const html=venuePoll({
    state:'closed',
    results_available:true,
    finalized_option_id:'r1',
    budget_php:8000,
    default_cottages:2,
    going_count:20,
    total_votes:4,
    options:[{
      id:'r1',title:'Freedom Eco Adventure Park',location:'Bunganay, Boac, Marinduque',
      entrance:125,cottage:800,
      cottage_options:[{label:'Small',price:800,capacity:8},{label:'Medium',price:1200,capacity:12}],
      amenities:['Swimming pools','Cottages'],
      rate_status:'estimated',visible:true,votes:3,gallery:[],
    }],
  },false,'');
  assert.match(html,/Rates are estimated and subject to confirmation/);
  assert.match(html,/Estimated Rates/);
  assert.match(html,/Official Outing Venue: Freedom Eco Adventure Park/);
  assert.match(html,/75%/);
  assert.match(html,/data-resort-modal/);
  assert.match(html,/resorts-client\.js/);
});

test('attendance modal validation requires reasons for Pass/Undecided, handles Other, and renders empty state', async()=>{
  const {validateAttendanceSubmission,validateAttendanceSettings,attendancePage,attendanceCsv}=await import('./attendance.mjs');
  // Going needs no reason and clears stale reason
  assert.deepEqual(validateAttendanceSubmission(new URLSearchParams({status:'Going',reason:'old'})),{
    status:'Going',visibility:'members',reason_category:'',reason:'',
  });
  // Going with anonymous toggle
  assert.equal(validateAttendanceSubmission(new URLSearchParams({status:'Going',anonymous:'on'})).visibility,'private');
  // Pass requires reason
  assert.ok(validateAttendanceSubmission(new URLSearchParams({status:'Pass',reason:'   '})).error);
  assert.equal(validateAttendanceSubmission(new URLSearchParams({status:'Pass',reason_category:'Schedule conflict'})).reason,'Schedule conflict');
  // Selecting Other requires custom explanation
  assert.ok(validateAttendanceSubmission(new URLSearchParams({status:'Pass',reason_category:'Other',reason:'   '})).error);
  assert.equal(validateAttendanceSubmission(new URLSearchParams({status:'Undecided',reason_category:'Other',reason:'Waiting for work shift'})).reason,'Waiting for work shift');
  // Settings validation (no hardcoded expected_target)
  assert.equal(validateAttendanceSettings(new URLSearchParams({is_open:'on',allow_updates:'on',allow_anonymous:'on'})).is_open,true);
  // Empty state + three modals rendered (no permanent reason textarea outside modals)
  const html=attendancePage({data:{counts:{eligible:0,going:0,pass:0,undecided:0,no_response:0,responded:0},participants:[]},admin:true});
  assert.match(html,/No participants have registered yet/);
  assert.match(html,/data-att-modal="Going"/);
  assert.match(html,/data-att-modal="Pass"/);
  assert.match(html,/data-att-modal="Undecided"/);
  assert.match(attendanceCsv({participants:[{name:'Ana',status:'Going',anonymous:true}]}),/"Ana","Going","Yes"/);
});

test('itinerary conflict detection, validation, and role-separated UI rendering work accurately', async()=>{
  const {detectScheduleConflicts,validateItineraryItem,validateSuggestion,itineraryPage}=await import('./itinerary.mjs');
  // Conflict detection: overlapping times flagged, parallel_ok and Cancelled ignored
  const conflicts=detectScheduleConflicts([
    {title:'Assembly',start_time:'07:30:00',end_time:'08:00:00',status:'Draft',parallel_ok:false},
    {title:'Departure',start_time:'07:45:00',end_time:'08:30:00',status:'Draft',parallel_ok:false},
    {title:'Parallel Prep',start_time:'07:45:00',end_time:'08:30:00',status:'Draft',parallel_ok:true},
    {title:'Cancelled Slot',start_time:'07:45:00',end_time:'08:30:00',status:'Cancelled',parallel_ok:false},
  ]);
  assert.equal(conflicts.length,1);
  assert.deepEqual(conflicts[0],['Assembly','Departure']);

  // Activity validation: rejects end_time <= start_time
  assert.ok(validateItineraryItem(new URLSearchParams({title:'Lunch',start_time:'12:00',end_time:'11:30'})).error);
  const validItem=validateItineraryItem(new URLSearchParams({title:'Lunch',category:'Meal',start_time:'12:00',end_time:'13:00',duration_mins:'60',visible:'on'}));
  assert.equal(validItem.title,'Lunch');
  assert.equal(validItem.duration_mins,60);

  // Suggestion validation
  assert.ok(validateSuggestion(new URLSearchParams({title:'Bonfire',description:''})).error);
  assert.equal(validateSuggestion(new URLSearchParams({title:'Bonfire',description:'Acoustic jam',category:'Recreation'})).title,'Bonfire');

  // Role separation: admin sees Add Activity modal & edit controls; participant sees Suggest Activity only
  const sampleData={
    event:{name:'BSIT 4D Year-End Party 2026',location:'Marinduque',registered_count:0,confirmed_count:0,status:'Planning'},
    days:[{id:'d1',title:'Event Day',day_number:1,status:'Draft'}],
    categories:[{name:'Preparation',color:'#38BDF8'},{name:'Meal',color:'#FB923C'}],
    items:[{id:'i1',day_id:'d1',title:'Assembly and Attendance Checking',category:'Preparation',start_time:'07:30:00',end_time:'08:00:00',duration_mins:30,status:'Draft',visible:true}],
    polls:[{id:'p1',title:'Preferred Assembly Time',question:'What time?',category:'Schedule',status:'Draft',options:['6:30 AM','7:00 AM'],max_choices:1,total_votes:0,tallies:{},own_choices:[]}],
    suggestions:[],
  };
  const adminHtml=itineraryPage({data:sampleData,admin:true});
  assert.match(adminHtml,/Draft Schedule/);
  assert.match(adminHtml,/Add Itinerary Activity/);
  assert.match(adminHtml,/Preferred Assembly Time/);
  assert.match(adminHtml,/itinerary-client\.js/);

  const memberHtml=itineraryPage({data:sampleData,admin:false});
  assert.match(memberHtml,/Suggest an Activity/);
  assert.doesNotMatch(memberHtml,/Add Itinerary Activity/);
  assert.doesNotMatch(memberHtml,/action="\/admin\/itinerary\/save"/);
});

test('budget & finance uses dynamic participant count, exact centavos, and unconfigured empty state', async()=>{
  const {parsePhpToCentavos,calculateDynamicContribution,calculateVenueEstimate,validateBudgetConfig,validateExpenseInput,validatePaymentInput,financeReportCsv,budgetFinancePage}=await import('./budget-finance.mjs');
  // Exact centavo parsing & negative rejection
  assert.equal(parsePhpToCentavos('1250.50').value,125050);
  assert.equal(parsePhpToCentavos('',{allowNull:true}).value,null);
  assert.ok(parsePhpToCentavos('-10').error);
  assert.ok(parsePhpToCentavos('0',{allowZero:false}).error);

  // Dynamic contribution: handles 0 Going without dividing by zero or substituting 32
  const zeroAtt=calculateDynamicContribution({plannedBudgetCentavos:1000000,nonParticipantCentavos:0,goingCount:0,undecidedCount:4});
  assert.equal(zeroAtt.waitingForAttendees,true);
  assert.equal(zeroAtt.suggestedCentavos,null);
  assert.equal(zeroAtt.projectedWithUndecidedCentavos,250000);

  // Dynamic contribution with actual Going count + non-participant funding
  const liveAtt=calculateDynamicContribution({plannedBudgetCentavos:1000000,nonParticipantCentavos:200000,goingCount:10,undecidedCount:6});
  assert.equal(liveAtt.remainingNeedCentavos,800000);
  assert.equal(liveAtt.suggestedCentavos,80000);
  assert.equal(liveAtt.projectedWithUndecidedCentavos,50000);

  // Venue cost estimate with 0 Going vs 10 Going
  assert.equal(calculateVenueEstimate({entrance:125,cottagePrice:800,cottages:1,goingCount:0}).hasAttendees,false);
  assert.equal(calculateVenueEstimate({entrance:125,cottagePrice:800,cottages:1,goingCount:10}).total,2050);

  // Validators
  assert.equal(validateBudgetConfig(new URLSearchParams({planned_budget:'',calc_method:'tbd',visibility:'summary'})).planned_budget_centavos,null);
  assert.ok(validateExpenseInput(new URLSearchParams({description:'Food',amount:'0'})).error);
  assert.equal(validateExpenseInput(new URLSearchParams({description:'Ice',amount:'150.25',method:'Cash'})).amount_centavos,15025);
  assert.equal(validatePaymentInput(new URLSearchParams({amount:'200',method:'GCash'})).amount_centavos,20000);

  // Initial unconfigured state + role separation
  const htmlAdmin=budgetFinancePage({data:null,admin:true});
  assert.match(htmlAdmin,/Not yet set/);
  assert.match(htmlAdmin,/Budget not yet configured/);
  assert.match(htmlAdmin,/Configure Event Budget/);
  assert.match(htmlAdmin,/0 Registered · 0 Confirmed/);
  assert.doesNotMatch(htmlAdmin,/Expected:\s*32/);

  const htmlMember=budgetFinancePage({data:null,admin:false});
  assert.match(htmlMember,/Contribution amount to be announced/);
  assert.doesNotMatch(htmlMember,/Configure Event Budget/);
  assert.match(financeReportCsv({attendance:{registered:0,going:0},totals:{planned_budget_centavos:null,collected_centavos:0,expenses_centavos:0,available_cash_centavos:0}}),/"Planned Event Budget","Not yet set"/);
});

test('simplified minimalist dashboard renders only core hub sections and hides empty polls/admin tools', async()=>{
  const {simplifiedDashboardPage}=await import('./dashboard.mjs');
  const memberHtml=simplifiedDashboardPage({
    viewer:{name:'Ana Santos'},
    overview:{event:{name:'BSIT 4D Year-End Party 2026',outing_date:null,venue:'',status:'Planning',budget:null},stats:{registered:1,going:1,pass:0,undecided:0,no_response:0},announcements:[]},
    ownRsvp:null,
    openPolls:[],
    adminView:false,
    canAdmin:false,
  });
  assert.match(memberHtml,/Will you be joining us\?/);
  assert.match(memberHtml,/Attendance Overview/);
  assert.match(memberHtml,/Quick Navigation/);
  assert.match(memberHtml,/Venue &amp; Voting/);
  assert.match(memberHtml,/To be announced/);
  assert.doesNotMatch(memberHtml,/Active Polls/);
  assert.doesNotMatch(memberHtml,/Admin Quick Actions/);
  assert.doesNotMatch(memberHtml,/Expected:/);

  const adminHtml=simplifiedDashboardPage({
    viewer:{name:'John Ryan'},
    overview:{event:{name:'BSIT 4D Year-End Party 2026',outing_date:null,venue:'',status:'Planning',budget:null},stats:{registered:1,going:1,pass:0,undecided:0,no_response:0},announcements:[]},
    ownRsvp:{status:'Going',visibility:'members',reason:''},
    openPolls:[{title:'Official Outing Venue Poll',deadline:'',voted:false,href:'/admin/venues'}],
    pendingItems:[{label:'1 payment proof pending verification',href:'/admin/finance'}],
    adminView:true,
    canAdmin:true,
  });
  assert.match(adminHtml,/Admin Quick Actions/);
  assert.match(adminHtml,/1 payment proof pending verification/);
  assert.match(adminHtml,/Active Polls/);
  assert.match(adminHtml,/Official Outing Venue Poll/);
});

test('direct card voting renders Vote, Voted, Voting Closed, and multi-choice counters directly on cards', async()=>{
  const {venuePoll}=await import('./planning.mjs');
  const {itineraryPage}=await import('./itinerary.mjs');
  const openVenue=venuePoll({
    state:'open',voted:true,own_choice:'r1',results_available:true,total_votes:2,
    options:[
      {id:'r1',title:'Freedom Eco',location:'Boac',entrance:125,cottage:800,votes:2,gallery:[]},
      {id:'r2',title:'Pinkys Taha',location:'Gasan',entrance:125,cottage:800,votes:0,gallery:[]},
    ],
  },false,'');
  assert.match(openVenue,/✓ Voted/);
  assert.match(openVenue,/name="withdraw" value="1"/);
  assert.match(openVenue,/data-direct-vote-form/);
  assert.match(openVenue,/voting-client\.js/);

  const closedVenue=venuePoll({
    state:'closed',results_available:true,total_votes:0,
    options:[{id:'r1',title:'Freedom Eco',location:'Boac',entrance:125,cottage:800,votes:0,gallery:[]}],
  },false,'');
  assert.match(closedVenue,/Voting Closed/);

  const itHtml=itineraryPage({
    data:{
      event:{name:'BSIT 4D Year-End Party 2026',location:'Marinduque',registered_count:1,confirmed_count:1,status:'Planning'},
      days:[{id:'d1',title:'Event Day',day_number:1,status:'Published'}],
      categories:[{name:'Games',color:'#34D399'}],
      items:[],
      polls:[{id:'p1',title:'Preferred Event Activities',question:'Pick up to 3',category:'Activities',status:'Open',options:['Games','Swimming','Karaoke','Photos'],max_choices:3,total_votes:1,tallies:{Games:1,Swimming:1},own_choices:['Games','Swimming']}],
      suggestions:[],
    },
    admin:false,
  });
  assert.match(itHtml,/Selected: <strong>2<\/strong> of <strong>3<\/strong> allowed options/);
  assert.match(itHtml,/✓ Voted/);
  assert.match(itHtml,/vote-option-card is-selected/);
});
