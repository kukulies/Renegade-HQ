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
const OWNER=3765043,MEMBER=123;let account=OWNER,leader=true,clock=Date.parse('2026-12-17T23:00:00Z'),writes=0,apiCalls=0;
const DateFake=class extends Date{constructor(...a){super(...(a.length?a:[clock]));}static now(){return clock;}};
const bag={key:'fixture',racingPrefs:{id:OWNER,enabled:true,lead:30},racingCatalog:{id:OWNER,tracks:{docks:1},cars:{trident:2}},racingLeague:{id:OWNER,rules:{}}};
const start=Date.parse('2026-12-18T01:00:00Z')/1000,e={name:'R3 league 26-12-18',start,track:'Docks',car:'Stock Trident',laps:15,minDrivers:2,maxDrivers:100,fee:0,password:'secret',leagueMonth:'2026-12'};
bag.racingDraft={id:OWNER,events:[e]};bag.racingResults={id:OWNER,records:[],watches:[]};
const ctx={Date:DateFake,console,URLSearchParams,location:{pathname:'/page.php',search:'?sid=racing&tab=customrace'},document:{hidden:false,activeElement:null,getElementById:id=>walk(root).find(n=>n.id===id)||null},get:(k,f)=>bag[k]??f,set:(k,v)=>{writes++;bag[k]=structuredClone(v);},generation:1,positiveId:x=>Number.isSafeInteger(x)&&x>0,FACTION:54168,HQ_OWNER:OWNER,isHQLeader:id=>leader&&id===OWNER,DAY:86400000,el:(t,v)=>new Node(t,v),confirm:()=>true,api:async()=>{apiCalls++;throw Error('not invoked');},navigator:{clipboard:{writeText:async()=>{}}},setTimeout,clearTimeout,get report(){return {id:account,faction:54168};}};
const a=src.indexOf('const racing=(()=>'),b=src.indexOf('function autoRefresh',a);
let mod=src.slice(a,b).replace(/^return \{renderSettings,renderPlanner,[^;]+\};$/m,'return {renderRacePage,clear,defaultRules,raceFingerprint,raceWatchAttention,canLocateRace,canPrepareRace,seed:s=>{discovery=s;panelStamp="";},busy:v=>{queryBusy=v;panelStamp="";},native:v=>{nativeRaceForm=()=>v;panelStamp="";},snapshot:()=>({racingView,reviewRaceId}),setView:v=>{racingView=v;panelStamp="";}};');
assert.notEqual(mod,src.slice(a,b),'racing test hooks not installed');vm.createContext(ctx);vm.runInContext(mod+';globalThis.r=racing;',ctx);const R=ctx.r;
bag.racingLeague.rules=R.defaultRules();const fp=R.raceFingerprint(e);
const race={id:123456789,status:'open',count:5,max:100,joinUntil:start};
const found={key:OWNER+':'+start+':'+e.name,fingerprint:fp,at:clock,state:'matched',race,note:'Settings match.'};
bag.racingResults.watches=[{raceId:race.id,start,name:e.name,fingerprint:fp,state:'scheduled',nextAt: start*1000+300000}];
const panel=()=>ctx.document.getElementById('rrr-racing-panel');
const nodes=()=>walk(panel());
const btn=t=>nodes().find(n=>n.tagName==='BUTTON'&&(n.textContent===t||n.getAttribute('aria-label')===t));
const link=t=>nodes().find(n=>n.tagName==='A'&&n.textContent===t);
const click=t=>{const x=btn(t);assert.ok(x&&!x.disabled,t);x.onclick();};
const render=(event=e)=>R.renderRacePage(account,event);
const has=t=>panel().textContent.includes(t);
const saved=JSON.stringify(bag.racingResults);
R.seed(found);render();ok(btn('Find league race'),'matched primary');ok(btn('Recheck race'),'recheck available');ok(!btn('Check race'),'not duplicate primary');ok(!nodes().some(n=>n.tagName==='SELECT'),'no selector home');ok(!has('Race setup reference'),'no setup dropdown');ok(!has('Import result by race ID'),'no import home');ok(!has('Track scheduled race by ID'),'no manual tracking home');ok(!has('0 locally verified'),'no empty standings home');ok(has('1 race tracked'),'pending status');ok(!has('Ready to race'),'not claiming joined');ok(has('Docks')&&has('Stock Trident')&&has('15 laps')&&has('5/100'),'settings inline');ok(writes===0&&apiCalls===0,'pure rendering');
click('League standings');ok(has('League standings')&&has('December 2026'),'standings view');ok(!nodes().some(n=>n.tagName==='SELECT'),'no season dropdown');ok(btn('Previous')&&!btn('Previous').disabled&&btn('Next').disabled,'history available, future disabled');click('Back');
click('Manage results');ok(has('Import result by race ID'),'manual import retained');ok(btn('Remove from queue'),'queue removal retained');ok(!has('Track scheduled race by ID'),'already tracked no redundant input');ok(!has('Find league race'),'manage separate view');click('Back');ok(JSON.stringify(bag.racingResults)===saved,'queue survives navigation');
R.seed({...found,at:clock-301000});render();ok(btn('Check race'),'stale requires check');ok(!btn('Find league race'),'stale no locate');ok(!has('Matching race available'),'stale not fresh');
R.seed({...found,state:'unknown',notFound:true,race:undefined});R.native(null);render();ok(link('Prepare race'),'fresh complete no match');ok(btn('Recheck race'),'safe recheck');
R.native({});render();ok(btn('Fill race details'),'native form prefill');ok(!link('Prepare race'),'no duplicate prepare');
R.seed({...found,state:'partial',notFound:false});render();ok(btn('Check race')&&!link('Prepare race'),'partial cannot prepare');
R.seed({key:found.key,at:clock,state:'unknown',note:'Race discovery unavailable; check the native list.'});render();ok(has('Race discovery unavailable'),'fresh failure shown');ok(!link('Prepare race'),'failed request cannot prepare');
R.busy(true);render();ok(btn('Checking race...')?.disabled,'busy');R.busy(false);
bag.racingResults.watches[0]={...bag.racingResults.watches[0],state:'ready',record:{id:race.id,title:e.name,start,at:clock,rules:bag.racingLeague.rules,rows:[{id:OWNER,place:1,points:10,crash:false}]}};R.seed(found);render();ok(btn('Review result'),'ready direct action');click('Review result');ok(has('Place 1')&&has('10 pts'),'review evidence');ok(btn('Add reviewed result'),'explicit review action');ok(bag.racingResults.records.length===0,'no automatic import');click('Add reviewed result');ok(bag.racingResults.records.length===1&&bag.racingResults.watches.length===0,'explicit import retains record and resolves queue');click('Back');click('League standings');ok(has('1 race imported · Local only'),'standings populated');ok(btn('Copy standings'),'copy retained');
bag.racingResults.records.push({...bag.racingResults.records[0],id:12,start:Date.parse('2026-11-18T01:00:00Z')/1000});render();ok(btn('Previous')&&!btn('Previous').disabled,'history arrows');click('Previous');ok(has('November 2026')&&btn('Next')&&!btn('Next').disabled,'history navigation');click('Next');click('Back');
account=MEMBER;bag.racingPrefs={id:MEMBER,enabled:true,lead:30};bag.racingDraft={id:MEMBER,events:[e]};render();ok(!btn('Manage results')&&!btn('Review result'),'member no owner controls');ok(btn('League standings'),'member standings access');ok(!has('Import result'),'member no import');
console.log(count+' compact racing UI assertions passed.');
(async()=>{
 account=OWNER;bag.racingPrefs={id:OWNER,enabled:true,lead:30};const ids=[3781219,3859378],labels=['Fixture A','Fixture B'];
 const rec={id:11,start,at:clock,rules:R.defaultRules(),rows:ids.map((id,i)=>({id,place:i+1,points:8-i,crash:false}))};
 bag.racingResults={id:OWNER,records:[rec],watches:[]};const original=JSON.stringify(rec);
 let calls=0,copy='';ctx.api=async(path)=>{const i=calls++;assert.equal(path,'/user/'+ids[i]+'?selections=basic');return {player_id:ids[i],name:labels[i]};};ctx.navigator.clipboard.writeText=async t=>{copy=t};
 render();panel().open=true;click('League standings');await new Promise(setImmediate);
 clock+=16000;render();await new Promise(setImmediate);
 ok(labels.every(has),'both driver names rendered');click('Copy standings');ok(labels.every(n=>copy.includes(n))&&!ids.some(id=>copy.includes('#'+id)),'export uses resolved labels');
 clock+=16000;render();ok(calls===2,'cached names not fetched again');ok(JSON.stringify(rec)===original,'unchanged results');console.log('Driver-name resolution and copy checks passed.');
})().catch(err=>{console.error(err);process.exitCode=1});
