const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const s=fs.readFileSync(process.argv[2]||__dirname+'/Renegade-HQ.user.js','utf8');
const storage=s.slice(s.indexOf('let native=null,nativeCache='),s.indexOf('function nerveTarget('));
const tick=s.slice(s.indexOf('function safeHQTick(){'),s.indexOf('async function mount(){'));
const startup=s.slice(s.indexOf('async function mount(){'),s.indexOf("if(typeof GM_xmlhttpRequest!=='function')return;const css=")>0?s.indexOf("if(typeof GM_xmlhttpRequest!=='function')return;const css="):s.indexOf("if(typeof GM_xmlhttpRequest!=='function'){showHQFault("))+'safeHQTick();}';
let n=0;function eq(a,b){assert.equal(a,b);n++}function ok(a){assert.ok(a);n++}
function fixture(bridge,opts={}){
 const nodes=[];let timers=[],reloads=0,writes=0,deletes=0,rendered=0,clear=0;
 class E{constructor(tag){this.tag=tag;this.children=[];this.style={};this.isConnected=false;}append(...xs){this.children.push(...xs);for(const x of xs)x.isConnected=true;}prepend(...xs){this.append(...xs);nodes.push(...xs)}replaceChildren(){this.children=[];}remove(){this.isConnected=false;}}
 const root=new E('body');
 const d={body:root,createElement:t=>new E(t),getElementById:id=>nodes.find(x=>x.id===id&&x.isConnected),querySelector:()=>root,querySelectorAll:()=>nodes.filter(x=>x.className==='rrr-panel'||x.className==='rrr-oc')};
 const c={document:d,location:{pathname:'/factions.php',search:'?step=your',reload:()=>reloads++},window:{},VERSION:'1.0.44',PDA_storage:bridge,PDA_httpGet:()=>{},setInterval:()=>{},setTimeout:(fn,ms)=>{if(opts.fastTimer&&ms<=12000)return setTimeout(fn,2);return setTimeout(fn,ms)},clearTimeout,Date,Math,Promise,Error,GM_xmlhttpRequest:()=>{},GM_getValue:()=>{throw Error('PDA must never fall back to desktop storage')},GM_setValue:()=>{writes++;},GM_deleteValue:()=>{deletes++;},isHQFactionPage:()=>true,factionPanelAnchor:()=>({root}),panel:null,generation:0,racing:{clear:()=>clear++},ensureHQPanel:()=>{if(opts.renderError)throw Error('fixture');rendered++},renderBadge:()=>{},autoRefresh:()=>{}};
 c.window.top=c.window.self=c.window;vm.createContext(c);vm.runInContext(storage+'\n'+tick+'\n'+startup+'\nthis.f={mount,set,del,get,nativeCall,queue:()=>nativeQueue,failed:()=>nativeFailed,fault:()=>hqFault,tick:safeHQTick};',c);
 return {f:c.f,nodes,root,stats:()=>({writes,deletes,reloads,rendered,clear}),notice:()=>d.getElementById('rrr-hq-recovery')};
}
(async()=>{
 const data=new Map([['rrr.key','private'],['rrr.racingDraft',{saved:true}],['rrr.history',{retained:true}]]);let ops=[],fail=false;
 const bridge={get:async(k,d)=>data.has(k)?data.get(k):d,set:async(k,v)=>{ops.push(['set',k]);if(fail)throw Error('device rejected write');data.set(k,v)},delete:async k=>{ops.push(['delete',k]);data.delete(k)}};
 const x=fixture(bridge);await x.f.mount();eq(x.f.get('key',''),'private');ok(x.f.get('racingDraft',null).saved);eq(x.stats().rendered,1);eq(x.notice(),undefined);eq(x.f.failed(),false);
 fail=true;x.f.set('lastPoll',7);x.f.set('history',{future:true});await x.f.queue();eq(x.f.failed(),true);ok(x.notice());ok(x.f.fault().includes('write failed'));eq(x.f.get('key',''),'');ok(data.get('rrr.history').retained);ok(data.get('rrr.racingDraft').saved);eq(data.get('rrr.key'),'private');ok(!ops.some(o=>o[1]==='rrr.history'));x.f.del('key');await x.f.queue();eq(data.get('rrr.key'),'private');eq(x.stats().writes,0);eq(x.stats().deletes,0);x.notice().children.at(-1).onclick();eq(x.stats().reloads,1);x.f.tick();eq(x.stats().rendered,1);
 const y=fixture({get:async()=>{throw Error('failed read')},set:async()=>{},delete:async()=>{}});await y.f.mount();ok(y.f.failed());ok(y.notice());ok(y.f.fault().includes('startup failed'));eq(y.stats().rendered,0);
 const z=fixture({get:()=>new Promise(()=>{}),set:async()=>{},delete:async()=>{}},{fastTimer:true});await z.f.mount();ok(z.f.failed());ok(z.notice());eq(z.stats().rendered,0);
 const m=fixture(undefined);await m.f.mount();ok(m.f.failed());ok(m.notice());ok(m.f.fault().includes('bridge unavailable'));
 const timer=fixture(bridge,{fastTimer:true});await assert.rejects(timer.f.nativeCall(()=>new Promise(()=>{}),1));n++;
 const w=fixture(bridge,{renderError:true});fail=false;await w.f.mount();ok(w.notice());ok(w.f.fault().includes('retry'));eq(w.f.failed(),false);
 console.log(n+' storage startup, failed write, timeout, recovery, no data deletion, and rendering fault assertions passed (mock PDA).');
})().catch(e=>{console.error(e);process.exitCode=1});