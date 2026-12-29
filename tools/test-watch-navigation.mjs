import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
const src=fs.readFileSync(new URL('../Renegade-HQ.user.js',import.meta.url),'utf8');
const part=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
let now=1900000000000,end=now/1000+200,who='',passed=false;
const requests=[],storage=new Map(),leases=new Map();let soloFixture=false;
class Node{
 constructor(tag,text){this.tag=tag;this.textContent=text;this.children=[];this.dataset={};this.style={};}
 append(...xs){this.children.push(...xs)}
 setAttribute(){}
 remove(){this.removed=true}
}
let finder=null;
function page(path,id=1){
 const handlers={},intervals=new Set(),body=new Node(),head=new Node();
 const ctx={URLSearchParams,report:{id,faction:2},HQ_OWNER:1,HQ_URL:'https://fixture.test/v1/beta/report',FACTION:2,generation:1,crypto:webcrypto,MouseEvent:class{constructor(type){this.type=type}},location:{pathname:path,origin:'https://www.torn.com'},Date:class extends Date{static now(){return now}},
 document:{body,head,getElementById:id=>id==='ff-scouter-chain-btn'?finder:null,hidden:false,addEventListener:(e,f)=>handlers[e]=f},window:{addEventListener:(e,f)=>handlers[e]=f},
 sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
 el:(t,v)=>new Node(t,v),setInterval:f=>(intervals.add(f),f),clearInterval:f=>intervals.delete(f),
 watchAccess:()=>id===1,get:k=>k==='hqToken'?'fixture':null,watchPlan:()=>null,
 watchShiftBoard:()=>({box:new Node(),resume(){}}),watchHoursPanel:()=>new Node(),
 watchCoach:()=>({summary:()=>'',gap(){},sample:()=>'Both roles checked in'}),
 hqRequest:async(method,token,p)=>{
 requests.push({...p});if(p.action==='pass')passed=true;if(soloFixture&&p.action==='start')end=now/1000+130;
 if(soloFixture&&['primary','backup'].includes(p.action))leases.set(p.device,p.action);
 if(p.action==='primary'||p.action==='backup')who=p.action;
 return {mode:p.mode,phase:'Active',server:now/1000,at:now/1000,version:1,start:100,end,incident:'a',primary:now/1000+13,backup:now/1000+13,who:soloFixture?leases.get(p.device):who,pass:passed};
 }};
 vm.createContext(ctx);vm.runInContext(part('function watchView','// Owner-only. All measurements')+
 part('function watchSignal','// END OWNER CHAIN')+';this.watcher=chainWatch',ctx);
 const host=new Node();
 return {handlers,body,host,watcher:ctx.watcher,tick:()=>[...intervals].forEach(f=>f()),button:text=>host.children[0].children.find(x=>x.textContent===text)};
}
const flush=()=>new Promise(setImmediate);
let a=page('/factions.php');a.watcher.mount(a.host);a.button('Open drill').onclick();await flush();
a.button('Ready as primary').onclick();await flush();
assert.equal(a.body.children.at(-1).dataset.tone,'safe');const device=requests.at(-1).device;
a.handlers.pagehide();
let b=page('/gym.php');b.watcher.resumeSession();await flush();
assert.equal(requests.at(-1).device,device);assert.equal(b.body.children.at(-1).dataset.tone,'safe');
now+=51000;b.tick();await flush();assert.equal(b.body.children.at(-1).dataset.tone,'warning');
now+=30000;b.tick();await flush();assert.equal(b.body.children.at(-1).dataset.tone,'urgent');
b.handlers.pagehide();who='backup';passed=true;
let c=page('/loader.php?sid=attack');c.watcher.resumeSession();await flush();assert.equal(c.body.children.at(-1).dataset.tone,'urgent');
end=now/1000+300;passed=false;now+=4000;c.tick();await flush();assert.equal(c.body.children.at(-1).dataset.tone,'safe');
c.handlers.pagehide();const n=requests.length;page('/index.php',2).watcher.resumeSession();await flush();assert.equal(requests.length,n);
c.handlers.pageshow();await flush();c.watcher.mount(c.host);c.button('Leave watcher').onclick();await flush();assert.equal(storage.size,0);
console.log('Passed same-tab reloads, detached panel, primary warning/call, backup handoff, timer reset, wrong account, pageshow and explicit leave.');

soloFixture=true;end=0;
const drill=page('/factions.php');drill.watcher.mount(drill.host);drill.button('Start solo drill').onclick();await flush();
assert.equal(leases.size,2);drill.handlers.pagehide();
const gym=page('/gym.php');gym.watcher.resumeSession();await flush();
assert.equal(gym.body.children.at(-1).dataset.tone,'warning');
const help=gym.body.children.at(-1).children[1];
assert.equal(help.hidden,false);help.onclick();help.onclick();await flush();
assert.equal(requests.filter(r=>r.action==='pass').length,1);
assert.match(gym.body.children.at(-1).children[0].textContent,/You are up/);
assert.equal(gym.body.children.at(-1).dataset.tone,'urgent');
assert.equal(requests.filter(r=>r.action==='start').length,1);
console.log('Solo drill restored both device leases without starting a second drill.');

const urgent=gym.body.children.at(-1).children[0];
assert.equal(urgent.disabled,false);
urgent.onclick();assert.match(urgent.textContent,/Enable the green FF/);
let actions=[];
finder={tagName:'A',origin:'https://www.torn.com',pathname:'/page.php',search:'?sid=attack&user2ID=123',getAttribute:()=>'/page.php?sid=attack&user2ID=123',
 dispatchEvent:e=>actions.push(e.type),click:()=>actions.push('click')};
now+=1500;urgent.onclick();urgent.onclick();
assert.deepEqual(actions,['mousedown','click']);
assert.match(urgent.textContent,/DRILL/);
console.log('Passed urgent-banner FF target tap, missing finder and double-tap suppression.');

finder.search='?sid=other';now+=1500;urgent.onclick();assert.equal(actions.filter(x=>x==='click').length,1);
