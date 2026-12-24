const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const src=fs.readFileSync('Renegade-HQ.user.js','utf8');
function part(a,b){const i=src.indexOf(a);return src.slice(i,src.indexOf(b,i));}
const code=part('function ocPageLocation','function canPoll')+part('let warRequest=', 'async function readVerifiedEvents')+part('function ocCombatPage','\n}\n\n').concat('\n}');
let now=Date.UTC(2026,11,24),calls=0,tab=null,elapsed,enabled=true,wars=[],checks=0;
const store={key:'fixture',status:{id:1,faction:54168,oc:'not enrolled',available:true,at:now}};
const c={get:(k,d)=>store[k]??d,set:(k,v)=>store[k]=v,Date:{now:()=>now},generation:1,FACTION:54168,report:null,location:{pathname:'/index.php',search:'',hash:''},document:{hidden:false,body:{append(n){n.isConnected=true}}},ocReminderEnabled:()=>enabled,sessionStorage:{getItem:()=>tab,setItem:(k,v)=>tab=v},setTimeout:(fn,ms)=>{elapsed=ms},clearTimeout(){},api:async()=>{calls++;return {rankedwars:wars}},el:()=>({dataset:{},remove(){this.isConnected=false},setAttribute(){},addEventListener(k,f){this[k]=f}})};
const load=()=>vm.runInNewContext('let badge=null;'+code+';({renderBadge,button:()=>badge,rankedWarsForHQ})',{...c});
const eq=(a,b)=>{assert.equal(a,b);checks++};
const flush=()=>new Promise(r=>setImmediate(r));
(async()=>{
 let h=load();const check=v=>{h.renderBadge();eq(!!h.button(),v)};
 check(false);await h.rankedWarsForHQ('fixture');await flush();eq(calls,1);check(true);
 const b=h.button();eq(b.href,'https://www.torn.com/factions.php?step=your#/tab=crimes');b.click();eq(b.isConnected,false);eq(elapsed,90000);
 now+=89000;h=load();check(false);eq(elapsed,1000);store.status.id=2;check(true);store.status.id=1;check(false);
 now+=1000;check(true);h.button().click();store.status.oc='enrolled';now+=90000;check(false);
 store.status.oc='not enrolled';store.status.at=now;
 for(const [pathname,search,hash] of [['/loader.php','?sid=attack&user2ID=1',''],['/attack.php','',''],['/page.php','?sid=attack',''],['/index.php','','#/attack'],['/factions.php','','#/tab=crimes']]){
 Object.assign(c.location,{pathname,search,hash});check(false)}
 Object.assign(c.location,{pathname:'/index.php',search:'',hash:''});check(true);
 wars=[{start:now/1000+10,end:0}];await h.rankedWarsForHQ('fixture');check(true);now+=10000;check(false);
 wars[0].end=now/1000;await h.rankedWarsForHQ('fixture');check(true);
 enabled=false;check(false);enabled=true;store.status.available=false;check(false);
 store.status.available=true;store.ocWar=null;wars=[{start:now/1000-60,end:null}];check(false);await flush();check(false);
 eq(store.status.oc,'not enrolled');console.log(checks+' OC reminder checks passed');
})().catch(e=>{console.error(e);process.exitCode=1});
