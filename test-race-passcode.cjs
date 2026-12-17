const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(process.argv[2]||__dirname+'/Renegade-HQ.user.js','utf8');
const body=source.slice(source.indexOf('const racing=(()=>{'),source.indexOf('\nfunction autoRefresh()')).replace('return {renderSettings,renderPlanner,tick,clear,planMonth,scoreRace,defaultRules,defaultPlan};','return {fillNativeJoinPasscode,armPasscodeAssist,clearPasscodeAssist,raceFingerprint,setDiscovery:s=>discovery=s};');
const now=Date.parse('2026-12-17T22:34:00Z'),start=now/1000+8640,id=3765043,raceId=22039349,name='R3 league 26-12-18',code='test passcode';
const e={name,start,track:'Withdrawal',car:'Stock Trident',laps:15,password:code,fee:0,minDrivers:2,maxDrivers:100};
let root,handler,timers=[],n=0,enabled=true;
const context={positiveId:v=>Number.isSafeInteger(v)&&v>0,Date:class extends Date{static now(){return now}},FACTION:1,report:{id,faction:1},get:(k,d)=>({key:'dummy',racingDraft:{id,events:[e]},racingPrefs:{id,enabled}}[k]??d),location:{pathname:'/page.php',search:'?sid=racing&tab=customrace'},URLSearchParams,document:{hidden:false,getElementById:()=>root,addEventListener:(t,f,c)=>{assert.equal(c,true);handler=f},removeEventListener:(t,f)=>{if(handler===f)handler=null}},getComputedStyle:x=>({visibility:x.visibility||'visible'}),Event:class{constructor(type){this.type=type}},setTimeout:f=>{timers.push(f);return timers.length},clearTimeout:()=>{timers=[]}};
const x=vm.runInNewContext(body+';racing',context),eq=(a,b)=>{assert.equal(a,b);n++};
const input=(p={})=>({isConnected:true,getClientRects:()=>[1],value:'',maxLength:25,events:[],dispatchEvent(ev){this.events.push(ev.type)},click(){throw Error('must not click')},...p});
const form=(fields=[input()],p={})=>({id:'joinPasswordForm'+raceId,isConnected:true,getClientRects:()=>[1],querySelectorAll:()=>fields,contains:f=>fields.includes(f),submit(){throw Error('must not submit')},...p});
const join={textContent:'Join this Race',getAttribute:()=>null,click(){throw Error('must not click') }};
const nameNode={textContent:name};
function fixture({exact=[],local=[],names=[nameNode]}={}){
 const row={isConnected:true,getClientRects:()=>[1],querySelector:s=>({'li.track':{textContent:'Withdrawal (15 laps)'},'li.car':{textContent:'Stock Trident'},'ul.event-info > li.drivers':{textContent:'Drivers: 4 / 100'},'ul.event-info > li.join a':join}[s]),querySelectorAll:s=>s==='ul.event-info > li.name'?names:s==='form.join-password-form'?local:s==='form.join-password-form[id]'?exact:[]};
 root={querySelectorAll:s=>s==='ul.events-list > li'?[row]:s==='form[id="joinPasswordForm'+raceId+'"]'?exact:[]};return row;
}
let i=input(),f=form([i]),row=fixture({exact:[f]});
const fill=()=>x.fillNativeJoinPasscode(root,row,raceId,name,code);
eq(fill(),'filled');eq(i.value,code);eq(i.events.join(','),'input');eq(fill(),'stop');
for(const patch of [{value:'user typed'},{disabled:true},{readOnly:true},{maxLength:2}]){i=input(patch);row=fixture({exact:[form([i])]});eq(fill(),'stop');eq(i.value,patch.value||'');}
i=input({getClientRects:()=>[]});row=fixture({exact:[form([i])]});eq(fill(),'wait');eq(i.value,'');
row=fixture({exact:[form([input(),input()])]});eq(fill(),'stop');
row=fixture({exact:[form(),form()]});eq(fill(),'stop');
i=input();row=fixture({local:[form([i],{id:''})]});eq(fill(),'filled');eq(i.value,code);
i=input();row=fixture({local:[form([i],{id:'joinPasswordForm123'})]});eq(fill(),'stop');eq(i.value,'');
row=fixture({local:[form([], {id:''})],names:[nameNode,{textContent:'Another race'}]});eq(fill(),'stop');
row=fixture();eq(fill(),'wait');
const s={key:id+':'+start+':'+name,fingerprint:x.raceFingerprint(e),state:'matched',at:now,race:{id:raceId,max:100,count:4,status:'open',joinUntil:start,password:true}};
i=input();f=form([i]);row=fixture({exact:[f]});x.setDiscovery(s);x.armPasscodeAssist(id,e,s,{row,join});eq(typeof handler,'function');eq(i.value,'');
handler({isTrusted:false,target:{closest:()=>join}});eq(timers.length,0);
handler({isTrusted:true,target:{closest:()=>({textContent:'Join this Race'})}});eq(timers.length,0);
handler({isTrusted:true,target:{closest:()=>join}});eq(timers.length,1);eq(i.value,'');timers.shift()();eq(i.value,code);eq(handler,null);
i=input();row=fixture({exact:[form([i])]});x.armPasscodeAssist(id,e,s,{row,join});handler({isTrusted:true,target:{closest:()=>join}});enabled=false;timers.shift()();eq(i.value,'');eq(handler,null);enabled=true;
x.armPasscodeAssist(id,e,{...s,race:{...s.race,password:false}},{row,join});eq(handler,null);
console.log(n+' passcode field and trusted native-click checks passed; no clicks or submits.');
