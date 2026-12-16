const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(process.argv[2]||__dirname+'/Renegade-HQ.user.js','utf8');
const body=source.slice(source.indexOf('const racing=(()=>{'),source.indexOf('\nfunction autoRefresh()')).replace('return {renderSettings,renderPlanner,tick,clear,planMonth,scoreRace,defaultRules,defaultPlan};','return {renderSettings};');
let n=0;function eq(a,b){assert.equal(a,b);n++;}function ok(a){assert.ok(a);n++;}
const now=Date.parse('2026-12-16T03:00:00Z');
class FakeDate extends Date {constructor(...a){super(...(a.length?a:[now]));}static now(){return now;}}
class E{constructor(tag,text=''){this.tag=tag;this.textContent=String(text);this.children=[];this.style={setProperty(){}};this.value='';this.disabled=false;this.open=false;this.parentNode=null;}append(...nodes){for(const node of nodes){if(node.parentNode){node.parentNode.children=node.parentNode.children.filter(x=>x!==node);}node.parentNode=this;this.children.push(node);}}replaceChildren(...nodes){for(const x of this.children)x.parentNode=null;this.children=[];this.append(...nodes);}setAttribute(){}remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(x=>x!==this);this.parentNode=null;}}
const owner=3765043,decPlan={month:'2026-12',time:'01:00',prefix:'R3 league',track:'Docks',rotation:'Rotate tracks',vehicle:'Trident',restriction:'Stock',laps:'15',password:'private',excluded:'2026-12-18',maxDrivers:'100',minDrivers:'2',fee:'0'};
const dec=[{start:Date.parse('2026-12-17T01:00:00Z')/1000,leagueMonth:'2026-12',name:'R3 league 26-12-17',track:'Docks',car:'Stock Trident',laps:15,password:'private'},{start:Date.parse('2026-12-19T01:00:00Z')/1000,leagueMonth:'2026-12',name:'R3 league 26-12-19',track:'Parkland',car:'Stock Trident',laps:15,password:'private'}];
const state={key:'test',racingPrefs:{id:owner,enabled:true,lead:30},racingDraft:{id:owner,events:dec},racingLeague:{id:owner,plan:decPlan}};let allowConfirm=false,confirmCount=0,failWrite=false;
function env(){return vm.runInNewContext(body+'\nracing',{Date:FakeDate,Number,Math,Set,Map,JSON,Array,Object,String,positiveId:x=>Number.isSafeInteger(x)&&x>0,report:{id:owner,faction:54168},FACTION:54168,HQ_OWNER:owner,generation:1,isHQLeader:()=>true,get:(k,f)=>state[k]??f,set:(k,v)=>{if(!failWrite)state[k]=JSON.parse(JSON.stringify(v));},native:null,nativeQueue:Promise.resolve(),nativeFailed:false,confirm:()=>{confirmCount++;return allowConfirm;},infoButton:()=>new E('span'),el:(t,x)=>new E(t,x),document:{hidden:true},location:{pathname:'/factions.php',search:''},render:()=>{},DAY:86400000});}
function flat(node){return [node,...node.children.flatMap(flat)];}
function button(root,t){return flat(root).find(x=>x.tag==='button'&&x.textContent===t);}
function input(root,t){return flat(root).find(x=>x.tag==='label'&&x.textContent===t)?.children[0];}
function change(root,t,v){const x=input(root,t);x.value=v;x.oninput();}
(async()=>{const q=env(),root=new E('div');q.renderSettings(root);
const draft=flat(root).find(x=>x.tag==='details');draft.open=true;
change(root,'Date (TCT)','2026-12-17');eq(input(root,'Race name').value,'R3 league 26-12-17');
change(root,'Date (TCT)','2026-12-18');eq(input(root,'Race name').value,'R3 league 26-12-18');
change(root,'Race name','Special race');change(root,'Date (TCT)','2026-12-20');eq(input(root,'Race name').value,'Special race');
change(root,'Race name','');change(root,'Date (TCT)','2027-01-05');eq(input(root,'Race name').value,'R3 league 27-01-05');
change(root,'Track','Parkland');change(root,'Laps','20');change(root,'Maximum drivers','80');change(root,'Race password (optional)','test');
const refreshed=new E('div');q.renderSettings(refreshed);eq(flat(refreshed).find(x=>x.tag==='details'),draft);eq(draft.open,true);eq(input(refreshed,'Laps').value,'20');eq(input(refreshed,'Track').value,'Parkland');eq(input(refreshed,'Maximum drivers').value,'80');
const reload=env(),root2=new E('div');reload.renderSettings(root2);eq(input(root2,'Date (TCT)').value,'2027-01-05');eq(input(root2,'Race name').value,'R3 league 27-01-05');eq(input(root2,'Race password (optional)').value,'test');eq(input(root2,'Laps').value,'20');
await button(root2,'Save local race').onclick();eq(state.racingDraft.events.length,3);eq(JSON.stringify(state.racingDraft.events.slice(0,2)),JSON.stringify(dec));ok(flat(root2).some(x=>x.textContent.includes('saved locally')));
change(root2,'Date (TCT)','2026-12-17');await button(root2,'Save local race').onclick();eq(confirmCount,1);eq(state.racingDraft.events[0].laps,15);
allowConfirm=true;await button(root2,'Save local race').onclick();eq(confirmCount,2);eq(state.racingDraft.events.length,3);eq(state.racingDraft.events.find(x=>x.start===dec[0].start).laps,20);
change(root2,'Date (TCT)','2026-12-21');failWrite=true;await button(root2,'Save local race').onclick();ok(flat(root2).some(x=>x.textContent.includes('could not be confirmed')));eq(state.racingDraft.events.length,3);
console.log(n+' single-race form assertions passed (mock DOM and local storage).');})().catch(e=>{console.error(e);process.exitCode=1;});