const assert=require('node:assert/strict'), fs=require('fs'), vm=require('vm');
const src=fs.readFileSync(process.argv[2]||__dirname+'/Renegade-HQ.user.js','utf8');
let count=0;function ok(v,msg){assert.ok(v,msg);count++;}
class Node{
 constructor(tag,txt=''){this.tagName=tag.toUpperCase();this._text=txt;this.children=[];this.parentNode=null;this.style={};this.dataset={};this.attrs={};this.open=false;this.disabled=false;this.value='';this.className='';this.id='';}
 get isConnected(){return this===root||!!this.parentNode?.isConnected;}
 get textContent(){return this._text+this.children.map(x=>x.textContent).join(' ');}
 set textContent(v){this._text=v;this.replaceChildren();}
 append(...nodes){for(const n of nodes){if(n.parentNode)n.remove();n.parentNode=this;this.children.push(n);}}
 replaceChildren(...nodes){for(const n of this.children)n.parentNode=null;this.children=[];this.append(...nodes);}
 remove(){if(this.parentNode){this.parentNode.children=this.parentNode.children.filter(x=>x!==this);this.parentNode=null;}}
 insertBefore(n,b){n.parentNode=this;this.children.splice(this.children.indexOf(b),0,n);}
 setAttribute(n,v){this.attrs[n]=v;}
 getAttribute(n){return this.attrs[n]??null;}
 contains(n){return this===n||this.children.some(x=>x.contains(n));}
 querySelector(s){return walk(this).find(n=>s[0]==='#'?n.id===s.slice(1):n.tagName===s.toUpperCase())||null;}
 get classList(){return {add:x=>this.className+=' '+x,contains:x=>this.className.split(' ').includes(x)};}
}
const walk=n=>[n,...n.children.flatMap(walk)];
const root=new Node('main'),anchor=new Node('div');anchor.id='racingMainContainer';root.append(anchor);
const OWNER=3765043,MEMBER=123;let account=OWNER,leader=true,currentFaction=54168,clock=Date.parse('2026-12-17T23:00:00Z'),writes=0,apiCalls=0;
const DateFake=class extends Date{constructor(...a){super(...(a.length?a:[clock]));}static now(){return clock;}};
const bag={key:'fixture',racingPrefs:{id:OWNER,enabled:true,lead:30},racingCatalog:{id:OWNER,tracks:{docks:1},cars:{trident:2}},racingLeague:{id:OWNER,rules:{}}};
const start=Date.parse('2026-12-18T01:00:00Z')/1000,e={name:'R3 league 26-12-18',start,track:'Docks',car:'Stock Trident',laps:15,minDrivers:2,maxDrivers:100,fee:0,password:'secret',leagueMonth:'2026-12'};
bag.racingDraft={id:OWNER,events:[e]};bag.racingResults={id:OWNER,records:[],watches:[]};
const ctx={Date:DateFake,console,URLSearchParams,location:{pathname:'/page.php',search:'?sid=racing&tab=customrace'},document:{hidden:false,activeElement:null,getElementById:id=>walk(root).find(n=>n.id===id)||null},get:(k,f)=>bag[k]??f,set:(k,v)=>{writes++;bag[k]=structuredClone(v);},generation:1,positiveId:x=>Number.isSafeInteger(x)&&x>0,FACTION:54168,HQ_OWNER:OWNER,isHQLeader:id=>leader&&id===OWNER,DAY:86400000,el:(t,v)=>new Node(t,v),confirm:()=>true,api:async()=>{apiCalls++;throw Error('not invoked');},navigator:{clipboard:{writeText:async()=>{}}},setTimeout,clearTimeout,get report(){return {id:account,faction:currentFaction};}};
const a=src.indexOf('const racing=(()=>'),b=src.indexOf('function autoRefresh',a);
let mod=src.slice(a,b).replace('return {renderSettings,renderPlanner,tick,clear,planMonth,scoreRace,defaultRules,defaultPlan,noteRacingProfile};','return {renderRacePage,clear,defaultRules,raceFingerprint,raceWatchAttention,canLocateRace,canPrepareRace,seed:s=>{discovery=s;panelStamp="";},busy:v=>{queryBusy=v;panelStamp="";},native:v=>{nativeRaceForm=()=>v;panelStamp="";},snapshot:()=>({racingView,reviewRaceId}),setView:v=>{racingView=v;panelStamp="";},scheduledEvents,acceptShared,sharedFresh,noteRacingProfile,racingIdentity,sharedActor,publicEvent,evaluateWatchedRace,retryRaceWatch,raceCompare,pollRaceWatch,trackRaceResult};');
vm.createContext(ctx);vm.runInContext(mod+';globalThis.r=racing;',ctx);const R=ctx.r;
bag.racingLeague.rules=R.defaultRules();const fp=R.raceFingerprint(e);
const race={id:123456789,status:'open',count:5,max:100,joinUntil:start};
const found={key:OWNER+':'+start+':'+e.name,fingerprint:fp,at:clock,state:'matched',race,note:'Settings match.'};
bag.racingResults.watches=[{raceId:race.id,start,name:e.name,fingerprint:fp,state:'scheduled',nextAt: start*1000+300000}];
const panel=()=>ctx.document.getElementById('rrr-racing-panel');
const nodes=()=>walk(panel());
const btn=t=>nodes().find(n=>n.tagName==='BUTTON'&&(n.textContent===t||n.attrs['aria-label']===t));
const link=t=>nodes().find(n=>n.tagName==='A'&&n.textContent===t);
const click=t=>{const x=btn(t);assert.ok(x&&!x.disabled,t);x.onclick();};
const render=(event=e)=>R.renderRacePage(account,event);
const has=t=>panel().textContent.includes(t);
const saved=JSON.stringify(bag.racingResults);
R.seed(found);render();ok(btn('Find league race'),'matched primary');ok(btn('Recheck race'),'recheck available');ok(!btn('Check race'),'not duplicate primary');ok(!nodes().some(n=>n.tagName==='SELECT'),'no selector home');ok(!has('Race setup reference'),'no setup dropdown');ok(!has('Import result by race ID'),'no import home');ok(!has('Track scheduled race by ID'),'no manual tracking home');ok(!has('0 locally verified'),'no empty standings home');ok(has('1 race tracked'),'pending status');ok(!has('Ready to race'),'not claiming joined');ok(has('Docks')&&has('Stock Trident')&&has('15 laps')&&has('5/100'),'settings inline');ok(writes===0&&apiCalls===0,'pure rendering');
click('League standings');ok(has('League standings')&&has('December 2026'),'standings view');ok(!nodes().some(n=>n.tagName==='SELECT'),'no season dropdown');ok(btn('Previous')&&!btn('Previous').disabled,'historical month access');click('Back');
click('Manage results');ok(has('Import result by race ID'),'manual import retained');ok(btn('Remove from queue'),'queue removal retained');ok(!has('Track scheduled race by ID'),'already tracked no redundant input');ok(!has('Find league race'),'manage separate view');click('Back');ok(JSON.stringify(bag.racingResults)===saved,'queue survives navigation');
R.seed({...found,at:clock-301000});render();ok(btn('Check race'),'stale requires check');ok(!btn('Find league race'),'stale no locate');ok(!has('Matching race available'),'stale not fresh');
R.seed({...found,state:'unknown',notFound:true,race:undefined});R.native(null);render();ok(link('Prepare race'),'fresh complete no match');ok(btn('Recheck race'),'safe recheck');
R.native({});render();ok(btn('Fill race details'),'native form prefill');ok(!link('Prepare race'),'no duplicate prepare');
R.seed({...found,state:'partial',notFound:false});render();ok(btn('Check race')&&!link('Prepare race'),'partial cannot prepare');
R.seed({key:found.key,at:clock,state:'unknown',note:'Race discovery unavailable; check the native list.'});render();ok(has('Race discovery unavailable'),'fresh failure shown');ok(!link('Prepare race'),'failed request cannot prepare');
R.busy(true);render();ok(btn('Checking race...')?.disabled,'busy');R.busy(false);
bag.racingResults.watches[0]={...bag.racingResults.watches[0],state:'ready',record:{id:race.id,title:e.name,start,at:clock,rules:bag.racingLeague.rules,rows:[{id:OWNER,place:1,points:10,crash:false}]}};R.seed(found);render();ok(btn('Review result'),'ready direct action');click('Review result');ok(has('Place 1')&&has('10 pts'),'review evidence');ok(btn('Add reviewed result'),'explicit review action');ok(bag.racingResults.records.length===0,'no automatic import');click('Add reviewed result');ok(bag.racingResults.records.length===1&&bag.racingResults.watches.length===0,'explicit import retains record and resolves queue');click('Back');click('League standings');ok(has('1 race imported · Local only'),'standings populated');ok(btn('Copy standings'),'copy retained');ok(!nodes().some(n=>['TABLE','TR','TD','TH'].includes(n.tagName)),'Torn table styles isolated');ok(nodes().some(n=>n.attrs.role==='table'),'semantic standings table retained');ok(nodes().some(n=>n.className.includes('rrr-race-own')&&n.dataset.podium==='1'),'personal and podium highlights retained');ok(nodes().filter(n=>n.attrs.role==='columnheader').length===5,'all five useful columns retained');ok(nodes().some(n=>n.className.includes('rrr-race-points')&&n.textContent==='10'),'correct points display');
bag.racingResults.records.push({...bag.racingResults.records[0],id:12,start:Date.parse('2026-11-18T01:00:00Z')/1000});render();ok(btn('Previous')&&!btn('Previous').disabled,'history arrows');click('Previous');ok(has('November 2026')&&btn('Next')&&!btn('Next').disabled,'history navigation');click('Next');click('Back');
account=MEMBER;bag.racingPrefs={id:MEMBER,enabled:true,lead:30};bag.racingDraft={id:MEMBER,events:[e]};render();ok(!btn('Manage results')&&!btn('Review result'),'member no owner controls');ok(btn('League standings'),'member standings access');ok(!has('Import result'),'member no import');
bag.racingPrefs={id:MEMBER,enabled:false,lead:30};R.seed(null);render();ok(btn('League standings'),'member standings available with reminders disabled');ok(!btn('Manage results'),'reminders off does not grant owner controls');
// Shared cache and guest fixture checks.
bag.hqToken='fixture-token';
const eventShared={...e,kind:'league',hostId:OWNER,rules:R.defaultRules(),passwordRequired:true};
const server={version:2,actorId:MEMBER,scope:'member',month:'2026-12',revision:1,events:[eventShared],results:[]};
const localDraft=JSON.stringify(bag.racingDraft),localResults=JSON.stringify(bag.racingResults);
R.acceptShared(MEMBER,'2026-12',server,bag.hqToken,1);
ok(R.scheduledEvents(MEMBER).length===1&&R.scheduledEvents(MEMBER)[0].shared,'shared overrides local duplicate');
ok(JSON.stringify(bag.racingDraft)===localDraft&&JSON.stringify(bag.racingResults)===localResults,'local draft/result store unchanged');
assert.throws(()=>R.acceptShared(MEMBER,'2026-12',{...server,actorId:OWNER},bag.hqToken,1));count++;
assert.throws(()=>R.acceptShared(MEMBER,'2026-12',{...server,events:[{...eventShared,passwordRequired:false}]},bag.hqToken,1));count++;
clock+=301000;ok(R.scheduledEvents(MEMBER).length===0,'stale published future does not fall back to local');
clock=start*1000+1000;ok(R.scheduledEvents(MEMBER)[0].shared,'past known event retained for results check');
bag.hqToken='new-token';ok(!R.sharedFresh(MEMBER,'2026-12'),'token-scoped cache');
currentFaction=999;R.noteRacingProfile(MEMBER,currentFaction);ok(R.sharedActor()===MEMBER&&!R.racingIdentity(),'guest not enabled before scope verification');
const guest={...server,scope:'guest',events:[{...eventShared,password:'',passwordRequired:true}]};
assert.throws(()=>R.acceptShared(MEMBER,'2026-12',{...guest,scope:'member'},bag.hqToken,1));count++;
R.acceptShared(MEMBER,'2026-12',guest,bag.hqToken,1);ok(R.racingIdentity()===MEMBER,'guest scoped access enabled');
clock+=301000;ok(!R.racingIdentity(),'guest scope TTL expires');
ok(!/quick|one[- ]lap/i.test(src),'no quick-race code or controls');
ok(src.includes('// @name         Renegade HQ')&&src.includes('// @version      1.0.89'),'owner metadata');
ok(src.includes('Find league race')&&src.includes('Fill race details'),'league controls retained');
ok(JSON.stringify(bag.racingDraft)===localDraft&&JSON.stringify(bag.racingResults)===localResults,'guest do not mutate local records');

