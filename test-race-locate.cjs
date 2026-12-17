const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(process.argv[2]||__dirname+'/Renegade-HQ.user.js','utf8');
const body=source.slice(source.indexOf('const racing=(()=>{'),source.indexOf('\nfunction autoRefresh()')).replace('return {renderSettings,renderPlanner,tick,clear,planMonth,scoreRace,defaultRules,defaultPlan};','return {locateNativeRace,canLocateRace,canPrepareRace,raceFingerprint,raceDiscovery};');
const x=vm.runInNewContext(body+';racing',{positiveId:v=>Number.isSafeInteger(v)&&v>0});
let n=0;const ok=v=>{assert.ok(v);n++},eq=(a,b)=>{assert.equal(a,b);n++};
const now=Date.parse('2026-12-17T20:00:00Z'),start=now/1000+18000,id=3765043,e={name:'R3 league 26-12-18',start,track:'Vector',car:'Stock Trident',laps:15,password:'test',minDrivers:2,maxDrivers:100,fee:0};
const r={id:22027822,title:e.name,track:1,car:2,official:false,stock:true,password:true,laps:15,min:2,max:100,count:2,fee:0,start,joinUntil:start,status:'open'};
const c={tracks:{vector:1},cars:{trident:2}},result={key:id+':'+start+':'+e.name,fingerprint:x.raceFingerprint(e),state:'matched',at:now,race:r};
const empty={...result,state:'unknown',notFound:true,race:undefined};
ok(x.canLocateRace(id,e,result,now));ok(x.canPrepareRace(id,e,empty,now));eq(x.canPrepareRace(id,e,result,now),false);eq(x.canLocateRace(id,e,empty,now),false);
for(const patch of [{name:'other'},{track:'Docks'},{car:'Trident'},{laps:16},{fee:1},{maxDrivers:99},{minDrivers:3},{password:''},{start:start+60}]){eq(x.canLocateRace(id,{...e,...patch},result,now),false);eq(x.canPrepareRace(id,{...e,...patch},empty,now),false);}
for(const patch of [{state:'partial'},{state:'mismatch'},{state:'ambiguous'},{state:'unknown'},{at:now-300000},{at:now+1},{race:{...r,count:100}},{race:{...r,status:'in_progress'}},{race:{...r,joinUntil:now/1000}},{race:{...r,id:0}}])eq(x.canLocateRace(id,e,{...result,...patch},now),false);
eq(x.raceDiscovery(e,[r],c,now/1000).state,'matched');eq(x.raceDiscovery(e,[r],c,now/1000,true).state,'partial');eq(x.raceDiscovery(e,[r,{...r,id:2}],c,now/1000).state,'ambiguous');eq(x.raceDiscovery(e,[{...r,count:100}],c,now/1000).note,'Matching race is full.');eq(x.raceDiscovery(e,[{...r,max:15}],c,now/1000).state,'mismatch');eq(x.raceDiscovery(e,[],c,now/1000,true).notFound,false);eq(x.raceDiscovery(e,[],c,now/1000).notFound,true);
function row({name=e.name,rid=r.id,track='Vector   (15 laps)',car='Stock Trident',drivers='Drivers: 2 / 100',visible=true,connected=true,disabled=false,join=true}={}){
 let clicks=0;const fields={'ul.event-info > li.drivers':{textContent:drivers},'li.track':{textContent:track},'li.car':{textContent:car},'ul.event-info > li.join a':join?{getAttribute:()=>disabled?'true':null,click(){clicks++}}:null};
 return {isConnected:connected,getClientRects:()=>visible?[1]:[],querySelector:s=>fields[s],querySelectorAll:s=>s==='ul.event-info > li.name'?[{textContent:name}]:s==='form.join-password-form[id]'&&rid!==null?[{id:'joinPasswordForm'+rid}]:[],get clicks(){return clicks}};
}
const root=(...rows)=>({querySelectorAll:s=>s==='ul.events-list > li'?rows:[]});
const a=row(),b=row({name:'Other',rid:3});eq(x.locateNativeRace(root(a,b),e,r).row,a);eq(a.clicks,0);eq(b.clicks,0);
for(const options of [{rid:22},{rid:null},{name:'Other'},{visible:false},{connected:false},{track:'Docks (15 laps)'},{track:'Vector (16 laps)'},{car:'Trident'},{car:'Stock TridentX'},{drivers:'100 / 100'},{drivers:'2 / 15'},{drivers:'unknown'},{disabled:true},{join:false}])eq(x.locateNativeRace(root(row(options)),e,r).row,undefined);
eq(x.locateNativeRace(root(a,row({rid:3})),e,r).row,undefined);eq(x.locateNativeRace(root(a,row({name:'Other'})),e,r).row,undefined);eq(x.locateNativeRace(null,e,r).row,undefined);eq(x.locateNativeRace(root(a),e,{...r,id:0}).row,undefined);
ok(source.includes("clearHighlight();queryBusy=true"));ok(source.includes("result.fingerprint===raceFingerprint(e)"));ok(!body.includes('join.click('));ok(!body.includes('requestSubmit('));
console.log(n+' exact race join/duplicate guards passed; no native join clicks or submission.');