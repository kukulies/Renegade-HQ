import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const src=fs.readFileSync(new URL('../Renegade-HQ.user.js',import.meta.url),'utf8');
const section=(start,end)=>src.slice(src.indexOf(start),src.indexOf(end,src.indexOf(start)));
let now=Date.UTC(2026,11,28,17,10), next, last=null;
class Clock extends Date{static now(){return now;}}
const store=new Map([['key','fixture']]), noop=()=>{};
const scheduler={Date:Clock,document:{hidden:false,addEventListener:noop},window:{addEventListener:noop},
 setTimeout:f=>{next=f},clearTimeout:noop,ocCombatPage:()=>false,busy:false,hqBusy:false,report:null,
 get:(k,d)=>k==='lastFullPoll'?last:store.get(k)??d,captureSunday:async()=>{},refreshStacking:noop,
 refreshShared:noop,refreshPlaytime:noop,SYNC_MS:60000,
 refresh:async(manual,ocOnly)=>{if(!ocOnly){last=now;store.set('savedReport',{name:'Fixture',start:'2026-12-27T00:00:00Z',coverage:{asOf:new Date(now).toISOString()}});}}};
vm.createContext(scheduler);
vm.runInContext(section('function autoRefresh','async function loadPdaKeys')+
 section('function canFullPoll','function remember')+section('function startBackgroundChecks','async function mount(){let startupNote')+
 "startBackgroundChecks([{name:'activity',interval:30000,run:autoRefresh}]);",scheduler);
await new Promise(setImmediate);
for(let i=0;i<3;i++){now+=30000;next();await new Promise(setImmediate);}
// Start a fresh page context and hydrate the exact PDA key list from the userscript.
const memory={},heading={},week=Date.UTC(2026,11,27);
const c={Date:Clock, windowFor:()=>({start:week}),nativeCache:memory,native:{
 get:async k=>store.get(k.slice(4))??null},document:{getElementById:id=>id==='rrr-report-heading'?heading:null},
 fullReportRefreshing:false,busy:false,generation:0,queued:false,report:null,reportKey:'fixture',
 get:(k,d)=>memory[k]??d,set:(k,v)=>{memory[k]=v},canPoll:()=>true,
 api:null,renderBadge:noop,render:noop,panel:null,showProgress:noop,safeError:()=>'',key:'fixture'};
store.set('hqVerifiedWindow',{actor:7,group:{week:week/1000,scores:{7:14.5}}});
vm.createContext(c);
vm.runInContext(section('async function loadPdaKeys','// Each job')+section('function reportHeading','const HQ_URL')+
 section('function leaderDate','function leaderDuration')+section('async function refresh(manual','function isHQFactionPage'),c);
const keyList=section('const essential=','await loadPdaKeys(native,essential');
await vm.runInContext('(async()=>{'+keyList+'await loadPdaKeys(native,keys,nativeCache);report=cachedReport(nativeCache.savedReport);})()',c);
assert.equal(c.reportHeading(c.report),'Fixture | Report through 2026-12-28 17:11 TCT');
assert.equal(memory.hqVerifiedWindow.group.scores[7],14.5);
let fail;
c.api=()=>new Promise((_,reject)=>{fail=reject});
const oc=c.refresh(true,true);
assert.ok(!c.reportHeading(c.report).includes('Refreshing'));
fail(Error('offline'));c.currentObservation=r=>r;
await oc;
const full=c.refresh(true,false);
assert.match(heading.textContent,/17:11 TCT · Refreshing$/);
fail(Error('offline'));await full;
assert.equal(heading.textContent,'Fixture | Report through 2026-12-28 17:11 TCT');
console.log('Passed simulated 90s navigation, PDA score hydration, idle, OC-only, full and failed refresh states.');