(async()=>{
 account=OWNER;currentFaction=54168;bag.racingPrefs={id:OWNER,enabled:true,lead:30};bag.racingDraft={id:OWNER,events:[e]};bag.racingLeague={id:OWNER,rules:R.defaultRules()};bag.racingCatalog={id:OWNER,tracks:{docks:1},cars:{trident:2}};
 clock=start*1000+13*3600000;const original={raceId:race.id,start,name:e.name,fingerprint:fp,state:'review',note:'Race settings do not match the saved schedule.',nextAt:clock};bag.racingResults={id:OWNER,records:[],watches:[original]};
 const payload={id:race.id,title:e.name,track_id:1,creator_id:OWNER,status:'finished',laps:15,is_official:false,participants:{minimum:2,maximum:100,current:1},schedule:{start,join_until:start},requirements:{car_item_id:2,requires_stock_car:true,requires_password:true,join_fee:0},results:[{driver_id:OWNER,position:1,has_crashed:false,race_time:10}]};
 let outcome=R.evaluateWatchedRace(original,e,payload,bag.racingCatalog,bag.racingLeague.rules);
 ok(outcome.record?.id===race.id,'matching finished result is ready');
 const late={...payload,schedule:{start:start+68,join_until:start}};
 const delayed=R.evaluateWatchedRace(original,e,late,bag.racingCatalog,bag.racingLeague.rules);
 ok(delayed.record?.id===race.id&&delayed.record.start===start&&delayed.record.actualStart===start+68,'observed 68-second late start accepted, canonical and actual preserved');
 const atDelay=n=>({...payload,schedule:{start:start+n,join_until:start}});
 ok(R.evaluateWatchedRace(original,e,atDelay(300),bag.racingCatalog,bag.racingLeague.rules).record,'five minute upper bound inclusive');
 ok(R.evaluateWatchedRace(original,e,atDelay(301),bag.racingCatalog,bag.racingLeague.rules).state==='review','greater than five minutes stays blocked');
 ok(R.evaluateWatchedRace(original,e,atDelay(-61),bag.racingCatalog,bag.racingLeague.rules).state==='review','early tolerance not expanded');
 ok(R.evaluateWatchedRace(original,e,{...late,laps:16},bag.racingCatalog,bag.racingLeague.rules).state==='review','other settings still strict');
 ok(R.evaluateWatchedRace(original,e,{...late,id:race.id+1},bag.racingCatalog,bag.racingLeague.rules).state==='pending','wrong race ID cannot collect');
 ok(R.raceCompare(e,{id:race.id,status:'open',official:false,track:1,car:2,stock:true,laps:15,max:100,min:2,fee:0,password:true,start:start+68},bag.racingCatalog).includes('start time'),'discovery unchanged at 60 seconds');
 ok(R.evaluateWatchedRace(original,e,{...late,status:'in_progress'},bag.racingCatalog,bag.racingLeague.rules).state==='pending','started but unfinished remains pending');

 const altered={...payload,schedule:{start:start+301,join_until:start},requirements:{...payload.requirements,requires_password:false}};
 outcome=R.evaluateWatchedRace(original,e,altered,bag.racingCatalog,bag.racingLeague.rules);
 ok(outcome.state==='review'&&outcome.note.includes('password required: expected true; returned false')&&outcome.note.includes('start time: expected')&&!outcome.record,'specific mismatch values and strict review');
 ok(!outcome.note.includes(e.password),'passcode never in diagnostic');
 ctx.api=async path=>{apiCalls++;assert.equal(path,'/v2/racing/'+race.id+'/race');return {race:altered};};
 render(null);R.setView('manage');render(null);ok(btn('Recheck tracked race'),'old review state has safe retry');
 click('Recheck tracked race');await new Promise(resolve=>setTimeout(resolve,0));
 ok(bag.racingResults.watches.length===1&&bag.racingResults.watches[0].state==='review'&&bag.racingResults.watches[0].note.includes('password required'),'recheck same race retains exact mismatch');
 ok(bag.racingResults.records.length===0,'mismatch does not import');
 ctx.api=async()=>({race:late});click('Recheck tracked race');await new Promise(resolve=>setTimeout(resolve,0));
 ok(bag.racingResults.watches[0].state==='ready'&&bag.racingResults.records.length===0,'matching recheck requires review before import');
 ok(btn('Review result'),'review action available after safe recheck');click('Review result');ok(has('actual 01:01:08 TCT')&&has('68s difference'),'actual time clearly shown in review');click('Add reviewed result');ok(bag.racingResults.records[0].start===start&&bag.racingResults.records[0].actualStart===start+68,'import preserves both times');
 ctx.HQ_URL='https://fixture.invalid/report';
 ctx.confirm=()=>{throw Error('unexpected prompt')};
 let posts=0,mode='',data;
 const finished={...atDelay(72),participants:{...payload.participants,current:17},results:Array.from({length:17},(_,i)=>({driver_id:i+1,position:i+1,has_crashed:false,race_time:100+i}))};
 const prime=()=>{
  ctx.document.hidden=false;mode='';posts=0;clock=(start-300)*1000;
  bag.racingResults={id:OWNER,records:[],watches:[]};
  data={...server,actorId:OWNER,scope:'leader',revision:14,events:[{...eventShared}],results:[]};
  R.acceptShared(OWNER,'2026-12',structuredClone(data),bag.hqToken,1);
  R.trackRaceResult(OWNER,R.scheduledEvents(OWNER)[0],race.id);
  ok(bag.racingResults.watches[0]?.autoRules,'pins shared watch');
  clock=(start+2400)*1000;data.events[0].password='';
  R.acceptShared(OWNER,'2026-12',structuredClone(data),bag.hqToken,1);
  ctx.api=async()=>({race:structuredClone(finished)});
 };
 ctx.hqRequest=async(method,token,p)=>{
  if(method==='GET'){
   if(mode==='remove')bag.racingResults.watches=[];
   return structuredClone(data);
  }
  posts++;
  ok(p.action==='publishResult'&&p.start===start&&p.expectedRevision===14&&p.raceId===race.id,'scheduled time and revision');
  data.results=[{id:p.raceId,start,title:p.title,rules:R.defaultRules(),eventKey:p.eventKey,rows:p.rows.map(x=>({...x,points:[9,6,5,4,2][x.place-1]??1}))}];data.revision++;
  if(mode==='lost')throw Error('offline');
  if(mode==='wrong')data.results[0].rows[0].points=400;
  return {...structuredClone(data),accepted:true};
 };
 prime();await R.pollRaceWatch(OWNER);
 ok(posts===1&&bag.racingResults.records.length===1&&!bag.racingResults.watches.length,'auto verified and dequeued');
 ok(bag.racingResults.records[0].actualStart===start+72&&bag.racingResults.records[0].rows.reduce((sum,x)=>sum+x.points,0)===38,'17 starters and delay');
 await R.pollRaceWatch(OWNER);ok(posts===1,'no repeat');
 prime();mode='remove';await R.pollRaceWatch(OWNER);ok(!posts,'cancel before write');
 prime();mode='wrong';await R.pollRaceWatch(OWNER);ok(bag.racingResults.watches[0]?.state==='review'&&!bag.racingResults.records.length,'wrong returned totals');
 prime();data.events[0].rules={...R.defaultRules(),first:88};await R.pollRaceWatch(OWNER);ok(!posts&&bag.racingResults.watches[0].state==='review','changed scoring');
 prime();data.scope='member';await R.pollRaceWatch(OWNER);ok(!posts,'leader access removed');
 prime();ctx.document.hidden=true;await R.pollRaceWatch(OWNER);ok(!posts,'hidden');
 prime();ctx.api=async()=>({race:{...finished,results:finished.results.slice(1)}});await R.pollRaceWatch(OWNER);ok(!posts&&bag.racingResults.watches[0].state==='pending','incomplete');
 prime();mode='lost';await R.pollRaceWatch(OWNER);ok(posts===1&&bag.racingResults.watches[0].state==='pending','lost acknowledgement');
 clock+=310000;R.acceptShared(OWNER,'2026-12',structuredClone(data),bag.hqToken,1);await R.pollRaceWatch(OWNER);ok(posts===1&&!bag.racingResults.watches.length,'reconciled on retry');
 prime();clock+=710000;await R.pollRaceWatch(OWNER);ok(posts===1&&!bag.racingResults.watches.length,'expired schedule refreshed and published in same visit');
 prime();data.results=[{...bag.racingResults,id:777,title:e.name,start,rules:R.defaultRules(),eventKey:start+'|'+e.name,rows:[{id:1,place:1,crash:false,points:7}]}];await R.pollRaceWatch(OWNER);ok(!posts&&bag.racingResults.watches[0].state==='review','same event different result');
 prime();ctx.api=async()=>({race:{...finished,laps:16}});await R.pollRaceWatch(OWNER);ok(!posts&&bag.racingResults.watches[0].state==='review','wrong laps');
 prime();await Promise.all([R.pollRaceWatch(OWNER),R.pollRaceWatch(OWNER)]);ok(posts===1,'simultaneous polls');
 const tools=vm.runInNewContext(src.slice(src.indexOf('function reportAge('),src.indexOf('function syncDetail('))+src.slice(src.indexOf('function readURL('),src.indexOf('function api('))+';({reportAge,readURL})',{Date:DateFake,URL,FACTION:54168});
 const age=(n,c={})=>tools.reportAge(c,1,{asOf:start-n},start);
 ok(age(7200)===''&&age(7201).includes('2h old')&&age(86400).includes('24h old'),'age threshold and duration');
 ok(age(1,{expiries:{1:start-1}}).includes('expired')&&age(NaN).includes('check'),'expiry and invalid data');
 let attempts=0;
 function gapTest(type){
  prime();clock+=(3*86400+attempts++*30)*1000;bag.racingResults.watches=[];bag.racingCatalog.at=clock;
  data.events[0].rulesRevision=3;
  if(type==='removed')bag.racingResults.recovery={[start]:{paused:true}};
  if(type==='local')bag.racingResults.records=[{title:e.name,start,id:race.id}];
  if(type==='noRules')delete data.events[0].rulesRevision;
  R.acceptShared(OWNER,'2026-12',structuredClone(data),bag.hqToken,1);
  let calls=0;
  ctx.api=async path=>{
   calls++;tools.readURL(path);
   if(path.includes('/user/races')){
    if(type==='hidden')ctx.document.hidden=true;
    return {races:type==='ambiguous'?[finished,finished]:[finished],_metadata:{links:{next:type==='page'?'more':null}}};
   }
   const result=structuredClone(finished);
   if(type!=='absent')result.results[0].driver_id=OWNER;
   if(type==='settings')result.laps++;
   return {race:result};
  };
  return ()=>calls;
 }
 for(const type of ['removed','local','noRules','hidden','page','ambiguous','absent','settings']){
  const calls=gapTest(type);await R.pollRaceWatch(OWNER);
  ok(!posts&&!bag.racingResults.watches.length&&calls()===({hidden:1,page:1,ambiguous:1,settings:2,absent:2}[type]||0),'protected '+type);
 }
 const calls=gapTest('valid');await Promise.all([R.pollRaceWatch(OWNER),R.pollRaceWatch(OWNER)]);
 ok(calls()===2&&posts===1&&bag.racingResults.records.length===1,'three-day recovery once');
 clock+=16000;await R.pollRaceWatch(OWNER);ok(posts===1&&calls()===2,'no duplicate discovery');
 console.log(count+' integrated plus recovery assertions passed.');
})().catch(e=>{console.error(e);process.exitCode=1});

