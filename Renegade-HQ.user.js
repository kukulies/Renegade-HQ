// ==UserScript==
// @name         Renegade HQ
// @namespace    rrr.local
// @version      1.0.185
// @match        https://www.torn.com/*
// @updateURL    https://raw.githubusercontent.com/kukulies/Renegade-HQ/main/Renegade-HQ.user.js
// @downloadURL  https://raw.githubusercontent.com/kukulies/Renegade-HQ/main/Renegade-HQ.user.js
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_xmlhttpRequest
// @connect      api.torn.com
// @connect      renegade-hq.kukulies.workers.dev
// ==/UserScript==
(function(){
'use strict';
const HQ_OWNER=3765043;
function isHQLeader(id){if(typeof module!=='undefined'&&module.exports)return [HQ_OWNER,3776628].includes(id);const role=get('hqRole',null);return Boolean(get('hqToken','')&&role?.id===id&&role.role==='leader'&&role.expiresAt>Date.now()/1000&&Date.now()-role.checkedAt<1800000);}
const FACTION=54168, DAY=86400000, VERSION='1.0.177', SYNC_MS=60000;
const windowFor=(now)=>{const d=new Date(now); const day=Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate());const start=day-d.getUTCDay()*DAY;return {day,start,end:start+7*DAY};};
const priorWindow=now=>{const w=windowFor(now);return {start:w.start-7*DAY,end:w.start};};
function energyTarget(start,end,events){
if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return null;
const spans=(Array.isArray(events)?events:[]).filter(e=>Number.isSafeInteger(e.start)&&Number.isInteger(e.hours)&&e.hours>=1&&e.hours<=40).map(e=>[Math.max(start,(e.start-e.hours*3600)*1000),Math.min(end,e.start*1000)]).filter(([a,b])=>b>a).sort((a,b)=>a[0]-b[0]);
let total=0,stop=start;for(const [a,b] of spans){total+=Math.max(0,b-Math.max(a,stop));stop=Math.max(stop,b);}
return Math.max(0,600*(end-start-total)/86400000);
}
function reminder(event,now,energy,drugReady,seen={}){
if(!event||now<event.start-event.hours*3600||now>=event.start)return null;
if(!Number.isFinite(energy)||energy<0)return null;
if(energy>=1000)return seen.full?null:'full';
if(drugReady===true&&!seen.ready)return 'ready';
return seen.start?null:'start';
}

function actionableStack(event,now,energy,drug,available,snoozeUntil=0){return Boolean(event&&now>=event.start-event.hours*3600&&now<event.start&&Number.isFinite(energy)&&energy>=0&&energy<1000&&drug===0&&available===true&&now>=snoozeUntil);}
function stackingEvents(){return typeof module!=='undefined'?[]:(report&&get('stackEvents',null)?.id===report.id?get('stackEvents',null).events:[]);}
function stackCredit(start,end,records){
if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return 0;
const spans=[];
for(const r of Array.isArray(records)?records:[]){
if(!Number.isSafeInteger(r.start)||!Number.isInteger(r.hours)||r.hours<1||r.hours>40||!Number.isFinite(r.at)||!Number.isFinite(r.fraction))continue;
const a=Math.max(start,(r.start-r.hours*3600)*1000),b=Math.min(end,r.start*1000,r.at*1000);
for(const seg of Array.isArray(r.segments)?r.segments:[]){if(!Array.isArray(seg)||!seg.every(Number.isFinite))continue;const lo=Math.max(a,seg[0]*1000),hi=Math.min(b,seg[1]*1000);if(hi>lo)spans.push([lo,hi,Math.max(0,Math.min(1,seg[2]))]);}
}
const edges=[...new Set(spans.flatMap(x=>x.slice(0,2)))].sort((a,b)=>a-b);
let weighted=0;for(let i=1;i<edges.length;i++){const a=edges[i-1],b=edges[i];weighted+=(b-a)*Math.max(0,...spans.filter(x=>x[0]<=a&&x[1]>=b).map(x=>x[2]));}
return Math.min(600*(end-start)/DAY,600*weighted/DAY);
}
function recordStack(records,event,at,energy,maximum,odTimes=[]){
const list=(Array.isArray(records)?records:[]).filter(r=>r.start>=at-366*86400);
if(!event||!Number.isSafeInteger(event.start)||!Number.isInteger(event.hours)||event.hours<1||event.hours>40||!Number.isFinite(at)||at<event.start-event.hours*3600||at>=event.start||number(energy)===null||!Number.isFinite(maximum)||maximum<1||maximum>=1000)return list;
const old=list.find(r=>r.start===event.start),fraction=Math.max(0,Math.min(1,(energy-maximum)/(1000-maximum)));
if(old&&old.at>=at)return list;
const overdose=old&&odTimes.some(t=>Number.isFinite(t)&&t>old.at&&t<=at);
const protectedFraction=Math.max(old?.protectedFraction??0,overdose?old.fraction:0);
const segments=Array.isArray(old?.segments)?old.segments.slice():[];
if(old&&at-old.at<=8*3600&&(energy>=old.energy||overdose)){
const f=overdose?old.fraction:Math.min(old.fraction,fraction);
if(f>0){const tail=segments.at(-1);if(tail&&tail[1]===old.at&&tail[2]===f)segments[segments.length-1]=[tail[0],at,f];else segments.push([old.at,at,f]);}
}
const next={start:event.start,hours:event.hours,at,fraction,protectedFraction,energy,segments};
return [...list.filter(r=>r.start!==event.start),next];
}
function stackRecords(id){if(typeof module!=='undefined')return [];const saved=get('stackEvidence',null);return saved?.id===id&&Array.isArray(saved.records)?saved.records:[];}
function stackEnergyPoints(e,w,adjusted){return number(adjusted)??(number(e)===null?null:40*e/4200);} // legacy reports retain baseline
function targetFor(start,end){if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return null;return Math.max(0,600*(end-start)/DAY-stackCredit(start,end,stackRecords(report?.id)));}
const number=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0?x:null;
function summarize(logs,start,end){let outside=0,matchedOutside=0,gym=0,nerve=0,matchedGym=0,matchedNerve=0,unknown=0;const seen=new Set();for(const x of logs){if(!x||!x.id||seen.has(x.id)||!Number.isFinite(x.timestamp))continue;seen.add(x.id);if(x.timestamp*1000<start||x.timestamp*1000>=end)continue;const title=x.details?.title??x.title??x.log??'';if(typeof title!=='string')continue;const e=number(x.data?.energy_used)??number(x.data?.energy),n=number(x.data?.nerve);if(/^gym train/i.test(title)){if(e===null)unknown++;else {gym+=e;matchedGym++;}}if(/^Other energy:/i.test(title)&&e!==null){outside+=e;matchedOutside++;}if(/^crime\b/i.test(title)){if(n===null)unknown++;else {nerve+=n;matchedNerve++;}}}return {gym:matchedGym?gym:null,nerve:matchedNerve?nerve:null,energy:null,outsideExplicit:matchedOutside?outside:null,matchedOutside,unknown,matchedGym,matchedNerve,coverage:'lower bound; gym/crime and explicit non-gym energy fields only'};}
function ocStatus(payload){if(!payload||payload.error)return 'pending';const field=['organizedCrime','organizedcrime','organized_crime'].find(k=>Object.prototype.hasOwnProperty.call(payload,k));if(!field)return 'pending';if(payload[field]===null)return 'not enrolled';if(payload[field]&&typeof payload[field]==='object'&&payload[field].id)return 'enrolled';return 'pending';}
function pace(gym,days,complete){if(!Number.isInteger(days)||days<1||days>7||number(gym)===null)return {target:null,remaining:null};const target=600*days;return {target,remaining:complete?Math.max(0,target-gym):null,maximumRemaining:Math.max(0,target-gym)};}
function weeklyPace(gym,asOf,start,end){
if(![asOf,start,end].every(Number.isFinite)||end-start!==7*DAY||asOf<start||asOf>=end)return null;
const elapsed=(asOf-start)/DAY,remaining=(end-asOf)/DAY;
return {target:4200,elapsedTarget:Math.floor(600*elapsed),remainingHours:Math.ceil(remaining*24),recordedAverage:elapsed>0&&number(gym)!==null?Math.floor(gym/elapsed):null,maximumRemaining:number(gym)!==null?Math.max(0,4200-gym):null};
}
function energyEvidence(a,b){
const gym=number(a?.gym),outside=number(a?.outsideExplicit),war=number(b?.war);
const total=gym===null&&outside===null?null:(gym??0)+(outside??0);
const valid=gym!==null&&outside!==null&&war!==null&&war<=outside;
const denominator=valid?total-war:null;
const chains=Array.isArray(b?.chainEvidence)?b.chainEvidence:null;
const chainEnergy=chains?chains.reduce((n,c)=>n+c.energy,0):null;
const chainOverlap=chains?chains.reduce((n,c)=>n+c.warOverlap,0):null;
return {total,war,chainEnergy,chainOverlap,uniqueWarOrChain:war!==null&&chainEnergy!==null?war+chainEnergy-chainOverlap:null,gymRatio:denominator>0?gym/denominator:null};
}
function energyEvidenceText(a,b){
const e=energyEvidence(a,b);
return ['Recorded total E (lower bound): '+(e.total??'Pending'),'Unique ranked-war or completed-chain E: '+(e.uniqueWarOrChain??'Pending')+' (chain approval pending)'];
}
function retainOCBackfill(fresh,old,start){const valid=v=>v&&!v.error&&!v.more&&Number.isSafeInteger(v.asOf)&&v.asOf>=start/1000&&v.asOf<start/1000+604800&&number(v.current?.seconds)!==null&&v.current.missing===0&&v.current.seconds<=v.asOf-start/1000;if(valid(old)&&(!valid(fresh)||fresh.asOf<old.asOf))return {...old,retained:true};return fresh;}
function observedOC(samples,start,end){
const rows=(samples||[]).filter(x=>Number.isFinite(x.at)&&x.at>=start-18*3600000&&x.at<=end&&['enrolled','not enrolled'].includes(x.oc)).sort((a,b)=>a.at-b.at);
let total=0,enrolled=0;
for(let i=1;i<rows.length;i++){const a=rows[i-1],b=rows[i];if(b.at-a.at>18*3600000||a.oc!==b.oc)continue;const n=Math.max(0,Math.min(end,b.at)-Math.max(start,a.at));total+=n;if(a.oc==='enrolled')enrolled+=n;}
return total>0?{points:enrolled===total&&!rows.some(x=>x.at>=start&&x.oc==='not enrolled')?10:Math.min(9.9,10*enrolled/total),coveredSeconds:Math.floor(total/1000)}:null;
}
function provisionalOC(context){
const elapsed=context.completed===true?604800:context.elapsedSeconds;
const seconds=number(context.oc?.seconds);
if(!Number.isFinite(elapsed)||elapsed<=0||elapsed>604800||seconds===null||context.oc.missing!==0||seconds>elapsed||context.ocUnavailable===true)return null;
if(seconds===elapsed&&context.nonEnrollment===true)return null; // conflicting evidence
return seconds===elapsed?10:Math.min(9.9,10*seconds/elapsed);
}
function eventParticipation(events,{minChain=1000,share=0.01,weight=15}={}){
if(!Array.isArray(events)||!events.length||!Number.isFinite(share)||share<=0)return null;
if(events.some(e=>!e||!['war','chain'].includes(e.kind)||(e.kind==='chain'&&!Number.isSafeInteger(e.length))))return null;
const eligible=events.filter(e=>e.kind==='war'||e.length>=minChain);
if(eligible.some(e=>e.complete!==true||!Array.isArray(e.factionHits)||!Array.isArray(e.memberHits)))return null;
const all=new Set(),mine=new Set();
for(const e of eligible){const ids=new Set(e.factionHits);if(e.memberHits.some(id=>!ids.has(id)))return null;for(const id of ids){if(!Number.isSafeInteger(id)||id<=0)return null;all.add(id);}for(const id of e.memberHits)mine.add(id);}
return all.size?{hits:mine.size,total:all.size,target:all.size*share,points:weight*mine.size/(all.size*share)}:null;
}
function scorePreview(a,dailyNerveTarget,donator,context={}){
const total=energyEvidence(a,null).total;
const energy=total===null?null:(context.energyTarget===0?40:40*total/(context.energyTarget??4200));
const nerve=number(a?.nerve)!==null&&number(dailyNerveTarget)>0?10*a.nerve/(7*dailyNerveTarget):null;
const donor=donator==='active'?5:donator==='inactive'?0:null;
const playtime=number(context.playPoints);
const calculatedOC=provisionalOC(context),oc=calculatedOC??number(context.observedOC?.points)??(!context.nonEnrollment?number(context.retainedOC):null);
const event=context.noEvent===true?15:(number(context.verifiedEvents?.points)??eventParticipation(context.verifiedEvents)?.points??null);
const points={energy,nerve,donator:donor,playtime,event,oc};
const values=Object.values(points).filter(x=>x!==null);
return {points,subtotal:values.length?values.reduce((a,b)=>a+b,0):null,resolvedWeight:Object.entries(points).reduce((n,[k,v])=>n+(v===null?0:{energy:40,nerve:10,donator:5,playtime:20,event:15,oc:10}[k]),0),final:null};
}
function retainPreview(preview,old,nonEnrollment=false){
const points={...preview.points},retained=[];
const weights={energy:40,nerve:10,donator:5,playtime:20,event:15,oc:10};
for(const k of Object.keys(weights))if(number(points[k])===null&&number(old?.[k])!==null&&!(k==='oc'&&nonEnrollment)){points[k]=old[k];retained.push(k);}
const available=Object.keys(weights).filter(k=>number(points[k])!==null);
return {...preview,points,retained,subtotal:available.length?available.reduce((n,k)=>n+points[k],0):null,resolvedWeight:available.reduce((n,k)=>n+weights[k],0)};
}
function reportPreview(r,previous=false,retain=true){
const w=previous?r.previousWeek:null;
const samples=r.ocObservations??[];
const start=Date.parse(previous?w?.start:r.start),end=Date.parse(previous?w?.cutoff:r.cutoff);
const nonEnrollment=samples.some(x=>x.oc==='not enrolled'&&x.at>=start&&x.at<end)||(!previous&&r.oc==='not enrolled');
const elapsedSeconds=Number.isSafeInteger(r.ocBackfill?.asOf)?Math.min(604800,Math.max(0,r.ocBackfill.asOf-Math.floor(start/1000))):null;
const archive=typeof module==='undefined'&&r.id===report?.id?get('scoreHistory',{})?.[r.id]?.[previous?w?.cutoff:r.cutoff]:null;
const donor=previous?(number(archive?.donator)===5?'active':archive?.donator===0?'inactive':'pending'):r.donator;
const preview=scorePreview(previous?w?.aggregates:r.week,r.dailyNerveTarget,donor,{energyTarget:targetFor(start,end),playPoints:sharedPlayPoints(r.id,previous?w?.start:r.start),play:previous?r.playtime?.previous:currentPlaytime(r.playtime,start/1000),oc:previous?r.ocBackfill?.previous:r.ocBackfill?.current,completed:previous,nonEnrollment,retainedOC:typeof module==='undefined'&&r.id===report?.id?get('scoreHistory',{})?.[r.id]?.[previous?w?.cutoff:r.cutoff]?.oc:null,observedOC:previous?null:observedOC(samples.filter(x=>x.id===r.id),start,Math.min(end,Date.parse(r.ocObservedAt)||end)),elapsedSeconds,ocUnavailable:!r.ocBackfill||Boolean(r.ocBackfill.error||r.ocBackfill.more),verifiedEvents:previous?r.verifiedEvents?.previous:r.verifiedEvents?.current,noEvent:previous?r.verifiedEvents?.previousNoEvent:r.verifiedEvents?.currentNoEvent});
return retain?retainPreview(preview,archive&&(ownerWindowActive(start/1000)||receivedPlayWindow(start/1000))?{...archive,playtime:null}:archive,nonEnrollment):preview;
}
function previewLabel(x){return x===null?'Pending':x.toFixed(1);}
function previewLines(p){
return ['Energy points (40 baseline): '+previewLabel(p.points.energy),'Nerve points (10 baseline): '+previewLabel(p.points.nerve),'Donator points (5 baseline, current status): '+previewLabel(p.points.donator),'Playtime points (20 baseline): '+previewLabel(p.points.playtime)+' (synced-member weekly playtime average)','OC points (10 baseline): '+previewLabel(p.points.oc)+' (recorded enrollment or status observations; gaps may remain)','Event points (15 baseline): '+previewLabel(p.points.event)+' (unique eligible faction hits; coverage required)','Recorded subtotal: '+previewLabel(p.subtotal)+' / 100'+(p.resolvedWeight<100?' · '+p.resolvedWeight+'/100 category weight available':' · all categories available'),'Log totals may be incomplete; nerve target uses current maximum. See individual metric coverage.'];
}
function summary(r){const a=r.previousWeek?.aggregates;return ['RRR weekly report - '+r.name+' ['+r.id+']','Week ending '+r.previousWeek.cutoff+' TCT','Gym energy recorded: '+(a?.gym??'Pending'),'Crime nerve recorded: '+(a?.nerve??'Pending'),'Recorded activity coverage: lower bound ('+(r.coverage?.pagination??'unknown pagination')+')','Playtime last completed week: '+playLabel(r.playtime?.previous),'Explicit non-gym energy recorded: '+(a?.outsideExplicit??'Pending')+' (partial)','OC recorded enrollment last week: '+ocHours(r.ocBackfill?.previous),'Ranked war E reconciled: '+(r.attackEvidence?.previous?.war??'Pending')+' (partial)','Completed faction-chain energy evidence: '+(r.attackEvidence?.previous?.chainEvidence?.reduce((n,c)=>n+c.energy,0)??'Pending')+' (not yet event-approved)',...energyEvidenceText(a,r.attackEvidence?.previous),...previewLines(reportPreview(r,true)),'Complete total energy, verified historical OC compliance and final score: Pending','Member-generated, not independently verified'].join('\n');}
function eventContext(kind,id,target,hits){
if(!['war','chain'].includes(kind)||!/^\d{1,12}$/.test(String(id)))return null;
const t=number(target),h=number(hits);
return {kind,id:String(id),targetHits:t===null?null:Math.ceil(t/100),reportedHits:h,source:'member-entered; not independently verified',scoreEffect:null};
}
function eligibleDates(start,end,joined){
if(![start,end,joined].every(Number.isFinite)||end-start!==7*DAY)return null;
const dates=[];for(let t=start;t<end;t+=DAY)if(t>=joined)dates.push(new Date(t).toISOString().slice(0,10));
return dates;
}
function renderContext(panel,report){
const box=el('details');box.append(el('summary','War / chain mode and stacking notes'));
const kind=el('select');for(const k of ['chain','war']){const o=el('option',k);o.value=k;kind.append(o);}
const field=(label)=>{const x=el('input');x.placeholder=label;x.setAttribute('aria-label',label);return x;};
const id=field('Event ID'),target=field('Planned total hits'),hits=field('My recorded hits'),note=field('Stacking date YYYY-MM-DD (optional)');
const display=el('p');const saved=get('eventContext',null);
if(saved&&saved.member===report.id){kind.value=saved.event.kind;id.value=saved.event.id;target.value=saved.target??'';hits.value=saved.event.reportedHits??'';note.value=saved.note??'';}
const update=()=>{const e=eventContext(kind.value,id.value,target.value.trim()?Number(target.value):null,hits.value.trim()?Number(hits.value):null);
if(!e){display.textContent='Enter a valid event ID; no scoring change.';return;}
set('eventContext',{member:report.id,event:e,target:target.value,note:/^\d{4}-\d{2}-\d{2}$/.test(note.value)?note.value:null});
display.textContent='Public 1% hit target: '+(e.targetHits??'Pending')+' | Self-reported hits: '+(e.reportedHits??'Pending')+' | No scoring change.';
};
const save=el('button','Save event context');save.onclick=update;
const clear=el('button','Clear event context');clear.onclick=()=>{del('eventContext');id.value=target.value=hits.value=note.value='';display.textContent='No event context saved.';};
box.append(kind,id,target,hits,note,save,clear,display);panel.append(box);
}
function shareableText(r){
 if(!r)return 'No saved report yet. Leave Torn active and refresh the report.';
 const p=r.playtime??{}, pick=(x,keys)=>Object.fromEntries(keys.filter(k=>Number.isFinite(x?.[k])||typeof x?.[k]==='boolean').map(k=>[k,x[k]]));
 const window=x=>x?pick(x,['from','to','seconds','exact','retained']):null;
 const label=x=>{try{return playLabel(x);}catch{return 'Pending';}};
 const entries=a=>(Array.isArray(a)?a:[]).filter(x=>x&&Number.isSafeInteger(x.requested)).slice(-20).map(x=>({...pick(x,['requested','at','value']),...( ['category','stat','historical'].includes(x.source)?{source:x.source}:{}),...(['array','activity.time','activity.time.value','other.time_played','other.timeplayed','timeplayed','time_played','useractivity','none'].includes(x.field)?{field:x.field}:{}),...(['array','null','object','undefined','number','string','boolean'].includes(x.shape)?{shape:x.shape}:{}),...(['missing','number','string','object','boolean','undefined'].includes(x.valueType)?{valueType:x.valueType}:{}),...(['missing','number','string','object','boolean','undefined'].includes(x.timestampType)?{timestampType:x.timestampType}:{}),...(['No valid historical sample','Historical request unavailable','Live sample accepted','Live sample cannot reconcile with baseline','No valid live sample','Live request unavailable','Missing playtime counter','Invalid playtime counter','Invalid playtime timestamp','Stale playtime timestamp'].includes(x.status)?{status:x.status}:{})}));
 const diagnostic={localReadingsSkipped:localEvidence(p,Date.parse(r.start)/1000,Math.floor(Date.now()/1000)).skipped,sundayBaseline:sundayStatus(p,Date.parse(r.start)/1000),current:window(p.current),previous:window(p.previous),live:window(p.live),dailySamples:entries(p.diagnostic),observations:entries(p.observations)};
 let reportText='';
 try{reportText=summary(r);}catch{reportText='Full weekly summary unavailable; playtime diagnostic follows.';}
 return ['Renegade HQ '+VERSION+' | '+(r.status?.startsWith('Cached')?'Saved report':'Member report'),'Report through: '+(Number.isFinite(Date.parse(r.coverage?.asOf))?new Date(Date.parse(r.coverage.asOf)).toISOString():'Pending'),'Playtime this week: '+(partialPlayLabel(p,Date.parse(r.start)/1000,r.id)||label(currentPlaytime(p,Date.parse(r.start)/1000||(p.live?.from??p.current?.from)))),'Official daily playtime snapshot: '+label(p.current),'Current-week playtime points: '+(()=>{try{return previewLabel(reportPreview(r).points.playtime);}catch{return 'Pending';}})(),'Live playtime uploaded: '+(()=>{try{const stamp=get('hqPlayUpload',null);return stamp?.id===r.id&&stamp.from===Date.parse(r.start)/1000&&Number.isFinite(stamp.liveSeconds)?leaderDuration(stamp.liveSeconds)+' through '+leaderDate(stamp.liveTo):'Not confirmed';}catch{return 'Not confirmed';}})(),'Playtime last week: '+label(p.previous),'Playtime diagnostic (no API key or raw logs): '+JSON.stringify(diagnostic),reportText].join('\n\n');
}
function closeShareableReport(){document.getElementById('rrr-share-report')?.remove();}
function openShareableReport(r){
 closeShareableReport();
 const epoch=generation,readable=r&&reportKey===get('key','')&&Boolean(get('key',''));
 const overlay=el('div');overlay.id='rrr-share-report';overlay.setAttribute('role','dialog');overlay.setAttribute('aria-label','Shareable report');overlay.setAttribute('aria-modal','true');overlay.style.cssText='position:fixed;inset:0;z-index:2147483646;display:flex;align-items:center;justify-content:center;background:#0009;padding:16px;box-sizing:border-box;';
 const card=el('div');card.style.cssText='width:min(100%,520px);max-height:85vh;overflow:auto;box-sizing:border-box;background:#202024;color:#f5f5f5;border:1px solid #555;border-radius:14px;padding:14px;font:14px system-ui;';
 const title=el('strong','Shareable report');const t=el('textarea');t.readOnly=true;t.value=shareableText(readable?r:null);t.setAttribute('aria-label','Report text');t.style.cssText='display:block;width:100%;height:42vh;box-sizing:border-box;margin:12px 0;padding:10px;background:#151515;color:#fff;border:1px solid #666;border-radius:8px;font:14px system-ui;';
 const status=el('p','Copy the text, or select it manually.');status.setAttribute('role','status');
 const button=label=>{const b=el('button',label);b.type='button';b.style.cssText='padding:10px 14px;margin:4px;background:#303035;color:#fff;border:1px solid #666;border-radius:8px;font:inherit;';return b;};
 const copy=button('Copy report'),close=button('Close');close.onclick=closeShareableReport;
 copy.onclick=async()=>{if(!readable||epoch!==generation||reportKey!==get('key','')||!get('key','')){status.textContent='No verified local report to copy.';return;}try{if(!navigator.clipboard?.writeText)throw Error();await navigator.clipboard.writeText(t.value);status.textContent='Copied.';}catch{t.focus();t.select();t.setSelectionRange?.(0,t.value.length);let copied=false;try{copied=document.execCommand?.('copy')===true;}catch{}status.textContent=copied?'Copied.':'Text selected. Tap Copy in your device menu.';}};
 card.append(title,t,copy,close,status);overlay.append(card);document.body.append(overlay);
}
function exportReport(r){
const pick=(o,keys)=>Object.fromEntries(keys.filter(k=>Object.prototype.hasOwnProperty.call(o||{},k)).map(k=>[k,o[k]]));
const aggregate=a=>a==null?null:pick(a,['gym','nerve','energy','outsideExplicit','matchedOutside','unknown','matchedGym','matchedNerve','coverage']);
const out=pick(r,['schema','scoringVersion','version','source','id','name','faction','generated','cutoff','start','status','oc','donator','score','ocObservedAt','eligibleDays','pending','dailyNerveTarget']);
out.playtime=r.playtime?{...r.playtime}:null;if(out.playtime)delete out.playtime.trail;out.verifiedEvents=r.verifiedEvents??null;out.ocBackfill=r.ocBackfill??null;out.attackEvidence=r.attackEvidence??null;out.today=aggregate(r.today);out.week=aggregate(r.week);
out.previousWeek={...pick(r.previousWeek,['start','cutoff']),aggregates:aggregate(r.previousWeek?.aggregates)};
out.coverage=pick(r.coverage,['pages','maxPages','complete','asOf','pagination']);
out.ocObservations=(r.ocObservations||[]).map(o=>pick(o,['id','at','oc']));
out.ocEvidence=ocEvidence(out.ocObservations,Date.parse(out.previousWeek.start),Date.parse(out.previousWeek.cutoff));
out.eventIdentifiers=(r.eventIdentifiers||[]).filter(v=>typeof v==='string'&&/^\d{1,12}$/.test(v));
out.eventContext=r.eventContext?pick(r.eventContext,['kind','id','targetHits','reportedHits','source','scoreEffect','stackingReference']):null;
out.summary=summary(out);return out;
}
function currentObservation(report,oc,at){return {...report,oc,ocObservedAt:new Date(at).toISOString()};}
function retainEventScores(fresh,saved,id,start){
const out={...fresh},old=saved?.id===id?saved.verifiedEvents:null;if(!old)return out;
const oldStart=Date.parse(saved.start);
for(const [k,from] of [['current',start],['previous',start-7*DAY]]){
const priorKey=from===oldStart?'current':from===oldStart-7*DAY?'previous':null;
if(!priorKey||number(out[k]?.points)!==null||out[k+'NoEvent']===true)continue;
if(number(old[priorKey]?.points)!==null){out[k]={...old[priorKey],retained:true,asOf:old[priorKey].asOf??saved.coverage?.asOf};}
}
return out;
}
function needsReconciliation(saved,id,start,now,manual){return manual||saved?.id!==id||saved?.start!==new Date(start).toISOString()||!Number.isFinite(saved?.reconciledAt)||saved.reconciledAt>now||now-saved.reconciledAt>=900000;}
function canFullPoll(last,now){return !Number.isFinite(last)||last>now||now-last>=SYNC_MS;}
function remember(history,r){const p=r.previousWeek;const key=r.id+'|'+p.cutoff;return [...history.filter(x=>x.key!==key),{key,id:r.id,cutoff:p.cutoff,gym:p.aggregates?.gym??null,nerve:p.aggregates?.nerve??null,aggregates:p.aggregates??null,playtime:r.playtime?.previous??null,ocBackfill:r.ocBackfill?.previous??null,attackEvidence:r.attackEvidence?.previous??null,coverage:r.coverage?.complete===true?'verified':'provisional'}].sort((a,b)=>b.cutoff.localeCompare(a.cutoff));}
function scoreVerified(v){
const valid=x=>number(x)!==null;
const ratio=(a,b,w)=>valid(a)&&valid(b)&&b>0?w*a/b:null;
const days=Number.isInteger(v.days)&&v.days>0&&v.days<=7?v.days:null;
const points={energy:days?ratio(v.energy,600*days,40):null,playtime:ratio(v.hoursPerDay,valid(v.medianHoursPerDay)?v.medianHoursPerDay:null,20),event:v.noEvent===true?15:ratio(v.creditsPerHour,v.medianCreditsPerHour,15),nerve:ratio(v.nerve,v.nerveTarget,10),oc:v.verifiedNonEnrollment===true?0:v.verifiedSustainedEnrollment===true?10:null,donator:v.donator===true?5:v.donator===false?0:null};
const known=Object.values(points).filter(x=>x!==null).reduce((a,b)=>a+b,0);
return {points,known,total:Object.values(points).includes(null)?null:known};
}
function rememberOC(history,entry){
if(!['enrolled','not enrolled'].includes(entry.oc)||!Number.isSafeInteger(entry.id)||entry.id<=0||!Number.isFinite(entry.at))return history;
const bucket=Math.floor(entry.at/900000);
const valid=history.filter(x=>x.id===entry.id&&x.at>=entry.at-14*DAY&&x.at<=entry.at&&['enrolled','not enrolled'].includes(x.oc));
if(valid.some(x=>Math.floor(x.at/900000)===bucket&&x.oc===entry.oc))return valid;
return [...valid,{id:entry.id,at:entry.at,oc:entry.oc}].slice(-2700);
}
function ocEvidence(observations,start,end){
const valid=observations.filter(x=>Number.isFinite(x.at)&&x.at>=start&&x.at<end&&['enrolled','not enrolled'].includes(x.oc));
const enrolled=valid.filter(x=>x.oc==='enrolled').length,notEnrolled=valid.length-enrolled;
return {enrolled,notEnrolled,first:valid.length?new Date(Math.min(...valid.map(x=>x.at))).toISOString():null,last:valid.length?new Date(Math.max(...valid.map(x=>x.at))).toISOString():null,compliance:'Pending independent verification'};
}
function ocPageLocation(path,search,hash){return /\/factions\.php$/i.test(path)&&/(?:[?#/&]|^)tab=crimes(?:[&#/]|$)/i.test(search+'#'+hash);}
function safeBadgeLocation(path,search){return !(/attack/i.test(path)||(/loader\.php$/i.test(path)&&/sid=attack/i.test(search)));}
function shouldBadge(s,now,hasKey){return Boolean(hasKey&&s&&s.faction===FACTION&&s.oc==='not enrolled'&&s.available===true&&Number.isFinite(s.at)&&s.at<=now&&now-s.at<=180000);}
function canPoll(last,now,manual){return manual||!Number.isFinite(last)||last>now||now-last>=60000;}
if(typeof module!=='undefined'&&module.exports){module.exports={currentPlaytime,actionableStack,reconcileLivePlay,readLiveScore,livePlayFields,shareableText,dailyPlaySamples,dailyPlayWindow,playUploadStamp,hasNewPlayUpload,retainPreview,mergePlayWindows,choosePlayPoints,retainPlayScores,leaderHistorical,leaderHistoricalOrder,scorePace,playSample,livePlaySample,playCounter,playDelta,mergeCohorts,memberPoints,observedOC,retainOCBackfill,reportPlayCohort,stackEnergyPoints,leaderTotal,stackCredit,recordStack,effectiveOC,energyTarget,reminder,setupStage,historyAverage,retainEventScores,mergeLeaderHistory,latestMemberReports,validDraft,leaderHistory,leaderOrder,leaderSnapshot,hqPayload,cachedReport,reportPreview,scorePreview,energyEvidence,windowFor,priorWindow,summarize,ocStatus,pace,summary,remember,scoreVerified,rememberOC,shouldBadge,canPoll,exportReport,weeklyPace,currentObservation,eventContext,eligibleDates,readURL,ocPageLocation,safeBadgeLocation,ocEvidence,factionPanelAnchor,leaderRoster,canFullPoll,cacheRows,cachePlan,mergeCache,needsReconciliation,keepPlaytime,provisionalOC,eventParticipation,collectEventHits};return;}
let native=null,nativeCache={},nativeQueue=Promise.resolve(),nativeFailed=false;
const failNative=()=>{hqArmory.reset();nativeFailed=true;nativeCache={};document.querySelector('.rrr-panel')?.remove();document.querySelector('.rrr-oc')?.remove();};
const enqueueNative=(fn)=>{nativeQueue=nativeQueue.then(()=>nativeFailed?undefined:fn()).catch(failNative);};
const get=(k,d)=>native?(!nativeFailed&&Object.prototype.hasOwnProperty.call(nativeCache,k)?nativeCache[k]:d):GM_getValue('rrr.'+k,d);
const set=(k,v)=>{if(native){if(nativeFailed)return;nativeCache[k]=v;enqueueNative(()=>native.set('rrr.'+k,v));}else GM_setValue('rrr.'+k,v);};
const del=k=>{if(native){delete nativeCache[k];enqueueNative(()=>native.delete('rrr.'+k));}else GM_deleteValue('rrr.'+k);};
const el=(tag,txt)=>{const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;return e;};
function nerveTarget(payload){const n=payload?.nerve?.maximum??payload?.bars?.nerve?.maximum;return Number.isSafeInteger(n)&&n>0&&n<=10000?3*n:null;}
function playSample(payload,requested){
const a=payload?.personalstats;
if(!Array.isArray(a))return null;
const x=a.find(v=>['timeplayed','time_played','useractivity'].includes(v?.name));
const integer=v=>typeof v==='string'&&/^\d{1,15}$/.test(v)?Number(v):v;
const value=integer(x?.value),at=integer(x?.timestamp);
if(!Number.isSafeInteger(value)||value<0||!Number.isSafeInteger(at)||Math.abs(at-requested)>86400)return null;
return {value,at,requested};
}
function playCounter(payload,observed){
 const a=payload?.personalstats;
 const x=Array.isArray(a)?a.find(v=>['timeplayed','time_played','useractivity'].includes(v?.name)):null;
 const candidates=[['array',x?.value],['activity.time',a?.other?.activity?.time],['activity.time.value',a?.other?.activity?.time?.value],['other.time_played',a?.other?.time_played],['other.timeplayed',a?.other?.timeplayed],['timeplayed',a?.timeplayed],['time_played',a?.time_played],['useractivity',a?.useractivity]];
 const pair=candidates.find(([,v])=>v!==undefined&&v!==null&&typeof v!=='object');
 const int=v=>typeof v==='string'&&/^\d{1,15}$/.test(v)?Number(v):v;
 const value=int(pair?.[1]),ts=x?.timestamp??a?.other?.activity?.time?.timestamp,at=int(ts??observed);
 const detail={field:pair?.[0]??'none',shape:Array.isArray(a)?'array':a===null?'null':typeof a,valueType:pair?typeof pair[1]:'missing',timestampType:ts==null?'missing':typeof ts};
 if(Number.isSafeInteger(value)&&value>=0)detail.value=value;
 if(ts!=null&&Number.isSafeInteger(at))detail.at=at;
 const reason=!pair?'Missing playtime counter':!Number.isSafeInteger(value)||value<0?'Invalid playtime counter':!Number.isSafeInteger(at)||at>observed?'Invalid playtime timestamp':at<observed-900?'Stale playtime timestamp':'Valid playtime counter';
 return {detail,reason,sample:reason==='Valid playtime counter'?{value,at,requested:observed}:null};
}
function livePlaySample(payload,observed){return playCounter(payload,observed).sample;}
function dailyPlaySamples(samples,min,max){
 const indexed=new Map();
 for(const x of samples||[])if(x&&Number.isSafeInteger(x.at)&&x.at%86400===0&&x.at>=min&&x.at<=max&&Number.isSafeInteger(x.requested)&&Math.abs(x.at-x.requested)<=86400&&Number.isSafeInteger(x.value)&&x.value>=0){
  const old=indexed.get(x.at);
  if(!old||((old.recovered===true)!==(x.recovered===true)?!x.recovered:x.at===x.requested||old.at!==old.requested))indexed.set(x.at,x);
 }
 return [...indexed.values()].sort((a,b)=>a.at-b.at);
}
function dailyPlayWindow(samples,start,end){
 const a=samples.find(x=>x.at===start);
 for(const b of [...samples].reverse())if(b.at>start&&b.at<=end){const v=playDelta(a,b);if(v)return {...v,exact:a.at===start&&b.at===end,...(b.at<end?{retained:true}:{})};}
 return null;
}
function playDelta(a,b){
if(!a||!b||b.at<=a.at||b.value<a.value||b.value-a.value>b.at-a.at)return null;
return {seconds:b.value-a.value,from:a.at,to:b.at,exact:a.at===a.requested&&b.at===b.requested};
}
function validPlayWindow(v,from){return v&&v.from===from&&Number.isSafeInteger(v.to)&&v.to>from&&v.to<=from+604800&&number(v.seconds)!==null&&v.seconds<=v.to-from;}
function currentPlaytime(p,week){
 const valid=v=>validPlayWindow(v,week)&&v.seconds>=0;
 const daily=valid(p?.current)?p.current:null,live=valid(p?.live)?p.live:null;
 return daily&&(!live||daily.to>=live.to)?daily:live;
}
// Local counter evidence only. Estimated intervals must never become weekly uploads.
function validCounter(x,lo,hi){
 return x&&Number.isSafeInteger(x.at)&&x.at>=lo&&x.at<=hi&&Number.isSafeInteger(x.value)&&x.value>=0;
}
function counterTrail(old,fresh,week,now){
 const samples=new Map(),conflicts=new Set();
 for(const p of [old,fresh])for(const x of [...(Array.isArray(p?.trail)?p.trail:[]),p?.firstLive,p?.liveRaw]){
  if(!validCounter(x,week-604800,Math.min(now,week+604799)))continue;
  if(samples.has(x.at)&&samples.get(x.at)!==x.value)conflicts.add(x.at);
  samples.set(x.at,x.value);
 }
 const sorted=[...samples].filter(([at])=>!conflicts.has(at)).sort((a,b)=>a[0]-b[0]);
 // One anchor immediately before rollover, the first this week and hourly checkpoints with finer recent detail.
 const kept=new Map(),hourly=new Map();
 for(const [at,value] of sorted){
  if(at<week){kept.set('previous',{at,value});continue}
  if(!kept.has('first'))kept.set('first',{at,value});
  hourly.set(at>=now-7200?at-at%300:at-at%3600,{at,value});
 }
 return [...kept.values(),...[...hourly.values()].slice(-48)].filter((x,i,all)=>!i||x.at!==all[i-1].at);
}
function counterSeries(p,week,now){
 const hi=Math.min(now,week+604799),map=new Map();
 for(const x of [...(p?.trail||[]),p?.firstLive,p?.liveRaw,...(p?.diagnostic||[])])
  if(validCounter(x,week-604800,hi))map.set(x.at,x.value);
 return [...map].sort((a,b)=>a[0]-b[0]).map(([at,value])=>({at,value}));
}
// Keep raw checkpoints for later reconciliation. Select a physically possible
// subsequence for display and comparisons without adding or clamping seconds.
function stableCounters(rows){
 if(rows.length<2||rows.every((x,i)=>!i||playDelta(rows[i-1],x)))return rows;
 const paths=[];
 let best=[];
 for(const x of rows){
  let prefix=[];
  for(const path of paths){
   if(path.length>prefix.length&&playDelta(path.at(-1),x))prefix=path;
  }
  const next=[...prefix,x];paths.push(next);
  if(next.length>best.length||next.length===best.length&&x.value>=best.at(-1).value)best=next;
 }
 return best;
}
function localEvidence(p,week,now){
 const rows=counterSeries(p,week,now).filter(x=>x.at>=week);
 const daily=stableCounters(dailyPlaySamples(p?.diagnostic,week,Math.min(week+604799,now)));
 // Official boundaries take precedence over nearby live counters.
 const eligible=rows.filter(x=>daily.every(d=>x.at===d.at?x.value===d.value:
  x.at<d.at?playDelta(x,d):playDelta(d,x)));
 const series=stableCounters(eligible);
 return {series,skipped:rows.length-series.length};
}
function recoverLive(result,week){
 const now=Math.floor(Date.now()/1000),day=Math.floor(now/86400)*86400;
 const baseline=result.diagnostic.find(x=>x.at===week);
 if(!baseline||(!result.live&&!result.liveRaw&&!result.trail?.some(x=>x.at>=week)))return result;
 const {series}=localEvidence(result,week,now);
 const latest=series.at(-1);
 const rebased=reconcileLivePlay(result.diagnostic,week,day,latest,week+604800);
 // Never reuse a weekly delta calculated from a superseded starting value.
 if(rebased)result.live=rebased;
 else if(result.trail?.some(x=>x.at>=week)||result.liveRaw)result.live=null;
 return result;
}
function rolloverRange(p,week,now){
 const before=counterSeries(p,week,now).filter(x=>x.at<week).at(-1);
 const {series}=localEvidence(p,week,now),first=series[0],last=series.at(-1);
 if(!before||!first||first.at-before.at>1800||!playDelta(before,first)||last.at<=week)return null;
 const lower=Math.max(before.value,first.value-(first.at-week));
 const upper=Math.min(first.value,before.value+week-before.at);
 if(first!==last&&!playDelta(first,last))return null;
 return {min:last.value-upper,max:last.value-lower,to:last.at};
}
// Keep the existing HQ weekly aggregates separate from cumulative Torn counters.
function comparisonCache(old,history,week,roster,now){
 const allowed=new Set(roster.map(m=>m.id)),values={};
 for(const x of history){
  if(!allowed.has(x.id)||x.weekStart!==week)continue;
  const points=new Map();
  for(const p of [...(old?.week===week?old.values?.[x.id]||[]:[]),
   {at:x.livePlayTo,value:x.livePlaySeconds},...(x.playFrom===week?[{at:x.playTo,value:x.playSeconds}]:[])]){
   if(validCounter(p,week+1,Math.min(week+604800,now))&&p.value<=p.at-week)points.set(p.at,p.value);
  }
  if(points.size){
   const ordered=[...points].sort((a,b)=>a[0]-b[0]),hours=new Map();
   for(const [at,value] of ordered)hours.set(at%86400===0?"day"+at:at>=now-7200?at-at%300:at-at%3600,{at,value});
   values[x.id]=[{at:week,value:0},...([...hours.values()].slice(-48))];
   if(values[x.id][1].at!==ordered[0][0])values[x.id].splice(1,0,{at:ordered[0][0],value:ordered[0][1]});
  }
 }
 return {week,values};
}
// Only interpolate inside measured spans. Never project a whole day's rate onto a short session.
function overlapReview(p,week,id,c,now){
 const fail=(why,count=0)=>({estimate:null,checked:true,skipped,message:count+(count===1?' comparable peer. ':' comparable peers. ')+why});
 if(!Number.isSafeInteger(week)||now<week||now>=week+604800)return {estimate:null,message:'Refresh the current weekly report.',checked:false};
 const series=q=>counterSeries(q,week,now).filter(x=>x.at>=week);
 const {series:own,skipped}=localEvidence(p,week,now);
 const span=s=>s.length>1?s.at(-1).at-s[0].at:0;
 const waiting=why=>({estimate:null,message:'Comparison pending. '+why,skipped,checked:false});
 if(!own.length)return waiting('Waiting for your first valid reading.');
 if(span(own)<1800)return waiting('Your consistent readings cover '+Math.floor(span(own)/60)+' of 30 minutes.');
 if(now-own.at(-1).at>86400)return waiting('Your latest consistent reading is over a day old.');
 if(!Array.isArray(c?.roster)||c.owner!==id)return waiting('Waiting for the leadership roster.');
 const peers=[],seen=new Set([id]);
 let any=0,longest=0;
 for(const m of c.roster){
  if(seen.has(m.id))continue;
  seen.add(m.id);
  const daily=series({diagnostic:c.playSamples?.values?.[m.id]?.diagnostic});
  const weekly=c.comparison?.week===week?series({trail:c.comparison.values?.[m.id]}).filter(x=>x.value<=x.at-week):[];
  if(daily.length||weekly.some(x=>x.at>week))any++;
  const options=[];
  for(const s of [stableCounters(daily),stableCounters(weekly)]){
   if(s.length<2)continue;
   const start=Math.max(s[0].at,own[0].at),end=Math.min(s.at(-1).at,own.at(-1).at);
   if(now-end>86400)continue;
   longest=Math.max(longest,end-start);
   if(end-start>=1800)options.push({s,start,end});
  }
  if(options.length)peers.push(options);
 }
 if(!any)return fail('No current playtime readings from other members yet.');
 if(!peers.length)return fail('Best recent overlap is '+Math.floor(longest/60)+' of 30 minutes across '+any+' other member reports.');
 function valueAt(s,t,duration){
  const i=s.findIndex(x=>x.at>=t);
  if(i<0)return null;
  const b=s[i];if(b.at===t)return b.value;
  const a=s[i-1];if(!a||b.at-a.at>duration*2)return null;
  return a.value+(b.value-a.value)*(t-a.at)/(b.at-a.at);
 }
 function elapsed(s,a,b){
  const x=valueAt(s,a,b-a),y=valueAt(s,b,b-a);
  return x==null||y==null?null:y-x;
 }
 // Evaluate actual intersections and common 30-minute windows. Count each member once.
 const windows=new Map();
 function add(a,b){if(b-a>=1800&&now-b<=86400)windows.set(a+'-'+b,[a,b]);}
 for(const {s,start,end} of peers.flat()){
  add(start,end);add(end-1800,end);
  const first=s.find(x=>x.at>=start);
  if(first)add(first.at,end);
  const local=own.find(x=>x.at>=start);if(local)add(local.at,end);
 }
 let best=null,zero=0;
 for(const [from,to] of windows.values()){
  const seconds=elapsed(own,from,to);if(seconds==null)continue;
  const values=[seconds];
  for(const options of peers)for(const {s,start,end} of options){
   if(start>from||end<to)continue;
   const delta=elapsed(s,from,to);
   if(delta!=null){values.push(delta);break;}
  }
  const count=values.length;if(count<2)continue;
  const sum=values.reduce((a,b)=>a+b,0);
  if(!sum){zero=Math.max(zero,count-1);continue;}
  if(!best||count>best.count||count===best.count&&(to>best.to||to===best.to&&from<best.from))
   best={from,to,seconds,count,points:20*seconds*count/sum};
 }
 if(best)return {estimate:best,skipped,checked:true};
 return zero?fail('No recorded playtime during the overlap.',zero):fail('Readings are too far apart to estimate a shared window.');
}
function comparablePlay(...args){return overlapReview(...args).estimate;}
function playReview(r,preview){
 if(r?.id!==HQ_OWNER||preview.points.playtime!=null||report?.id!==r.id||r.faction!==FACTION)return null;
 if(!isHQLeader(r.id))return {message:'Member comparison requires current leadership verification.'};
 return overlapReview(r.playtime,Date.parse(r.start)/1000,r.id,get('sharedHQ',null),Math.floor(Date.now()/1000));
}
function playEstimate(r,preview){return playReview(r,preview)?.estimate??null;}
function sundayStatus(p,week){
 if(p?.diagnostic?.some(x=>x.at===week))return '';
 const probe=p?.sundayProbe;
 if(probe?.week!==week)return 'Sunday baseline pending. Waiting for the next history check.';
 const label=/^Torn returned (an older reading|a reading dated)/.test(probe.reason)?'Sunday snapshot missing. ':'Sunday baseline pending. ';
 return label+probe.reason+' Checked '+leaderDate(probe.checked)+'.';
}
function playEstimateText(e,subtotal){
 return 'Estimated playtime points '+e.points.toFixed(1)+' / 20 · Estimated subtotal '+((subtotal??0)+e.points).toFixed(1)+' / 100 · '+e.count+' members including you, '+leaderDate(e.from)+' to '+leaderDate(e.to)+'. Partial comparison only. Excluded from shared scores.';
}

function mergePlayWindows(fresh,saved,id,start){
const old=saved?.id===id?saved.playtime:null,from=start/1000;
const diagnostic=dailyPlaySamples([...(old?.diagnostic||[]),...(fresh?.diagnostic||[])],from-604800,Math.min(from+604800,Math.floor(Date.now()/86400000)*86400));
 // Recover a lost midnight only from an exact, complete historical day window.
 if(!diagnostic.some(x=>x.at===from)){
  for(const v of [old?.current,old?.previous,fresh?.previous,fresh?.current]){
   if(v?.exact!==true||!Number.isSafeInteger(v.seconds)||v.seconds<0||v.seconds>v.to-v.from)continue;
   const forward=v.from===from-604800&&v.to===from;
   if(!forward&&!(v.from===from&&v.to>from&&v.to<=from+604800))continue;
   const endpoint=diagnostic.find(x=>x.at===(forward?v.from:v.to));
   if(!endpoint)continue;
   const value=endpoint.value+(forward?v.seconds:-v.seconds);
   if(!Number.isSafeInteger(value)||value<0||diagnostic.some(x=>x.at<from?!playDelta(x,{at:from,value}):!playDelta({at:from,value},x)))continue;
   diagnostic.push({at:from,value,requested:from,recovered:true});diagnostic.sort((a,b)=>a.at-b.at);break;
  }
 }
 const anchors=[old?.firstLive,old?.liveRaw,fresh?.firstLive,fresh?.liveRaw].filter(x=>x&&Number.isSafeInteger(x.value)&&x.value>=0&&Number.isSafeInteger(x.at)&&x.at>=from&&x.at<from+604800).sort((a,b)=>a.at-b.at);
 const sundayProbe=[fresh?.sundayProbe,old?.sundayProbe].filter(x=>x?.week===from).sort((a,b)=>b.checked-a.checked)[0]??null;
 const result={...fresh,sundayProbe,trail:counterTrail(old,fresh,from,Math.floor(Date.now()/1000)),firstLive:anchors[0]??null,diagnostic,dailyAttempts:Object.fromEntries(Object.entries({...old?.dailyAttempts,...fresh?.dailyAttempts}).filter(([t])=>+t>=from-604800&&+t<=from+604800)),liveRaw:[fresh?.liveRaw,old?.liveRaw].filter(x=>x&&x.at>=from&&x.at<from+604800).sort((a,b)=>b.at-a.at)[0]??null};
for(const [k,week] of [['current',from],['previous',from-604800],['live',from]]){
const recovered=k==='live'?null:dailyPlayWindow(diagnostic,week,Math.min(week+604800,Math.floor(Date.now()/86400000)*86400));
const candidates=[fresh?.[k],...(recovered&&(k==='current'||recovered.to===from)?[recovered]:[]),old?.[k],...(k==='previous'?[old?.current,old?.live]:[])].filter(v=>validPlayWindow(v,week));
const best=candidates.sort((a,b)=>b.to-a.to||Number(b.exact===true)-Number(a.exact===true))[0];
result[k]=best?(best===fresh?.[k]||best===recovered?best:{...best,retained:true}):null;
}
recoverLive(result,from);
if(result.current&&result.live&&result.current.to>=result.live.to)result.live={...result.current};
return result;
}
function reconcileLivePlay(daily,start,day,raw,end){
 const baseline=daily.find(x=>x.at===start);
 if(!baseline||!raw||raw.at>=end)return null;
 const verified=dailyPlayWindow(daily,start,day);
 // Rebase using Torn's exact cumulative counters. Reject impossible or stale live readings.
 if(verified){
  const latest=daily.find(x=>x.at===verified.to);
  if(raw.at<verified.to)return null;
  if(raw.at===verified.to)return {...verified,exact:true};
  if(!playDelta(latest,raw))return null;
 }
 const delta=playDelta(baseline,raw);
 return delta?{...delta,exact:false,verifiedThrough:verified?.to??start}:null;
}
function keepPlaytime(fresh,saved,id,start){
 return mergePlayWindows(fresh,saved,id,start);
}
function partialPlayLabel(p,week,id){
 if(currentPlaytime(p,week))return '';
 const now=Math.floor(Date.now()/1000);
 let range=null;
 if(Number.isSafeInteger(id)&&typeof module==='undefined'&&!p?.diagnostic?.some(x=>x.at===week)){
  const pair=get('playBoundary',null);
  if(pair?.id===id&&pair.week===week&&validCounter(pair.before,week-60,week-1)&&validCounter(pair.after,week,Math.min(now,week+300))&&playDelta(pair.before,pair.after)){
   const latest=localEvidence(p,week,now).series.at(-1);
   const tail=latest&&playDelta(pair.after,latest)?[latest]:[];
   range=rolloverRange({trail:[pair.before,pair.after,...tail]},week,now);
  }
 }
 const captured=Boolean(range);
 range??=rolloverRange(p,week,now);
 if(range){
  const fmt=m=>Math.floor(m/60)+'h '+m%60+'m';
  return (captured?'Local Sunday estimate · ':'Estimated since Sunday ')+fmt(Math.floor(range.min/60))+' to '+fmt(Math.ceil(range.max/60))+' through '+leaderDate(range.to)+' (weekly baseline pending)';
 }
 const {series}=localEvidence(p,week,Math.floor(Date.now()/1000));
 const a=series[0],b=series.at(-1);
 if(!a||!b||a.at<week||b.at>=week+604800||b.at<a.at)return '';
 const delta=playDelta(a,b),since=new Date(a.at*1000).toISOString().slice(0,16).replace('T',' ')+' TCT';
 // A first reading shortly after rollover bounds the unobserved opening minutes.
 const openingGap=a.at-week;
 if(delta&&openingGap>0&&openingGap<=1800&&!p?.diagnostic?.some(x=>x.at===week)){
  const minutes=n=>Math.floor(n/60)+'h '+n%60+'m';
  const low=Math.floor(delta.seconds/60),high=Math.ceil((delta.seconds+openingGap)/60);
  return 'Estimated since Sunday '+minutes(low)+' to '+minutes(high)+' through '+leaderDate(b.at)+' (first reading '+since+'; weekly baseline pending)';
 }
 return delta?'At least '+Math.floor(delta.seconds/3600)+'h '+Math.floor(delta.seconds%3600/60)+'m since '+since+' (partial; weekly baseline pending)':'Tracking since '+since+' (weekly baseline pending)';
}
function playLabel(v){return v?Math.floor(v.seconds/3600)+'h '+Math.floor(v.seconds%3600/60)+'m (through '+new Date(v.to*1000).toISOString().slice(0,16).replace('T',' ')+' TCT; '+(v.verifiedThrough!=null&&!v.exact?'live estimate':'snapshot estimate')+(v.retained?'; retained after unavailable refresh':'')+')':'Pending';}
async function readPlaytime(id,prev,w,key,cached=null,self=false){
 const start=w.start/1000, priorStart=prev.start/1000, day=w.day/1000;
 const samples=dailyPlaySamples(cached?.diagnostic,priorStart,day);
 const dailyAttempts=self?{...(cached?.dailyAttempts||{})}:{};const checkAt=Math.floor(Date.now()/1000);
 const attempted=new Set(),observations=[];
 let sundayProbe=cached?.sundayProbe?.week===start?cached.sundayProbe:null;
 function record(t,reason){
  if(!self||t<start||t>=start+86400)return;
  if(sundayProbe?.checked===checkAt&&/^Torn returned (an older reading|a reading dated)/.test(sundayProbe.reason)&&!reason.includes('a reading dated'))return;
  sundayProbe={week:start,checked:checkAt,reason};
 }
 async function fetchDay(t){
  if(attempted.has(t)||samples.some(x=>x.at===t&&!x.recovered)||(self&&Number.isFinite(dailyAttempts[t])&&checkAt-dailyAttempts[t]<900))return;
  attempted.add(t);if(self)dailyAttempts[t]=checkAt;
  try{
   const payload=await api('/v2/user/'+id+'/personalstats?stat=timeplayed&timestamp='+t,key);
   const x=playSample(payload,t);
   if(x){
    samples.push(x);observations.push({requested:t,at:x.at,value:x.value});
    if(x.at!==start)record(t,'Torn returned a reading dated '+leaderDate(x.at)+' instead of Sunday 00:00 TCT.');
   }else{
    const rows=payload?.personalstats;
    const raw=Array.isArray(rows)?rows.find(row=>row?.name==='timeplayed')?.timestamp:null;
    const at=typeof raw==='string'&&/^[0-9]{1,12}$/.test(raw)?Number(raw):raw;
    if(Number.isSafeInteger(at)&&at>0&&at<=checkAt&&Math.abs(at-t)>86400)record(t,'Torn returned an older reading dated '+leaderDate(at)+'.');
    else record(t,Array.isArray(rows)&&!rows.length?'Torn returned no historical entry.':'Torn returned no usable timeplayed value or timestamp.');
    observations.push({requested:t,status:'No valid historical sample'});
   }
  }catch(e){
   record(t,/^Torn API error [0-9]+$/.test(e?.message||'')?e.message+'.':'History request failed.');
   observations.push({requested:t,status:'Historical request unavailable'});
  }
 }
 for(const t of [priorStart,start,day])await fetchDay(t);
 // Exact-midnight historical queries can keep returning the prior published snapshot.
 // Torn rounds to the nearest date. Keep the alternate probe before noon and trust only the response date.
 if(!samples.some(x=>x.at===start&&!x.recovered)&&checkAt>=start+3600)await fetchDay(start+Math.min(39600,Math.floor((checkAt-start)/3600)*3600));
 // After Sunday closes, try its last second even if Monday's sample is already cached.
 if(!samples.some(x=>x.at===start&&!x.recovered)&&day>=start+86400)await fetchDay(start+86399);
 let daily=dailyPlaySamples(samples,priorStart,day);
 if(!dailyPlayWindow(daily,start,day)&&day>start+86400){await fetchDay(day-86400);daily=dailyPlaySamples(samples,priorStart,day);}

 let live=null,liveRaw=null;
 // Only a key owner may request live personal stats. Leadership reads other members' daily snapshots only.
 if(self){
  for(const [source,path] of [['category','/v2/user/personalstats?cat=other'],['stat','/v2/user/'+id+'/personalstats?stat=timeplayed']]){
   try{const payload=await (source==='category'?categoryReading(id,key):api(path,key));const observed=Math.floor(Date.now()/1000);const result=playCounter(payload,observed),sample=result.sample;
    if(sample){const candidate=reconcileLivePlay(daily,start,day,sample,w.end/1000);observations.push({requested:observed,source,...result.detail,at:sample.at,value:sample.value,status:candidate?'Live sample accepted':'Live sample cannot reconcile with baseline'});if(!liveRaw||sample.at>=liveRaw.at)liveRaw=sample;if(candidate){live=candidate;liveRaw=sample;break;}
}else {const boundary=source==='stat'?playSample(payload,start):null;if(boundary?.at===start){samples.push(boundary);daily=dailyPlaySamples(samples,priorStart,day);live=reconcileLivePlay(daily,start,day,liveRaw,w.end/1000);}observations.push({requested:observed,source,...result.detail,status:result.reason});}
   }catch{observations.push({requested:Math.floor(Date.now()/1000),source,status:'Live request unavailable'});}
  }
 }
 const current=dailyPlayWindow(daily,start,day),previous=dailyPlayWindow(daily,priorStart,start);
 return {sundayProbe,previous:previous?.to===start?previous:null,current,live,liveRaw,diagnostic:daily,observations,dailyAttempts:Object.fromEntries(Object.entries(dailyAttempts).filter(([t])=>+t>=priorStart&&+t<=checkAt))};
}
// Use a separate, account-scoped local pair while the weekly report is rotating.
// Never turn device observation times into historical Torn snapshots.
let boundaryFlight=null,boundaryRetry=null;
function categoryReading(id,key){
 const week=windowFor(Date.now()).start;
 if(boundaryFlight?.id===id&&boundaryFlight.key===key&&boundaryFlight.week===week)return boundaryFlight.promise;
 const task={id,key,week};
 task.promise=api('/v2/user/personalstats?cat=other',key).finally(()=>{if(boundaryFlight===task)boundaryFlight=null;});
 boundaryFlight=task;
 return task.promise;
}
async function captureSunday(){
 const now=Date.now(),w=windowFor(now),edge=(w.end-now<=60000?w.end:w.start)/1000;
 const sec=Math.floor(now/1000),before=sec<edge;
 if(sec-edge>300||document.hidden)return;
 const r=report,key=get('key',''),epoch=generation;
 if(!r||!key||key!==reportKey||r.faction!==FACTION||!Number.isSafeInteger(r.id)||r.id<=0)return;
 const start=Date.parse(r.start)/1000;
 if(start!==edge-604800&&start!==edge)return;
 const id=r.id,side=before?'before':'after',saved=get('playBoundary',null);
 const pair=saved?.id===id&&saved.week===edge?saved:{id,week:edge};
 if(validCounter(pair[side],before?edge-60:edge,before?edge-1:sec))return;
 if(boundaryRetry?.id===id&&boundaryRetry.edge===edge&&boundaryRetry.side===side&&sec-boundaryRetry.at<90)return;
 boundaryRetry={id,edge,side,at:sec};
 const payload=await categoryReading(id,key),at=Math.floor(Date.now()/1000);
 if(document.hidden||epoch!==generation||key!==get('key','')||reportKey!==key||report?.id!==id||report.faction!==FACTION||at<sec||at-sec>30||(at<edge)!==before)return;
 const x=playCounter(payload,at).sample;
 if(!validCounter(x,before?edge-60:edge,Math.min(edge+300,at)))return;
 if(!before&&validCounter(pair.before,edge-60,edge-1)&&!playDelta(pair.before,x))return;
 set('playBoundary',{...pair,[side]:{at:x.at,value:x.value}});
}
let playBusy=false,playAttempt=0;
function savedPlay(id,start,existing=null){
const c=get('playCache',null),iso=new Date(start).toISOString();
if(c?.id!==id)return existing;
const cached=mergePlayWindows(c.start===iso?c.playtime:{diagnostic:c.playtime?.diagnostic},{id,start:c.start,playtime:c.playtime},id,start);
return mergePlayWindows(cached,{id,start:iso,playtime:existing},id,start);
}
async function refreshPlaytime(force=false){
const r=report,key=get('key',''),epoch=generation,now=Date.now(),w=windowFor(now);
if(!r||!key||reportKey!==key||Date.parse(r.start)!==w.start||playBusy||document.hidden)return;
const old=get('playCache',null),same=old?.id===r.id&&old.start===r.start;
if(!force&&(now-playAttempt<300000||(same&&now-old.at<300000)))return;
playBusy=true;playAttempt=now;
try{
const fresh=await readPlaytime(r.id,priorWindow(now),w,key,savedPlay(r.id,w.start,r.playtime),true);
if(epoch!==generation||key!==get('key','')||report?.id!==r.id||report.start!==r.start)return;
const merged=keepPlaytime(fresh,{id:r.id,start:r.start,playtime:savedPlay(r.id,w.start,report.playtime)},r.id,w.start);
set('playCache',{id:r.id,start:r.start,at:Date.now(),playtime:merged});
report={...report,playtime:merged};set('savedReport',report);
const shared=get('sharedHQ',null);if(shared?.owner===r.id&&r.id===HQ_OWNER&&isHQLeader(r.id))saveSharedPlayCache({...shared});
archiveScores(report);
if(!panel?.contains(document.activeElement)||!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName))render();
if(!busy)void syncHQ(report);
}finally{playBusy=false;}
}
function ocIntervals(crimes,id,start,end,now){
const intervals=[];let matched=0,missing=0;
for(const c of crimes){
for(const slot of Array.isArray(c?.slots)?c.slots:[]){
const u=slot?.user;if(Number(u?.id)!==id)continue;matched++;
const a=u.joined_at,b=c.executed_at;
const active=/^(recruiting|planning)$/i.test(c.status||'');
const stop=Number.isSafeInteger(b)&&b>0?b:active?now:null;
if(!Number.isSafeInteger(a)||a<=0||!Number.isSafeInteger(stop)||stop<a){missing++;continue;}
const lo=Math.max(a,start),hi=Math.min(stop,end);
if(hi>lo)intervals.push([lo,hi]);
}
}
intervals.sort((a,b)=>a[0]-b[0]);const merged=[];
for(const i of intervals){const last=merged[merged.length-1];if(last&&last[1]>=i[0])last[1]=Math.max(last[1],i[1]);else merged.push(i);}
return {matched,missing,seconds:merged.reduce((n,i)=>n+i[1]-i[0],0),intervals:merged};
}
async function readOCHistory(id,prev,w,key){
const all=new Map();let pages=0,more=false,error=null;const now=Math.floor(Date.now()/1000);
try{
for(let offset=0;offset<2000;offset+=100){
if(offset)await new Promise(r=>setTimeout(r,1500));
showProgress('Checking organized crime history page '+(offset/100+1)+' of up to 20...');
const j=await api('/v2/faction/crimes?cat=all&limit=100&offset='+offset+'&sort=DESC',key);
if(!Array.isArray(j.crimes))throw Error('Unknown log response');
pages++;let added=0;for(const c of j.crimes){if(Number.isSafeInteger(c?.id)&&!all.has(c.id)){all.set(c.id,c);added++;}}
more=j.crimes.length===100;
if(!added&&j.crimes.length){more=true;break;}if(!more)break;
}
}catch(e){error=safeError(e);}
const crimes=[...all.values()];
const previous=ocIntervals(crimes,id,prev.start/1000,prev.end/1000,now);
const current=ocIntervals(crimes,id,w.start/1000,now,now);
return {previous,current,asOf:now,pages,more,error,records:crimes.length,coverage:'slot evidence only; departures and gaps unverified'};
}
function ocHours(v){return v&&v.matched>0?Math.floor(v.seconds/3600)+'h '+Math.floor(v.seconds%3600/60)+'m (recorded slots; provisional)':'Pending';}
function attackCode(v){
if(typeof v!=='string')return null;
if(/^[a-f0-9]{32}$/i.test(v))return v.toLowerCase();
const m=v.match(/(?:[?&]ID=|[?&]code=)([a-f0-9]{32})(?:&|$)/i);return m?m[1].toLowerCase():null;
}
function positiveId(v){
const n=typeof v==='number'?v:typeof v==='string'&&/^\d{1,15}$/.test(v)?Number(v):null;
return Number.isSafeInteger(n)&&n>0?n:null;
}
function reconcileAttacks(logs,attacks,id,start,end,chains=[]){
const byId=new Map(attacks.filter(a=>Number(a.attacker?.id)===id&&positiveId(a.id)).map(a=>[positiveId(a.id),a]));
const byCode=new Map([...byId.values()].filter(a=>attackCode(a.code)).map(a=>[attackCode(a.code),a]));
const rows=(logs||[]).filter(l=>l.details?.title==='Other energy: attack'&&number(l.data?.energy_used)!==null);
const candidates=new Map(),reverse=new Map();
for(const l of rows){
const target=positiveId(l.data?.defender_id);
const direct=byId.get(positiveId(l.data?.attack_id)),code=attackCode(l.data?.attack_code),fromCode=code?byCode.get(code):null;
const valid=a=>Number.isFinite(a.started)&&Number.isFinite(a.ended)&&l.timestamp>=a.started-60&&l.timestamp<=a.ended+60;
let list=[];
if(direct||fromCode){if(!(direct&&fromCode&&direct.id!==fromCode.id)){const a=direct||fromCode;if(valid(a))list=[{a,method:direct?'id':'code'}];}}
else if(target){list=[...byId.values()].filter(a=>positiveId(a.defender?.id)===target&&Number.isFinite(a.started)&&Number.isFinite(a.ended)&&l.timestamp>=a.started-2&&l.timestamp<=a.ended+2).map(a=>({a,method:'defenderTime'}));}
candidates.set(l,list);for(const {a} of list)reverse.set(a.id,(reverse.get(a.id)||0)+1);
}
const chainEvidence={};let recorded=0,matched=0,war=0,chainCandidate=0,overlap=0,unmatched=0,codeMatches=0,idMatches=0,logCodes=0,defenderTimeMatches=0,logDefenders=0,ambiguous=0,noCandidate=0;
for(const l of rows){
if(l.timestamp<start||l.timestamp>=end)continue;
const e=l.data.energy_used;recorded+=e;if(attackCode(l.data.attack_code))logCodes++;if(positiveId(l.data.defender_id))logDefenders++;
const list=candidates.get(l);if(list.length!==1||reverse.get(list[0].a.id)!==1){unmatched+=e;if(list.length)ambiguous++;else noCandidate++;continue;}
const {a,method}=list[0];matched+=e;if(method==='id')idMatches++;else if(method==='code')codeMatches++;else defenderTimeMatches++;
if(a.is_ranked_war===true)war+=e;
if(Number(a.chain)>0){chainCandidate+=e;if(a.is_ranked_war===true)overlap+=e;
const possible=chains.filter(c=>a.ended>=c.start&&a.ended<=c.end+1&&Number(a.chain)<=c.length);
if(possible.length===1){const c=possible[0];const v=chainEvidence[c.id]??={id:c.id,length:c.length,hits:0,energy:0,warOverlap:0};v.hits++;v.energy+=e;if(a.is_ranked_war===true)v.warOverlap+=e;}
}
}
return {recorded,matched,war,chainCandidate,overlap,unmatched,codeMatches,idMatches,logCodes,defenderTimeMatches,logDefenders,ambiguous,noCandidate,chainEvidence:Object.values(chainEvidence)};
}
async function readChainEvidence(key,prev){
try{
const j=await api('/v2/faction/'+FACTION+'/chains?limit=100&sort=DESC',key);
if(!Array.isArray(j.chains))throw Error('Unknown log response');
const parsed=j.chains.map(c=>({id:positiveId(c.id),start:c.start,end:c.end,length:c.chain??c.length}));
const valid=parsed.filter(c=>c.id&&Number.isSafeInteger(c.start)&&Number.isSafeInteger(c.end)&&c.end>=c.start&&Number.isSafeInteger(c.length)&&c.length>0);
const chains=valid.filter(c=>c.end>=prev.start/1000);
const oldest=valid.length?Math.min(...valid.map(c=>c.end)):null;
return {chains,records:j.chains.length,valid:chains.length,fields:Object.keys(j.chains[0]||{}).sort(),oldest,more:valid.length!==parsed.length||(j.chains.length===100&&(oldest===null||oldest>=prev.start/1000||valid.some((x,i)=>i>0&&x.end>valid[i-1].end))),error:null};
}catch(e){return {chains:[],records:0,valid:0,error:safeError(e)};}
}
async function readAttackEvidence(logs,id,prev,w,key){
const all=new Map();let pages=0,error=null,more=true;let to=Math.floor(Date.now()/1000);
try{
for(let i=0;i<5;i++){
if(i)await new Promise(r=>setTimeout(r,1500));
const j=await api('/v2/user/attacks?limit=100&sort=DESC&from='+Math.floor(prev.start/1000)+'&to='+to,key);
if(!Array.isArray(j.attacks))throw Error('Unknown log response');
pages++;for(const a of j.attacks)if(Number.isSafeInteger(a.id))all.set(a.id,a);
more=j.attacks.length===100||Boolean(j._metadata?.links?.prev||j._metadata?.links?.next);
if(!j.attacks.length||!more)break;
const next=Math.min(...j.attacks.map(a=>a.ended).filter(Number.isFinite));
if(!Number.isFinite(next)||next>=to)break;to=next;
}
}catch(e){error=safeError(e);}
const attacks=[...all.values()];const chainList=await readChainEvidence(key,prev);return {pages,more,error,chainList,records:attacks.length,ownRecords:attacks.filter(a=>Number(a.attacker?.id)===id).length,recordsWithCode:attacks.filter(a=>attackCode(a.code)).length,previous:reconcileAttacks(logs,attacks,id,prev.start/1000,prev.end/1000,chainList.chains),current:reconcileAttacks(logs,attacks,id,w.start/1000,Math.floor(Date.now()/1000),chainList.chains),coverage:'unique ID/code or defender + overlapping attack time; chain candidates not approved events'};
}

function collectEventHits(attacks,chains,id,start,end,wars=[]){
const eligible=chains.filter(c=>c.length>=1000&&c.end>=start&&c.start<end);
const war={kind:'war',complete:true,factionHits:[],memberHits:[]};
const events=[war,...eligible.map(c=>({kind:'chain',length:c.length,complete:true,factionHits:[],memberHits:[],chain:c}))];
for(const a of attacks){
if(!Number.isSafeInteger(a.ended)||a.ended<start||a.ended>=end)continue;
if(!a.attacker){if(a.is_ranked_war===true||Number(a.chain)>0)return null;continue;}
if(!a.attacker.faction?.id&&(a.is_ranked_war===true||Number(a.chain)>0))return null;
if(Number(a.attacker.faction?.id)!==FACTION)continue;
if(!positiveId(a.id)||!positiveId(a.attacker.id))return null;
const targets=[];
if(a.is_ranked_war===true&&number(a.respect_gain)>0&&wars.some(v=>a.ended>=v.start&&a.ended<=v.end&&Number(a.defender?.faction?.id)===v.opponent))targets.push(war);
if(Number(a.chain)>0)for(const e of events.slice(1))if(a.ended>=e.chain.start&&a.ended<=e.chain.end&&Number(a.chain)<=e.length)targets.push(e);
for(const e of targets){e.factionHits.push(a.id);if(Number(a.attacker.id)===id)e.memberHits.push(a.id);}
}
return events.filter(e=>e.factionHits.length||e.kind==='chain').map(({chain,...e})=>e);
}
// Keep only per-member aggregates on the owner's device. Never manufacture a member upload.
function factionWeek(events,attacks,chains,lo,hi){
 if(!events?.some(e=>e.kind==='chain')||hi<=lo)return null;
 const eligible=chains.filter(c=>c.length>=1000&&c.end>=lo&&c.start<hi);
 for(const c of eligible){
  const sequence=new Set(),ids=new Set();
  for(const a of attacks){
   if(+a.attacker?.faction?.id!==FACTION||a.ended<c.start||a.ended>c.end||!(+a.chain>0))continue;
   if(!positiveId(a.id)||!positiveId(a.attacker.id)||!positiveId(a.chain)||+a.chain>c.length)return null;
   sequence.add(+a.chain);ids.add(+a.id);
  }
  if(sequence.size!==c.length||ids.size!==c.length)return null;
 }
 const hitIds=new Set(events.flatMap(e=>e.factionHits)),counts={};
 if(!hitIds.size)return null;
 for(const a of attacks)if(hitIds.delete(a.id)){
  const player=positiveId(a.attacker?.id);if(!player)return null;
  counts[player]=(counts[player]||0)+1;
 }
 if(hitIds.size)return null;
 return {through:hi,total:Object.values(counts).reduce((a,b)=>a+b,0),counts,chains:eligible.length};
}
function cacheFactionWeeks(id,epoch,key,token,rows){
 if(id!==HQ_OWNER||epoch!==generation||key!==get('key','')||!token||token!==get('hqToken','')||report?.id!==id||!isHQLeader(id))return;
 const old=get('leadEventEvidence',null),weeks=old?.owner===id?old.weeks:{};
 for(const [week,value] of rows)if(value&&(!weeks[week]||weeks[week].through<=value.through))weeks[week]=value;
 for(const week of Object.keys(weeks))if(+week<windowFor(Date.now()).start/1000-53*604800)delete weeks[week];
 set('leadEventEvidence',{owner:id,weeks});
}
function fillParticipation(x,weeks){
 const evidence=weeks?.[x.weekStart],hits=evidence?.counts?.[x.id];
 if(x.eventPoints!=null||!positiveId(hits)||!(evidence.total>=hits)||evidence.through<x.asOf)return x;
 return {...x,eventPoints:15*hits/(evidence.total*.01),fromFaction:true};
}
function reportAge(c,id,x,now){
 const age=now-x.asOf,expiry=c.expiries?.[id];
 if(expiry>86400&&expiry<=now)return ' · verification expired';
 if(!Number.isFinite(age)||age< -300)return ' · check report time';
 if(age<=7200)return '';
 return ' · report '+Math.floor(age/3600)+'h old';
}
function syncDetail(c,id,x,now){
 const expiry=c.expiries?.[id],upload=c.uploads?.[id];
 const status=expiry>now?'Membership verified until '+leaderDate(expiry):
  expiry>86400?'Verification expired '+leaderDate(expiry)+' · reopen HQ with automatic verification enabled':
  c.connected?.includes(id)?'Verified at last sync':c.connected?'No active verification · check HQ connection':'Verification unknown';
 const reason=x&&now-x.asOf>7200&&expiry>now?
  (upload&&now-upload<=7200?'Recent upload contains older data':'No recent upload recorded. Open HQ on the member device to refresh'):'';
 return [status,upload?'Last upload '+leaderDate(upload):'Upload time unavailable',x?'Report through '+leaderDate(x.asOf):'No report on file',reason].filter(Boolean).join(' · ');
}
function showHits(row,evidence,id,label){
 const hits=evidence?.counts?.[id];
 if(hits)row.append(el('p',label+' · '+hits+' / '+evidence.total+' qualifying war/chain hits · faction records through '+leaderDate(evidence.through)));
}
// Share the ranked-war request with scoring, retaining only open war start times on disk.
let warRequest=null,ocWarRetryAt=0;
function rankedWarsForHQ(key){
 const epoch=generation;
 if(warRequest?.epoch===epoch&&warRequest.key===key)return warRequest.promise;
 const promise=api('/v2/faction/'+FACTION+'/rankedwars?limit=100',key).then(j=>{
  if(epoch===generation&&key===get('key','')&&Array.isArray(j.rankedwars)&&
     j.rankedwars.every(w=>Number.isSafeInteger(w?.start)&&w.start>0&&(w.end===null||Number.isSafeInteger(w.end)&&w.end>=0))){
   const starts=j.rankedwars.filter(w=>!w.end).map(w=>w.start);
   set('ocWar',{faction:FACTION,at:Date.now(),starts});
  }
  return j;
 }).finally(()=>{if(warRequest?.promise===promise)warRequest=null;});
 warRequest={epoch,key,promise};return promise;
}
async function readVerifiedEvents(id,prev,w,key,chainList,cached){
const epoch=generation,token=get('hqToken','');
if(!positiveId(id))return {error:'Beta access unavailable'};
if(!chainList||chainList.error||chainList.more)return {error:'Chain history incomplete'};
const all=new Map(),end=Math.floor(Date.now()/1000),start=prev.start/1000,week=w.start/1000;
let wars=[];try{const j=await rankedWarsForHQ(key);if(!Array.isArray(j.rankedwars))throw Error('Unknown log response');for(const v of j.rankedwars){if(!Number.isSafeInteger(v.start)||!Number.isSafeInteger(v.end)||!Array.isArray(v.factions))throw Error('Unknown log response');if(v.start>=end||v.end>0&&v.end<start)continue;const opponent=v.factions.find(f=>Number(f.id)!==FACTION);if(!positiveId(opponent?.id))throw Error('Unknown log response');wars.push({id:v.id,start:v.start,end:v.end||end,finished:v.end>0,opponent:opponent.id});}if(j.rankedwars.length>=100&&Math.min(...j.rankedwars.map(v=>v.start))>start)throw Error('War history incomplete');}catch(e){return {error:'Ranked war history: '+safeError(e)};}
const official=[];for(const v of wars.filter(x=>x.finished)){const old=cached?.official?.find(x=>x.id===v.id&&x.start===v.start&&x.end===v.end&&!x.error&&Number.isSafeInteger(x.total)&&Number.isSafeInteger(x.hits));if(old){official.push(old);continue;}try{const j=await api('/torn/'+v.id+'?selections=rankedwarreport',key);const p=j.rankedwarreport;const f=p?.factions?.[FACTION];const mine=f?.members?.[id];if(!Number.isSafeInteger(f?.attacks)||f.attacks<0||!Number.isSafeInteger(mine?.attacks)||mine.attacks<0||mine.attacks>f.attacks||p.war?.start!==v.start||p.war?.end!==v.end)throw Error('Unknown log response');official.push({...v,total:f.attacks,hits:mine.attacks});}catch(e){official.push({...v,error:safeError(e)});}}
const officialScore=(lo,hi)=>{if(chainList.chains.some(c=>c.length>=1000&&c.end>=lo&&c.start<hi))return null;const relevant=wars.filter(v=>v.start<hi&&v.end>=lo);if(!relevant.length||relevant.some(v=>!v.finished||v.start<lo||v.end>=hi))return null;const rows=official.filter(v=>relevant.some(x=>x.id===v.id));if(rows.length!==relevant.length||rows.some(v=>v.error))return null;const total=rows.reduce((n,v)=>n+v.total,0),hits=rows.reduce((n,v)=>n+v.hits,0);return total?{total,hits,target:total*.01,points:15*hits/(total*.01),source:'official ranked war report'}:null;};
const currentOfficial=officialScore(week,end),previousOfficial=officialScore(start,prev.end/1000);
const noEligible=(lo,hi)=>!wars.some(v=>v.start<hi&&v.end>=lo)&&!chainList.chains.some(c=>c.length>=1000&&c.end>=lo&&c.start<hi);
if((currentOfficial||noEligible(week,end))&&(previousOfficial||noEligible(start,prev.end/1000)))return {current:currentOfficial,previous:previousOfficial,pages:0,wars,official,currentNoEvent:false,previousNoEvent:false,error:null};
const intervals=[...wars,...chainList.chains.filter(c=>c.length>=1000)].filter(c=>c.end>=start&&c.start<end);
// Closed, fully verified weeks need no further attack scans while the event list is unchanged.
const fingerprint=JSON.stringify(intervals.map(c=>[c.id,c.start,c.end,c.length??c.opponent]));
if(id===HQ_OWNER&&isHQLeader(id)&&intervals.every(c=>c.end<week)){
 const cache=get('leadEventEvidence',null),prior=cache?.owner===id?cache.weeks?.[start]:null;
 if(prior?.through===week&&prior.fingerprint===fingerprint&&prior.total>0&&prior.counts?.[id]>0){
  const hits=prior.counts[id],total=prior.total,target=total*.01;
  return {current:null,previous:{hits,total,target,points:15*hits/target},pages:0,wars,official,currentNoEvent:false,previousNoEvent:false,error:null};
 }
}
const first=Math.max(start,Math.min(...intervals.map(c=>c.start)));
let to=Math.min(end,Math.max(...intervals.map(c=>c.end))+1),complete=false,currentComplete=false,pages=0,error=null,oldest=null;
try{
const limit=id===HQ_OWNER&&intervals.some(c=>c.length>=4500)?60:50;
for(let i=0;i<limit;i++){
if(i)await new Promise(r=>setTimeout(r,1600));
if(epoch!==generation||key!==get('key',''))return {error:'Account changed'};
showProgress('Checking faction event hits page '+(i+1)+' of up to '+limit+'...');
const j=await api('/v2/faction/attacks?filters=outgoing&limit=100&sort=DESC&from='+(first-1)+'&to='+to,key);
if(!Array.isArray(j.attacks))throw Error('Unknown log response');
pages++;
for(const a of j.attacks){if(!positiveId(a.id)||!Number.isSafeInteger(a.ended)||!Object.prototype.hasOwnProperty.call(a,'attacker')||typeof a.is_ranked_war!=='boolean')throw Error('Unknown log response');}
const next=Math.min(...j.attacks.map(a=>a.ended));
if(j.attacks.some((a,k)=>k>0&&a.ended>j.attacks[k-1].ended)||j.attacks.some(a=>a.ended>to))throw Error('Unknown log response');
for(const a of j.attacks)all.set(a.id,a);
if(Number.isFinite(next)){oldest=next;if(next<week)currentComplete=true;}
if(j.attacks.length<100&&!j._metadata?.links?.prev){complete=true;currentComplete=true;break;}
if(!Number.isFinite(next)||next>=to)break;to=next;
}
}catch(e){error=safeError(e);}
const attacks=[...all.values()];
const current=currentComplete?collectEventHits(attacks,chainList.chains,id,week,end,wars):null;
const previous=complete?collectEventHits(attacks,chainList.chains,id,start,prev.end/1000,wars):null;
if(id===HQ_OWNER&&complete&&!error){
 const prior=factionWeek(previous,attacks,chainList.chains,start,week);
 if(prior)prior.fingerprint=fingerprint;
 cacheFactionWeeks(id,epoch,key,token,[[week,factionWeek(current,attacks,chainList.chains,week,end)],[start,prior]]);
}
const coverage='Current week '+(currentComplete?'covered':'incomplete')+'; previous week '+(complete?'covered':'incomplete')+'; oldest '+(oldest===null?'unknown':new Date(oldest*1000).toISOString());
return {current:officialScore(week,end)??eventParticipation(current),previous:officialScore(start,prev.end/1000)??eventParticipation(previous),pages,wars,official,currentNoEvent:false,previousNoEvent:false,error:error||(!current||!previous?coverage:null)};
}

function leaderRoster(profile,basic,members){
if(profile?.faction?.faction_id!=FACTION||!Number.isSafeInteger(profile?.player_id)||basic?.basic?.id!==FACTION||!isHQLeader(profile.player_id))return null;
if(!Array.isArray(members?.members))throw Error('Unknown log response');
const rows=new Map();for(const m of members.members){if(Number.isSafeInteger(m?.id)&&m.id>0&&typeof m.name==='string'&&m.name.trim())rows.set(m.id,{id:m.id,name:m.name});}
if(!rows.has(profile.player_id)||rows.size!==members.members.length)throw Error('Unknown log response');
return [...rows.values()].sort((a,b)=>a.name.localeCompare(b.name));
}
function leaderHistory(data,now){
const week=windowFor(now).start/1000, rows=Array.isArray(data?.reports)?data.reports:[];
const unique=new Map();
for(const row of rows){const x=row?.report;
if(!positiveId(x?.id)||x.faction!==FACTION||!Number.isSafeInteger(x.weekStart)||x.weekStart>week||x.weekStart<week-11*604800||(week-x.weekStart)%604800!==0||!Number.isSafeInteger(x.asOf)||x.asOf<x.weekStart||x.asOf>Math.min(now/1000+60,x.weekStart+604800)||(x.subtotal!==null&&number(x.subtotal)===null))continue;
const k=x.id+':'+x.weekStart;if(!unique.has(k)||unique.get(k).asOf<x.asOf)unique.set(k,x);
}
return [...unique.values()].sort((a,b)=>b.weekStart-a.weekStart);
}
function mergeLeaderHistory(old,fresh,now){
const current=windowFor(now).start/1000, map=new Map();
for(const x of [...old,...fresh].sort((a,b)=>a.asOf-b.asOf)){
if(x.weekStart>current||x.weekStart<current-53*604800)continue;
const k=x.id+':'+x.weekStart, prior=map.get(k);
const next={...x,fieldAsOf:{...prior?.fieldAsOf}};
for(const f of ['gym','nerve','energy','warEnergy','chainEnergy','ocSeconds','donator','subtotal','energyPoints','nervePoints','ocPoints','eventPoints']){
if(x[f]==null||x[f]==='pending'){if(prior?.[f]!=null&&prior[f]!=='pending'){next[f]=prior[f];next.fieldAsOf[f]=prior.fieldAsOf?.[f]??prior.asOf;}}
else if(prior?.[f]!=null&&prior[f]!=='pending'&&(prior.fieldAsOf?.[f]??prior.asOf)>(x.fieldAsOf?.[f]??x.asOf)){next[f]=prior[f];next.fieldAsOf[f]=prior.fieldAsOf?.[f]??prior.asOf;}else next.fieldAsOf[f]=x.fieldAsOf?.[f]??x.asOf;
}
const valid=p=>p&&p.playFrom===p.weekStart&&Number.isSafeInteger(p.playTo)&&p.playTo>p.playFrom&&p.playTo<=p.weekStart+604800&&number(p.playSeconds)!==null&&p.playSeconds<=p.playTo-p.playFrom;
const sample=valid(x)&&(!valid(prior)||x.playTo>=prior.playTo)?x:valid(prior)?prior:null;
for(const f of ['playSeconds','playFrom','playTo']){next[f]=sample?.[f]??null;if(sample)next.fieldAsOf[f]=sample.fieldAsOf?.[f]??sample.asOf;}
const latestLive=[x,prior].filter(row=>row&&validPlayWindow({from:x.weekStart,to:row.livePlayTo,seconds:row.livePlaySeconds},x.weekStart)).sort((a,b)=>b.livePlayTo-a.livePlayTo)[0];
if(latestLive){next.livePlayTo=latestLive.livePlayTo;next.livePlaySeconds=latestLive.livePlaySeconds;}
map.set(k,next);
}return [...map.values()].sort((a,b)=>b.weekStart-a.weekStart||b.asOf-a.asOf);
}
function latestMemberReports(history){const m=new Map();for(const x of history){const y=m.get(x.id);if(!y||x.weekStart>y.weekStart||(x.weekStart===y.weekStart&&x.asOf>y.asOf))m.set(x.id,x);}return m;}
function leaderSnapshot(data,now){return leaderHistory(data,now).find(x=>x.weekStart===windowFor(now).start/1000)??null;}
function leaderOrder(roster,saved,query='',mode='score'){
const q=query.trim().toLowerCase(), scores=new Map(), score=m=>{if(!scores.has(m.id)){const x=saved?.get(m.id);scores.set(m.id,x?leaderTotal(x):null);}return scores.get(m.id);};
return roster.filter(m=>!q||m.name.toLowerCase().includes(q)||String(m.id).includes(q)).sort((a,b)=>mode==='name'?a.name.localeCompare(b.name):(Number(score(b)!=null)-Number(score(a)!=null)||(score(b)??0)-(score(a)??0)||a.name.localeCompare(b.name)));
}
function leaderDate(sec){return new Date(sec*1000).toISOString().slice(0,16).replace('T',' ')+' TCT';}
function leaderDuration(v){return number(v)===null?'Pending':Math.floor(v/3600)+'h '+Math.floor(v%3600/60)+'m';}

const SCORE_BARS=[['energy','Energy usage',40],['nerve','Crime nerve',10],['playtime','Playtime',20],['oc','Organized crimes',10],['donator','Donator',5],['event','War / chain',15]];
function bars(parent,points,playStatus){for(const [k,label,target] of SCORE_BARS)parent.append(hqMetric(label,number(points[k])===null?null:Number(points[k].toFixed(1)),target,k==='playtime'?playStatus:undefined));}
function reportPlayCohort(history,week,ids){const allowed=new Set(ids),groups=new Map();for(const x of history||[]){if(!allowed.has(x.id)||x.weekStart!==week||x.playFrom!==week||!Number.isSafeInteger(x.playTo)||x.playTo<=week||x.playTo>week+604800||number(x.playSeconds)===null||x.playSeconds>x.playTo-week)continue;const values=groups.get(x.playTo)||{};values[x.id]=x.playSeconds;groups.set(x.playTo,values);}const candidates=[...groups].filter(([,v])=>Object.keys(v).length>=2).sort((a,b)=>b[0]-a[0]);if(!candidates.length)return null;const [to,values]=candidates[0];return {from:week,to,values,live:false};}
function mergeCohorts(old,fresh,week){
const result=new Map();
for(const x of [...(old||[]),...(fresh||[])]){
if(!Number.isSafeInteger(x.weekStart)||x.weekStart<week-53*604800||x.weekStart>week||x.from!==x.weekStart||!Number.isSafeInteger(x.to)||x.to<=x.from||x.to>x.from+604800||!Number.isInteger(x.count)||x.count<2||!Number.isFinite(x.mean)||x.mean<0)continue;
const key=x.weekStart+':'+x.to,prior=result.get(key);const own=number(x.ownSeconds)??number(prior?.ownSeconds);result.set(key,own===null?x:{...x,ownSeconds:own});
}
return [...result.values()].sort((a,b)=>b.to-a.to).slice(0,400);
}
function choosePlayPoints(id,week,cohorts,choices,shared,saved){
const candidates=[];
for(const c of cohorts||[]){
if(c.weekStart!==week||c.from!==week||c.count<2||!(c.mean>0))continue;
const sample=(choices||[]).find(x=>validPlayWindow(x,week)&&x.to===c.to);
const seconds=sample?.seconds??c.ownSeconds;
if(number(seconds)!==null&&Number.isSafeInteger(c.to)&&c.to>week&&c.to<=week+604800&&seconds<=c.to-week)candidates.push({to:c.to,count:c.count,points:20*seconds/c.mean,live:false});
}
if(shared&&shared.from===week&&Number.isSafeInteger(shared.to)&&shared.to>week&&shared.to<=week+604800&&Object.prototype.hasOwnProperty.call(shared.values||{},id)){
const values=Object.values(shared.values),mean=values.reduce((a,b)=>a+b,0)/values.length;
if(values.length>=2&&values.every(v=>number(v)!==null&&v<=shared.to-week)&&mean>0)candidates.push({to:shared.to,count:values.length,points:20*shared.values[id]/mean,live:!!shared.live});
}
if(saved&&number(saved.points)!==null&&saved.to>week&&saved.to<=week+604800)candidates.push(saved);
return candidates.sort((a,b)=>Number(a.live)-Number(b.live)||b.to-a.to||b.count-a.count)[0]??null;
}
function retainPlayScores(old,play,history,current){
const result={};for(const [week,values] of Object.entries(old||{}))if(+week>=current-53*604800&&+week<=current)result[week]={...values};
for(const [week,c] of Object.entries(play||{})){
if(+week<current-53*604800||+week>current)continue;
const values=result[week]??={};
for(const id of Object.keys(c.values||{})){const next=choosePlayPoints(id,+week,[],[],c,values[id]);if(next)values[id]=next;}
}
return result;
}
function readLiveScore(bundle,id,week,now){
 if(!bundle||bundle.weekStart!==week||!Number.isSafeInteger(bundle.asOf)||bundle.asOf>now+60||now-bundle.asOf>3600||!Number.isInteger(bundle.count)||bundle.count<2)return null;
 const x=bundle.scores?.[id];
 return number(x)!==null&&x<=20*bundle.count?x:null;
}
// Derive one cohort from measured endpoints. Lifetime counters and weekly deltas
// have different origins, so compare pairs only within a single series.
function verifiedPlayWindow(cache,week,now){
 const reports=new Map((cache.history||[]).filter(r=>r.weekStart===week).map(r=>[r.id,r]));
 const members=[],ends=new Set(),starts=new Set();
 for(const {id} of cache.roster||[]){
  const own=id===cache.owner&&report?.id===id?report.playtime:null;
  const row=reports.get(id);
  if(!row&&!own)continue;
  const saved=cache.playSamples?.values?.[id];
  const raw={...saved,...own,diagnostic:dailyPlaySamples([...(saved?.diagnostic||[]),...(own?.diagnostic||[])],week,now)};
  const counters=localEvidence(raw,week,now).series;
  const history=cache.comparison?.week===week?cache.comparison.values?.[id]||[]:[];
  const weekly=new Map([[week,0]]);
  for(const x of [...history,{at:row?.livePlayTo,value:row?.livePlaySeconds},{at:row?.playFrom===week?row.playTo:null,value:row?.playSeconds}]){
   if(validCounter(x,week+1,Math.min(now,week+604800))&&x.value<=x.at-week)weekly.set(x.at,x.value);
  }
  const offsets=stableCounters([...weekly].sort((a,b)=>a[0]-b[0]).map(([at,value])=>({at,value})));
  const series=[counters,offsets].filter(s=>s.length>=2);
  for(const s of series){
   starts.add(s[0].at);ends.add(s.at(-1).at);
   for(const x of s)if(x.at%86400===0){starts.add(x.at);ends.add(x.at);}
  }
  if(series.length)members.push({id,series});
 }
 // A cumulative counter can rise at most one second per elapsed second.
 // Bracket each boundary; count only seconds guaranteed inside the common interval.
 function bounds(s,t){
  let lo=0,hi=s.length-1;
  while(lo<hi){const mid=(lo+hi)>>1;if(s[mid].at<t)lo=mid+1;else hi=mid;}
  const b=s[lo];if(b.at===t)return [b.value,b.value];
  const a=s[lo-1];
  return [Math.max(a.value,b.value-(b.at-t)),Math.min(b.value,a.value+t-a.at)];
 }
 let best=null;
 for(const from of starts)for(const to of ends){
  if(to<=from)continue;
  const g={week,from,to,seconds:{},count:0,total:0,bounded:0};
  for(const {id,series} of members){
   let lower=0,upper=to-from,covered=false;
   for(const s of series){
    if(s[0].at>from||s.at(-1).at<to)continue;
    const a=bounds(s,from),b=bounds(s,to);
    lower=Math.max(lower,b[0]-a[1]);upper=Math.min(upper,b[1]-a[0]);covered=true;
   }
   if(!covered||lower>upper||(!lower&&upper>0))continue;
   g.seconds[id]=lower;g.count++;g.total+=lower;if(lower<upper)g.bounded++;
  }
  if(g.count<2||!g.total)continue;
  const rank=[g.count,Number(g.from===week),g.to-g.from,-g.bounded,g.to];
  if(!best||rank.some((v,i)=>v>best.rank[i]&&rank.slice(0,i).every((x,j)=>x===best.rank[j])))best={rank,group:g};
 }
 return best?.group||null;
}
function saveSharedPlayCache(cache){
 const week=windowFor(Date.now()).start/1000;
 if(cache.owner===HQ_OWNER){
  const fresh=verifiedPlayWindow(cache,week,Math.floor(Date.now()/1000));
  const prior=get('sharedHQ',null);
  const saved=prior?.owner===cache.owner?prior.verifiedWindow:null;
  const reusable=saved?.week===week&&Object.keys(saved.seconds).every(id=>cache.roster?.some(m=>m.id===Number(id)));
  const keepPrevious=reusable&&(!fresh||(fresh.count<saved.count&&fresh.to<=saved.to&&fresh.from>=saved.from));
  cache.verifiedWindow=keepPrevious?{...saved,retained:true}:fresh;
 }
 set('sharedHQ',cache);
 if(typeof document!=='undefined'&&report?.id===HQ_OWNER&&isHQLeader(HQ_OWNER)&&cache.verifiedWindow)void publishPlayWindow(cache.verifiedWindow);
}
let publishingWindow=false,lastPublishedWindow='';
async function publishPlayWindow(group){
 const token=get('hqToken','');
 const stamp=JSON.stringify([group.week,group.from,group.to,group.seconds,group.bounded]);
 if(!token||publishingWindow||stamp===lastPublishedWindow)return;
 publishingWindow=true;
 try{const reply=await hqRequest('POST',token,group,HQ_URL+'?window=172');if(reply.accepted)lastPublishedWindow=stamp;}
 catch{}finally{publishingWindow=false;}
}
function receivedPlayWindow(week){
 if(typeof module!=='undefined'||!report||!get('hqToken',''))return null;
 const saved=get('hqVerifiedWindow',null);
 return saved?.actor===report.id&&saved.group?.week===week?saved.group:null;
}
function ownerWindowActive(week){
 return typeof module==='undefined'&&report?.id===HQ_OWNER&&isHQLeader(HQ_OWNER)&&week===windowFor(Date.now()).start/1000;
}
function windowCaption(week){
 const owner=ownerWindowActive(week);
 const group=owner?get('sharedHQ',null)?.verifiedWindow:receivedPlayWindow(week);
 if(!group&&!owner)return '';
 if(group?.week!==week)return 'Waiting for two members with matching playtime readings.';
 return (group.from===week?'Week to date':'Partial week')+' · '+leaderDate(group.from)+' to '+leaderDate(group.to)+' · '+group.count+' members'+(group.bounded?' · guaranteed seconds counted at unmatched boundaries':'')+(group.retained?' · last verified window':'');
}
function sharedPlayPoints(id,start){
if(typeof module!=='undefined'&&module.exports)return null;
if(!get('hqToken',''))return null;
const week=Date.parse(start)/1000,c=get('sharedHQ',null),own=get('hqCohorts',null);
if(ownerWindowActive(week)){
 const group=c?.owner===report.id?c.verifiedWindow:null;
 return group?.week===week&&number(group.seconds[id])!==null?20*group.seconds[id]*group.count/group.total:null;
}
const received=receivedPlayWindow(week);
if(received)return number(received.scores[id]);
const authorized=c?.owner===report?.id&&isHQLeader(report?.id),personal=own?.id===id&&id===report?.id;
const liveScores=get('hqLivePlayScores',null);
if(liveScores?.id===report?.id&&(id===report?.id||authorized)){
 const score=readLiveScore(liveScores,id,week,Math.floor(Date.now()/1000));
 if(score!==null)return score;
}
const sample=Date.parse(start)===Date.parse(report?.start)?report?.playtime?.current:report?.playtime?.previous;
const serverSample=personal?own.ownReports?.find(x=>x.weekStart===week):null;
const choices=[sample,serverSample&&{from:serverSample.playFrom,to:serverSample.playTo,seconds:serverSample.playSeconds}];
return choosePlayPoints(id,week,personal?own.cohorts:[],choices,authorized?c.play?.[week]:null,authorized?c.playScores?.[week]?.[id]:null)?.points??null;
}
let sharedBusy=false,sharedAttempt=0;
async function refreshShared(force=false){
const r=report,key=get('key',''),token=get('hqToken',''),epoch=generation;
if(!r||!positiveId(r.id)||!key||!token||sharedBusy||document.hidden||(!force&&Date.now()-sharedAttempt<(isHQLeader(r.id)?60000:300000)))return;
sharedBusy=true;sharedAttempt=Date.now();
const active=()=>epoch===generation&&key===get('key','')&&token===get('hqToken','')&&report?.id===r.id;
try{
let data;
try{data=await hqRequest('GET',token);}catch(e){
 if(active()&&deniedHQ(e)&&!hqBusy){
  invalidateHQ();render();void syncHQ(r,true);
 }
 return;
}
if(!active())return;if(data.id===r.id&&Array.isArray(data.cohorts)){const ownReports=(data.reports||[]).map(x=>x.report).filter(x=>x?.id===r.id);const oldC=get('hqCohorts',null);const incoming=data.cohorts.map(c=>{const own=ownReports.find(x=>x.weekStart===c.weekStart&&x.playFrom===c.from&&x.playTo===c.to);return {...c,ownSeconds:number(own?.playSeconds)};});const cohorts=mergeCohorts(oldC?.id===r.id?oldC.cohorts:[],incoming,windowFor(Date.now()).start/1000);set('hqCohorts',{id:r.id,cohorts,ownReports:mergeLeaderHistory(oldC?.id===r.id?oldC.ownReports??[]:[],ownReports,Date.now())});}if(data.id!==r.id||!['leader','member'].includes(data.role)){del('hqRole');del('sharedHQ');del('hqLivePlayScores');del('hqLiveCapability');render();return;}
 const group=data.verifiedWindow;
 if(group?.week===windowFor(Date.now()).start/1000&&group.count>=2&&group.scores){
  const scores=data.role==='leader'?group.scores:{[r.id]:group.scores[r.id]??null};
  set('hqVerifiedWindow',{actor:r.id,group:{...group,scores}});
 }
 if(data.capabilities?.livePlaytimeV1===true)set('hqLiveCapability',r.id);else del('hqLiveCapability');
 if(data.capabilities?.livePlaytimeV1===true&&data.livePlaytime&&Number.isSafeInteger(data.livePlaytime.asOf)){
 const b=data.livePlaytime,raw=b.scores||{},ids=data.role==='leader'?Object.keys(raw):[String(r.id)],scores={};
 for(const id of ids){const value=readLiveScore(b,id,windowFor(Date.now()).start/1000,Math.floor(Date.now()/1000));if(value!==null)scores[id]=value;}
 set('hqLivePlayScores',{id:r.id,weekStart:b.weekStart,asOf:b.asOf,count:b.count,scores});
 }else del('hqLivePlayScores');
set('hqRole',{id:r.id,role:data.role,expiresAt:Number(data.expiresAt)||Date.now()/1000+900,checkedAt:Date.now()});if(data.role!=='leader'){del('sharedHQ');render();return;}
const old=get('sharedHQ',null),history=mergeLeaderHistory(old?.owner===r.id?old.history:[],leaderHistory(data,Date.now()),Date.now());
let roster=old?.owner===r.id&&Date.now()-(old.rosterAt??0)<900000?old.roster:null,rosterAt=old?.rosterAt??0;
if(!roster){const [basic,members]=await Promise.all([api('/v2/faction/'+FACTION+'/basic',key),api('/v2/faction/'+FACTION+'/members',key)]);if(!active())return;roster=leaderRoster({player_id:r.id,faction:{faction_id:r.faction}},basic,members);if(!roster)return;rosterAt=Date.now();}
let enrolled=Array.isArray(data.members)?data.members:null;
const uploads=old?.owner===r.id?{...old.uploads}:{},expiries={};
for(const row of data.reports||[]){
 const id=positiveId(row.report?.id);
 if(id&&Number.isSafeInteger(row.submittedAt)&&row.report.faction===FACTION)uploads[id]=Math.max(uploads[id]||0,row.submittedAt);
}
let rolesAt=old?.owner===r.id?old.rolesAt||0:0;
if(r.id===HQ_OWNER&&(!enrolled||history.some(x=>!enrolled.some(m=>m.id===x.id)))){
 if(Date.now()-rolesAt<600000)Object.assign(expiries,old?.expiries);
 else try{
  const roles=await hqRequest('GET',token,undefined,HQ_URL.replace('/report','/roles'));if(!active())return;
  if(Array.isArray(roles.members)){rolesAt=Date.now();for(const m of roles.members)if(positiveId(m.id)&&m.expiresAt>86400)expiries[m.id]=m.expiresAt;if(!enrolled)enrolled=roles.members;}
 }catch{if(!active())return;}
}
for(const m of enrolled||[])if(positiveId(m.id))expiries[m.id]=m.expiresAt;
if(enrolled)for(const id in expiries)if(expiries[id]>Date.now()/1000&&!enrolled.some(m=>m.id===+id))delete expiries[id];
const connected=enrolled?enrolled.filter(x=>positiveId(x.id)&&Number(x.expiresAt)>Date.now()/1000).map(x=>x.id):null;
const comparison=comparisonCache(old?.owner===r.id?old.comparison:null,history,windowFor(Date.now()).start/1000,roster,Math.floor(Date.now()/1000));
const priorPlay=old?.owner===r.id?old.play:{};const currentWeek=windowFor(Date.now()).start/1000;const priorScores=retainPlayScores(old?.owner===r.id?old.playScores:null,priorPlay,history,currentWeek);const liveBundle=get('hqLivePlayScores',null);if(liveBundle?.id===r.id&&liveBundle.weekStart===currentWeek){const scores=priorScores[currentWeek]??={};for(const [id,value] of Object.entries(liveBundle.scores||{}))if(number(value)!==null)scores[id]={points:value,to:liveBundle.asOf,count:liveBundle.count,live:true};}const syncedPlay={...priorPlay};for(const k of [windowFor(Date.now()).start/1000,priorWindow(Date.now()).start/1000]){const next=reportPlayCohort(leaderHistory(data,Date.now()),k,roster.map(m=>m.id));if(next&&(!syncedPlay[k]||syncedPlay[k].live||next.to>=syncedPlay[k].to))syncedPlay[k]=next;}saveSharedPlayCache({owner:r.id,roster,rosterAt,uploads,expiries,rolesAt,history,comparison,play:syncedPlay,playScores:retainPlayScores(priorScores,syncedPlay,history,windowFor(Date.now()).start/1000),connected,at:Date.now(),playAt:old?.playAt??0,playSamples:old?.owner===r.id?old.playSamples:null});archiveScores(report);render();
if(Date.now()-(old?.playAt??0)<900000)return;
const w=windowFor(Date.now()),prev=priorWindow(Date.now()),play={...syncedPlay};
const ids=[...new Set(history.filter(x=>x.weekStart>=prev.start/1000&&roster.some(m=>m.id===x.id)).map(x=>x.id))];
const day=w.day/1000,previousCache=old?.owner===r.id?old.playSamples?.values??{}:{},samples=Object.fromEntries(Object.entries(previousCache).filter(([id])=>ids.includes(Number(id))));
const wanted=ids.filter(id=>(!samples[id]||!samples[id].current||samples[id].current.from!==w.start/1000||samples[id].current.to<day||samples[id].previous?.to!==w.start/1000)&&(old?.playSamples?.day!==day||Date.now()-(samples[id]?.attempt??0)>=3600000));
const batch=wanted.sort((a,b)=>(samples[a]?.attempt??0)-(samples[b]?.attempt??0)).slice(0,4);
for(const id of batch){if(!active())return;const own=id===r.id?savedPlay(id,w.start,report?.playtime):null;const next=own??await readPlaytime(id,prev,w,key,samples[id]);samples[id]={...mergePlayWindows(next,{id,playtime:samples[id]},id,w.start),attempt:Date.now()};}
if(!active())return;
for(const [kind,start] of [['current',w.start],['previous',prev.start]]){
const k=start/1000,groups=new Map();
for(const id of ids){const v=samples[id]?.[kind];if(!v||v.from!==k||v.to<=k||v.to>k+604800||number(v.seconds)===null||v.seconds>v.to-k)continue;const values=groups.get(v.to)||{};values[id]=v.seconds;groups.set(v.to,values);}
const candidate=[...groups].filter(([,v])=>Object.keys(v).length>=2).sort((a,b)=>b[0]-a[0]||Object.keys(b[1]).length-Object.keys(a[1]).length)[0];
if(candidate){const [to,values]=candidate;if(!play[k]||play[k].live||to>play[k].to||to===play[k].to&&Object.keys(values).length>=Object.keys(play[k].values).length)play[k]={values,from:k,to,live:false};}
if(kind==='current'&&(!play[k]||play[k].live)){const live=batch.map(id=>[id,samples[id]?.live]).filter(([,v])=>v&&v.from===k&&v.to>k&&v.to<=k+604800);
if(live.length>=2){const to=Math.max(...live.map(([,v])=>v.to)),values={};for(const [id,v] of live)if(to-v.to<=120&&number(v.seconds)!==null&&v.seconds<=v.to-k)values[id]=v.seconds;if(Object.keys(values).length>=2&&(!play[k]||Object.keys(values).length>=Object.keys(play[k].values).length))play[k]={values,from:k,to,live:true};}}
}
for(const k of Object.keys(play))if(+k<w.start/1000-53*604800)delete play[k];
saveSharedPlayCache({owner:r.id,roster,rosterAt,uploads,expiries,rolesAt,history,comparison,play,playScores:retainPlayScores(priorScores,play,history,w.start/1000),connected,at:Date.now(),playAt:Date.now(),playSamples:{day,values:samples}});archiveScores(report);render();
}catch{ /* Preserve the last successful roster on a temporary Torn failure. */ }finally{sharedBusy=false;}
}
function memberPoints(saved){
const own=typeof module==='undefined'&&report?.id===saved.id&&Date.parse(report.start)/1000===saved.weekStart;
if(own)return reportPreview(report).points;
const playtime=sharedPlayPoints(saved.id,new Date(saved.weekStart*1000).toISOString());
return {energy:stackEnergyPoints(saved.energy,saved.weekStart,saved.energyPoints),nerve:number(saved.nervePoints),playtime,oc:number(saved.ocPoints),donator:saved.donator==='active'?5:saved.donator==='inactive'?0:null,event:number(saved.eventPoints)};
}
function leaderTotal(x){const values=Object.values(memberPoints(x)).filter(v=>number(v)!==null);return values.length?values.reduce((a,b)=>a+b,0):null;}
function scorePace(points,weekStart,asOf,now,fieldAsOf={}){
const unknown={state:'unknown',label:'Not enough data',projection:null};
const DAYSEC=86400,WEEKSEC=7*DAYSEC;
if(!Number.isFinite(now)||!Number.isSafeInteger(weekStart)||!Number.isFinite(asOf)||weekStart!==windowFor(now*1000).start/1000||asOf<weekStart||asOf>now+60||now-asOf>DAYSEC)return unknown;
const weights={energy:40,nerve:10,playtime:20,oc:10,donator:5,event:15};
const valid=k=>number(points?.[k])!==null;
const total=Object.keys(weights).reduce((n,k)=>n+(valid(k)?points[k]:0),0);
if(total>=100)return {state:'green',label:'100+ recorded',projection:null};
if(asOf-weekStart<DAYSEC||!valid('energy')||!valid('nerve'))return unknown;
const coverage=Object.keys(weights).reduce((n,k)=>n+(valid(k)?weights[k]:0),0);
if(coverage<65)return unknown;
const observed=(k)=>{const at=fieldAsOf[k]??asOf;return Number.isFinite(at)&&at>=weekStart+DAYSEC&&at<=now+60&&now-at<=DAYSEC?at:null;};
const energyAt=observed('energy'),nerveAt=observed('nerve');
if(energyAt===null||nerveAt===null)return unknown;
const known=points.energy*WEEKSEC/(energyAt-weekStart)+points.nerve*WEEKSEC/(nerveAt-weekStart)+['playtime','oc','donator','event'].reduce((n,k)=>n+(valid(k)?points[k]:0),0);
const missing=100-coverage;
const classify=n=>n>=100?'green':n>=90?'yellow':'red';
const lower=classify(known),upper=classify(known+missing);
if(lower!==upper)return unknown;
return {state:lower,label:lower==='green'?'On track':lower==='yellow'?'Slightly behind':'Behind pace',projection:known,missing};
}
const PACE_HELP='Weekly pace estimates where you may finish on Saturday. Energy and nerve are projected from their recorded pace; playtime, OC, donator and war/chain points are not multiplied. Green: 100+; yellow: 90–99.9; red: below 90; gray: early week, stale or insufficient data. Missing categories are considered uncertain, not zero. This is a forecast, not a final score.';
function memberPace(saved,points,now){
const own=typeof module==='undefined'&&report?.id===saved.id&&Date.parse(report.start)/1000===saved.weekStart;
const asOf=own?Date.parse(report.coverage?.asOf)/1000:saved.asOf;
const stamps=own?{}:{energy:saved.fieldAsOf?.energyPoints??saved.fieldAsOf?.energy,nerve:saved.fieldAsOf?.nervePoints??saved.fieldAsOf?.nerve};
return scorePace(points,saved.weekStart,asOf,now,stamps);
}
function paceMark(p){
const mark=el('span','●');mark.className='rrr-pace-dot';mark.dataset.pace=p.state;mark.title=p.label;mark.setAttribute('aria-label',p.label);mark.setAttribute('role','img');return mark;
}
function renderLeaderSnapshot(parent,saved){
const points=memberPoints(saved);
const windows=[{from:saved.playFrom,to:saved.playTo,seconds:saved.playSeconds},{from:saved.weekStart,to:saved.livePlayTo,seconds:saved.livePlaySeconds}];
const measured=windows.filter(v=>validPlayWindow(v,saved.weekStart)).sort((a,b)=>b.to-a.to)[0];
const caption=windowCaption(saved.weekStart);
if(caption)parent.append(el('small',caption));
bars(parent,points,measured?'Awaiting comparison':'Awaiting weekly reading');
if(points.playtime==null&&measured)parent.append(el('small','Playtime recorded · '+leaderDuration(measured.seconds)+' through '+leaderDate(measured.to)));
if(saved.fieldAsOf&&Object.values(saved.fieldAsOf).some(t=>t<saved.asOf))parent.append(el('small','Includes retained earlier values'));
parent.append(el('small','Updated '+leaderDate(saved.asOf)+''));
}
function leaderHistorical(history,play,roster,current,weeks,playScores={}){
const allowed=new Set(roster.map(m=>m.id)),byWeek=new Map(),byMember=new Map();
for(const x of history||[]){
if(!allowed.has(x.id)||x.weekStart>=current||x.weekStart<current-weeks*604800||(current-x.weekStart)%604800!==0)continue;
const rows=byWeek.get(x.weekStart)||[];rows.push(x);byWeek.set(x.weekStart,rows);
}
for(const [week,rows] of byWeek){
const derived=reportPlayCohort(rows,week,[...allowed]),cached=play?.[week];
const valid=c=>c&&!c.live&&c.from===week&&Number.isSafeInteger(c.to)&&c.to>week&&c.to<=week+604800&&Object.values(c.values||{}).length>=2&&Object.values(c.values||{}).every(v=>number(v)!==null&&v<=c.to-week);
const cohort=valid(cached)&&(!derived||cached.to>derived.to||cached.to===derived.to&&Object.keys(cached.values).length>=Object.keys(derived.values).length)?cached:derived;
const samples=cohort?Object.values(cohort.values):[],mean=samples.length?samples.reduce((a,b)=>a+b,0)/samples.length:0;
for(const x of rows){
const points={energy:stackEnergyPoints(x.energy,week,x.energyPoints),nerve:number(x.nervePoints),playtime:mean>0&&number(cohort.values[x.id])!==null?20*cohort.values[x.id]/mean:number(playScores?.[week]?.[x.id]?.points),oc:number(x.ocPoints),donator:x.donator==='active'?5:x.donator==='inactive'?0:null,event:number(x.eventPoints)};
const mine=byMember.get(x.id)||{};mine[new Date((week+604800)*1000).toISOString()]=points;byMember.set(x.id,mine);
}
}
const out=new Map();
for(const [id,mine] of byMember){
const v=historyAverage(mine,current*1000,weeks);
if(!v.recorded)continue;
const subtotals=Object.values(mine).map(row=>Object.values(row).filter(x=>number(x)!==null)).filter(x=>x.length).map(x=>x.reduce((a,b)=>a+b,0));
out.set(id,{...v,recordedAverage:subtotals.reduce((a,b)=>a+b,0)/subtotals.length});
}
return out;
}
function leaderHistoricalOrder(roster,averages,query,mode){
const q=query.trim().toLowerCase(),val=m=>averages.get(m.id);
return roster.filter(m=>!q||m.name.toLowerCase().includes(q)||String(m.id).includes(q)).sort((a,b)=>{
if(mode==='name')return a.name.localeCompare(b.name);
const x=val(a),y=val(b),tier=v=>!v?0:v.average===null?1:2;
return tier(y)-tier(x)||((y?.average??y?.recordedAverage??0)-(x?.average??x?.recordedAverage??0))||a.name.localeCompare(b.name);
});
}
const HISTORY_RANGES=[[1,'Last week'],[4,'Last month'],[13,'Last 3 months'],[26,'Last 6 months'],[52,'Last year']];
let leaderQuery='',leaderMode='score',leaderExpanded=new Set(),leaderHistoryRange=0;
function renderLeadership(body){
const box=el('section');box.className='rrr-section';body.append(box);
const c=get('sharedHQ',null);

if(!isHQLeader(report?.id)||c?.owner!==report?.id){box.append(el('p','Waiting for HQ sync'));return;}
if(report.id===HQ_OWNER){const control=el('details');control.append(el('summary','Manage leadership'));const refreshRoles=el('button','Load enrolled members'),rolesList=el('div');control.append(refreshRoles,rolesList);box.append(control);refreshRoles.onclick=async()=>{const token=get('hqToken',''),epoch=generation;try{const data=await hqRequest('GET',token,undefined,HQ_URL.replace('/report','/roles'));if(epoch!==generation||token!==get('hqToken','')||report?.id!==HQ_OWNER)return;rolesList.replaceChildren();for(const m of c.roster.filter(x=>x.id!==HQ_OWNER)){const entry=data.members?.find(x=>x.id===m.id);if(!entry)continue;const row=el('div'),button=el('button',entry.role==='leader'?'Remove leadership':'Promote to leadership');row.className='rrr-row';row.append(el('span',m.name),button);button.onclick=async()=>{if(!confirm(button.textContent+' for '+m.name+'?'))return;button.disabled=true;try{const result=await hqRequest('POST',token,{id:m.id,role:entry.role==='leader'?'member':'leader'},HQ_URL.replace('/report','/roles'));if(result.accepted!==true)throw Error('not accepted');refreshRoles.click();}catch{button.disabled=false;button.textContent='Failed — retry';}};rolesList.append(row);}}catch{rolesList.textContent='Could not load roles.';}};}
const roster=c.roster,current=windowFor(Date.now()).start/1000,cache=get('leadEventEvidence',null);
const evidence=c.owner===HQ_OWNER&&cache?.owner===HQ_OWNER?cache.weeks:{};
const history=c.history.map(x=>fillParticipation(x,evidence)),latest=latestMemberReports(history);
const saved=latestMemberReports(history.filter(x=>x.weekStart===current&&x.asOf>=current));
if(c.owner===HQ_OWNER){
 const prior=evidence[current-604800];
 box.append(el('p',prior?'Last week · '+prior.total+' qualifying faction hits verified locally. Missing scores use verified hits only.':'Last week · no verified faction backfill yet. Refresh your report to check eligible chains.'));
}
const synced=el('small',[...saved.values()].filter(x=>x.weekStart===current).length+' / '+roster.length+' synced this week · '+leaderDate(Math.floor(c.at/1000)));if(Date.now()-c.at>300000)synced.append(el('span',' · cached roster'));
synced.append(infoButton(PACE_HELP+' Report age appears after two hours and measures how current the score data is. It does not measure activity or reduce points. Expand a member for upload and verification times.'));box.append(synced);
const search=el('input');search.type='search';search.placeholder='Find member';search.value=leaderQuery;
const range=el('select');range.setAttribute('aria-label','Member score period');
for(const [n,label] of [[0,'Current week'],...HISTORY_RANGES]){const o=el('option',label);o.value=String(n);range.append(o);}range.value=String(leaderHistoryRange);
const sort=el('button',leaderMode==='score'?'Highest score':'Name');const list=el('div'),period=el('small');
function draw(){
list.replaceChildren();const weeks=leaderHistoryRange,averages=weeks?leaderHistorical(history,c.play,roster,current,weeks,c.playScores):null;
synced.hidden=Boolean(weeks);period.hidden=!weeks;
if(weeks)period.textContent=averages.size+' / '+roster.length+' members with recorded history';
const ordered=weeks?leaderHistoricalOrder(roster,averages,leaderQuery,leaderMode):leaderOrder(roster,saved,leaderQuery,leaderMode);
if(!weeks)ordered.sort((a,b)=>Number(saved.has(b.id))-Number(saved.has(a.id)));
let pending=false;
for(const m of ordered){
if(weeks){
const v=averages.get(m.id);
if(!v){const row=el('div');row.className='rrr-row';row.append(el('span',m.name),el('small','No member report'));if(weeks===1)showHits(row,evidence[current-604800],m.id,'Last week');list.append(row);continue;}
const d=el('details'),key='history:'+weeks+':'+m.id;d.open=leaderExpanded.has(key);d.ontoggle=()=>{if(d.open)leaderExpanded.add(key);else leaderExpanded.delete(key);};
const score=v.average??v.recordedAverage;
d.append(el('summary',m.name+' | '+previewLabel(score)+' / 100'+(v.average===null?' · partial':'')));
const coverage=el('small',v.recorded+' / '+weeks+' weeks recorded'+(v.complete<v.recorded?' · '+v.complete+' complete breakdowns':''));
coverage.append(infoButton('Average of recorded weeks with all six categories, when available. Otherwise this is an average recorded subtotal, not a complete score. Category bars average all available values independently. Missing weeks are excluded; recorded weeks may still contain partial activity.'));d.append(coverage);bars(d,v.points);
for(const x of history)if(x.id===m.id&&x.weekStart>=current-weeks*604800&&x.weekStart<current&&x.fromFaction)showHits(d,evidence[x.weekStart],m.id,'Backfilled · week of '+leaderDate(x.weekStart).slice(0,10));
list.append(d);continue;
}
const x=saved.get(m.id);
if(!x){
 if(!pending){list.append(el('h3','Awaiting a report this week'));pending=true;}
 const row=el('details'),last=latest.get(m.id),expiry=c.expiries?.[m.id];
 row.open=leaderExpanded.has(m.id);row.ontoggle=()=>{if(row.open)leaderExpanded.add(m.id);else leaderExpanded.delete(m.id);};
 const state=expiry&&expiry<=Date.now()/1000?'Verification expired':c.connected?.includes(m.id)?'Connected · collecting':last?'Previous report only':'No report';
 row.append(el('summary',m.name+' · '+state),el('p',syncDetail(c,m.id,last,Date.now()/1000)));
 showHits(row,evidence[current],m.id,'This week');showHits(row,evidence[current-604800],m.id,'Last week');
 list.append(row);continue;
}
const d=el('details');d.open=leaderExpanded.has(m.id);d.ontoggle=()=>{if(d.open)leaderExpanded.add(m.id);else leaderExpanded.delete(m.id);};
const summary=el('summary'),points=memberPoints(x),pace=memberPace(x,points,Date.now()/1000);summary.append(paceMark(pace),document.createTextNode(' '+m.name+' | '+previewLabel(leaderTotal(x))+' / 100'+reportAge(c,m.id,x,Date.now()/1000)));d.append(summary);renderLeaderSnapshot(d,x);
d.append(el('p',syncDetail(c,m.id,x,Date.now()/1000)));
if(x.fromFaction)showHits(d,evidence[current],m.id,'Backfilled');
list.append(d);
}}
range.onchange=()=>{leaderHistoryRange=Number(range.value);draw();};search.oninput=()=>{leaderQuery=search.value;draw();};sort.onclick=()=>{leaderMode=leaderMode==='score'?'name':'score';sort.textContent=leaderMode==='score'?'Highest score':'Name';draw();};box.append(range,search,sort,period,list);draw();
}
function archiveScores(r){
if(!r||r.status?.startsWith('Cached'))return;
const key=r.id,all=get('scoreHistory',{}),mine={...all[key]};
const activeCutoff=r.cutoff;if(activeCutoff){const p=reportPreview(r).points,old=mine[activeCutoff]||{};mine[activeCutoff]={...old,...Object.fromEntries(Object.entries(p).filter(([k,v])=>number(v)!==null))};}const cutoff=r.previousWeek?.cutoff;if(cutoff){const p=reportPreview(r,true).points,old=mine[cutoff]||{};mine[cutoff]={...old,...Object.fromEntries(Object.entries(p).filter(([k,v])=>number(v)!==null))};}
const keys=Object.keys(mine).sort().reverse();for(const k of keys.slice(53))delete mine[k];set('scoreHistory',{...all,[key]:mine});
}

// Armory Manager. Inventory evidence never implies title or authorizes a loan.
function armory95(){
 const id=x=>Number.isSafeInteger(x)&&x>0, stamp=()=>Date.now(), minute=60000;
 const policies=['Not for loan','Missions only','Free to use'], categories=['weapons','armor'], slots=['Primary','Secondary','Melee','Defensive'];
function stock102(input,now){
 const result={weapons:[],armor:[]},ids=new Set();
 for(const cat of ['weapons','armor']){
  const rows=input[cat];
  if(!Array.isArray(rows)||rows.length>5000)throw Error('Inventory size');
  for(const r of rows){
   if(![r.uid,r.base,r.at].every(n=>Number.isSafeInteger(n)&&n>0)||ids.has(r.uid)||r.at>now+30000||r.at<now-3600000||
      typeof r.name!=='string'||!r.name||r.name.length>120||typeof r.slot!=='string'||r.slot.length>40||
      typeof r.holder!=='string'||!(/^(In armory|.{1,60} \[[1-9]\d{0,14}\])$/.test(r.holder)))throw Error('Invalid armory row');
   ids.add(r.uid);
   const row={uid:r.uid,base:r.base,at:r.at,name:r.name,slot:r.slot,holder:r.holder};
   const d=r.detail;
   if(d&&d.uid===r.uid&&d.base===r.base&&Number.isSafeInteger(d.at)&&d.at<=now+30000&&d.at>=now-3600000&&Array.isArray(d.perks)&&d.perks.length<=10){
    row.detail={uid:r.uid,base:r.base,at:d.at,perks:d.perks.map(b=>({name:String(b.name).slice(0,60),value:Number.isFinite(b.value)?b.value:null}))};
    for(const key of ['damage','accuracy','armor','quality'])if(Number.isFinite(d[key]))row.detail[key]=d[key];
   }
   result[cat].push(row);
  }
 }
 if(!ids.size)throw Error('Empty inventory');
 return result;
}
function memberStock103(stock,log,now,mission,ownerId){
 const latest=new Map(log.map(r=>[r.uid,r]));
 const result={weapons:[],armor:[]};
 for(const cat of ['weapons','armor'])for(const x of stock[cat]){
  const r=latest.get(x.uid);
  if(!r||r.base!==x.base||r.owner!==ownerId||r.by!==ownerId||
     !(r.policy===2||mission===true&&r.policy===1)||x.holder!=='In armory'||
     !Number.isSafeInteger(x.at)||x.at>now||now-x.at>=300000)continue;
  const {uid,base,name,slot,at,detail}=x;
  result[cat].push({uid,base,name,slot,at,detail,policy:r.policy});
 }
 return result;
}
 // The Worker independently verifies the pilot identity and faction membership.
 const pilotPlayerId=3781007;
 let reader=null,readerEpoch=0,readerToken='',readerId=0;
 function clearReader(){
  if(expire119)clearTimeout(expire119);expire119=0;
  if(poll118)clearInterval(poll118);readerEpoch++;reader?.remove();reader=null;readerToken='';readerId=0;
 }
 function canRead(){
  return !nativeFailed&&id(report?.id)&&report.id!==HQ_OWNER&&report.faction===FACTION&&
   get('key','')&&reportKey===get('key','')&&get('hqToken','')&&location.pathname==='/factions.php'&&
   /(?:^#\/?|[&?])tab=armou?ry(?:&|$)/i.test(location.hash)&&!ocCombatPage()&&isHQFactionPage(location.pathname,location.search,document);
 }
 let readerData=null,readerBusy=false,refresh111=0,readerMsg='';
 let queued118=[],poll118,expire119=0;
 function restore118(){
  const c=get('armoryShared118',null);
  if(c?.actor===readerId&&c.faction===FACTION&&fresh(c,1440)&&Array.isArray(c.mine)&&Array.isArray(c.labels)){
   readerData={at:0,bonuses:c.bonuses||[],mine:c.mine,labels:c.labels,borrowed:Array.isArray(c.borrowed)?c.borrowed:[],available:[],all:[],leader:false,claims:readerData?.claims||[],rev:readerData?.rev};
  }
 }
 function style118(){
    const style=el('style');style.textContent=`
    [data-rhq104]{box-sizing:border-box;display:flex;gap:5px;align-items:center;flex-wrap:wrap;line-height:1.3;text-shadow:none;color:#eee;font:13px system-ui,sans-serif}
    [data-rhq104="bar"]{padding:8px;background:#201b21;border-left:3px solid #ed4057}
    [data-rhq104="row"]{clear:both;float:none;width:100%;padding:3px 6px 5px}
    [data-rhq104] button,[data-rhq104] select{font:600 13px system-ui;color:#eee;background:#313034;border:1px solid #555;border-radius:7px;padding:6px 9px;max-width:100%;min-height:32px;white-space:normal;cursor:pointer}
    [data-rhq104] button[aria-pressed=true]{background:#842539;border-color:#ff6e81}
    [data-rhq104] button.rhq107-personal{display:inline-block;color:#e3d7ff;background:#392756;border:1px solid #b497ff;border-radius:6px;font:bold 12px system-ui;overflow-wrap:anywhere}
    [data-rhq104] span.rhq107-personal{display:inline-block;margin-left:6px;color:#c2b6d6;font:400 12px/1.35 system-ui;overflow-wrap:anywhere;max-width:100%;pointer-events:none}
    [data-rhq104] span.rhq107-personal::before{content:"·";margin-right:6px}
    [data-rhq104] button[aria-pressed=true] span.rhq107-personal{color:#f2deef}
    [data-rhq104] input[type=checkbox]{position:static;opacity:1;display:inline-block;width:20px;height:20px;accent-color:#ee475a}
    #faction-armoury li.rhq104-hide{display:none!important}
    #faction-armoury li.rhq104-up{box-shadow:inset 4px 0 #54d588}
    #faction-armoury .item-list>li.rhq104-item{height:auto!important}
    `;return style;
 }
 let rosterLookup=null,rosterRetryAt=0;
 function memberOwnerNames(){
  const saved=get('armoryOwnerRoster',null);
  const names=new Map(saved?.actor===readerId&&saved.faction===FACTION?saved.rows:[]);
  const shared=get('sharedHQ',null);
  if(shared?.owner===readerId)for(const m of shared.roster||[])if(id(m.id)&&m.name)names.set(m.id,m.name);
  if(report.name)names.set(readerId,report.name);
  return names;
 }
 async function refreshOwnerNames(owner){
  const actor=readerId,key=get('key',''),epoch=readerEpoch,now=stamp();
  const cache=get('armoryOwnerRoster',null);
  if(!id(owner)||!canRead()||document.hidden||rosterLookup||now<rosterRetryAt||
   (cache?.actor===actor&&cache.faction===FACTION&&now-cache.at<DAY))return;
  rosterLookup=true;
  try{
   const result=await api('/v2/faction/'+FACTION+'/members',key);
   if(epoch!==readerEpoch||actor!==readerId||key!==get('key','')||!canRead())return;
   const rows=(result?.members||[]).filter(m=>id(m?.id)&&typeof m.name==='string'&&m.name.trim()).map(m=>[m.id,m.name.trim()]);
   if(!rows.some(([member])=>member===actor))throw Error('Roster unavailable');
   set('armoryOwnerRoster',{actor,faction:FACTION,at:now,rows});
   showReader111();
  }catch{rosterRetryAt=stamp()+5*minute}finally{rosterLookup=null}
 }
 function ownerLabel134(owner,who,names,preview=false){
  if(owner==='Faction')return 'Faction owned';
  if(owner===who)return 'Yours';
  if(!preview&&(!names.has(owner)||get('armoryOwnerRoster',null)?.at<stamp()-DAY))void refreshOwnerNames(owner);
  return names.get(owner)||'Player owned';
 }
 let locatedPilotItem=null;
 function nativePerks137(x,detail){
  if(detail?.uid!==x.uid||detail.base!==x.base||!Array.isArray(detail.perks))return [];
  const lines=detail.perks.filter(p=>typeof p?.name==='string'&&p.name.trim()).map(p=>
   p.name.trim()+(Number.isFinite(p.value)?' '+p.value+(/^disarm$/i.test(p.name.trim())?'T':'%'):''));
  if(!lines.length)return [];
  const normalize=text=>text.replace(/\s+/g,'').toLowerCase();
  const existing=normalize([...x.row.children].filter(n=>!n.hasAttribute('data-rhq104')).map(n=>n.textContent).join(' '));
  return [...new Set(lines)].filter(line=>!existing.includes(normalize(line)));
 }
 function appendNativePerks137(node,lines){
  if(!lines.length)return;
  const group=el('div');group.style.cssText='flex:0 0 100%;color:#ffd087;font-weight:600';
  for(const line of lines)group.append(el('div',line));
  node.append(group);
 }
 function custodyIndex(rows){
  const byUid=new Map();
  for(const item of rows){
   if(!item.holder||item.absentAt)continue;
   if(!byUid.has(item.uid)||byUid.get(item.uid).at<item.at)byUid.set(item.uid,item);
  }
  return byUid;
 }
 function custodyLabel(row,index){
  if(row.who)return 'Borrowed by '+row.who;
  const item=index.get(row.uid);
  if(item&&item.base===row.base&&(!item.cat||item.cat===row.cat)){
   const name=/^(.+) \[\d+\]$/.exec(item.holder)?.[1];
   if(name&&fresh(item,5))return 'Borrowed by '+name;
   if(row.state!=='in'){
    if(name)return 'Last seen with '+name;
    if(item.holder==='In armory')return fresh(item,5)?'In armory':'Last seen in armory';
   }
  }
  return row.state==='in'?'In armory':'';
 }
 function changedLoanRows(native,stock){
  if(!native)return [];
  const known=custodyIndex(stock?.[native.cat]||[]);
  return native.items.filter(row=>{
   const saved=known.get(row.uid);
   return row.who&&saved?.base===row.base&&
    saved.holder.replace(/\s+\[\d+\]$/,'').toLowerCase()!==row.who.toLowerCase();
  });
 }
 function appendCustody(host,label){
  if(!label)return;
  const line=el('small',label);
  line.style.display='block';host.append(line);
 }
 function availableOnlyFor(actor){
  return get('armoryAvailableOnly',null)?.actor===actor;
 }
 function saveAvailableOnly(actor,on){
  set('armoryAvailableOnly',on?{actor}:null);
 }
 function paint118(){
  const d=nativeRows();
  if(!d||!canRead()||readerId!==report.id){release104();return}
  if(inlineList!==d.list){
   release104();inlineList=d.list;
   bar104=el('div');bar104.dataset.rhq104='bar';
  }
  if(bar104.nextElementSibling!==inlineList)inlineList.before(bar104);
  const live=Boolean(fresh(readerData,5));
  const availableOnly=availableOnlyFor(readerId);
  const due=new Set(live?readerData.borrowed.filter(r=>r.request&&fresh(r,5)).map(r=>r.uid+':'+r.base):[]);
  bar104.replaceChildren(style118());
  function toggle(title,on,fn){
   const b=el('button',title);b.type='button';b.setAttribute('aria-pressed',String(on));
   b.onclick=e=>{e.stopPropagation();if(b.isConnected&&canRead()&&readerId===report.id)fn()};
   bar104.append(b);
  }
  toggle(availableOnly?'Show all':'Available only',availableOnly,()=>{saveAvailableOnly(readerId,!availableOnly);paint118()});
  toggle(missionUse?'Missions on':'Missions off',missionUse,()=>{missionUse=!missionUse;paint118();load111()});
  toggle('Compare gear',false,()=>{previewTab111='Upgrades';reader.open=true;showReader111();reader.scrollIntoView?.({block:'start'})});
  if(!live)bar104.append(el('small','Showing all gear until availability refreshes.'));
  const names=memberOwnerNames();
  const details=new Map();
  for(const item of [...(readerData?.mine||[]),...(readerData?.borrowed||[]),...(readerData?.available||[])]){
   if(item.detail)details.set(item.uid,item.detail);
  }
  for(const detail of readerData?.bonuses||[])details.set(detail.uid,detail);
  const custody=custodyIndex([...(readerData?.all||[]),...(readerData?.mine||[]),
   ...(readerData?.available||[]).map(item=>({...item,holder:'In armory'})),
   ...(readerData?.borrowed||[]).map(item=>({...item,holder:(report.name||'You')+' ['+readerId+']'}))]);
  const labels=new Map((readerData?.labels||[]).map(r=>[r.uid,r]));
  for(const [row,node] of extras104)if(!d.items.some(x=>x.row===row)){
   node.remove();extras104.delete(row);row.classList.remove('rhq104-item','rhq104-hide');
  }
  for(const x of d.items){
   const row=x.row,r=labels.get(x.uid);
   const match=r&&r.base===x.base,ok=live&&match&&x.state==='in'&&openPolicy(policyFor(x),missionUse);
   row.classList.add('rhq104-item');row.classList.toggle('rhq104-hide',live&&availableOnly&&!ok&&!due.has(x.uid+':'+x.base)&&!(locatedPilotItem?.uid===x.uid&&locatedPilotItem.base===x.base));
   let node=extras104.get(row);
   if(!node){node=el('div');node.dataset.rhq104='row';extras104.set(row,node)}
   if(node.parentElement!==row)row.append(node);
   const mine=match&&r.owner===readerId&&!r.request&&readerData.mine.find(y=>y.uid===x.uid&&y.base===x.base&&y.owner===readerId&&!y.request);
   const editable=!!(mine&&live&&fresh(mine,5));
   const focused=node.querySelector('select');
   if(focused&&focused===document.activeElement&&editable&&focused.dataset.item===String(mine.uid)&&focused.dataset.version===String(mine.version)&&focused.value===String(mine.policy))continue;
   node.replaceChildren();
   appendNativePerks137(node,nativePerks137(x,details.get(x.uid)||info[x.uid]));
   if(due.has(x.uid+':'+x.base)){
    const alert=el('strong','Return requested · return in Torn');
    alert.style.color='#ffb3bc';node.append(alert);appendCustody(node,custodyLabel(x,custody));continue;
   }
   if(!match)continue;
   const status=el('strong',(!live?'Last seen · ':'')+(r.request?(live?(custodyLabel(x,custody)==='In armory'?'Confirming return':'Return requested'):'Restricted'):policies[r.policy]));
   status.style.color=!live?'#bbb':r.request||!r.policy?'#ffaabb':r.policy===1?'#ffd087':'#76e3aa';
   const own=el('small',' · '+ownerLabel134(r.owner,readerId,names));
   own.style.color=r.owner==='Faction'?'#ccc':'#d1c5ee';node.append(status,own);appendCustody(node,custodyLabel(x,custody));
   if(mine){
    const select=el('select');
    select.dataset.item=String(mine.uid);select.dataset.version=String(mine.version);select.disabled=!editable;
    select.setAttribute('aria-label','Loan setting for '+mine.name);
    policies.forEach((title,i)=>{const option=el('option',title);option.value=String(i);select.append(option)});
    select.value=String(mine.policy);
    select.onclick=e=>e.stopPropagation();
    select.onchange=e=>{
     e.stopPropagation();
     const policy=Number(select.value);select.value=String(mine.policy);
     const current=readerData?.mine?.find(y=>y.uid===mine.uid&&y.base===mine.base&&y.owner===mine.owner&&y.version===mine.version&&!y.request);
     if(!select.isConnected||!canRead()||readerId!==mine.owner||!policies[policy]||policy===mine.policy)return;
     if(readerBusy||!fresh(readerData,5)||!fresh(current,5)){window.alert('Gear is refreshing. Check the loan setting again before saving.');return}
     if(!nativeRows()?.items.some(y=>y.row===row&&y.uid===mine.uid&&y.base===mine.base))return;
     if(window.confirm('Set '+mine.name+' to '+policies[policy]+'?'))load111([{action:'edit',uid:mine.uid,base:mine.base,version:mine.version,owner:readerId,policy,request:false}]);
    };
    if(editable)status.replaceWith(select);
    else{
     status.textContent='Last seen';
     node.append(select);
     const refresh=el('button',readerBusy?'Refreshing gear…':'Refresh shared gear');
     refresh.type='button';refresh.disabled=readerBusy;
     refresh.onclick=e=>{e.stopPropagation();if(canRead()&&readerId===mine.owner)void load111()};
     node.append(refresh);
    }
   }
  }
 }

 function requestMemberReturn(record,item,borrower){
  const actor=readerId,token=readerToken,session=generation;
  const valid=()=>canRead()&&session===generation&&actor===report.id&&actor===readerId&&record.owner===actor&&token===get('hqToken','');
  const url=HQ_URL.replace('/beta/report','/beta/armory-111')+'?sync=164'+(missionUse?'&mission=1':'');
  return sendMyReturn(record,item,borrower,url,valid,showReader111,result=>{
   if(readerData?.rev>result.rev)return;
   const update=rows=>rows.map(row=>row.uid===record.uid&&row.base===record.base&&row.owner===actor&&row.version===record.version?
    {...row,request:true,policy:0,version:result.rev}:row);
   const cache=get('armoryShared118',null);
   if(cache?.actor===actor&&cache.faction===FACTION&&Array.isArray(cache.mine))set('armoryShared118',{...cache,mine:update(cache.mine)});
   if(fresh(result,5))readerData=result;
   else if(readerData)readerData={...readerData,rev:result.rev,mine:update(readerData.mine)};
   readerMsg='';showConfirmedReturns(result);observeMissionLoans(result);
  });
 }
 function showReader111(){
  if(!reader||!canRead()||readerId!==report.id||readerToken!==get('hqToken',''))return;
  paint118();const b=reader.lastElementChild;b.replaceChildren();
  const due=fresh(readerData,5)&&readerData.borrowed.filter(x=>x.request&&fresh(x,5)).length;
  const caption='Armory Manager'+(due?' · '+due+(due===1?' return requested':' returns requested'):'');
  if(reader.children[0].textContent!==caption)reader.children[0].textContent=caption;
  reader.children[1].hidden=!!readerData&&fresh(readerData,5)&&!readerMsg;
  if(readerMsg)b.append(el('small',readerMsg));
  if(!readerData&&Object.keys(returnLedger().items).length)readerData={at:0,mine:[],labels:[],borrowed:[],available:[],all:[],claims:[]};
  if(!readerData){if(!readerMsg)b.append(el('small','Loading shared gear…'));return}
  if(diagnostic)b.append(el('small','Comparison paused. Refresh and try again.'));
  if(readerData.claims?.length&&!readerData.leader)b.append(el('small',readerData.claims.length===1?'Checking 1 deposit':readerData.claims.length+' deposits being checked'));
  if(!fresh(readerData,5)){
   if(!readerMsg)b.append(el('small',readerData.mine.length?'Last seen · checking shared gear':'Waiting for the next shared refresh.'));
   const loans=el('button',previewTab111==='Borrowed'?'My Gear':'Borrowed');loans.type='button';
   loans.onclick=()=>{if(canRead()&&readerId===report.id){previewTab111=previewTab111==='Borrowed'?'My Gear':'Borrowed';showReader111()}};
   b.append(loans);
   if(previewTab111==='Upgrades'){const mine=el('button','My Gear');mine.type='button';mine.onclick=()=>{previewTab111='My Gear';showReader111()};b.append(mine)}
   if(previewTab111==='Borrowed'){borrowedGear135(b,readerData.borrowed,readerId,memberOwnerNames(),false,false);return}
   if(previewTab111==='Upgrades')previousUpgrades(b);
   if(previewTab111==='My Gear')spareSuggestion(b);
   for(const x of returnedCards(readerData.mine)){
    const card=gearCard114(b,x,x.cat,false,'mine');
    compact120(card,x,false,x);
    myReturnControl(card,x,x,readerId,requestMemberReturn);
   }
  }
  else board111(b,readerData,readerId,false);
 }
 function returnedCards(rows){
  const current=new Map(rows.map(r=>[r.uid,r]));
  for(const item of Object.values(returnLedger().items)){
   const old=current.get(item.uid);
   if(old&&(old.base!==item.base||old.version>item.version||old.at>=item.at&&old.holder!=='In armory'))continue;
   current.set(item.uid,{...old,...item,detail:item.detail||old?.detail,owner:report.id,request:false,holder:'In armory',confirmedReturn:true});
  }
  return [...current.values()];
 }
 function applyMemberGear(data){
  if(readerData?.rev>data.rev)return;
  const changed=showConfirmedReturns(data);
  observeMissionLoans(data);
  if(changed&&readerData&&canRead())showReader111();
  if(reader?.isConnected&&canRead()&&!readerBusy&&(readerData?.rev!==data.rev||readerData?.at!==data.at||
    ['mine','borrowed'].some(key=>JSON.stringify(readerData?.[key])!==JSON.stringify(data[key]))))
   return load111(undefined,true,data);
 }
 async function load111(items,useWarm=false,received=null){
  if(!reader||!canRead()||readerId!==report.id||readerToken!==get('hqToken',''))return;
  if(items&&items.some(x=>x.action!=='deposit')&&!fresh(readerData,5))return;
  if(items?.some(x=>x.action==='deposit'&&x.owner!=='Faction'&&x.owner!==readerId))return;
  if(items?.some(x=>x.action!=='deposit'&&!readerData?.leader&&
    (x.action!=='edit'||x.owner!==readerId||!readerData.mine.some(y=>y.uid===x.uid&&y.base===x.base&&y.owner===readerId&&fresh(y,5)))))return;
  if(readerBusy){
   if(items&&items.every(x=>x.action==='deposit'))queued118.push(items);
   else if(items)readerMsg='Refresh in progress · try again.';
   return;
  }
  const seq=++readerEpoch,actor=readerId,t=readerToken;
  const valid=()=>seq===readerEpoch&&canRead()&&actor===report.id&&get('hqToken','')===t;
  const requestedMission=missionUse;
  readerBusy=true;refresh111=stamp()+minute;
  try{
   const url=HQ_URL.replace('/beta/report','/beta/armory-111')+'?sync=164'+(missionUse?'&mission=1':'');
   const deposit=items?.every(x=>x.action==='deposit');
   const rev=!items?null:readerData?.rev??(await hqRequest('GET',t,undefined,url)).rev;
   if(!valid())return;
   let data;
   if(items){sharedGearRevision++;del('armoryWorker140')}
   try{data=(!items&&received)||(!items&&useWarm&&cachedArmory(t,url))||await hqRequest(items?'POST':'GET',t,items?{op:'marks',items,rev}:undefined,url)}
   catch(err){
    // A background snapshot may advance the revision while Torn confirms the deposit.
    // Never replay an edit or overwrite another depositor's claim.
    if(!deposit||!valid()||err.message!=='HTTP 409')throw err;
    const latest=await hqRequest('GET',t,undefined,url);
    if(!valid()||!Number.isSafeInteger(latest.rev)||latest.rev<=rev)throw err;
    data=await hqRequest('POST',t,{op:'marks',items,rev:latest.rev},url);
   }
   if(!valid())return;
   if(!['available','mine','borrowed','labels','claims'].every(k=>Array.isArray(data[k]))||data.leader&&!Array.isArray(data.all)||
      !Number.isSafeInteger(data.rev))throw Error('Invalid shared gear');
   if(readerData?.rev>data.rev)return;
   showConfirmedReturns(data);readerData=data;readerMsg='';observeMissionLoans(data);if(fresh(data,5))setTimeout(findMissionTarget,0);
   if(fresh(data,5)){
    try{set('armoryShared118',{actor,faction:FACTION,at:data.at,bonuses:data.bonuses||[],mine:data.mine,borrowed:data.borrowed,labels:data.labels||[]})}catch{}
   }else{
    // Keep last-known labels and contributions for display only.
    restore118();
    if(readerData===data)readerData={...data,at:0,available:[],borrowed:[],all:[],leader:false};
   }
   for(const cat of categories){
    const rows=data.available.filter(x=>fresh(data,5)&&!x.request&&x.owner&&x.cat===cat&&fresh(x,5)&&(x.policy===2||missionUse&&x.policy===1)).map(x=>({...x,holder:'In armory'}));
    for(const x of rows)if(x.detail)info[x.uid]=x.detail;
    loaded[cat]={rows,at:data.at,incomplete:true};
   }
   fromCache=true;
   if(expire119)clearTimeout(expire119);
   if(fresh(data,5))expire119=setTimeout(()=>{if(valid())showReader111()},data.at+5*minute-stamp()+1);
  }catch(err){if(valid()){
   for(const cat of categories)delete loaded[cat];
   if(/^HTTP (401|403|404)$/.test(err.message)){readerData=null;queued118=[];del('armoryShared118');release104()}
   else if(readerData)readerData={...readerData,at:0,available:[],leader:false,all:[]};
   readerMsg=items?(err.message==='HTTP 409'?'Gear changed. Refresh and review.':'Changes unconfirmed. Refresh and review.'):'Shared gear unavailable. Tap refresh to retry.'}}
  finally{if(seq===readerEpoch){readerBusy=false;showReader111();if(valid()){if(queued118.length)load111(queued118.shift());else if(requestedMission!==missionUse)load111()}}}
 }
 function syncReader(){
  if(reader&&(readerToken!==get('hqToken','')||readerId!==report?.id||!canRead()||!panel))reset();
  if(!panel||!canRead())return;
  if(!reader){
   reader=el('details');reader.className='hc hq-armory';readerToken=get('hqToken','');readerId=report.id;
   const b=el('button','Refresh shared gear');b.type='button';b.onclick=()=>load111();
   b.hidden=true;const heading=el('summary','Armory Manager');heading.setAttribute('aria-live','polite');
   reader.append(heading,b,el('div'));
   if(typeof window!=='undefined'&&typeof setInterval==='function')poll118=setInterval(()=>{
    if(!document.hidden&&canRead()&&reader?.isConnected&&!pending&&!readerBusy&&stamp()>=refresh111)syncReader();
   },15000);
   restore118();showReader111();reader.ontoggle=()=>{if(reader?.open&&readerData)showReader111()};
  }
  if(reader.parentElement!==panel)panel.append(reader);
  if(!document.hidden&&stamp()>=refresh111&&!pending)load111(undefined,true);
 }
 // Visible faction news identifies a model and a member, never a particular copy.
 const news104=new Map();
 let listener104=null,delay104=0,session104=-1;
 function collect104(){
  if(!document.querySelectorAll||report?.id!==HQ_OWNER||report.faction!==FACTION||!isHQLeader(HQ_OWNER)||!get('key','')||reportKey!==get('key','')||nativeFailed||ocCombatPage()||!isHQFactionPage(location.pathname,location.search,document)){
   news104.clear();return;
  }
  if(session104!==generation){news104.clear();session104=generation}
  for(const p of document.querySelectorAll('#faction-main [role=button] > p')){
   const a=p.firstElementChild,t=p.nextElementSibling;
   if(!p.getClientRects().length||a?.tagName!=='A'||!/^\/?profiles\.php\?XID=\d+$/i.test(a.getAttribute('href'))||t?.tagName!=='TIME'||!p.textContent.startsWith(a.textContent))continue;
   const m=p.textContent.slice(a.textContent.length).trim().match(/^deposited 1x (.{1,120})$/i);
   const when=t.textContent.trim().match(/^(\d\d:\d\d:\d\d)\s*(\d\d\/\d\d\/\d\d)$/);
   if(!m||!when)continue;
   const hint=a.textContent.trim()+' · '+when[2]+' '+when[1]+' TCT';
   news104.set(m[1]+' '+hint,{name:m[1].trim().toLowerCase(),hint});
   if(news104.size>150)news104.delete(news104.keys().next().value);
  }
 }
 // Only Torn submits the transaction. Stage local preferences until the exact copy appears.
 const depositKey='armoryDeposit108',picker108='#faction-armoury .armoury-donate-wrap #inventory-container';
 let picker=null,review=null;
 const selected108=new Map();
 let completeSelection=false;
 function pending108(maxAge=30*minute){
  const b=get(depositKey,null);
  return b?.owner===HQ_OWNER&&Array.isArray(b.items)?b.items.filter(x=>id(x.uid)&&id(x.base)&&[HQ_OWNER,'Faction'].includes(x.owner)&&[0,1,2].includes(x.policy)&&x.at<=stamp()&&stamp()-x.at<maxAge):[];
 }
 function protected108(x){
  if(canRead()){
   const r=fresh(readerData,5)&&readerData.labels?.find(y=>y.uid===x.uid);
   return !!(readerData?.claims?.some(y=>y.uid===x.uid)||r&&(r.base!==x.base||r.owner!==readerId||r.request));
  }
  const r=policyFor(x);
  return localBook()[x.uid]?.base&&localBook()[x.uid].base!==x.base||locked107(r)||r?.owner&&r.owner!==HQ_OWNER;
 }
 function settle108(rows,live=false){
  if(!allowed()||demo||!rows.length)return;
  const records=pending108(7*DAY),book={...localBook()},keep=[];
  let changed=false;
  for(const x of records){
   if(stamp()-x.at>=30*minute){keep.push(x);continue}
   const matches=rows.filter(y=>y.uid===x.uid);
   if(matches.length!==1||matches[0].base!==x.base||(!live&&!(matches[0].at>x.at&&matches[0].at<=stamp()))){keep.push(x);continue}
   if(protected108(x)||policyFor(x)?.at>=x.at)continue;
   book[x.uid]={...x,version:policyFor(x)?.version||0,by:HQ_OWNER,local:true,request:false,donated:false,at:stamp()};
   changed=true;
  }
  if(changed){set(localKey,{owner:HQ_OWNER,items:book});display116(book,live?rows:[]);queue111()}
  if(keep.length!==records.length)set(depositKey,{owner:HQ_OWNER,items:keep});
  return changed;
 }
 function pick108(box){
  const row=box.closest('li[data-group="child"]'),img=row?.querySelector('.title-wrap img[alt],.thumbnail img[alt]');
  const uid=Number(box.id.match(/-(\d+)$/)?.[1]),base=Number(img?.getAttribute('src')?.match(/\/items\/(\d+)\//)?.[1]);
  if(!id(uid)||!id(base)||!img.alt||!row.getAttribute('data-reactid')?.endsWith('$'+uid))return;
  if(box.checked)selected108.set(uid,{uid,base,name:img.alt});
  else selected108.delete(uid);
  return uid;
 }
 const amount108='input[type=checkbox][name=amount]';
 function event108(e){
  if(!(allowed()||canRead())||demo||!picker?.isConnected||e.target.closest('[data-rhq104]'))return;
  if(e.target.matches(amount108)){pick108(e.target);return}
  const b=e.target.closest('input[type=submit],button,a,[role=button],.clear-all'),title=(b?.value||b?.textContent||e.target.textContent||'').trim();
  if(/^(cancel|clear all)$/i.test(title)){clear108();return}
  if(/^deposit$/i.test(title)&&b){
   const checked=[...picker.querySelectorAll(amount108+':checked')];
   const ids=new Set(checked.map(pick108));
   completeSelection=checked.length>0&&!ids.has(undefined)&&ids.size===checked.length&&
    ids.size===selected108.size&&[...selected108.keys()].every(uid=>ids.has(uid));
   return;
  }
  if(!review||!b||review.btn!==b||b.disabled||!review.host.isConnected)return;
  const drafts=review.items.filter(x=>x.owner&&!protected108(x)).map(({uid,base,name,owner,policy})=>({uid,base,name,owner,policy,at:stamp()}));
  if(canRead()){
   if(review.sent||readerId!==report.id||readerToken!==get('hqToken',''))return;
   review.sent=true;
   if(drafts.some(x=>x.owner===readerId)){previewTab111='My Gear';previewFilter111=''}
   if(drafts.length)load111(drafts.map(({uid,base,owner,policy})=>({uid,base,owner,policy,action:'deposit'})));
   selected108.clear();return
  }
  const rest=pending108(7*DAY).filter(x=>!review.items.some(y=>y.uid===x.uid));
  set(depositKey,{owner:HQ_OWNER,items:rest.concat(drafts)});
  if(drafts.length){
   scheduleDepositCheck();
   if(drafts.some(x=>x.owner===HQ_OWNER)){view=1;filter=''}
   draw();
  }
  selected108.clear();
 }
 function clear108(){
  review?.host.remove();review=null;selected108.clear();completeSelection=false;
 }
 function detach108(){
  for(const type of ['change','click'])picker?.removeEventListener(type,event108,true);
  clear108();picker=null;
 }
 function matchDepositCopies(selected,rows,complete){
  return selected.filter(item=>{
   const copies=rows.filter(r=>r.base===item.base&&r.name===item.name);
   const peers=selected.filter(r=>r.base===item.base);
   const named=copies.filter(r=>id(r.uid)&&r.uid!==item.base);
   if(named.filter(r=>r.uid===item.uid).length===1)return true;
   if(copies.length!==peers.length||!peers.every(r=>r.name===item.name))return false;
   if(!complete&&peers.length!==1)return false;
   const ids=new Set(named.map(r=>r.uid));
   return ids.size===named.length&&named.every(r=>peers.some(p=>p.uid===r.uid));
  });
 }
 function deposit108(){
  if(!document.querySelectorAll||typeof MutationObserver==='undefined')return;
  const next=!demo&&[...document.querySelectorAll(picker108)].find(x=>x.getClientRects().length);
  if(picker!==next){
   detach108();picker=next;
   if(!picker)return;
   for(const type of ['change','click'])picker.addEventListener(type,event108,true);
   picker.querySelectorAll(amount108+':checked').forEach(pick108);
  }
  if(!picker)return;
  const btn=[...picker.querySelectorAll('input[type=submit],button,a,[role=button]')].find(b=>/^confirm$/i.test((b.value||b.textContent).trim())&&b.getClientRects().length);
  if(!btn){if(review)clear108();return}
  if(review?.btn===btn&&review.host.isConnected)return;
  review?.host.remove();
  const items=[],images=[...picker.querySelectorAll('img[alt]')].filter(i=>i.getClientRects().length);
  const groups=new Map();
  for(const img of images){
   const row=img.closest('li,tr,.title-wrap')||img,base=Number(img.getAttribute('src')?.match(/\/items\/(\d+)\//)?.[1]);
   if(!id(base)||groups.has(row))continue;
   const uid=Number(row.getAttribute('data-reactid')?.match(/\$(\d+)$/)?.[1]);
   groups.set(row,{uid,base,name:img.alt});
  }
  const selected=[...selected108.values()];
  for(const x of matchDepositCopies(selected,[...groups.values()],completeSelection)){
   items.push({...x,owner:null,policy:null});
  }
  if(!items.length&&!selected108.size)return;
  const host=el('div');host.dataset.rhq104='deposit';host.className='rhq108';
  host.append(el('style',`
   .rhq108{clear:both;box-sizing:border-box;padding:0 10px;background:#202125;border:1px solid #424349;border-radius:10px;color:#fafafa;text-align:left;font:14px/1.35 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;text-shadow:none}
   .rhq108 section{display:block;padding:10px 0}
   .rhq108 section+section{border-top:1px solid #414249}
   .rhq108 .rhq-item{display:flex;align-items:center;gap:7px;margin-bottom:8px;font-weight:650;overflow-wrap:anywhere}
   .rhq108 .rhq-item:before{content:"HQ";font:bold 11px/19px sans-serif;background:#492c35;color:#ffafba;padding:0 5px;border-radius:5px}
   .rhq108 .rhq-item span{margin-left:auto;color:#b5b6bf;font:12px/1.4 sans-serif;font-variant-numeric:tabular-nums}
   .rhq108 [role=group]{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px}
   .rhq108 [role=group]+[role=group]{grid-template-columns:repeat(3,minmax(0,1fr));margin-top:6px}
   .rhq108 [role=group][hidden],.rhq108 .rhq-note[hidden]{display:none}
   .rhq108 [role=group] button{appearance:none;box-sizing:border-box;min-width:0;width:100%;min-height:44px;height:auto;margin:0;padding:4px 2px;border:1px solid transparent;border-radius:7px;background:#303136;color:#dddde3;font:500 13px/1.25 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;white-space:normal;text-transform:none;text-shadow:none;cursor:pointer}
   .rhq108 [role=group] button[aria-pressed=true]{font-weight:650;color:#fff;background:#892b40;border-color:#ec7186}
   .rhq108 [role=group] button[data-use="2"][aria-pressed=true]{color:#97f2c3;background:#164234;border-color:#47bc89}
   .rhq108 [role=group] button[data-use="1"][aria-pressed=true]{color:#ffdb87;background:#49391f;border-color:#d8a448}
   .rhq108 [role=group] button[data-use="0"][aria-pressed=true]{color:#ffb3bc;background:#502830;border-color:#e47182}
   .rhq108 button[aria-pressed=true]:before{content:"✓ ";font-weight:bold}
   .rhq108 button:focus-visible{outline:2px solid white;outline-offset:1px}
   .rhq108 .rhq-note{padding:8px 0;border-top:1px solid #414249;color:#c7c8d0;font-size:12px;line-height:1.4}
  `));
  const note=el('div',canRead()?'Confirm to submit your choices for review. Only selected items are shared.':'HQ checks your deposit automatically while the armory is open. Personal items appear in My Gear.');
  note.className='rhq-note';note.hidden=true;
  for(const x of items){
   const section=el('section');host.append(section);
   const detail=info[x.uid];
   const bonus=detail?.base===x.base&&detail.perks?.map(b=>b.name+' '+b.value).join(', ');
   const title=el('div',bonus?x.name+' · '+bonus:x.name);title.className='rhq-item';title.append(el('span','#'+x.uid));section.append(title);
   if(protected108(x)){section.append(el('div','Protected · Review in Armory.'));continue}
   function group(label){
    const bar=el('div');bar.setAttribute('role','group');bar.setAttribute('aria-label',label+' for '+x.name+' #'+x.uid);section.append(bar);return bar;
   }
   const owner=group('Ownership'),use=group('Lending');
   function repaint(){
    use.hidden=!x.owner;
    note.hidden=!items.some(i=>i.owner);
    for(const b of owner.children)b.setAttribute('aria-pressed',String(b.dataset.owner===String(x.owner)));
    for(const b of use.children)b.setAttribute('aria-pressed',String(b.dataset.use===String(x.policy)));
   }
   for(const [value,label] of [['Faction','Give to faction'],[report.id,'Keep mine']]){
    const b=control104(owner,label,()=>{
     x.owner=x.owner===value?null:value;
     x.policy=!x.owner?null:x.owner==='Faction'?2:0;
     repaint();
    });
    b.dataset.owner=String(value);
   }
   for(const p of [2,1,0]){
    const b=control104(use,policies[p],()=>{if(x.owner){x.policy=p;repaint()}});
    b.dataset.use=String(p);
   }
   repaint();
  }
  if(items.length!==selected108.size)host.append(el('div','Could not match every copy. Mark unmatched gear in Armory.'));
  host.append(note);
  const anchor=btn.closest('.items-footer,.btn-wrap')||btn.closest('.btn')||btn;
  anchor.parentNode.insertBefore(host,anchor);
  review={btn,host,items};
 }
 function watch104(){
  if(typeof MutationObserver==='undefined'||!document.querySelectorAll)return;
  const owner=report?.id===HQ_OWNER&&report.faction===FACTION&&location.pathname==='/factions.php'&&!nativeFailed&&isHQLeader(HQ_OWNER)&&isHQFactionPage(location.pathname,location.search,document)&&!ocCombatPage();
  if(!owner&&!canRead()){listener104?.disconnect();listener104=null;news104.clear();return}
  if(!listener104){
   listener104=new MutationObserver(changes=>{
    if(delay104||!changes.some(c=>!c.target.closest?.('[data-rhq104],.rrr-panel')&&[...c.addedNodes,...c.removedNodes].some(n=>!n.matches?.('[data-rhq104]')&&(c.target.closest?.('#faction-main,#faction-armoury')||n.matches?.('#faction-main,#faction-armoury')||n.querySelector?.('#faction-main,#faction-armoury')))))return;
    delay104=setTimeout(()=>{delay104=0;sync()},180);
   });
   listener104.observe(document.body,{childList:true,subtree:true});
  }
  if(owner)collect104();
 }
 // Owner-only deposit leads. News is model-level evidence, never a UID binding.
 const newsKey='armoryNews105';
 let readingNews=false,retryNews=0,newsStatus='',newsVersion=0,leads=new Map();
 function parseDeposit(event){
  if(!id(event?.timestamp)||typeof event.text!=='string'||event.text.length>4096)return null;
  const text=event.text.replace(/<[^>]*>/g,'').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/&#0?39;|&apos;/gi,"'").replace(/\s+/g,' ').trim();
  const m=text.match(/^([A-Za-z0-9_-]{1,32})(?:\s*\[\d+\])? deposited ([1-9][\d,]*)x (.{1,120}?)(?: to (?:the )?faction armory)?\.?$/i);
  if(!m)return null;
  const profile=event.text.split(/ deposited /i)[0].match(/profiles\.php\?XID=(\d+)\b/i);
  return {at:event.timestamp,actor:m[1],player:profile?Number(profile[1]):0,model:m[3].trim().toLowerCase(),qty:m[2]};
 }
 function cacheNews(){
  const c=get(newsKey,null);
  return c?.owner===HQ_OWNER&&c.faction===FACTION&&Array.isArray(c.entries)?c:{entries:[]};
 }
 function indexNews(entries){
  leads=new Map();
  for(const d of entries){
   if(!leads.has(d.model))leads.set(d.model,new Map());
   const group=leads.get(d.model),key=d.player||d.actor.toLowerCase();
   if(!group.has(key))group.set(key,d);
  }
  newsVersion++;
 }
 async function refreshNews(){
  if(!inlineList||!allowed()||demo||document.hidden||readingNews||stamp()<retryNews)return;
  const cache=cacheNews();
  if(!newsVersion){indexNews(cache.entries);newsStatus=cache.limited?"Recent deposits only":"";schedule104()}
  if(!autoOn()||fresh(cache,15)||pending||busy104||loading||autoBusy||paused!==null)return;
  const e=epoch,g=generation,k=reportKey;
  const valid=()=>e===epoch&&g===generation&&k===reportKey&&allowed()&&inlineList?.isConnected&&!demo&&!document.hidden&&autoOn();
  readingNews=true;retryNews=stamp()+minute;newsStatus='Checking deposit history…';schedule104();
  const entries=cache.entries.slice(),seen=new Set(),known=cache.newest||0;
  let cursor='',newest=known,limited=false;
  try{
   for(let page=0;page<10;page++){
    if(page)await new Promise(resolve=>setTimeout(resolve,2500));
    if(!valid()||pending||busy104||loading||autoBusy)return;
    const result=await api('/v2/faction/news?cat=armoryDeposit&limit=100&sort=DESC'+(cursor?'&nanostamp='+encodeURIComponent(cursor):''),k);
    if(!valid())return;
    if(!Array.isArray(result.news))throw Error();
    let prior=false;
    for(const event of result.news){
     if(!id(event.timestamp))continue;
     newest=Math.max(newest,event.timestamp);
     if(event.timestamp<known)prior=true;
     const d=parseDeposit(event);if(d)entries.push(d);
    }
    cursor=result._metadata?.nanostamp;
    limited=false;
    if(prior||!result.news.length||result._metadata?.links?.prev===null)break;
    if(!cursor&&result.news.length<100)break;
    limited=true;
    if(typeof cursor!=='string'||!/^\d{1,24}$/.test(cursor)||seen.has(cursor))break;
    seen.add(cursor);
   }
   const rows=[...new Map(entries.map(d=>[JSON.stringify(d),d])).values()].sort((a,b)=>b.at-a.at).slice(0,1000);
   if(!valid())return;
   set(newsKey,{owner:HQ_OWNER,faction:FACTION,entries:rows,at:stamp(),newest,limited});
   indexNews(rows);retryNews=stamp()+15*minute;
   newsStatus=limited?'Recent deposits only':'';
  }catch{if(valid()){newsStatus='Deposit lookup unavailable · check faction API access';retryNews=stamp()+5*minute}}
  finally{readingNews=false;if(newsStatus==='Checking deposit history…')newsStatus='';if(valid()){paint104();maintain()}}
 }
 function depositChoices(host,x,r,names){
  const matches=leads.get(x.name.trim().toLowerCase());
  if(!matches?.size)return false;
  host.append(el('small',(matches.size>1?'Multiple depositors':'Possible depositor')+' · model match only, no UID. Confirm only if this copy is theirs.'));
  const group=el('details');group.append(el('summary','More depositors'));
  let i=0;
  for(const d of matches.values()){
   const dest=i++<3?host:group;
   const member=d.player?names.has(d.player)&&d.player:[...names].find(([key,name])=>name.toLowerCase()===d.actor.toLowerCase())?.[0];
   const label=(names.get(member)||d.actor)+' · '+d.qty+'x · '+new Date(d.at*1000).toISOString().slice(0,16).replace('T',' ')+' TCT';
   if(!r&&member)control104(dest,'Confirm '+label,()=>change104([x],'assign',member));
   else dest.append(el('small',label));
  }
  if(i>3)host.append(group);
  return true;
 }
 // Native Torn rows. The image wrapper carries the unique armory ID and the
 // model ID. Do not substitute a model, row index, borrower or name for a UID.
 const localKey='armoryMarks104',nativeList='#faction-armoury .armoury-tabs:not([aria-hidden="true"]) ul.item-list';
 let paintBook104=null;
 const localBook=()=>{if(paintBook104)return paintBook104;const b=get(localKey,null);return b?.owner===HQ_OWNER?b.items||{}:{}};
 const marked=x=>{const r=localBook()[x.uid];return r&&r.base===x.base?r:null};
 const policyFor=x=>canRead()?(fresh(readerData,5)?readerData.available.find(y=>y.uid===x.uid&&y.base===x.base&&fresh(y,5)):null):marked(x)||reviewFor(x);
 const openPolicy=(r,mission)=>!!r?.owner&&!conflicts111.includes(r.uid)&&!r.request&&(r.policy===2||mission&&r.policy===1);
 function nativeRows(){
  if(!document.querySelectorAll||!(allowed()||canRead())||demo)return null;
  const lists=[...document.querySelectorAll(nativeList)].filter(l=>l.getClientRects().length&&l.closest('.armoury-weapons-wrap,.armoury-armour-wrap,.armoury-armor-wrap'));
  if(lists.length!==1)return null;
  const list=lists[0],items=[],seen=new Set(),bad=new Set();
  const cat=list.closest('.armoury-weapons-wrap')?'weapons':'armor';
  for(const row of list.children){
   if(row.tagName!=='LI')continue;
   const box=row.querySelector(':scope > .img-wrap'),uid=Number(box?.getAttribute('data-armoryid')),base=Number(box?.getAttribute('data-itemid'));
   const name=row.querySelector(':scope > .name')?.textContent.trim();
   if(!id(uid))continue;
   if(seen.has(uid))bad.add(uid);
   seen.add(uid);
   const checks=[...row.querySelectorAll('input[type=checkbox]')].filter(n=>!n.closest('[data-rhq104]'));
   if(!name||!id(base)||checks.some(c=>c.id&&!c.id.endsWith('-'+uid)))continue;
   const who=row.querySelector(':scope > .loaned a')?.textContent.trim();
   const action=row.querySelector(':scope > .item-action a')?.getAttribute('aria-label')||'';
   const state=who?'out':/Action:\s*Loan\s*$/i.test(action)?'in':'unknown';
   items.push({row,uid,base,name,who,state,cat});
  }
  return {list,cat,items:items.filter(x=>!bad.has(x.uid))};
 }
 let barKey104='',inlineList=null,bar104=null,observer104=null,queued104=0,manage104=false,feedback104='',busy104=false;
 const picks104=new Set(),extras104=new Map();
 function release104(){
  observer104?.disconnect();observer104=null;
  if(queued104)clearTimeout(queued104);
  queued104=0;
  for(const [row,extra] of extras104){
   extra.remove();row.classList.remove('rhq104-item','rhq104-hide','rhq104-up');
  }
  barKey104='';extras104.clear();bar104?.remove();bar104=inlineList=null;
  manage104=busy104=false;feedback104='';picks104.clear();
 }
 function schedule104(){
  if(!queued104&&root&&typeof MutationObserver!=='undefined')queued104=setTimeout(()=>{queued104=0;paint104()},100);
 }
 function control104(host,title,fn,on=false){
  const b=el('button',title);b.type='button';b.setAttribute('aria-pressed',String(on));
  b.onclick=e=>{e.preventDefault();e.stopPropagation();if((allowed()||canRead()&&b.closest('.rhq108'))&&!demo&&b.isConnected)fn()};
  host.append(b);return b;
 }
 function roster104(){
  const saved=get('sharedHQ',null),map=new Map([[HQ_OWNER,report.name||'Me']]);
  if(saved?.owner===HQ_OWNER&&Array.isArray(saved.roster))for(const m of saved.roster)if(id(m.id)&&m.name)map.set(m.id,m.name);
  return map;
 }
 const playerOwned107=x=>id(policyFor(x)?.owner);
 const locked107=r=>r?.request||r?.owner==='Faction'&&r.donated!==false;
 const visible107=x=>x.row.getClientRects().length&&getComputedStyle(x.row).visibility==='visible';
 function select107(mode){
  const current=nativeRows();
  if(!manage104||!current||current.list!==inlineList)return;
  const visible=current.items.filter(visible107);
  if(mode==='clear')picks104.clear();
  if(mode==='all'){
   picks104.clear();
   for(const x of visible)picks104.add(x.uid);
  }
  if(mode==='locked')for(const x of current.items)if(locked107(policyFor(x)))picks104.delete(x.uid);
  if(mode==='exclude')for(const x of current.items)if(playerOwned107(x))picks104.delete(x.uid);
  feedback104='';paint104(true);
 }
 function change104(items,action,value){
  if(!allowed()||!items.length||busy104)return;
  const names=roster104(),snapshot=localBook(),updated={...snapshot};
  const fail=t=>{feedback104=t;paint104(true)};
  let title='';
  for(const x of items){
   const old=policyFor(x);
   if(snapshot[x.uid]&&snapshot[x.uid].base!==x.base)return fail('Model conflict. Check this UID in Torn.');
   const r={uid:x.uid,base:x.base,by:HQ_OWNER,version:old?.version||0,owner:old?.owner||0,policy:old?.policy||0,request:!!old?.request,donated:old?.owner==='Faction'&&old.donated!==false,at:stamp(),local:true};
   if(action==='assign'){
    if((value!=='Faction'&&!names.has(value))||r.donated||r.request)return fail('Check owner and pending returns first.');
    // Re-selecting faction ownership must preserve exceptions, including in mixed batches.
    if(value==='Faction'){
     if(r.owner!=='Faction')r.policy=2;
     title='Faction owned · New assignments are Free to use. Existing faction gear keeps its lending settings.';
    }else{
     r.policy=0;
     title='Confirm ownership · '+names.get(value)+' · lending starts blocked. Deposits alone do not identify a copy.';
    }
    r.owner=value;
   }else if(action==='policy'){
    if(!r.owner||r.request||!policies[value])return fail('Assign ownership and clear return requests first.');
    r.policy=value;title=policies[value];
   }else if(action==='donate'){
    if(r.owner!==HQ_OWNER||r.request||x.state!=='in')return fail('Donate only your own available gear.');
    r.owner='Faction';r.donated=true;r.policy=2;title='Permanently mark as faction property and free to use in this HQ ledger';
   }else if(action==='request'||action==='cancel'){
    if(!r.owner||(action==='request'?x.state!=='out'||r.request:!r.request))return fail('Select assigned, loaned gear for a return request.');
    r.request=action==='request';if(r.request)r.policy=0;
    title=r.request?'Flag return when finished and block new loans':'Clear return flag and keep lending blocked';
   }else return;
   updated[x.uid]=r;
  }
  if(action==='assign'&&value==='Faction'){
   const personal=items.filter(playerOwned107);
   if(personal.length)title='Reassign '+personal.length+' player-owned item(s) to the faction? '+[...new Set(personal.map(x=>names.get(policyFor(x).owner)||'#'+policyFor(x).owner))].join(', ')+'\n'+title;
  }
  const detail=items.map(x=>label(x)).join('\n');
  if(!window.confirm(title+' · '+items.length+'\n'+detail+'\nHQ only. No Torn transfer or borrower message.'))return;
  const now=nativeRows();
  if(!allowed()||!now||now.list!==inlineList||items.some(x=>!now.items.some(y=>y.row===x.row&&(!manage104||visible107(y))&&y.uid===x.uid&&y.base===x.base&&y.state===x.state&&y.who===x.who)))return fail('List changed. Select again.');
  if(JSON.stringify(snapshot)!==JSON.stringify(localBook()))return fail('Records changed. Recheck selection.');
  set(localKey,{owner:HQ_OWNER,items:updated});display116(updated,items);queue111();
  feedback104='Marked '+items.length;picks104.clear();manage104=false;
  paint104(true);if(root?.open)draw();
 }
 function actions104(host,items){
  const records=items.map(policyFor);
  if(records.every(r=>!locked107(r))){
  const names=roster104(),picker=el('select');picker.setAttribute('aria-label','Assign owner');
  for(const [key,name] of [['Faction','Faction owned'],...names]){const o=el('option',name);o.value=String(key);picker.append(o)}
  if(!manage104&&items.length===1&&names.has(records[0]?.owner))picker.value=String(records[0].owner);
  host.append(picker);
  control104(host,'Assign owner',()=>change104(items,'assign',picker.value==='Faction'?'Faction':Number(picker.value)));
  }
  if(records.every(r=>r?.owner&&!r.request))for(const [i,title] of policies.entries())control104(host,title,()=>change104(items,'policy',i));
  if(records.every(r=>r?.owner)&&items.every(x=>x.state==='out'&&!policyFor(x)?.request))control104(host,'Request return',()=>change104(items,'request'));
  if(items.every(x=>policyFor(x)?.request))control104(host,'Clear return flag',()=>change104(items,'cancel'));
  if(items.every(x=>x.state==='in'&&policyFor(x)?.owner===HQ_OWNER))control104(host,'Donate permanently',()=>change104(items,'donate'));
 }
 function upgrade104(x){
  if(x.state!=='in'||!openPolicy(policyFor(x),missionUse)||!fresh(equipped,5)||equipped.incomplete)return '';
  const found=loaded[x.cat]?.rows.find(y=>y.uid===x.uid&&y.base===x.base);
  const f=found?.slot==='Armor'?{...found,slot:'Defensive'}:found;
  if(!f||partial[x.cat]||!fresh(f,5)||disputed(f)||f.holder!=='In armory'||!slots.includes(f.slot))return '';
  const gear=slots.flatMap(c=>loaded[c]?.rows||[]);
  if(!slots.every(c=>fresh(loaded[c],5)&&!loaded[c].incomplete&&!partial[c])||
     new Set(gear.map(y=>y.uid)).size!==gear.length||
     equipped.rows.some(y=>['Weapon',...slots].includes(y.slot)&&!gear.some(z=>z.equipped&&z.base===y.base&&z.uid===y.uid))||
     gear.some(y=>y.equipped&&!equipped.rows.some(z=>y.uid===z.uid)))return '';
  const detail=y=>info[y.uid]?.base===y.base&&fresh(info[y.uid],60)?{...info[y.uid],name:y.name,slot:y.slot}:null;
  const candidate=detail(f),peers=gear.filter(y=>y.equipped&&y.slot===f.slot).map(detail);
  if(!candidate||!peers.every(Boolean)||candidate.perks.some(b=>!Number.isFinite(b.value)))return '';
  if(f.slot==='Defensive'&&peers.some(y=>y.name===candidate.name&&y.base!==candidate.base))return '';
  const same=peers.filter(y=>f.slot!=='Defensive'||y.base===f.base&&y.name===candidate.name);
  // Require same armor piece to preserve set and coverage. Never silently trade a perk away.
  if([candidate,...same].some(y=>!stats(y).every(Number.isFinite)||y.perks.some(b=>!b.name)))return '';
  if(!same.length||same.some(y=>y.uid===candidate.uid||y.perks.some(b=>!Number.isFinite(b.value)||!candidate.perks.some(k=>k.name===b.name&&Number.isFinite(k.value)&&k.value>=b.value))))return '';
  if(focus&&!candidate.perks.some(b=>b.name===focus&&b.value>0))return '';
  const gain=candidate.perks.find(b=>(!focus||focus===b.name)&&Number.isFinite(b.value)&&b.value>0&&same.every(y=>stats(y).every((n,i)=>Number.isFinite(n)&&Number.isFinite(stats(candidate)[i])&&stats(candidate)[i]>=n)&&!y.perks.some(k=>k.name===b.name&&k.value>=b.value)));
  if(gain)return 'Stronger '+gain.name;
  const why=compare(candidate,peers,focus);
  return why==='Stat upgrade'||why.startsWith('Stronger')?why:'';
 }
 async function compare104(){
  if(root&&allowed()){
   view=0;root.open=true;draw();root.scrollIntoView?.({block:'start'});
  }
  if(busy104||pending||loading||autoBusy)return;
  const e=epoch;busy104=true;feedback104='Comparing gear…';paint104(true);
  try{
   diagnostic='';if(!categories.every(c=>fresh(loaded[c],5)&&!partial[c]))await read(false,true);
   if(e!==epoch||!allowed()||diagnostic||!nativeRows())return;
   await read(true);
  }finally{if(e===epoch){busy104=false;feedback104=diagnostic||(!fresh(equipped,5)?'Comparison paused. See scan details.':'Compared recent gear · green marks show upgrades.');paint104(true)}}
 }
 function paint104(force=false){
  try{paintBook104=localBook();render104(force)}catch{release104()}finally{paintBook104=null}
 }
 function render104(force){
  if(!root||!allowed()||demo||!isHQFactionPage(location.pathname,location.search,document)){release104();return}
  const data=nativeRows();
  if(!data){release104();return}
  const {list,items}=data;remember114(data);
  const custody=custodyIndex(shared?.snapshot?.[data.cat]||[]);
  if(settle108(items,true)){paintBook104=get(localKey,null).items;force=true}
  if(list!==inlineList){
   release104();inlineList=list;
   bar104=el('div');bar104.dataset.rhq104='bar';bar104.addEventListener('click',e=>e.stopPropagation());list.before(bar104);
   observer104=new MutationObserver(schedule104);
  }
  observer104.disconnect();
  try{
   if(bar104.nextElementSibling!==list)list.before(bar104);
   for(const [row,extra] of extras104)if(!items.some(x=>x.row===row)||extra.parentElement!==row){
    extra.remove();row.classList.remove('rhq104-item','rhq104-hide','rhq104-up');extras104.delete(row);
   }
   for(const uid of picks104)if(!items.some(x=>x.uid===uid&&(!manage104||visible107(x))))picks104.delete(uid);
   const actor=report.id,hide104=!manage104&&availableOnlyFor(actor);
   const names=roster104(),chosen=items.filter(x=>picks104.has(x.uid));
   const key=JSON.stringify([items.map(x=>[x.uid,x.base,x.state,x.who,manage104&&policyFor(x)?.owner]),[...picks104],manage104,hide104,missionUse,feedback104,syncText111,newsStatus,shared?.rev,pending,loading,busy104,autoOn(),[...names]]);
   if(force||barKey104!==key){
    barKey104=key;bar104.replaceChildren();bar104.style.position=manage104?'sticky':'static';bar104.style.top='0';bar104.style.zIndex='5';
    bar104.append(style118());
    control104(bar104,manage104?'Done ('+chosen.length+')':'Manage gear',()=>{manage104=!manage104;picks104.clear();feedback104='';paint104(true)},manage104);
    if(!manage104){
     control104(bar104,hide104?'Show all':'Available only',()=>{if(allowed()&&report.id===actor){saveAvailableOnly(actor,!hide104);paint104(true)}},hide104);
     control104(bar104,missionUse?'Missions on':'Missions off',()=>{missionUse=!missionUse;paint104(true)},missionUse);
     control104(bar104,pending||loading||busy104?'Updating…':'Compare gear',compare104);
    }
    if(manage104){
     control104(bar104,'Select all',()=>select107('all'));
     if(chosen.length)control104(bar104,'Clear selection',()=>select107('clear'));
     const personal=chosen.filter(playerOwned107).length;
     if(personal)control104(bar104,'Uncheck player-owned ('+personal+')',()=>select107('exclude')).className='rhq107-personal';
     const locked=chosen.filter(x=>locked107(policyFor(x))).length;
     if(locked)control104(bar104,'Uncheck locked ('+locked+')',()=>select107('locked'));
     if(chosen.length)actions104(bar104,chosen);
    }
    if(newsStatus)bar104.append(el('small',newsStatus));
    bar104.append(el('small',(feedback104||'HQ · '+items.length+' matched')+' · '+(syncText111||'Local marks')));
   }
   for(const x of items){
    const {row,uid}=x,r=policyFor(x),up=upgrade104(x),can=x.state==='in'&&openPolicy(r,missionUse);
    row.classList.add('rhq104-item');row.classList.toggle('rhq104-hide',hide104&&!can&&!(locatedPilotItem?.uid===uid&&locatedPilotItem.base===x.base));
    row.classList.toggle('rhq104-up',!!up);
    let extra=extras104.get(row);
    if(!extra){extra=el('div');extra.dataset.rhq104='row';extra.addEventListener('click',e=>e.stopPropagation());row.append(extra);extras104.set(row,extra)}
    const own=r?.owner==='Faction'?'Faction owned':names.get(r?.owner)||('#'+r?.owner);
    const locationText=custodyLabel(x,custody);
    const title=(up?'↑ Upgrade · ':'')+(r?.owner?(r.request?(locationText==='In armory'?'Confirming return':'Return requested'):policies[r.policy])+' · '+own:r?'Disputed':leads.has(x.name.toLowerCase())?'HQ · Deposits':'HQ');
    const locationLabel=locationText;
    const selected=picks104.has(uid),signature=JSON.stringify([locationLabel,uid,x.base,x.name,title,manage104,selected,x.state,x.who,can,news104.size,selected&&!manage104?[newsVersion,newsStatus]:0]);
    if(!force&&extra.dataset.key===signature)continue;
    extra.replaceChildren();extra.dataset.key=signature;appendNativePerks137(extra,nativePerks137(x,info[uid]));
    const pick=()=>{if(!allowed()||!row.isConnected||!nativeRows()?.items.some(y=>y.row===row&&y.uid===uid&&y.base===x.base))return;if(selected)picks104.delete(uid);else{if(!manage104)picks104.clear();picks104.add(uid)}feedback104='';paint104(true)};
    if(manage104){
     const c=control104(extra,selected?'☑':'☐',pick,selected);c.setAttribute('role','checkbox');c.setAttribute('aria-checked',String(selected));c.setAttribute('aria-label','HQ select '+label(x));
    }
    const b=control104(extra,title,pick,selected);
    if(id(r?.owner)){
     const badge=el('span','Player owned · '+own);badge.className='rhq107-personal';
     b.textContent=title.slice(0,-own.length-3);
     b.append(badge);
    }
    b.setAttribute('aria-label',(id(r?.owner)?b.firstChild.textContent+' · Player owned · '+own:title)+' · '+label(x));
    appendCustody(extra,locationLabel);
    b.style.color=up?'#66ffa6':!r?'#ffbbc3':r.request||!r.policy?'#ff939e':r.policy===1?'#ffd181':'#7be4ac';
    if(selected&&!manage104){
     extra.append(el('small',label(x)+' · '+(x.who?'Borrowed by '+x.who:x.state==='in'?'In armory':'Check availability')+' · '+(syncText111||'Local')));
     const hints=[...news104.values()].filter(n=>n.name===x.name.toLowerCase()).slice(0,3);
     if(!depositChoices(extra,x,r,names))extra.append(el('small',hints.length?'Possible deposits · model only, UID unknown · '+hints.map(n=>n.hint).join(' / '):newsStatus||(!autoOn()?'Enable Auto refresh in Owner sync for deposit clues.':'No matching deposit in recent news.')));
     actions104(extra,[x]);
    }
   }
  }finally{
   observer104.observe(list.parentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['data-armoryid','data-itemid','aria-hidden','aria-label','id']});
  }
 }
 let autoBusy=false,nextAuto=0,memberPreview=false,nextDepositCheck=0;
 let depositTimer=0;
 function scheduleDepositCheck(){
  if(depositTimer||!allowed()||demo||memberPreview||document.hidden||paused!==null||!pending108().length)return;
  depositTimer=setTimeout(async()=>{
   depositTimer=0;
   if(!allowed()||demo||memberPreview||document.hidden||paused!==null||!pending108().length)return;
   if(!pending&&!loading&&!autoBusy&&!busy104&&!readingNews&&stamp()>=nextDepositCheck){
    nextDepositCheck=stamp()+minute;
    await read(false,true,true);
   }
   scheduleDepositCheck();
  },Math.max(3000,nextDepositCheck-stamp()));
 }
 const autoOn=()=>get('armoryAuto103',true)===true;
 const active=()=>allowed()&&(root?.open||inlineList)&&!demo&&!document.hidden&&autoOn()&&paused===null&&!!get('hqToken','');
 async function maintain(){
  if(!active()||pending||loading||autoBusy||readingNews||stamp()<nextAuto)return;
  const e=epoch,g=generation,k=reportKey;
  const valid=()=>active()&&e===epoch&&g===generation&&k===reportKey;
  autoBusy=true;nextAuto=stamp()+5*minute;
  try{
   await exchange('read');
   if(!valid()||!shared)return;
   if(view===1&&root?.open&&shared.snapshot&&fresh({at:shared.stockAt},5)){
    const saved=display116(localBook());
    const present=new Set(categories.flatMap(c=>shared.snapshot[c].map(x=>x.uid)));
    if(Object.values(saved).some(x=>!x.absentAt&&x.at<shared.stockAt&&!present.has(x.uid))){
     await read(false,true);
     return;
    }
   }
   if(fresh({at:shared.stockAt},5)){
    nextAuto=shared.stockAt+5*minute+5000;
    return;
   }
   // Torn can serve a previous snapshot on a successful background poll.
   // Keep polling shared state before falling back to a full local scan.
   if(shared.snapshot&&fresh({at:shared.offlineAt},8)&&fresh({at:shared.stockAt},10)){
    nextAuto=stamp()+minute;return;
   }
   await read(false,true);
   if(!valid()||diagnostic)return;
   if(!factionEvidence()){msg='Cache unchanged. Check scan timestamps and incomplete categories.';return}
   const stock=snapshot();
   if(!valid())return;
   await exchange('stock',{stock});
   if(valid()&&shared)msg='Faction cache refreshed · '+time(shared.stockAt);
  }catch{if(valid())msg='Automatic refresh paused. Check Scan details.'}
  finally{if(e===epoch){autoBusy=false;if(allowed()){if(!nextPolicy111&&shared?.marks)queue111();draw()}}}
 }
// Only current, positive sightings can make an item available or clear a return.
function view111(stock,marks,actor,mission,now,leader=false){
 const available=[],mine=[],borrowed=[],all=[];
 for(const cat of ['weapons','armor'])for(const item of stock?.[cat]||[]){
  const {uid,base,name,slot,at,detail,holder}=item,r=marks[uid];
  if(!Number.isSafeInteger(at)||at>now||now-at>=300000)continue;
  const valid=r&&r.base===base&&!!r.owner;
  const row={uid,base,name,slot,at,cat,owner:valid?r.owner:0,policy:valid?r.policy:0,request:!!(valid&&r.request),version:valid?r.version:0};
  if(leader)all.push({...row,holder});
  if(!valid)continue;
  if(r.owner===actor)mine.push({...row,holder,detail});
  if(holder.endsWith(' ['+actor+']'))borrowed.push({...row,detail});
  if(holder==='In armory'&&!r.request&&(r.policy===2||mission&&r.policy===1))available.push({...row,detail});
 }
 return {available,mine,borrowed,all};
}
 let syncTimer111=0,conflicts111=[],syncText111='',nextPolicy111=0;
 const same111=(a,b)=>a&&b&&['uid','base','owner','policy'].every(k=>a[k]===b[k])&&!!a.request===!!b.request&&!!a.donated===!!b.donated;
 function plan111(book,remote){
  const next={...book},send=[],conflicts=[];
  for(const r of Object.values(book)){
   const server=remote[r.uid];
   if(same111(r,server)||r.synced&&server&&r.base===server.base)next[r.uid]={...server,synced:true};
   else if(!r.owner||r.synced||server&&server.base!==r.base||(r.version||0)!==(server?.version||0))conflicts.push(r.uid);
   else send.push({action:'edit',uid:r.uid,base:r.base,owner:r.owner,policy:r.policy,request:!!r.request,donated:!!r.donated,version:r.version||0});
  }
  for(const r of Object.values(remote))if(!next[r.uid])next[r.uid]={...r,synced:true};
  return {next,send,conflicts};
 }
 function merge111(){
  if(!shared?.marks)return [];
  const book=localBook(),{next,send,conflicts}=plan111(book,shared.marks);
  if(JSON.stringify(next)!==JSON.stringify(book))set(localKey,{owner:HQ_OWNER,items:next});
  conflicts111=conflicts;
  syncText111=conflicts.length?conflicts.length+' conflicts · review in Owner sync':send.length?send.length+' pending':'Synced';
  return send;
 }
 function queue111(){
  if(!allowed()||demo||!get('hqToken','')||syncTimer111)return;
  syncText111='Sync pending';
  const e=epoch;
  syncTimer111=setTimeout(async()=>{
   syncTimer111=0;
   if(e!==epoch||!allowed()||demo)return;
   if(pending||loading||autoBusy){nextPolicy111=0;return}
   if(!shared?.marks)await exchange('read');
   if(e!==epoch||!allowed()||!shared?.marks)return;
   const items=merge111().slice(0,500);
   if(items.length)await exchange('marks',{items});
   if(e===epoch&&allowed()){if(!shared?.marks)syncText111='Local · retry sync';paint104(true)}
  },500);
 }
 function policies111(p){
  for(const uid of conflicts111){
   const local=localBook()[uid],server=shared?.marks?.[uid];if(!local||!server)continue;
   const desc=r=>(r.owner||'Disputed')+' · '+(r.request?'Return requested':policies[r.policy]);
   const a=card(p,'Conflict #'+uid);a.append(el('div','This device · '+desc(local)),el('div','Shared · '+desc(server)));
   for(const keep of [false,true]){
    if(keep&&(server.donated||server.request||server.base!==local.base))continue;
    button(a,keep?'Keep local choice':'Use shared choice',()=>{
     const book=localBook();
     if(shared?.marks?.[uid]!==server||JSON.stringify(book[uid])!==JSON.stringify(local)||!window.confirm('Resolve #'+uid+' using '+desc(keep?local:server)+'?'))return;
     set(localKey,{owner:HQ_OWNER,items:{...book,[uid]:keep?{...local,version:server.version,synced:false}:{...server,synced:true}}});
     merge111();queue111();draw();
    });
   }
  }
  for(const c of Object.values(shared?.claims||{})){
   const a=card(p,'Deposit #'+c.uid+' · '+(roster104().get(c.by)||'#'+c.by));
   a.append(el('small',(c.owner==='Faction'?'Faction owned':'Personal')+' · '+policies[c.policy]));
   const x=categories.flatMap(k=>shared.snapshot?.[k]||[]).find(x=>x.uid===c.uid&&x.base===c.base&&x.at>c.at&&fresh(x,5));
   if(x)a.append(el('div',label(x)));
   for(const action of x?['approve','reject']:['reject'])button(a,action==='approve'?'Verify deposit':'Dismiss',()=>{
    if(shared?.claims?.[c.uid]===c&&window.confirm(action==='approve'?'Verified this depositor and exact UID in Torn?':'Dismiss this request?'))
     exchange('marks',{items:[{...c,action,version:shared.marks[c.uid]?.version||0}]});
   });
  }
 }
 // Keep identity separate from presentation. Only Torn's exact native row can be highlighted.
 const pages114=new Map();
 function route115(hash=location.hash){
  const q=new URLSearchParams(hash.replace(/^#\/?/,''));
  const sub=(q.get('sub')||'').toLowerCase().replace(/^armour$/,'armor');
  const raw=q.get('start')||'0';
  return {armory:/^armou?ry$/i.test(q.get('tab')),sub,start:/^\d{1,5}$/.test(raw)?Number(raw):null};
 }
 function page114(cat){
  const r=route115();
  return r.armory&&r.sub===cat?r.start:null;
 }
 // Only navigation options inside the native armory. Never activate a form or an item action.
 function switch115(cat){
  const root=document.querySelector('#faction-armoury');
  if(!root)return false;
  const name=cat==='weapons'?/^weapons$/i:/^armou?r$/i;
  const safe=n=>!n.closest('.item-list,.items-footer,.item-action,#inventory-container,[data-rhq104],[aria-disabled=true]')&&!n.disabled;
  for(const select of root.querySelectorAll('select')){
   if(!safe(select))continue;
   const options=[...select.options];
   if(!options.some(o=>/^(deposit|weapons|armou?r)$/i.test(o.text.trim())&&!name.test(o.text.trim())))continue;
   const choice=options.find(o=>name.test(o.text.trim())&&!o.disabled);
   if(!choice)continue;
   select.selectedIndex=choice.index;
   select.dispatchEvent(new Event('change',{bubbles:true}));
   return true;
  }
  const targets=[...root.querySelectorAll('a,[role=tab],[role=option],[data-sub],button[type=button],li')].filter(n=>{
   if(!safe(n)||n.closest('button:not([type=button]),a[href]:not([href^="#"])'))return false;
   const href=n.getAttribute('href')||'';
   const r=route115(href);
   if(href&&href!=='#'&&!(href.startsWith('#/')&&r.armory&&r.sub===cat))return false;
   const title=(n.getAttribute('aria-label')||n.getAttribute('title')||n.textContent).trim();
   return (r.armory&&r.sub===cat&&r.start===0)||name.test(n.dataset.sub||'')||
    (name.test(title)&&(!n.matches('li')||n.parentElement.querySelector('[role=option]')||[...n.parentElement.children].some(o=>/^deposit$/i.test(o.textContent.trim()))));
  });
  const target=targets.find(n=>n.getClientRects().length)||targets[0];
  if(!target)return false;
  target.click();return true;
 }
 function remember114(data){
  const start=page114(data.cat);
  if(start===null)return;
  for(const x of data.items)pages114.set(x.uid,{base:x.base,cat:data.cat,start});
 }
 function gearCard114(p,x,cat,preview=false,mode="mine"){
  const a=el('article'),head=el(preview?'strong':'button');
  const d=[x.detail,info[x.uid]].find(y=>y&&y.uid===x.uid&&y.base===x.base);
  const perks=(d?.perks||[]).map(b=>b.name+(Number.isFinite(b.value)?' '+b.value+(/^disarm$/i.test(b.name)?'T':'%'):''));
  head.append(el('strong',x.name));
  if(perks.length)head.append(el('span',' '+perks.join(' · ')));
  else if(Number.isFinite(d?.quality))head.append(el('span',' Quality '+d.quality+'%'));
  if(!preview){
   head.type='button';head.setAttribute('aria-label','Find '+head.textContent+' in armory');
   head.style.cssText='display:flex;align-items:center;gap:4px 9px;flex-wrap:wrap;width:100%;text-align:left;background:transparent;border:0;padding:4px 0;min-height:44px;color:inherit;overflow-wrap:anywhere';
   if(head.children.length>1)head.lastElementChild.style.cssText='color:#ffd087;font-size:.9em';
   const arrow=el('span','›');arrow.style.cssText='margin-left:auto;color:#ffadbc;font-size:1.4em';
   head.append(arrow);
   if(mode==='borrowed'||mode==='return')head.setAttribute('aria-label','Find '+head.textContent+' in your Items');
   head.onclick=()=>{if(head.isConnected){if(mode==='borrowed'||mode==='return')openPersonalReturn({...x,cat});else locate114(x,cat,head,mode)}};
  }
  a.append(head);p.append(a);return a;
 }
 function locate114(x,cat,head,mode="mine"){
  clearMarker();
  const actor=report.id,seen=new Set(),sub=cat==='armor'?'armour':'weapons';
  const valid=()=>!ocCombatPage()&&report?.id===actor&&!demo&&!memberPreview&&!document.hidden&&categories.includes(cat)&&
   (mode==='inbox'?(allowed()&&root||canRead()&&readerId===report.id&&reader)&&returnInbox?.actor===actor&&returnInbox.rows.some(y=>y.uid===x.uid&&y.base===x.base&&y.cat===cat&&y.version===x.version):
    mode==='upgrade'?!!upgrade104({...x,cat,state:'in'}):
    mode==='borrowed'?(allowed()?ownerLoans:canRead()&&readerId===actor?readerData:null)?.borrowed.some(y=>y.uid===x.uid&&y.base===x.base&&y.cat===cat):
    mode==='return'?canRead()&&readerId===actor&&fresh(readerData,5)&&readerData.borrowed.some(y=>y.uid===x.uid&&y.base===x.base&&y.request&&fresh(y,5)):
    allowed()?localBook()[x.uid]?.owner===actor&&localBook()[x.uid]?.base===x.base:
    canRead()&&readerId===actor&&readerData?.mine.some(y=>y.uid===x.uid&&y.base===x.base));
  if(!valid())return;
  if(mode==='mine'&&canRead())previewTab111='My Gear';
  locatedPilotItem=x;if(canRead())paint118();else paint104(true);
  if(msg?.startsWith('Could not locate this exact item'))msg='';
  const hint=pages114.get(x.uid);
  let switching=false,switched=false,hops=0,route=location.hash,timer,marked,outline,previous='',tries=0;
  const indicator=head.lastElementChild,holder=head.querySelector('.rhq-holder'),original=holder?.dataset?.location||holder?.textContent;
  const category=cat==='armor'?'Armor':'Weapons';
  const progress=text=>{if(holder)holder.textContent=text};
  progress('Finding in '+category+'…');
  indicator.textContent=head.parentElement?.classList.contains('rhq-mine')?'…':'Finding…';indicator.style.fontSize='.85em';head.setAttribute('aria-busy','true');
  const finish=()=>{progress(original);indicator.textContent='›';indicator.style.fontSize='1.4em';head.removeAttribute('aria-busy')};
  // Rows grow when HQ adds lending controls. Follow layout shifts briefly, then leave scrolling to the player.
  let settleUntil=0,expires=0,center=0,manual=false;
  const inputs=['pointerdown','touchstart','wheel','keydown'];
  const release=()=>{manual=true;for(const type of inputs)document.removeEventListener(type,release,true)};
  const unmark=()=>{if(marked)marked.style.outline=outline;marked=null};
  const stop=()=>{release();finish();clearTimeout(timer);unmark();clearMarker=()=>{};if(locatedPilotItem===x){locatedPilotItem=null;if(canRead())paint118();else if(allowed())paint104(true)}};
  const middle=row=>{const rect=row.getBoundingClientRect();return rect.top+rect.height/2};
  function focusRow(row){
   if(!expires){
    finish();settleUntil=stamp()+1800;expires=stamp()+12000;
    for(const type of inputs)document.addEventListener(type,release,{capture:true,passive:true});
   }
   const changed=row!==marked;
   if(changed){
    unmark();marked=row;outline=row.style.outline;
    if(allowed())paint104();
   }
   if(!row.isConnected||!row.getClientRects().length)return;
   row.style.outline='3px solid #ffb54c';
   if(!manual&&stamp()<settleUntil&&(changed||Math.abs(middle(row)-center)>12)){
    row.scrollIntoView({block:'center',behavior:'instant'});
    center=middle(row);
   }
  }
  clearMarker=stop;
  const fingerprint=d=>d?.cat===cat?[...d.list.children].map(li=>li.querySelector('.img-wrap')?.getAttribute('data-armoryid')).join(','):'';
  let retried=false;
  const galleryLinks=new WeakSet();
  const fail=()=>{
   const blocked=expected!==null&&previous&&fingerprint(nativeRows())===previous;
   const note='Could not locate this exact item. '+(blocked?category+' stayed on the same page. Open page '+(Math.floor(expected/50)+1)+' and retry.':'Check the armory filters or refresh gear.');
   if(mode==='mine'&&holder&&head.isConnected&&blocked){
    stop();
    progress('Open '+category+' page '+(Math.floor(expected/50)+1)+' · watching for 30s');
    // A manual page change can still finish this search without a second HQ tap.
    const until=stamp()+30000;
    let polls=0;
    clearMarker=stop;
    if(canRead()){locatedPilotItem=x;paint118()}
    function follow(){
     if(!valid()||stamp()>until||++polls>100)return stop();
     const live=nativeRows();
     if(live&&live.cat!==cat)return stop();
     const item=live?.items.find(y=>y.uid===x.uid&&y.base===x.base&&y.row.getClientRects().length);
     if(item){
      route=location.hash;manual=false;
      focusRow(item.row);timer=setTimeout(seek,300);return;
     }
     timer=setTimeout(follow,300);
    }
    timer=setTimeout(follow,300);
    return;
   }
   stop();
   if(canRead()){readerMsg=note;showReader111()}else{msg=note;draw()}
  };
  let expected=null,rewinding=false,forward=false;
  const reversed=new Set();
  const scope=d=>d?.list.closest('.armoury-armour-wrap,.armoury-armor-wrap,.armoury-weapons-wrap')||d?.list.closest('.armoury-tabs');
  // PDA can paginate without updating the URL. Prefer the visible native pager.
  function pager122(data){
   const root=data.list.closest('#faction-armoury'),wrap=scope(data);
   const links=new Map();
   let current=null,prev=null,next=null;
   // Torn PDA's gallery uses numbered anchors with delegated click handlers.
   // Use the visible page number. Never follow or reconstruct a gallery href.
   const gallery='.gallery-wrapper.pagination';
   const bars=[...root.querySelectorAll(gallery)];
   const sibling=root.nextElementSibling;
   if(sibling?.matches(gallery))bars.push(sibling);
   for(const bar of bars){
    if(!bar.getClientRects().length||bar.closest('.item-list,.item-action,[data-rhq104],#inventory-container,[hidden],[aria-hidden=true]'))continue;
    const parent=bar.closest('.armoury-armour-wrap,.armoury-armor-wrap,.armoury-weapons-wrap');
    if(parent&&parent!==wrap)continue;
    const pages=[...bar.querySelectorAll('a.page-number.page-show')].filter(n=>n.getClientRects().length&&/^[1-9]\d{0,2}$/.test(n.textContent.trim()));
    if(!pages.length||pages.length>15)continue;
    const active=bar.querySelector('.page-number.active,.page-number.current,.page-number.selected,.page-number.page-active,.page-number.page-number-active,.page-number[aria-current=page],.page-number[aria-current=true]');
    const here=Number(active?.textContent.trim());
    current=Number.isInteger(here)&&here>0&&here<=101?(here-1)*50:null;
    for(const n of pages){
     const offset=(Number(n.textContent.trim())-1)*50;
     if(offset===current||offset>5000||n.closest('.disabled,[aria-disabled=true],[hidden],[aria-hidden=true],button,label,.item-action,[data-rhq104]')||n.matches('[download],[target]'))continue;
     const raw=(n.getAttribute('href')||'').trim();
     if(!/^javascript:\s*(?:void\s*\(\s*0\s*\))?;?$/i.test(raw)){
      let url;
      try{url=new URL(raw,'https://www.torn.com/factions.php')}catch{continue}
      if(!['https://www.torn.com','https://torn.com'].includes(url.origin))continue;
      const r=route115(url.hash);
      if(r.armory&&r.sub&&r.sub!==cat)continue;
     }
     galleryLinks.add(n);
     links.set(offset,n);
    }
    if(links.size)return {links,current,prev,next};
   }
   const containers='.pagination,.pagination-wrap,.pagination-wrapper,.pagination-container,.pagination-l,.pagination-r,[class*="pagination_"],[role=navigation][aria-label*="pagin" i]';
   const controls='a,button:not([type]),button[type=button],[role=button],.page-number,.page-next,.page-prev,[aria-current=page],.active,.current';
   const nodes=new Set(root.querySelectorAll('a[rel=next],a[rel=prev],a[href*="tab=armoury"][href*="start="]'));
   for(const box of root.querySelectorAll(containers))for(const n of box.querySelectorAll(controls))nodes.add(n);
   // Mobile number bars can be plain nested spans in a footer with delegated clicks.
   // Require an ordered group by the active list, never search item rows for digits.
   const numbered=new Map(),excluded='.item-action,[data-rhq104],#inventory-container,[hidden],[aria-hidden=true],.item-list > li';
   const groups=new Set(root.querySelectorAll(containers+',.pager,[class*="pagin" i]'));
   for(let branch=data.list;branch&&branch!==root;branch=branch.parentElement){
    const sibling=branch.nextElementSibling;
    if(sibling&&sibling!==document.body&&sibling.childElementCount<24)groups.add(sibling);
   }
   for(const box of groups){
    if(box.contains(data.list)||box.closest(excluded)||box.querySelector('.img-wrap,input,select,textarea,.item-action,[data-rhq104]'))continue;
    if(box.querySelectorAll('*').length>120)continue;
    const candidates=[box,...box.querySelectorAll('ul,ol,div,span,nav')];
    for(const group of candidates){
     if(group.children.length<2||group.children.length>18)continue;
     const digits=[];
     for(const cell of group.children){
      if(!cell.getClientRects().length)continue;
      const value=cell.textContent.trim();
      if(!/^[1-9]\d{0,2}$/.test(value)){
       if(!/^(?:[.…‹›«»❮❯<>←→\s]*|next|prev(?:ious)?|first|last)$/i.test(value)){digits.length=0;break}
       continue;
      }
      digits.push([cell,Number(value)]);
     }
     if(digits.length<2||!digits.every(([,v],i)=>v<=101&&(!i||digits[i-1][1]<v)))continue;
     const active='[aria-current=page],[aria-current=true],.active,.current,.selected,.page-active,[class*="active_"],[class*="current_"]';
     if(!group.closest(containers+',.pager,[class*="pagin" i]')&&
        !(digits.length>=3&&(/[.…]{1,3}/.test(group.textContent)||digits.some(([cell])=>cell.matches(active)||cell.querySelector(active)))))continue;
     for(const [cell,v] of digits){
      const target=cell.querySelector('a,button,[role=button],.page-number,[data-page]')||cell;
      if(!target.matches('a,button,span,div,li,[role=button]'))continue;
      numbered.set(target,{offset:(v-1)*50,active:cell.matches(active)||!!cell.querySelector(active)});
      nodes.add(target);
     }
    }
   }
   // Read the visible numbers themselves. PDA can split them over nested
   // wrappers, put the bar beside the armory, or mix it with a jump input.
   const after=new Set();
   for(let branch=data.list;branch;branch=branch.parentElement){
    let n=branch.nextElementSibling;
    for(let i=0;n&&i<3;i++,n=n.nextElementSibling){
     if(n.matches('.armoury-tabs,#inventory-container,.rrr-panel')||n.querySelector('.item-list'))break;
     after.add(n);
    }
    if(branch===root)break;
   }
   const active126='[aria-current=page],[aria-current=true],.active,.selected,.current,.page-active,.page-number-active,[class*="active_"],[class*="current_"]';
   for(const region of after){
    if(region.closest(excluded)||!region.getClientRects().length)continue;
    const digits=[];
    const walker=document.createTreeWalker(region,4);
    let t,budget=400;
    while(budget--&&(t=walker.nextNode())){
     const text=t.nodeValue.trim(),leaf=t.parentElement;
     if(!/^[1-9]\d{0,2}$/.test(text)||Number(text)>101||!leaf.getClientRects().length||leaf.closest(excluded+',label,select,textarea,script,style,.item-list'))continue;
     const target=leaf.closest('a,button')||leaf;
     if(!region.contains(target)||!target.matches('a,button,span,div,li,b,strong,i,em,[role=button]')||target.textContent.trim()!==text)continue;
     digits.push({target,value:Number(text)});
    }
    if(digits.length<2||digits.length>15)continue;
    let bar=digits[0].target.parentElement;
    while(bar&&region.contains(bar)&&!bar.contains(digits[digits.length-1].target))bar=bar.parentElement;
    if(!bar||!region.contains(bar))continue;
    if(!digits.every(({value},i)=>!i||digits[i-1].value<value))continue;
    const selected=digits.filter(({target})=>bar.contains(target.closest(active126)));
    const named=bar.closest('[class*="pagin" i],.pager,[aria-label*="pagin" i]')||bar.querySelector('.page-number,[data-page]');
    if(!named&&!(digits.length>=3&&digits[0].value===1&&(selected.length===1||/…|\.\.\./.test(bar.textContent))))continue;
    if(!root.contains(bar)&&(root.nextElementSibling!==region||!named||digits.length<3||digits[0].value!==1||region.querySelector('form,.item-list,article')))continue;
    if(selected.length>1)continue;
    for(const d of digits){
     numbered.set(d.target,{offset:(d.value-1)*50,active:d===selected[0]});
     nodes.add(d.target);
    }
    break;
   }
   for(const n of nodes){
    const page=numbered.get(n);
    if(!n.getClientRects().length||n.closest(excluded)||(!page&&n.closest('.item-list,.items-footer')))continue;
    const button=n.closest('button');
    if(button&&(button.disabled||button.type!=='button'&&(button.form||button.hasAttribute('type'))))continue;
    if(n.closest('form')&&!page&&!n.matches('a,button[type=button]'))continue;
    if(n.closest('a')&&n.tagName!=='A')continue;
    const parent=n.closest('.armoury-armour-wrap,.armoury-armor-wrap,.armoury-weapons-wrap');
    if(parent&&parent!==wrap)continue;
    const raw=(n.getAttribute('href')||'').trim();
    const href=(page||n.closest(containers))&&/^javascript:\s*(?:void\(0\))?;?$/i.test(raw)?'':raw;
    let hash=href;
    if(href&&!href.startsWith('#')){
     let url;
     try{url=new URL(href,'https://www.torn.com/factions.php')}catch{continue}
     if(!['https://www.torn.com','https://torn.com'].includes(url.origin)||url.pathname!=='/factions.php'||[...url.searchParams].some(([k,v])=>k!=='step'||v!=='your'))continue;
     hash=url.hash;
    }
    const route=route115(hash);
    const routed=hash.startsWith('#/')&&route.armory&&route.sub===cat&&route.start!==null;
    const localPage=page&&(/^#(?:page[-=]?)?\d+$/i.test(href)||/^#\/?(?:start|page)=\d+$/i.test(href)||/^javascript:\s*void\s*\(\s*0\s*\)\s*;?$/i.test(href));
    if(href&&href!=='#'&&!routed&&!localPage)continue;
    if(!page&&!n.closest(containers)&&!n.matches('[rel=next],[rel=prev]')&&(!routed||!/[&?]start=/.test(hash)))continue;
    const title=(n.getAttribute('aria-label')||n.title||n.textContent).trim();
    const number=/^(?:(?:go to )?page\s+)?([1-9]\d{0,2})$/i.exec(title)||/^([1-9]\d{0,2})$/.exec(n.textContent.trim());
    const offset=page?page.offset:number?(Number(number[1])-1)*50:routed&&/[&?]start=/.test(hash)?route.start:null;
    if(page?.active||n.closest('[aria-current=page],.page-number.active,.page-number.current,.pagination .active,.pagination .current')){
     if(offset!==null)current=offset;
     continue;
    }
    if(n.disabled||n.closest('.disabled,[aria-disabled=true]')||!page&&!n.matches('a,button:not([type]),button[type=button],[role=button],span.page-number,div.page-number,li.page-number,span.page-next,span.page-prev'))continue;
    if(offset!==null&&offset<=5000)links.set(offset,n);
    if(n.matches('.next,.page-next,[rel=next]')||/^(next( page)?|›|»)$/i.test(title))next=n;
    else if(n.matches('.prev,.page-prev,[rel=prev]')||/^(prev(ious)?( page)?|‹|«)$/i.test(title))prev=n;
   }
   if(current!==null)links.delete(current);
   return {links,current,prev,next};
  }
  let retryPage=null;
  function navigate123(control){
   // Allow the site's pager handlers without navigating the entire PDA webview.
   const block=e=>e.preventDefault();
   if(galleryLinks.has(control)||control.matches('a[href]:not([href^="#/"])'))control.addEventListener('click',block,{once:true});
   try{control.click()}finally{control.removeEventListener('click',block)}
  }
  function go(start,data,control){
   expected=start;
   if(++hops>20||!Number.isSafeInteger(start)||start<0||start>5000)return fail();
   previous=fingerprint(data);tries=0;
   retried=false;
   progress('Opening '+category+' · page '+(Math.floor(start/50)+1)+'…');
   retryPage={start,from:pager122(data).current??page114(cat)??0,control};
   if(control)navigate123(control);
   if(control&&!galleryLinks.has(control)&&control.getAttribute('href')?.includes('#/')&&location.hash===route){
    const hash=control.getAttribute('href').split('#').pop();
    if(route115('#'+hash).sub===cat&&route115('#'+hash).armory&&/^[\/a-z0-9=&_-]+$/i.test(hash)&&[...new URLSearchParams(hash.replace(/^\//,'')).keys()].every(k=>['tab','start','sub','page'].includes(k)))location.hash='#'+hash;
   }
   if(!control&&page114(cat)!==start){
    const nativeSub=cat==='armor'&&/[&?]sub=armor(?:&|$)/i.test(location.hash)?'armor':sub;
    location.hash='#/tab=armoury&start='+start+'&sub='+nativeSub;
   }
   route=location.hash;timer=setTimeout(seek,350);
  }
  function seek(){
   if(!valid())return stop();
   const data=nativeRows(),key=fingerprint(data);
   let start=page114(cat);
   if(location.hash!==route){
    if(!switching&&(start===null||start!==(expected??route115(route).start))){
     if(!expires&&start!==null&&expected!==null&&data?.cat===cat&&pager122(data).current===start)expected=start;
     else return stop();
    }
    route=location.hash;
   }
   // PDA can change the hash without activating the category, or activate it before updating the hash.
   if(!expires&&data?.cat!==cat&&!hops){
    if(!switching){
     switching=true;
     switched=switch115(cat);
     if(!switched)location.hash='#/tab=armoury&start=0&sub='+sub;
     route=location.hash;
    }else if(!switched&&tries<=5){
     switched=switch115(cat);route=location.hash;
    }
    if(tries===5&&page114(cat)===null){
     location.hash='#/tab=armoury&start=0&sub='+sub;route=location.hash;
    }
    if(++tries>=24)return fail();
    timer=setTimeout(seek,300);return;
   }
   if(switching){
    switching=false;tries=0;
    if(start===null)start=0;
   }
   const hit=data?.cat===cat&&data.items.find(y=>y.uid===x.uid&&y.base===x.base&&y.row.getClientRects().length);
   if(hit&&mode==='upgrade'&&hit.state!=='in')return fail();
   if(hit||expires){
    const now=stamp();
    if(expires&&now>=expires)return stop();
    if(hit){if(!expires)pages114.set(x.uid,{cat,base:x.base,start:pager122(data).current??expected??start??0});focusRow(hit.row)}
    else{
     unmark();
     if(now>=settleUntil||manual)return stop();
    }
    if(!manual&&now>=settleUntil)release();
    timer=setTimeout(seek,300);return;
   }
   if(!key||key===previous||!data.items.length){
    // A hash change alone is not proof that Torn loaded the next 50 items.
    if(key&&key===previous&&retryPage&&tries>=2){
     const {links,next,prev,current}=pager122(data);
     const {start:target,from}=retryPage;
     const adjacent=target===from+50?next:target===from-50?prev:null;
     const direct=links.get(target);
     const alternate=[direct,adjacent].find(n=>n&&n!==retryPage.control);
     const control=alternate||direct||adjacent;
     // Only retry unchanged rows. Never advance again if the pager already moved.
     if(control&&current!==target&&(!retryPage.control||tries>=7)){
      retryPage=null;retried=true;tries=0;
      progress('Retrying '+category+' · page '+(Math.floor(target/50)+1)+'…');
      navigate123(control);route=location.hash;timer=setTimeout(seek,350);return;
     }
    }
    if(++tries>=(retried?16:24))return fail();
    timer=setTimeout(seek,300);return;
   }
   const {links,current,prev,next}=pager122(data);
   // Arrow-only lists may start mid-stack with no meaningful page offset.
   if(current===null&&!links.size&&!forward){
    if(prev){
     if(reversed.has(key))return fail();
     reversed.add(key);rewinding=true;
     return go(Math.max(0,(expected??start??0)-50),data,prev);
    }
    if(rewinding||next){
     forward=true;expected=0;seen.clear();
    }
   }
   start=current??expected??start??0;
   for(const y of data.items)pages114.set(y.uid,{base:y.base,cat,start});
   seen.add(start);
   // Try a remembered page once. Sorting, deposits and loans can move an item.
   if(!hops&&hint?.cat===cat&&hint.base===x.base&&hint.start!==start&&links.has(hint.start))return go(hint.start,data,links.get(hint.start));
   const offsets=[...links.keys()].filter(k=>!seen.has(k)).sort((a,b)=>a-b);
   if(offsets.length){
    const target=offsets[0];
    return go(target,data,links.get(target));
   }
   if(prev&&start>=50&&!seen.has(start-50))return go(start-50,data,prev);
   if(next&&!seen.has(start+50)){forward=true;return go(start+50,data,next)}
   // Let asynchronously inserted controls appear before falling back to URL navigation.
   if(++tries<5){timer=setTimeout(seek,300);return}
   if(!seen.has(0))return go(0,data);
   if(data.list.children.length>=50&&!seen.has(start+50))return go(start+50,data);
   return fail();
  }
  seek();
 }
 // Presentation only. Never feed a remembered borrower into scans, eligibility or sync.
 const displayKey116='armoryMyGear116';
 function display116(book,nativeItems=[]){
  if(!allowed()||demo)return {};
  const cache=get(displayKey116,null);
  const before=cache?.owner===report.id&&cache.faction===FACTION?cache.items||{}:{};
  const next={},live=new Map(),personalAt=new Map(),seen=new Set();
  for(const slot of slots)for(const x of loaded[slot]?.rows||[]){
   if(x.personalOnly&&!x.issued&&fresh(x,5)&&book[x.uid]?.base===x.base)
    personalAt.set(x.uid,Math.max(personalAt.get(x.uid)||0,x.at));
  }
  for(const cat of categories)for(const item of loaded[cat]?.rows||[]){
   seen.add(item.uid);
   if(book[item.uid]?.owner===report.id&&book[item.uid].base===item.base)live.set(item.uid,{cat,item});
  }
  for(const cat of categories)for(const item of shared?.snapshot?.[cat]||[]){
   const observed=live.get(item.uid);
   if(book[item.uid]?.owner===report.id&&book[item.uid].base===item.base&&(!observed||item.at>observed.item.at))
    live.set(item.uid,{cat,item});
  }
  for(const n of nativeItems){
   if(!categories.includes(n.cat)||!n.name||live.has(n.uid)||before[n.uid]?.base===n.base&&!before[n.uid].absentAt)continue;
   live.set(n.uid,{cat:n.cat,item:{...n,at:stamp(),holder:n.who||(n.state==='in'?'In armory':'Unknown')}});
  }
  for(const r of Object.values(book)){
   if(r.owner!==report.id)continue;
   const prior=before[r.uid];
   const old=prior?.uid===r.uid&&prior.base===r.base&&categories.includes(prior.cat)&&Number.isFinite(prior.at)&&prior.at<=stamp()?prior:null;
   const hit=live.get(r.uid),item=hit?.item;
   const newer=item&&item.at<=stamp()&&(!old||item.at>=old.at)&&(!old?.absentAt||item.at>old.absentAt);
   if(!newer&&!old)continue;
   const row=newer?{uid:r.uid,base:r.base,cat:hit.cat,name:item.name,holder:item.holder,at:item.at}:{...old};
   const scan=loaded[row.cat];
   if(!fromCache&&fresh(scan,5)&&!scan.incomplete&&!partial[row.cat]&&scan.at>row.at&&
      !seen.has(r.uid))row.absentAt=Math.max(row.absentAt||0,scan.at);
   if(personalAt.get(r.uid)>row.at)row.absentAt=Math.max(row.absentAt||0,personalAt.get(r.uid));
   const d=[info[r.uid],item?.detail,old?.detail].filter(d=>d?.uid===r.uid&&d.base===r.base&&Array.isArray(d.perks)).sort((a,b)=>(b.at||0)-(a.at||0))[0];
   if(d)row.detail={uid:r.uid,base:r.base,at:d.at,quality:d.quality,perks:d.perks.map(({name,value})=>({name,value}))};
   next[r.uid]=row;
  }
  if(JSON.stringify(before)!==JSON.stringify(next)){
   try{set(displayKey116,{owner:report.id,faction:FACTION,items:next})}catch{/* Storage failure must not interrupt live scans. */}
  }
  return next;
 }
 let cardNativeRows;
 function nativeCardRows(){
  if(cardNativeRows===undefined){
   cardNativeRows=nativeRows();
   Promise.resolve().then(()=>{cardNativeRows=undefined});
  }
  return cardNativeRows;
 }
 function compact120(a,item,current,record){
  const requested=record.request,available=current&&!requested&&record.policy===2;
  a.className='rhq-mine';
  const holder=item?.holder,known=holder&&holder!=='Unknown',inside=holder==='In armory';
  const text=!known?'Location unknown':inside?(available?'Available':'In armory'):'With '+holder.replace(/\s+\[\d+\]$/,'');
  const native=nativeCardRows();
  const local=changedLoanRows(native,{[item?.cat]:item?[item]:[]}).find(row=>row.uid===item.uid);
  const line=el('span',local?'With '+local.who+' · syncing':item?.confirmedReturn?'Available in armory':(known&&!current?'Last seen · ':'')+text+(requested?' · Return requested':''));
  line.className='rhq-holder';if(line.dataset)line.dataset.location=line.textContent;
  if(!local&&(available||item?.confirmedReturn)&&inside)line.className+=' rhq-available';
  const head=a.firstElementChild;
  if(head.tagName==='BUTTON')head.lastElementChild.before(line);else head.append(line);
 }
 const sendingReturns=new Set(),returnStatus=new Map();
 function myReturnControl(host,record,item,actor,send){
  const borrower=Number(item?.holder?.match(/\[(\d+)\]$/)?.[1]);
  if(record.owner!==actor||record.request||item?.confirmedReturn||!id(borrower)||borrower===actor)return;
  const button=el('button','Request return');
  button.type='button';button.disabled=sendingReturns.has(record.uid);
  button.onclick=()=>{if(button.isConnected&&!button.disabled)send(record,item,borrower)};
  host.append(button);
  if(returnStatus.has(record.uid))host.append(el('small',returnStatus.get(record.uid)));
 }
 async function sendMyReturn(record,item,borrower,url,valid,redraw,accept){
  if(!valid()||sendingReturns.has(item.uid)||!window.confirm('Request return of '+item.name+'?'))return;
  const token=get('hqToken','');
  sendingReturns.add(item.uid);returnStatus.set(item.uid,'Sending return request...');redraw();
  try{
   for(let attempt=0;attempt<2;attempt++){
    const latest=await hqRequest('GET',token,undefined,url);
    if(!valid())return;
    if(!Number.isSafeInteger(latest.rev)||!Number.isSafeInteger(record.version))throw Error('unconfirmed');
    const payload={op:'requestReturn',uid:item.uid,base:item.base,cat:item.cat,version:record.version,borrower,rev:latest.rev};
    try{
     const result=await hqRequest('POST',token,payload,url);
     if(!valid())return;
     if(result.rev!==latest.rev+1)throw Error('unconfirmed');
     sharedGearRevision++;del('armoryWorker140');returnStatus.delete(item.uid);
     await accept(result);return;
    }catch(error){if(error.message!=='HTTP 409'||attempt)throw error}
   }
  }catch(error){if(valid())returnStatus.set(item.uid,error.message==='HTTP 409'?'Loan details changed. Check the current holder.':'HQ could not confirm the request. Tap Request return to retry.')}
  finally{sendingReturns.delete(item.uid);if(valid())redraw()}
 }
 function requestOwnerReturn(record,item,borrower){
  const session=generation,actor=report.id,token=get('hqToken','');
  const valid=()=>session===generation&&actor===report?.id&&record.owner===actor&&token===get('hqToken','')&&allowed()&&!demo&&!memberPreview&&view===1;
  return sendMyReturn(record,item,borrower,HQ_URL.replace('/beta/report','/owner/armory'),valid,draw,async result=>{
   const book=localBook(),mark=result.marks?.[item.uid];
   if(!mark?.request||mark.owner!==actor)throw Error('unconfirmed');
   if(same111(book[item.uid]||{},record))set(localKey,{owner:actor,items:{...book,[item.uid]:{...mark,synced:true}}});
   await applySharedGear(result);
  });
 }
 function contributions111(p){
  spareSuggestion(p);
  const book=localBook(),mine=Object.values(book).filter(r=>r.owner===HQ_OWNER);
  const waiting=pending108(7*DAY).filter(x=>x.owner===HQ_OWNER&&!mine.some(r=>r.uid===x.uid));
  for(const x of waiting){
   const a=card(p,x.name||'Item #'+x.uid);
   a.append(el('small',(stamp()-x.at<30*minute?'Checking deposit':'Deposit unconfirmed')+' · '+policies[x.policy]));
  }
  const saved=display116(book);
  const confirmed=returnLedger().items;
  const listed=mine.filter(r=>!saved[r.uid]?.absentAt||confirmed[r.uid]?.at>saved[r.uid].absentAt);
  if(!listed.length){if(!waiting.length)p.append(el('small','No personal gear in the armory.'));return}
  for(const r of listed){
   const cached=saved[r.uid],receipt=confirmed[r.uid];
   const back=receipt&&receipt.base===r.base&&receipt.version>=(r.version||0)&&
    (!cached||receipt.at>cached.at||cached.holder==='In armory')&&(!cached?.absentAt||receipt.at>cached.absentAt);
   const item=back?{...cached,...receipt,holder:'In armory'}:cached;
   const x=loaded[item?.cat]?.rows.find(y=>y.uid===r.uid&&y.base===r.base&&y.at===item.at&&y.holder===item.holder&&fresh(y,5)&&!disputed(y));
   const a=item?gearCard114(p,item,item.cat):card(p,(loading||pending?'Loading gear details…':'No saved details · #'+r.uid));
   if(back){
    compact120(a,item,true,{...r,request:false,policy:receipt.policy});
    const line=a.querySelector('.rhq-holder');
    if(line.textContent.endsWith(' · syncing'))continue;
    line.textContent='Available in armory';line.dataset.location=line.textContent;
    line.classList.add('rhq-available');continue;
   }
   if(item)compact120(a,item,!!x,r);
   else if(r.request)a.append(el('small','Return requested'));
   if(x?.holder&&r.request){
    const borrower=Number(x.holder.match(/\[(\d+)\]$/)?.[1]);
    if(id(borrower))button(a,'Preview borrower alert',()=>{
     if(!allowed()||demo||!fresh(x,5)||!localBook()[r.uid]?.request)return;
     memberPreview=true;as111=borrower;sandbox111={};previewTab111='My Gear';previewFilter111='';draw();
    });
   }
   function edit(policy,request=false){
    if(!allowed()||demo||memberPreview||view!==1||conflicts111.includes(r.uid))return;
    if(request&&(!x||!fresh(x,5)||!loadedRows().includes(x)||disputed(x)||x.holder==='In armory'||x.holder==='Unknown'))return;
    const current=localBook();
    if(JSON.stringify(current[r.uid])!==JSON.stringify(r)||!window.confirm('Update #'+r.uid+' · '+(request?'Request return':policies[policy])+'?'))return;
    set(localKey,{owner:HQ_OWNER,items:{...current,[r.uid]:{...r,policy,request,at:stamp(),synced:false}}});
    queue111();draw();paint104(true);
   }
   if(!r.request){
    if(r.synced&&!conflicts111.includes(r.uid))myReturnControl(a,r,item,HQ_OWNER,requestOwnerReturn);
   }else button(a,'Clear return flag',()=>edit(0));
  }
 }
 let as111=0,previewTab111='Upgrades',previewFilter111='',sandbox111={};
 function preview111(p){
  const names=roster104(),who=as111||HQ_OWNER;
  if(!names.has(who))names.set(who,'Player #'+who);
  const selector=el('select');selector.setAttribute('aria-label','Preview as faction member');
  for(const [value,name] of names){const o=el('option',name);o.value=String(value);selector.append(o)}
  selector.value=String(who);selector.onchange=()=>{as111=Number(selector.value);sandbox111={};previewFilter111='';draw()};
  p.append(el('small','Preview only · changes stay here.'),selector);
  const test=el('details');test.append(el('summary','Try a deposit'));
  const selection=el('div'),use=el('div'),outcome=el('small');let picked;
  function choose(owner,policy){
   picked=owner;selection.replaceChildren();use.replaceChildren();
   outcome.textContent=picked?(owner==='Faction'?'Faction owned':names.get(who))+' · '+policies[policy]+' · pending review':'';
   for(const [v,t] of [['Faction','Give to faction'],[who,'Keep mine']])button(selection,t,()=>choose(v,v==='Faction'?2:0),owner===v);
   if(picked)for(const i of [2,1,0])button(use,policies[i],()=>choose(owner,i),policy===i);
  }
  choose();test.append(selection,use,outcome);p.append(test);
  const records={...Object.fromEntries((shared?.log||[]).map(r=>[r.uid,r])),...shared?.marks,...localBook(),...sandbox111};
  const stock=shared?.snapshot&&fresh({at:shared.stockAt},5)?shared.snapshot:factionEvidence()?Object.fromEntries(categories.map(c=>[c,loaded[c].rows])):null;
  if(!stock){p.append(el('small','Refresh faction gear for a current preview.'));button(p,'Load owner cache',()=>exchange('read'));return}
  const data=view111(stock,records,who,missionUse,stamp());
  
  data.available=data.available.filter(x=>!disputed(x)&&!conflicts111.includes(x.uid));
  board111(p,data,who,true);
 }
 const missionClockKey='armoryMissionLoans';
 const missionTargetKey='rhq-mission-return';
 let returnInbox=null;
 function observeMissionLoans(data,previewCopy=null){
  if(!backgroundAccount()||!Array.isArray(data?.borrowed))return;
  const hasInbox=Array.isArray(data.returnInbox)&&Number.isSafeInteger(data.rev);
  if(hasInbox){
   if(returnInbox?.actor===report.id&&returnInbox.rev>data.rev)return;
   returnInbox={actor:report.id,rev:data.rev,rows:data.returnInbox,at:stamp()};
  }else if(!fresh(data,5))return;
  const actor=report.id, now=stamp(), saved=get(missionClockKey,null);
  if(saved?.actor===actor&&(hasInbox?saved.rev>data.rev:saved.at>data.at))return;
  const loans={};
  const rows=data.borrowed.filter(x=>id(x.uid)&&id(x.base)&&categories.includes(x.cat)&&x.policy===1&&fresh(x,5)&&Number.isSafeInteger(x.missionSince)&&x.missionSince>0&&x.missionSince<=now);
  for(const row of rows){
   const key=row.cat+'/'+row.base+'/'+row.uid;
   const old=saved?.actor===actor?saved.loans?.[key]:null;
   loans[key]={since:row.missionSince,dismissed:old?.since===row.missionSince&&old.dismissed===true};
  }
  const requests={};
  const requestedRows=(hasInbox?data.returnInbox:data.borrowed).filter(x=>x.request&&id(x.uid)&&id(x.base)&&categories.includes(x.cat)&&(hasInbox||fresh(x,5))&&Number.isSafeInteger(x.version));
  for(const row of requestedRows){
   const key=row.cat+'/'+row.base+'/'+row.uid,prior=saved?.actor===actor?saved.requests?.[key]:null;
   requests[key]={version:row.version,dismissed:prior?.version===row.version&&prior.dismissed};
  }
  const state={actor,at:data.at,rev:data.rev,loans,requests};
  if(JSON.stringify(saved)!==JSON.stringify(state))set(missionClockKey,state);
  if(sessionStorage.getItem(missionTargetKey))setTimeout(findMissionTarget,0);
  const previous=document.getElementById('rhq-mission-return');
  const overdue=rows.find(row=>{
   const loan=loans[row.cat+'/'+row.base+'/'+row.uid];
   return !loan.dismissed&&now-loan.since>=DAY;
  });
  const previewId=previewCopy||previous?.dataset.previewLoan;
  const trial=previewId&&[HQ_OWNER,pilotPlayerId].includes(actor)&&rows.find(row=>[row.cat,row.base,row.uid,row.missionSince].join('/')===previewId);
  const requested=requestedRows.find(x=>!requests[x.cat+'/'+x.base+'/'+x.uid].dismissed);
  const due=requested||overdue||trial,testing=!!due&&!requested&&due!==overdue;
  if(!due||document.hidden||ocCombatPage()){previous?.remove();return}
  const key=due.cat+'/'+due.base+'/'+due.uid, since=requested?due.version:loans[key].since;
  const identity=[actor,key,since,testing,!!requested].join(':');
  if(previous?.dataset.loan===identity)return;
  previous?.remove();
  const box=el('section'),find=el('button','Find '+due.name),dismiss=el('button','Dismiss');
  box.id='rhq-mission-return';box.dataset.loan=identity;
  if(testing)box.dataset.previewLoan=previewId;
  box.setAttribute('role','dialog');box.setAttribute('aria-label','Gear return reminder');
  box.style.cssText='position:fixed;z-index:100000;left:12px;right:12px;top:12px;margin:auto;max-width:380px;background:#242127;color:white;border:1px solid #ef536a;border-radius:10px;padding:12px;box-shadow:0 4px 16px #0009';
  box.append(el('strong',(requested?'Return requested for ':testing?'Test reminder for ':'Time to return your ')+due.name),el('p',requested?'The owner requested this piece back. Tap Find to open it in your Items and use Return to Faction.':testing?'Tap Find to locate this exact mission item. Your normal reminder is still scheduled.':'You have had this missions-only item for at least 24 hours. Please return it to the faction armory.'),find,dismiss);
  find.type=dismiss.type='button';
  function acknowledge(){
   const latest=get(missionClockKey,null);
   box.remove();
   if(!backgroundAccount()||actor!==report.id||latest?.actor!==actor)return false;
   if(requested){
    if(latest.requests?.[key]?.version!==since)return false;
    latest.requests[key].dismissed=true;set(missionClockKey,latest);return true;
   }
   if(latest.loans?.[key]?.since!==since)return false;
   if(testing)return true;
   latest.loans[key].dismissed=true;set(missionClockKey,latest);return true;
  }
  dismiss.onclick=acknowledge;
  find.onclick=()=>{
   if(!acknowledge())return;
   openPersonalReturn(due);
  };
  document.body.append(box);
 }
 function openPersonalReturn(item){
  if(!backgroundAccount()||!id(item.uid)||!id(item.base)||!categories.includes(item.cat))return;
  const target={actor:report.id,key:[item.cat,item.base,item.uid].join('/'),name:item.name,slot:item.slot,at:stamp()};
  sessionStorage.setItem(missionTargetKey,JSON.stringify(target));
  if(location.pathname==='/item.php')findMissionTarget();else location.href='/item.php';
 }
 let findingPersonal=false;
 function findMissionTarget(){
  if(findingPersonal||location.pathname!=='/item.php'||!backgroundAccount())return;
  let target;
  try{target=JSON.parse(sessionStorage.getItem(missionTargetKey))}catch{return}
  if(!target)return;
  if(target.actor!==report.id||!fresh(target,10)){sessionStorage.removeItem(missionTargetKey);return}
  const [cat,,uid]=target.key.split('/');
  if(!/^[1-9]\d*$/.test(uid))return;
  findingPersonal=true;
  const box=el('section'),note=el('span','Finding '+target.name+' in your Items…'),close=el('button','Dismiss');
  box.style.cssText='position:fixed;top:12px;left:12px;right:12px;z-index:100000;background:#242127;color:white;padding:12px;border:2px solid #ef536a';
  box.setAttribute('role','status');box.append(note,close);document.body.append(box);
  let timer,attempts=0;
  const tried=new Set(),expanded=new WeakSet();
  const stop=()=>{clearInterval(timer);findingPersonal=false;sessionStorage.removeItem(missionTargetKey)};
  close.onclick=()=>{stop();box.remove()};
  const base=Number(target.key.split('/')[1]);
  const saved=get('armoryPersonal140',null);
  const belongs=r=>r.uid===Number(uid)&&r.base===base;
  const storedSlot=saved?.actor===target.actor&&saved.faction===FACTION&&slots.find(s=>saved.slots?.[s]?.rows?.some(belongs));
  const normalize=v=>String(v||'').trim().toLowerCase().replace(/ weapons?$/,'');
  const preferred=normalize(storedSlot||target.slot);
  const labels=cat==='armor'?['armor','armour','defensive']:['primary','secondary','melee'];
  if(labels.includes(preferred))labels.unshift(...labels.splice(labels.indexOf(preferred),1));
  const attrs=['data-armoryid','data-armouryid','data-uid','data-item-uid','data-itemuid','data-weaponid','data-armorid','data-armourid','data-instance-id','data-armory-uid','data-item-unique-id','data-itemuniqueid','data-unique-id'];
  const inventory='ul.items-list,ul.items,.items-cont,.items-wrap,#inventory-container,#mainContainer .items-list,ul[id$="-items"]';
  const itemRows='li[data-item],li[data-itemid],li[data-group="child"],.items-list > li,ul.items > li,ul[id$="-items"] > li,.items-cont > li';
  function visible(node){return !!node?.getClientRects().length}
  function seek(){
   if(!backgroundAccount()||location.pathname!=='/item.php'){close.onclick();return}
   const rows=new Set();
   const selector=attrs.map(a=>'['+a+'="'+uid+'"]').concat('[data-reactid$="$'+uid+'"]',itemRows).join(',');
   for(const node of document.querySelectorAll(selector)){
    const row=node.closest('li,tr,[role="row"]');
    if(!visible(row)||row.closest('.rrr-panel,[data-rhq104]')||row.matches('[data-group="parent"]'))continue;
    const exact=attrs.some(a=>node.getAttribute(a)===uid)||node.getAttribute('data-reactid')?.endsWith('$'+uid);
    if(exact||(!row.querySelector('li,tr')&&row.textContent.includes('['+uid+']')))rows.add(row);
   }
   if(rows.size===1){
    const row=[...rows][0],old=row.style.outline;
    row.style.outline='3px solid #ff5275';row.scrollIntoView({block:'center'});
    // PDA can finish laying out the category and sticky controls after the first scroll.
    const centerAgain=()=>{
     if(!row.isConnected||!box.isConnected)return;
     const rect=row.getBoundingClientRect(),viewport=window.visualViewport;
     const top=viewport?.offsetTop||0,height=viewport?.height||window.innerHeight;
     if(rect.top<top+height*0.18||rect.bottom>top+height*0.82)row.scrollIntoView({block:'center',behavior:'instant'});
    };
    const settle=setTimeout(centerAgain,650);
    const cancel=()=>clearTimeout(settle);
    window.addEventListener('touchstart',cancel,{once:true,passive:true});
    setTimeout(()=>window.removeEventListener('touchstart',cancel),700);
    note.textContent=target.name+' found. Open the highlighted item and tap Return to Faction.';
    stop();setTimeout(()=>{if(row.style.outline==='3px solid rgb(255, 82, 117)'||row.style.outline==='3px solid #ff5275')row.style.outline=old;box.remove()},15000);return;
   }
   // Expand only the inventory group for this model when Torn hides individual copies.
   for(const group of document.querySelectorAll('li[data-group="parent"]')){
    if(!visible(group)||expanded.has(group)||!group.closest(inventory))continue;
    if(Number(group.dataset.item||group.dataset.itemid)!==base&&!group.querySelector('img[src*="/items/'+base+'/"]'))continue;
    const toggle=group.querySelector('[aria-expanded="false"],.title-wrap');
    if(visible(toggle)&&!group.querySelector('[aria-expanded="true"]')){
     expanded.add(group);toggle.click();break;
    }
   }
   if(++attempts>=100){stop();note.textContent='HQ could not find the exact '+target.name+' ['+uid+'] in Items. Open its category and check the item ID.';return}
   if(attempts<2||(attempts-2)%10!==0)return;
   const tabs=document.querySelectorAll('[role="tab"],#category-wrap li,#category-wrap a,#category-wrap button,#tab-menu li,.items-categories li,.items-categories a,.items-categories button,[data-category],a[title],button[title]');
   for(const label of [...labels,'all items','all']){
    if(tried.has(label))continue;
    for(const tab of tabs){
     if(!visible(tab)||tab.closest('li[data-item],li[data-group],.rrr-panel,[data-rhq104]'))continue;
     const nodes=[tab,...tab.querySelectorAll('[title],[aria-label],[data-category],[alt],a[href^="#"]')];
     const matches=nodes.some(n=>['title','aria-label','data-category','alt','data-tooltip','data-title','href'].some(a=>normalize(n.getAttribute(a)?.replace(/^#\/?(?:tab=)?/,''))===label))||normalize(tab.textContent)===label;
     if(!matches)continue;
     tried.add(label);
     if(tab.getAttribute('aria-selected')!=='true'){
      (tab.matches('li')?tab.querySelector('a,button,[role="tab"]')||tab:tab).click();
     }
     note.textContent='Looking for '+target.name+' in '+label+'…';return;
    }
   }
  }
  timer=setInterval(seek,400);seek();
 }
 function borrowedGear135(p,items,who,names,preview,live){
  const rows=live?items.filter(x=>fresh(x,5)):items;
  if(!rows.length){p.append(el('small',live?'HQ has no confirmed loans to you in this snapshot.':'Waiting for current loan information.'));return}
  for(const x of rows){
   const missionCopy=!preview&&live&&x.policy===1;
   const a=gearCard114(p,x,x.cat,preview,'borrowed');
   if(!preview){
    const find=a.firstElementChild;find.dataset.borrowedCopy=x.uid;
    a.style.cursor='pointer';
    a.onclick=event=>{if(!event.target.closest('button'))find.click()};
   }
   if(missionCopy){
    a.firstElementChild.dataset.missionCopy=x.uid;
    if([HQ_OWNER,pilotPlayerId].includes(who)&&Number.isSafeInteger(x.missionSince)&&x.missionSince>0&&x.missionSince<=stamp()&&stamp()-x.missionSince<DAY){
     const test=el('button','Test return reminder');test.type='button';
     test.onclick=()=>{if((allowed()||canRead())&&report.id===who&&test.isConnected)observeMissionLoans(allowed()?ownerLoans:readerData,[x.cat,x.base,x.uid,x.missionSince].join('/'))};
     a.append(test);
    }
   }
   const owner=x.owner?ownerLabel134(x.owner,who,names,preview):'Owner unknown';
   a.append(el('small',(live?'':'Last seen · ')+owner+(x.request?' · Return requested':'')));
  }
 }

 let ownerLoans=null;
 function readOwnerLoans(result){
  if(!backgroundAccount()||!Number.isSafeInteger(result?.rev)||ownerLoans?.rev>result.rev)return;
  const borrowed=view111(result.stock,result.marks||{},HQ_OWNER,false,stamp()).borrowed;
  for(const row of borrowed){
   const clock=result.missionLoans?.[row.uid];
   if(clock?.holder===HQ_OWNER&&clock.base===row.base&&clock.cat===row.cat)row.missionSince=clock.since;
  }
  const ownerLoansChanged=ownerLoans?.rev!==result.rev||ownerLoans?.at!==result.at;
  ownerLoans={rev:result.rev,at:result.at,borrowed,returnInbox:result.returnInbox};
  observeMissionLoans(ownerLoans);
  if(allowed()&&root&&!memberPreview&&!demo){
   if(view===3&&root.open&&ownerLoansChanged)draw();
   findMissionTarget();
  }
 }
 function board111(p,data,who,preview){
  const names=preview?roster104():memberOwnerNames(),title=x=>ownerLabel134(x.owner,who,names,preview);
  const tabs={Upgrades:data.available,'My Gear':preview?data.mine:returnedCards(data.mine),'Borrowed':data.borrowed};
  if(data.leader)tabs['Manage']=data.all;
  if(!tabs[previewTab111])previewTab111='Upgrades';
  const redraw=()=>preview?draw():showReader111();
  const add=(host,t,fn,on=false)=>{const b=el('button',t);b.type='button';b.setAttribute('aria-pressed',String(on));b.onclick=()=>{if(b.isConnected&&(preview?allowed()&&memberPreview:canRead()&&readerId===who&&readerData===data))fn()};host.append(b)};
  const due=data.borrowed.filter(r=>r.request&&fresh(r,5));
  for(const x of previewTab111==='Borrowed'?[]:due){
   if(preview){
    const notice=gearCard114(p,x,x.cat,true);
    notice.append(el('strong','Return requested · return in Torn when finished.'));continue;
   }
   const a=gearCard114(p,x,x.cat,false,'return');
   a.append(el('strong','Return requested · return in Torn when finished.'));
  }
  if(data.leader&&!preview)for(const claim of data.claims||[]){
   const row=data.all.find(x=>x.uid===claim.uid&&x.base===claim.base);
   const box=card(p,(row?.name||'Deposit')+' #'+claim.uid+' · from '+claim.by+' · '+title(claim)+' · '+policies[claim.policy]);
   const act=action=>{
    if(window.confirm(action==='approve'?'Verified this depositor and exact item in Torn?':'Dismiss this deposit request?'))
     load111([{...claim,version:row?.version||0,action}]);
   };
   if(row&&fresh(row,5)&&row.at>claim.at)add(box,'Approve',()=>act('approve'));
   add(box,'Reject',()=>act('reject'));
  }
  for(const tab of Object.keys(tabs))add(p,tab,()=>{previewTab111=tab;previewFilter111='';redraw()},tab===previewTab111);
  if(previewTab111==='Borrowed'){borrowedGear135(p,data.borrowed,who,names,preview,true);return}
  if(previewTab111==='Upgrades'){
   if(preview&&!fresh(equipped,5))p.append(el('small','Compare your gear in Upgrades first. Preview uses your local equipment.'));
   if(!preview)add(p,pending?'Comparing…':'Compare my gear',async()=>{if(!pending){await read(true);showReader111()}});
   if(!preview)scheduleComparison();
   if(!personalCurrent()){
    if(!preview){previousUpgrades(p);const why=incompleteGearMessage();if(why)p.append(el('small',why))}
    return;
   }
   const mismatch=gearMismatch();
   if(mismatch){p.append(el('small',mismatchMessage(mismatch)));return}
   const prefs=el('details');prefs.append(el('summary','Comparison settings'));p.append(prefs);
   add(prefs,missionUse?'Mission use on':'Mission use off',()=>{missionUse=!missionUse;preview?draw():load111()},missionUse);
   const bonuses=el('select');bonuses.setAttribute('aria-label','Preferred bonus');
   for(const t of ['',...new Set(data.available.flatMap(x=>(x.detail?.perks||[]).map(y=>y.name)))]){const o=el('option',t||'All bonuses');o.value=t;bonuses.append(o)}
   bonuses.value=focus;bonuses.onchange=()=>{focus=bonuses.value;redraw()};prefs.append(bonuses);
   upgrades112(p,data.available,add);return;
  }
  const search=el('input');search.type='search';search.placeholder='Name or UID';search.value=previewFilter111;
  const list=el('div');if(previewTab111==='Manage')p.append(search);p.append(list);
  if(previewTab111==='My Gear'){
   if(!preview)spareSuggestion(p);
   const claims=(data.claims||[]).filter(x=>x.by===who&&x.owner===who&&!data.mine.some(r=>r.uid===x.uid));
   for(const x of claims){
    const item=data.labels?.find(r=>r.uid===x.uid&&r.base===x.base);
    card(p,item?.name||'Item #'+x.uid).append(el('small','Checking deposit · '+policies[x.policy]));
   }
   if(!claims.length&&!tabs['My Gear'].length)p.append(el('small','No personal gear in this snapshot.'));
  }
  function show(limit=15){
   list.replaceChildren();let n=0;
   if(previewTab111==='Manage'&&!previewFilter111.trim())return;
   for(const x of tabs[previewTab111]){
    if(previewTab111!=='My Gear'&&!x.confirmedReturn&&!fresh(x,5)||!label(x).toLowerCase().includes(previewFilter111.trim().toLowerCase()))continue;
    if(++n>limit)break;
    const a=previewTab111==='My Gear'?gearCard114(list,x,x.cat,preview):card(list,label(x));
    if(previewTab111==='My Gear')compact120(a,x,fresh(x,5),x);
    else a.append(el('div',(x.request?'Return requested':x.owner?policies[x.policy]:'Unassigned')+' · '+(x.owner?title(x):'Review')+(x.holder?' · '+x.holder:'')));
    if(previewTab111==='My Gear'||previewTab111==='Manage'){
     const edit=(policy,request=false,owner=x.owner)=>{
      const change={uid:x.uid,base:x.base,version:x.version,action:'edit',owner,policy,request};
      if(preview){sandbox111[x.uid]=change;draw()}else if(window.confirm('Update '+label(x)+'?'))load111([change]);
     };
     if(!x.request){
      if(data.leader&&previewTab111==='Manage'){
       const input=el('input');input.placeholder='Player ID';input.inputMode='numeric';a.append(input);
       add(a,'Assign player',()=>{if(id(Number(input.value)))edit(0,false,Number(input.value))});
       add(a,'Faction owned',()=>edit(2,false,'Faction'));
      }
      if(x.owner){
       if(previewTab111==='Manage')policies.forEach((t,i)=>add(a,t,()=>edit(i),x.policy===i));
       if(!preview&&previewTab111==='My Gear')myReturnControl(a,x,x,who,requestMemberReturn);
       else if(x.holder&&x.holder!=='Unknown'&&x.holder!=='In armory'&&!x.holder.endsWith(' ['+x.owner+']'))add(a,'Request return',()=>edit(0,true));
      }
     }else add(a,'Clear return flag',()=>edit(0));
    }
   }
   if(!n)list.append(el('small','No matching items.'));
   if(n>limit)add(list,'Show more',()=>show(limit+15));
  }
  search.oninput=()=>{previewFilter111=search.value;show()};show();
 }
 function memberView(p){
  if(shared?.marks||!shared)return preview111(p);
  p.append(el('strong','Member preview · owner test only'));
  button(p,missionUse?'Mission use on':'Mission use off',()=>{missionUse=!missionUse;draw()},missionUse);
  if(!shared||!fresh(shared,2)||!shared.snapshot||!fresh({at:shared.stockAt},5)){
   p.append(el('small','Load a fresh saved snapshot to preview member access.'));
   button(p,'Load owner cache',()=>exchange('read'));return;
  }
  const overrides=localBook();
  const data=memberStock103(shared.snapshot,[...shared.log,...Object.values(overrides).map(r=>({...r,owner:openPolicy(r,missionUse)?HQ_OWNER:0}))],stamp(),missionUse,HQ_OWNER);
  if(Object.keys(overrides).length)p.append(el('small','Includes local test marks. Members cannot see them.'));
  const visible=categories.flatMap(c=>data[c]).filter(x=>!disputed(x)&&!categories.some(c=>loaded[c]?.at>x.at));
  p.append(el('small',visible.length+' available · saved '+time(shared.stockAt)+' · confirm in Torn before borrowing.'));
 }
 // Keep browsing and loan filtering in Torn. Only render actionable comparisons.
 let nextComparison=0, comparisonTimer=0;
 function comparisonOpen(){
  return !document.hidden&&!demo&&!memberPreview&&paused===null&&
   (allowed()&&root?.open&&view===0||canRead()&&reader?.open&&previewTab111==='Upgrades');
 }
 function incompleteGearMessage(){
  if(equipped?.incomplete)return 'Equipped gear scan incomplete'+(equipped.missing?' · '+equipped.missing:'')+'.';
  const cat=slots.find(c=>loaded[c]?.incomplete);
  if(!cat)return '';
  const issues=Object.entries(loaded[cat].issues||{}).map(([issue,count])=>issue+' ('+count+')');
  return cat+' inventory incomplete'+(issues.length?' · '+issues.join(', '):'')+'.';
 }
 function personalCurrent(){
  return fresh(equipped,5)&&!equipped.incomplete&&slots.every(c=>fresh(loaded[c],5)&&!loaded[c].incomplete&&!partial[c]);
 }
 

 function gearMismatch(){
  if(!equipped||equipped.incomplete||!slots.every(c=>loaded[c]&&!loaded[c].incomplete&&!partial[c]))return '';
  const bag=new Map(),worn=new Map(equipped.rows.map(x=>[x.uid,x]));
  const describe=x=>(x.name||'Item')+' #'+x.uid;
  for(const cat of slots)for(const item of loaded[cat].rows){
   if(bag.has(item.uid))return describe(item)+' appears twice in personal inventory.';
   bag.set(item.uid,item);
  }
  for(const item of worn.values()){
   if(item.slot!=='Weapon'&&!slots.includes(item.slot))continue;
   const row=bag.get(item.uid);
   if(!row)return describe(item)+' is equipped but missing from personal inventory.';
   if(row.base!==item.base)return describe(item)+' has different item types in the two lists.';
   if(!row.equipped)return describe(item)+' is worn, but inventory lists it as unequipped.';
  }
  for(const row of bag.values())if(row.equipped&&!worn.has(row.uid))
   return describe(row)+' is marked equipped in inventory but missing from worn gear.';
  return '';
 }
 function retryRecord(issue){
  const existing=get('armoryRetry140',null);
  if(existing?.actor===report.id&&existing.issue===issue)return existing;
  const record={actor:report.id,issue,due:stamp()+minute,tried:false};
  set('armoryRetry140',record);
  return record;
 }
 function mismatchMessage(issue){
  const state=retryRecord(issue);
  if(state.verified)return 'Gear still differs after recheck. '+issue;
  if(state.tried){
   if(state.started&&stamp()-state.started<2*minute&&!state.finished)return 'Rechecking. '+issue;
   return 'Gear recheck incomplete. '+issue;
  }
  const seconds=Math.ceil((state.due-stamp())/1000);
  return issue+' '+(seconds>0?'Automatic recheck due in '+seconds+'s.':'Automatic recheck due · waiting for the next available background check.');
 }
 function scheduleComparison(){
  if(warmingGear||!comparisonOpen()||pending||loading||autoBusy||readerBusy||busy104)return;
  const issue=gearMismatch();
  if(issue&&personalCurrent()){retryRecord(issue);return}
  if(comparisonTimer||personalCurrent()||stamp()<nextComparison)return;
  comparisonTimer=setTimeout(()=>{
   comparisonTimer=0;
   if(warmingGear||!comparisonOpen()||pending||loading||autoBusy||readerBusy||busy104||personalCurrent())return;
   nextComparison=stamp()+5*minute;
   void read(true,true);
  },0);
 }
 function previousUpgrades(host){
  const saved=get('armoryUpgradeList138',null);
  if(saved?.actor!==report?.id||saved.faction!==FACTION||saved.focus!==focus||saved.mission!==missionUse||!fresh(saved,1440)||!Array.isArray(saved.rows))return;
  host.append(el('small','Last checked '+time(saved.at)+' · confirming availability'));
  for(const row of saved.rows)gearCard114(host,row,row.cat,true).append(el('small',row.why));
 }
 function rememberUpgrades(matches){
  if(memberPreview||demo||!personalCurrent()||!categories.every(c=>fresh(loaded[c],5)&&!partial[c]))return;
  const at=Math.min(equipped.at,...categories.map(c=>loaded[c].at),...slots.map(c=>loaded[c].at));
  const rows=matches.map(({x,cat,why})=>({uid:x.uid,base:x.base,name:x.name,cat,why,detail:x.detail||info[x.uid]}));
  const saved={actor:report.id,faction:FACTION,at,focus,mission:missionUse,rows};
  try{if(JSON.stringify(get('armoryUpgradeList138',null))!==JSON.stringify(saved))set('armoryUpgradeList138',saved)}catch{}
 }
 function upgrades112(p,items,add){
  const matches=[];
  for(const x of items){
   if(!fresh(x,5)||x.request||x.policy!==undefined&&!openPolicy(x,missionUse)||x.holder&&x.holder!=='In armory')continue;
   const cat=x.cat||categories.find(c=>loaded[c]?.rows.includes(x));
   const why=upgrade104({...x,cat,state:'in'});
   if(why)matches.push({x,cat,why});
  }
  matches.sort((a,b)=>Number(b.why.startsWith("Stronger"))-Number(a.why.startsWith("Stronger")));
  rememberUpgrades(matches);
  if(!matches.length){p.append(el('small',!categories.every(c=>fresh(loaded[c],5))?'Waiting for a newer inventory.':focus?'No confirmed upgrades with '+focus+'.':'No confirmed upgrades.'));return}
  const more=el('details');more.append(el('summary','More upgrades ('+(matches.length-3)+')'));
  matches.forEach(({x,cat,why},i)=>{
   const host=i<3?p:more;
   if(i===3)p.append(more);
   gearCard114(host,x,cat,memberPreview,'upgrade').append(el('small','↑ '+why));
  });
 }
 let shared=null,loading=false,fromCache=false,clearMarker=()=>{},missionUse=false;
 const reviewFor=x=>shared?.log?.filter(r=>r.uid===x.uid&&r.base===x.base).at(-1);
 function snapshot(){
  if(fromCache||!factionEvidence())throw Error('Scan first');
  return stock102(Object.fromEntries(categories.map(c=>[c,loaded[c].rows.map(x=>({...x,detail:info[x.uid]}))])),stamp());
 }
 // Keep the owner's confirmed item locations available on the next Torn page.
 function returnLedger(){
  const actor=report.id;
  try{
   const value=JSON.parse(localStorage.getItem('rhq.returns.'+FACTION+'.'+actor));
   if(value?.actor===actor)return value;
  }catch{}
  const value=get('armoryReturnLedger154',null);
  return value?.actor===actor?value:{actor,rev:-1,items:{},seen:{}};
 }
 function saveReturnLedger(value){
  try{localStorage.setItem('rhq.returns.'+FACTION+'.'+value.actor,JSON.stringify(value))}catch{}
  set('armoryReturnLedger154',value);
 }
 function showConfirmedReturns(data){
  if(!backgroundAccount()||!Number.isSafeInteger(data.rev)||(!Array.isArray(data.ownedReturns)&&(!data.stock||!data.marks)))return false;
  const ledger=returnLedger();
  if(data.rev<ledger.rev)return false;
  let dirty=false;
  const pending=ledger.pendingReturns??={};
  const acknowledged=ledger.acknowledgedReturns??={};
  const entries=Array.isArray(data.ownedReturns)?data.ownedReturns:
   categories.flatMap(cat=>(data.stock[cat]||[]).map(row=>({...row,cat,mark:data.marks[row.uid]})));
  const present=new Set();
  for(const row of entries){
   const {cat}=row, m=row.mark||(Array.isArray(data.ownedReturns)?row:null), old=ledger.items[row.uid];
   present.add(String(row.uid));
   const confirmed=m?.owner===report.id&&m.base===row.base&&Number.isSafeInteger(m.returnedAt)&&m.returnedAt>0&&!m.request;
   // A confirmed return is an event. A later loan or an earlier stock timestamp
   // can change the location card without invalidating the receipt.
   if(confirmed&&m.returnedAt>=stamp()-DAY&&m.returnedAt<=stamp()&&
      m.returnedAt>(acknowledged[row.uid]||0)&&m.returnedAt>(pending[row.uid]?.at||0)){
    pending[row.uid]={at:m.returnedAt,name:row.name};dirty=true;
   }
   if(!confirmed||row.holder!=='In armory'||row.at<m.returnedAt){
    if(old){delete ledger.items[row.uid];dirty=true}
    continue;
   }
   if(!old||old.at!==row.at||old.version!==m.version||old.base!==row.base){
    ledger.items[row.uid]={uid:row.uid,base:row.base,cat,at:row.at,name:row.name,detail:row.detail,version:m.version,policy:m.policy,returnedAt:m.returnedAt};
    dirty=true;
   }
  }
  for(const uid of Object.keys(ledger.items))if(!present.has(uid)){delete ledger.items[uid];dirty=true}
  if(dirty||ledger.rev!==data.rev){ledger.rev=data.rev;saveReturnLedger(ledger)}
  const previous=document.getElementById('rhq-return-receipt');
  const receipts=Object.entries(pending),actor=ledger.actor;
  if(!receipts.length||document.hidden||ocCombatPage()){previous?.remove();return dirty}
  const signature=JSON.stringify([actor,receipts]);
  if(previous?.dataset.receipts!==signature){
   previous?.remove();
   const box=el('section'),dismiss=el('button','Dismiss');
   box.id='rhq-return-receipt';box.dataset.receipts=signature;
   box.setAttribute('role','alert');box.style.cssText='position:fixed;top:calc(env(safe-area-inset-top,0px) + 12px);right:12px;max-width:90vw;z-index:2147483647;background:#242127;color:white;border:2px solid #55cf88;padding:12px';
   box.append(el('strong','Returned to faction: '+receipts.map(([,receipt])=>receipt.name).join(', ')),dismiss);
   dismiss.onclick=()=>{
    box.remove();
    if(!backgroundAccount()||report.id!==actor)return;
    const latest=returnLedger();
    for(const [uid,receipt] of receipts){
     if(latest.pendingReturns?.[uid]?.at!==receipt.at)continue;
     latest.acknowledgedReturns[uid]=receipt.at;delete latest.pendingReturns[uid];
    }
    saveReturnLedger(latest);
   };
   document.body.append(box);
  }
  return dirty;
 }
 async function applySharedGear(data){
  if(report?.id!==HQ_OWNER)return applyMemberGear(data);
  if(shared?.rev>data.rev||ownerLoans?.rev>data.rev)return;
  const returnsChanged=showConfirmedReturns(data);
  if(allowed()&&!demo&&!pending&&!loading&&(!shared||data.rev>shared.rev||data.at>shared.stockAt))
   await exchange('read',{},data);
  else readOwnerLoans(data);
  if(returnsChanged&&allowed()&&root?.open&&view===1&&!demo&&!memberPreview)draw();

 }
 async function exchange(op,change={},warm=null){
  if(!allowed()||demo||loading||pending)return;
  const e=epoch,g=generation,token=get('hqToken','');
  if(!token){msg='Verify your HQ account before loading owner records.';draw();return}
  const valid=()=>e===epoch&&g===generation&&allowed()&&token===get('hqToken','');
  loading=true;if(!warm){msg='Checking owner cache…';draw()}
  try{
   const url=HQ_URL.replace('/beta/report','/owner/armory');
   const payload=op==='read'?undefined:{op,rev:shared?.rev,...change};
   if(payload){sharedGearRevision++;del('armoryWorker140')}
   const result=warm||(!payload&&autoBusy&&cachedArmory(token,url))||await hqRequest(payload?'POST':'GET',token,payload,url);
   if(!valid())return;
   if(!Number.isSafeInteger(result.rev)||!Array.isArray(result.log))throw Error('Invalid cache');
   shared={snapshot:result.stock?stock102(result.stock,stamp()):null,rev:result.rev,log:result.log,at:stamp(),stockAt:result.at,offlineAt:Number.isSafeInteger(result.offlineAt)?result.offlineAt:0,marks:result.schema===111?result.marks:null,claims:result.claims};
   readOwnerLoans(result);
   nextPolicy111=stamp()+minute;
   if(!shared.marks)syncText111='Local · sync upgrade pending';
   else if(merge111().length){nextPolicy111=0;if(!autoBusy)queue111()}
   msg=op==='stock'?'Faction snapshot saved.':op==='review'?'Review saved.':'Owner records synced.';
   if(op==='read'&&result.stock&&!categories.some(c=>partial[c]||loaded[c]&&!fromCache&&loaded[c].at>=result.at)){
    const stock=shared.snapshot;
    for(const c of categories){
     const rows=stock[c];
     loaded[c]={rows,at:result.at,incomplete:true,issues:{'Cached observations only':rows.length}};
     for(const x of rows)if(x.detail&&(!info[x.uid]||x.detail.at>info[x.uid].at))info[x.uid]=x.detail;
    }
    fromCache=true;summary='Owner cache · '+(stock.weapons.length+stock.armor.length)+' items · '+time(result.at)+' · preview only';
   }else if(op==='read'&&!result.stock)msg=factionEvidence()?'Open Owner sync to save this snapshot.':'Scan faction gear, then save it in Owner sync.';
  }catch(err){
   if(valid()){
    shared=null;syncText111='Local · retry sync';nextPolicy111=stamp()+minute;
    msg=err.message==='HTTP 409'?'Records changed. Load owner cache again before saving.':'Owner sync unavailable. Local scans still work. Load the cache and try again.';
   }
  }finally{if(e===epoch){loading=false;if(valid()){display116(localBook());draw()}}}
 }
 function cacheControls(p){
  const d=el('details');d.className='rhq-sync';d.append(el('summary','Owner sync'+(shared?' · revision '+shared.rev:'')));
  d.append(el('small','Only your verified account can read faction gear, borrowers and lending decisions across devices. Personal inventory and watch history stay here.'));
  d.append(el('small','Load records first, then scan faction gear and save the snapshot within five minutes. Cached gear is for preview only.'));
  button(d,'Load owner cache',()=>exchange('read'));
  if(shared&&!fromCache&&factionEvidence())button(d,'Save faction snapshot',()=>{
   try{return exchange('stock',{stock:snapshot()})}catch{msg='Refresh faction gear before saving.';draw()}
  });
  button(d,autoOn()?'Auto refresh on':'Auto refresh off',()=>{
   set('armoryAuto103',!autoOn());nextAuto=0;draw();maintain();
  },autoOn());
  d.append(el('small','Use shared gear first. If background updates fall behind, scan while Armory is visible. Personal inventory stays here.'));
  if(shared?.log.length){
   const log=el('details');log.append(el('summary','Ownership and policy history'));
   for(const r of [...shared.log].reverse())log.append(el('small',time(r.at)+' · #'+r.uid+' · '+(r.owner?'Owner confirmed · '+policies[r.policy]:'Disputed · blocked')));
   d.append(log);
  }
  d.append(el('small',syncText111));policies111(d);p.append(d);
 }
 function savedMatch(x){
  return fresh({at:shared?.stockAt},5)&&categories.some(c=>shared?.snapshot?.[c]?.some(y=>y.uid===x.uid&&y.base===x.base&&y.at===x.at&&y.holder===x.holder));
 }
 function reviewControls(a,x,history){
  if(marked(x)){a.append(el('small',(marked(x).synced?'Synced · ':'Local override · ')+policies[marked(x).policy]+' · manage on the Torn row'));return}
  const r=reviewFor(x);
  a.append(el('small',r?.owner?'Owner-confirmed #'+r.owner+' · '+policies[r.policy]:r?'Ownership disputed · blocked':'Ownership unverified · no lending permission'));
  if(!shared||!fresh(x,5)||!savedMatch(x)||disputed(x)){
   if(!shared||fromCache||!factionEvidence()||disputed(x)||!fresh(x,5))return;
   a.append(el('small','Save the current faction snapshot in Owner sync before reviewing.'));return;
  }
  const personal=history?.find(y=>y.holder==='Personal inventory'&&y.personalOnly&&!y.issued&&y.base===x.base&&y.at<x.at);
  if(!r?.owner&&!personal&&view!==2)return;
  if(!r?.owner&&history?.some(y=>y.base!==x.base)){a.append(el('small','UID conflict · check in Torn.'));return}
  let proof;
  if(!r?.owner){
   a.append(el('small',personal?'Prior personal sighting · verify the deposit in Torn.':'Leadership review · check the deposit record for this exact UID.'));
   proof=el('input');proof.placeholder='Enter deposit UID from Torn';proof.inputMode='numeric';
   proof.setAttribute('aria-label','Deposit UID for '+label(x));a.append(proof);
  }

  const save=(owner,policy)=>{
   if(!fresh(x,5)||!savedMatch(x)||disputed(x)||!loadedRows().includes(x)){msg='Refresh the faction scan.';draw();return}
   if(owner&&!r?.owner&&proof?.value?.trim()!==String(x.uid)){
    msg='Enter the exact UID from your own Torn deposit record.';draw();return;
   }
   if(window.confirm((owner?'I checked the deposit record and confirm this is my own gear. ':'Dispute ownership and block recommendations. ')+label(x)+' · '+policies[policy]+'. HQ only. Existing loans stay in Torn.'))
    return exchange('review',{uid:x.uid,base:x.base,owner,policy,confirm:true});
  };
  if(!r?.owner)button(a,'Confirm my contribution',()=>save(HQ_OWNER,0));
  else{
   for(const [i,title] of policies.entries())button(a,title,()=>save(HQ_OWNER,i),r.policy===i);
   button(a,'Dispute ownership',()=>save(0,0));
  }
 }
 const loadedRows=()=>categories.flatMap(c=>loaded[c]?.rows||[]);
 function findItem(x,requirePolicy=false){
  clearMarker();
  const category=loaded.armor?.rows.includes(x)?'armour':'weapons',hash=location.hash;
  const good=()=>(allowed()||canRead())&&(!requirePolicy||openPolicy(policyFor(x),missionUse))&&!demo&&!document.hidden&&fresh(x,5)&&(canRead()?fresh(readerData,5):fromCache?savedMatch(x):factionEvidence())&&x.holder==='In armory'&&!disputed(x)&&loadedRows().includes(x);
  const fail=t=>{if(canRead()){readerMsg=t;showReader111()}else{msg=t;draw()}};
  if(!good())return fail('Refresh faction gear and check availability first.');
  const target='#/tab=armoury&start=0&sub='+category;
  if(!hash.toLowerCase().includes('sub='+category))location.hash=target;
  const route=location.hash;
  const attrs=['data-uid','data-item-uid','data-itemuid','data-armory-uid','data-item-unique-id','data-itemuniqueid','data-unique-id'];
  const selector=attrs.map(k=>'['+k+']').join(',');
  const match=()=>{
   const native=nativeRows();
   if(native)return native.items.find(y=>y.uid===x.uid&&y.base===x.base&&y.state==='in'&&y.row.getClientRects().length)?.row||null;
   const found=new Set();
   for(const n of document.querySelectorAll(selector)){
    if(panel.contains(n)||!n.getClientRects().length)continue;
    const ids=node=>attrs.map(k=>node.getAttribute(k)).filter(Boolean);
    if(!ids(n).includes(String(x.uid)))continue;
    const row=n.closest('li,tr,[role="row"],[data-armory-row]')||n;
    const all=[row,...row.querySelectorAll(selector)].flatMap(ids);
    if(all.some(v=>v!==String(x.uid))||!row.textContent.toLowerCase().includes(x.name.toLowerCase())||/loaned to|issued to|unavailable|borrowed by/i.test(row.textContent))return null;
    found.add(row);
   }
   return found.size===1?[...found][0]:null;
  };
  let attempts=0;
  const seek=()=>{
   if(!good()||location.hash!==route)return;
   const row=match();
   if(!row&&++attempts<8){const timer=setTimeout(seek,300);clearMarker=()=>clearTimeout(timer);return}
   if(!row)return fail('No unique visible UID for '+label(x)+'. Check the Weapons or Armor list. No name or stat guesses.');
   const before=row.style.outline;
   const tag=el('span',' #'+x.uid+' · exact match');
   tag.style.cssText='color:#ffcc73;font-weight:bold;pointer-events:none';
   (row.querySelector('td')||row).append(tag);
   row.style.outline='3px solid #ffb54c';row.scrollIntoView({block:'center'});
   const until=stamp()+12000;
   const timer=setInterval(()=>{if(!good()||location.hash!==route||stamp()>=until||match()!==row)clearMarker()},300);
   clearMarker=()=>{clearInterval(timer);tag.remove();row.style.outline=before;clearMarker=()=>{}};
  };
  seek();
 }
 function inventory(pages,mine,cat){
  const rows=new Map(),bad=new Set(),times=[],issues={};
  const flag=(name,n=1)=>{issues[name]=(issues[name]||0)+n};
  for(const p of pages){
   const list=mine?p.inventory?.items:p.inventory,t=mine?p.inventory?.timestamp:p.inventory_timestamp;
   if(!Array.isArray(list)||!id(t))throw Error('Unexpected inventory response');
   times.push(t*1000);
   for(const r of list){
    if(!r||!id(r.id)||!id(r.amount)){flag('invalid rows');continue}
    // Ordinary unequipped stacks can legitimately have no unique item ID.
    if(mine&&r.uid===null&&r.equipped===false)continue;
    const ids=mine?[r.uid]:r.uids;
    if(!Array.isArray(ids)){flag('missing UID list');continue}
    if(ids.length<r.amount)flag('unlisted UIDs',r.amount-ids.length);
    if(ids.length>r.amount){flag('excess IDs in row');for(const uid of ids){bad.add(uid);rows.delete(uid)}continue}
    for(const uid of ids){
     if(!id(uid)){flag('invalid or missing UIDs');continue}
     if(rows.has(uid)||bad.has(uid)){flag('duplicate UIDs');rows.delete(uid);bad.add(uid);continue}
     const holder=mine?'Personal inventory':r.loaned===null?'In armory':id(r.loaned?.id)?String(r.loaned.name)+' ['+r.loaned.id+']':'Unknown';
     if(holder==='Unknown')flag('unknown borrowers');
     rows.set(uid,{uid,base:r.id,name:String(r.name),slot:mine?cat:r.type,holder,equipped:r.equipped===true,issued:r.faction_owned===true,personalOnly:mine&&r.faction_owned===false,spare:mine&&r.faction_owned===false&&r.equipped===false,at:t*1000});
    }
   }
  }
  if(new Set(times).size!==1)flag('different snapshot times');
  if(!times.length)flag('no pages');
  return {rows:[...rows.values()],at:Math.min(...times),issues,incomplete:Object.keys(issues).length>0};
 }
 function details(data){
  const a=data.itemdetails;
  return (Array.isArray(a)?a:[a]).filter(r=>id(r?.uid)&&id(r.id)&&(r.stats===null||typeof r.stats==='object')&&Array.isArray(r.bonuses)).map(r=>({
   uid:r.uid,base:r.id,name:r.name,slot:r.type==="Weapon"&&r.sub_type==="Temporary"?"Temporary":r.type==="Armor"?"Defensive":r.type,damage:r.stats?.damage,accuracy:r.stats?.accuracy,armor:r.stats?.armor,...(Number.isFinite(r.stats?.quality??r.quality)?{quality:r.stats?.quality??r.quality}:{}),
   perks:r.bonuses.map(b=>({name:b.title,value:b.value})),at:stamp()}));
 }
 const stats=x=>x.slot==='Defensive'?[x.armor]:[x.damage,x.accuracy];
 function compare(x,others,focus){
  const peers=others.filter(y=>y.slot===x.slot);
  if(!peers.length||!slots.includes(x.slot)||[x,...peers].some(y=>!stats(y).every(Number.isFinite)))return 'Missing comparison data';
  const sameModel=peers.filter(y=>y.base===x.base&&y.name===x.name);
  if(sameModel.some(y=>y.quality>x.quality&&stats(y).every((n,i)=>n===stats(x)[i])))return 'Review higher quality gear';
  if(x.slot==='Defensive'){
   const same=peers.filter(y=>y.name&&y.name===x.name);
   if(!same.length||same.some(y=>y.uid===x.uid))return 'Check coverage and set bonuses manually';
   if(same.some(y=>y.perks.some(b=>!x.perks.some(k=>k.name===b.name&&Number.isFinite(k.value)&&Number.isFinite(b.value)&&k.value>=b.value))))return 'Review lost bonuses';
   return same.every(y=>x.armor>y.armor)?'Stat upgrade':'Already matched or better';
  }
  if([x,...peers].some(y=>y.perks.some(b=>!Number.isFinite(b.value))))return 'Review unknown bonuses';
  const best=y=>Math.max(0,...y.perks.filter(b=>b.name===focus).map(b=>b.value));
  if(peers.some(y=>y.uid===x.uid||y.damage>=x.damage&&y.accuracy>=x.accuracy&&best(y)>=best(x)))return 'Already matched or better';
  if(peers.some(y=>y.perks.some(b=>b.name!==focus&&!x.perks.some(k=>k.name===b.name&&k.value>=b.value))))return 'Review lost bonuses';
  if(focus&&peers.every(y=>best(x)>best(y)&&x.damage>=y.damage-1&&x.accuracy>=y.accuracy-1))return 'Stronger '+focus+' · check stat trade-off';
  return peers.every(y=>x.damage>=y.damage&&x.accuracy>=y.accuracy&&best(x)>=best(y))?'Stat upgrade':'Mixed stats · review manually';
 }
 function example(){
  const gun={name:'Sample rifle',slot:'Primary',damage:69,accuracy:61,perks:[{name:'Revitalize',value:12}],holder:'In armory',policy:2,at:stamp()};
  return {audit:[],items:[
   {...gun,uid:101,owner:'You',source:'Deposit A'},
   {...gun,uid:102,owner:'Rabbit B',policy:1},
   {...gun,uid:103,owner:'You',holder:'Rabbit C',policy:0,source:'Deposit A'},
   {...gun,uid:104,owner:'Unknown',dispute:true},
   {...gun,uid:105,owner:'Faction',name:'Sample vest',slot:'Defensive',armor:48,perks:[]}
  ]};
 }
 const held=x=>x.until>stamp();
 function available(x,mission){return !x.dispute&&x.owner!=='Unknown'&&x.holder==='In armory'&&!x.request&&!held(x)&&(x.policy===2||mission&&x.policy===1)}
 function change(book,ids,action,mission=false){
  const copy=JSON.parse(JSON.stringify(book));
  if(!ids.length||new Set(ids).size!==ids.length)return;
  for(const uid of ids){
   const x=copy.items.find(y=>y.uid===uid);
   if(!x)return;
   const own=x.owner==='You'&&!x.dispute;
   if(own&&policies.includes(action)){x.policy=policies.indexOf(action);delete x.until}
   else if(action==='Donate'&&own&&x.source==='Deposit A'&&!x.request&&!held(x)&&x.holder==='In armory'){x.owner='Faction';x.policy=2}
   else if(action==='Return when finished'&&own&&!x.request&&!['In armory','You'].includes(x.holder)){x.request=true}
   else if(action==='Cancel request'&&own&&x.request)delete x.request;
   else if(action==='Hold'&&available(x,mission)){x.until=stamp()+10*minute;x.mission=x.policy===1}
   else if(action==='Release'&&held(x))delete x.until;
   else if(action==='Simulate loan'&&held(x)&&!x.dispute&&x.holder==='In armory'&&x.policy&&(!x.mission||mission)){x.holder='Rabbit C';delete x.until}
   else if(action==='Simulate return'&&x.holder==='Rabbit C'){x.holder='In armory';delete x.request;delete x.mission}
   else if(action==='Resolve as faction stock'&&x.dispute){x.owner='Faction';x.dispute=false;x.policy=2}
   else return;
   x.at=stamp();copy.audit.push({uid,at:x.at,action,holder:x.holder,owner:x.owner});
  }
  return copy;
 }
 let inFlight=null,partial={},diagnostic="",nextRequest=0,activeScan=false,paused=null,summary="",lastDraw=0,root,view=0,demo=false,mission=false,focus='',msg='',filter='',pending=false,epoch=0,loaded={},info={},equipped=null,selected=new Set(),preview=null;
 const key='armoryPractice95',allowed=()=>!nativeFailed&&report?.id===HQ_OWNER&&report.faction===FACTION&&get('key','')&&reportKey===get('key','')&&isHQLeader(HQ_OWNER)&&location.pathname==='/factions.php'&&/(?:^#\/?|[&?])tab=armou?ry(?:&|$)/i.test(location.hash)&&!ocCombatPage();
 function reset(){locatedPilotItem=null;returnStatus.clear();returnInbox=null;ownerLoans=null;clearTimeout(comparisonTimer);comparisonTimer=nextComparison=0;pages114.clear();if(syncTimer111)clearTimeout(syncTimer111);syncTimer111=nextPolicy111=refresh111=as111=0;queued118=[];readerBusy=false;readerData=null;conflicts111=[];readerMsg=syncText111=previewFilter111='';sandbox111={};previewTab111='Upgrades';detach108();leads.clear();newsVersion=retryNews=0;newsStatus="";if(session104!==generation||report?.id!==HQ_OWNER||!get('key',''))news104.clear();release104();clearReader();document.removeEventListener('visibilitychange',scheduleDepositCheck);clearTimeout(depositTimer);depositTimer=nextAuto=nextDepositCheck=0;autoBusy=memberPreview=false;clearMarker();shared=null;loading=fromCache=missionUse=false;epoch++;paused=null;summary="";root?.remove();root=null;partial={};diagnostic="";loaded={};info={};equipped=null;pending=false;view=0;demo=mission=false;focus=msg=filter='';selected.clear();preview=null}
 const fresh=(s,min)=>s&&stamp()>=s.at&&stamp()-s.at<min*minute;

 function backgroundAccount(){
  return !nativeFailed&&id(report?.id)&&(report.id!==HQ_OWNER||isHQLeader(HQ_OWNER)&&autoOn())&&report.faction===FACTION&&
   !!get('key','')&&reportKey===get('key','')&&!!get('hqToken','');
 }
 function warmPersonal(){
  if(!backgroundAccount()||pending)return;
  const saved=get('armoryPersonal140',null);
  if(saved?.schema!==143||saved.actor!==report.id||saved.faction!==FACTION||!fresh(saved,10))return;
  if(saved.equipped&&(!equipped||saved.equipped.at>equipped.at)){
   equipped=saved.equipped;
   for(const x of equipped.rows)info[x.uid]=x;
  }
  for(const cat of slots){
   const slice=saved.slots[cat];
   if(slice&&!partial[cat]&&(!loaded[cat]||slice.at>loaded[cat].at||(slice.at===loaded[cat].at&&(!loaded[cat].incomplete||!slice.incomplete))))loaded[cat]=slice;
  }
 }
 function savePersonal(){
  if(!backgroundAccount()||!equipped)return;
  set('armoryPersonal140',{schema:143,actor:report.id,faction:FACTION,at:stamp(),equipped,
   slots:Object.fromEntries(slots.filter(c=>loaded[c]).map(c=>[c,loaded[c]]))});
 }
 // The gear list and ranked-war checks belong to the current player's private storage.
 function spareInventory(){
  if(!personalCurrent()||gearMismatch())return [];
  const worn=new Set(equipped.rows.map(x=>x.uid));
  return slots.flatMap(cat=>loaded[cat].rows).filter(x=>x.spare===true&&x.personalOnly&&!x.issued&&!x.equipped&&!worn.has(x.uid));
 }
 function spareCache(){
  const saved=get('armorySpares144',null);
  return saved?.actor===report.id?saved:{actor:report.id,checked:0,items:{}};
 }
 async function checkSpares(valid){
  if(!valid())return;
  const rows=spareInventory(),saved=spareCache();
  if(!rows.length||stamp()-saved.checked<minute)return;
  const items={},byUid=new Map(rows.map(x=>[x.uid,x]));
  for(const row of rows){
   const old=saved.items[row.uid];
   if(old?.base===row.base&&fresh(old,1440))items[row.uid]=old;
  }
  const batch=rows.filter(x=>!items[x.uid]).slice(0,25);
  if(!batch.length)return;
  set('armorySpares144',{actor:report.id,checked:stamp(),items});
  const data=await api('/v2/torn/'+batch.map(x=>x.uid).join(',')+'/itemdetails',reportKey);
  if(!valid())return;
  const details=Array.isArray(data.itemdetails)?data.itemdetails:[data.itemdetails];
  for(const row of batch)items[row.uid]={base:row.base,at:stamp()-1435*minute,rw:false};
  for(const d of details){
   if(!d||byUid.get(d.uid)?.base!==d.id||!batch.some(x=>x.uid===d.uid)||!Array.isArray(d.bonuses))continue;
   const rw=['yellow','orange','red'].includes(d.rarity)&&d.bonuses.length>0;
   items[d.uid]={base:d.id,at:stamp(),rw,bonus:rw?d.bonuses.map(b=>String(b.title||'').slice(0,60)).filter(Boolean).join(' / '):''};
  }
  set('armorySpares144',{actor:report.id,checked:stamp(),items});
 }
 function spareSuggestion(host){
  if(!backgroundAccount()||demo||memberPreview)return;
  const records=spareCache().items;
  const matches=spareInventory().filter(x=>records[x.uid]?.base===x.base&&records[x.uid].rw&&fresh(records[x.uid],1440));
  if(!matches.length)return;
  const box=el('details');
  box.append(el('summary',matches.length+' unequipped ranked-war '+(matches.length===1?'piece':'pieces')+' you could lend'));
  box.append(el('small','Want to share? On the Torn Deposit screen, choose Keep mine and Free to use to keep ownership and let another Renegade borrow it.'));
  for(const x of matches)box.append(el('div',x.name+' · '+records[x.uid].bonus));
  host.append(box);
 }
 async function backgroundPersonal(){
  if(!backgroundAccount()||document.hidden)return;
  warmPersonal();
  const issue=gearMismatch(),previous=get('armoryRetry140',null);
  const same=issue&&previous?.actor===report.id&&previous.issue===issue;
  const retry=Boolean(same&&!previous.tried&&stamp()>=previous.due);
  const actor=report.id,k=reportKey,session=generation,token=get('hqToken','');
  const valid=()=>!document.hidden&&backgroundAccount()&&report.id===actor&&reportKey===k&&
   generation===session&&token===get('hqToken','');
  const last=get('armoryCheck140',null),sameActor=last?.actor===actor;
  if(sameActor&&fresh({at:last.at},0.5)&&!retry)return;
  const fullAt=sameActor?last.fullAt:0;
  set('armoryCheck140',{actor,at:stamp(),fullAt});
  const started=stamp();
  if(retry)set('armoryRetry140',{...previous,tried:true,started});
  let sample;
  try{sample=await api('/v2/user/equipment',k)}catch{}
  if(!valid()||!Array.isArray(sample?.equipment)){
   if(retry&&valid())set('armoryRetry140',{...previous,tried:true,started,finished:true});
   return;
  }
  const signature=rows=>rows.map(x=>x.uid+':'+x.base).sort().join(',');
  const worn=details({itemdetails:sample.equipment});
  const changed=equipped&&signature(worn)!==signature(equipped.rows);
  const due=!equipped||(!personalCurrent()&&(!fullAt||stamp()-fullAt>=5*minute));
  if(changed||due||retry){
   if(changed)for(const cat of slots)delete loaded[cat];
   set('armoryCheck140',{actor,at:stamp(),fullAt});
   await read(true,true,false,Boolean(changed||retry),true,sample);
   if(valid())set('armoryCheck140',{actor,at:stamp(),fullAt:stamp()});
  }
  if(!valid())return;
  if(!backgroundAccount()||document.hidden)return;
  const next=gearMismatch();
  if(retry&&(!next||next===issue))set('armoryRetry140',{...previous,tried:true,started,finished:true,verified:!!next&&personalCurrent()&&!diagnostic});
  if(next&&(!same||next!==issue))set('armoryRetry140',{actor:report.id,issue:next,due:stamp()+minute,tried:false});
  else if(!next&&previous&&personalCurrent()&&!diagnostic)del('armoryRetry140');
  await checkSpares(valid);
 }
 async function read(personal,automatic=false,depositCheck=false,forcePersonal=false,background=false,equipmentSample=null,returnProbe=null){
  if(!(background?personal&&backgroundAccount():allowed()||personal&&canRead())||pending||demo||document.hidden)return;
  if(loading)return;
  if(!automatic)clearMarker();
  if(!personal&&fromCache){for(const c of categories)delete loaded[c];fromCache=false}
  activeScan=personal;paused=null;summary='';
  const e=epoch,g=generation,k=reportKey;
  const actor=report?.id,token=get('hqToken','');
  const ok=()=>epoch===e&&generation===g&&reportKey===k&&(background?
   backgroundAccount()&&report.id===actor&&get('hqToken','')===token&&!document.hidden:
   (allowed()||personal&&canRead())&&(!automatic||(personal?comparisonOpen():depositCheck?!demo&&paused===null:active()||busy104&&inlineList&&!demo)));
  pending=true;diagnostic='';msg='Checking Torn…';draw();
  let stage='Opening armory';
  function reason(err){
   const t=String(err?.message||'');
   if(/^Torn API error [0-9]{1,4}$/.test(t))return t+(/ (2|7|16)$/.test(t)?' · check key and faction access':'');
   if(/^HTTP [0-9]{1,3}$/.test(t))return t;
   if(['Connection timed out','Connection failed','Unexpected inventory response','Missing inventory list','Missing snapshot time','Unexpected equipment list','Missing item details','Inventory changed during scan','Paused','Unapproved API endpoint','Invalid gear selection','Repeated inventory page','Invalid next page','Page safety limit'].includes(t))return t;
   return err?.name==='SyntaxError'?'Unreadable API response':'Unexpected response or processing error';
  }
  const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  async function request(path,cursor){
   // One outstanding request. Sleeping tabs never build up catch-up credit.
   if(inFlight)await inFlight.catch(()=>{});
   while(ok()&&(document.hidden||stamp()<nextRequest)){
    await sleep(document.hidden?1000:Math.min(2250,nextRequest-stamp()));
   }
   if(!ok())throw Error('Paused');
   nextRequest=stamp()+2250;
   inFlight=Promise.resolve(cursor===undefined?api(path,k):apiAt(path,k,cursor));
   let a;try{a=await inFlight}finally{inFlight=null}
   if(!ok())throw Error('Paused');
   return a;
  }
  try{
   if(!personal&&!automatic&&!/(?:^|[?&])sub=(?:weapons|armou?r)(?:&|$)/i.test(location.hash)){
    location.hash='#/tab=armoury&start=0&sub=weapons';
   }
   stage='Equipped gear';
   if(personal&&(forcePersonal||equipped?.incomplete||!fresh(equipped,5))){
    const a=equipmentSample||await request('/v2/user/equipment');
    if(!Array.isArray(a.equipment))throw Error('Unexpected equipment list');
    const worn=details({itemdetails:a.equipment});
    const parsed=new Set(worn.map(x=>x.uid));
    const missing=a.equipment.find(x=>x?.uid&&!parsed.has(x.uid));
    equipped={at:stamp(),rows:worn,incomplete:Boolean(missing),missing:missing?String(missing.name||'Item').slice(0,100)+' #'+missing.uid:''};
    for(const x of worn)info[x.uid]=x;
    if(background)savePersonal();
   }
   const cats=personal?slots:categories,limit=personal?250:100,ttl=5;
   // Alternate categories so a long weapons list cannot starve armor.
   const deposits=depositCheck?pending108():[];
   const queue=cats.filter(cat=>returnProbe?.cat===cat||forcePersonal||partial[cat]||(personal&&loaded[cat]?.incomplete)||!fresh(loaded[cat],ttl)||deposits.length>0);
   const restarted=new Set();
   while(queue.length){
    const cat=queue.shift();
    let pages=partial[cat]||[];
    const snapshot=p=>personal?p.inventory?.timestamp:p.inventory_timestamp;
    const i=pages.length;
    stage=(personal?'Personal ':'Faction ')+cat+' · page '+(i+1);
    msg='Checking '+stage+' · continuing automatically';draw();
    if(i>=100)throw Error('Page safety limit');
    const offset=pages.nextOffset??0;
    const endpoint='/v2/'+(personal?'user':'faction')+'/inventory';
    const p=returnProbe?.cat===cat&&!i&&!restarted.has(cat)?returnProbe.first:await request(endpoint+'?cat='+cat+'&limit='+limit+'&offset='+offset,offset%limit?offset:undefined);
    const list=q=>personal?q.inventory?.items:q.inventory,lines=list(p);
    if(!Array.isArray(lines))throw Error('Missing inventory list');
    if(!id(snapshot(p)))throw Error('Missing snapshot time');
    if(i&&snapshot(p)!==snapshot(pages[0])){
     delete partial[cat];
     if(restarted.has(cat))throw Error('Inventory changed during scan');
     restarted.add(cat);diagnostic='Torn updated '+cat+'. Rechecking that category once.';
     queue.unshift(cat);continue;
    }
    if(i&&lines.length&&pages.some(prev=>JSON.stringify(list(prev))===JSON.stringify(lines)))throw Error('Repeated inventory page');
    // A grouped inventory may return fewer rows than requested. Only take a
    // numeric cursor from Torn. Never reuse a supplied URL or its credentials.
    const next=p._metadata?.links?.next,total=p._metadata?.total;
    let more=false,advance=offset+limit;
    // Follow sparse pages, but cap an endless sequence of empty links.
    const blanks=lines.length?0:(pages.blanks||0)+1;
    let uncertain='';
    if(next){
     let parsed;
     try{parsed=new URL(next,'https://api.torn.com'+endpoint)}catch{}
     const value=parsed?.searchParams.get('offset');
     if(parsed?.origin!=='https://api.torn.com'||parsed.pathname!==endpoint||parsed.searchParams.getAll('offset').length!==1||
        (parsed.searchParams.has('cat')&&parsed.searchParams.get('cat').toLowerCase()!==cat.toLowerCase())||
        !/^[1-9]\d{0,4}$/.test(value)||Number(value)<=offset||Number(value)>limit*99){
      if(lines.length)throw Error('Invalid next page');
      uncertain='invalid link on empty page';
     }else if(blanks>=3){
      uncertain='end unconfirmed after consecutive empty pages';
     }else{
      advance=Number(value);more=true;
     }
    }else if(next===undefined){
     // Older responses omit links. Totals may count units rather than rows.
     more=lines.length===limit&&(!Number.isInteger(total)||total>offset+lines.length);
     if(lines.length&&lines.length<limit&&Number.isInteger(total)&&total>offset+lines.length){
      advance=offset+lines.length;more=true;
     }
    }
    pages.blanks=blanks;
    pages.nextOffset=advance;
    pages.push(p);
    if(more){partial[cat]=pages;queue.push(cat);continue}
    loaded[cat]={...inventory(pages,personal,cat),pages:pages.length};
    if(uncertain){
     loaded[cat].issues[uncertain]=blanks;loaded[cat].incomplete=true;
     loaded[cat].uncertainEnd=true;loaded[cat].lastOffset=offset;
    }
    delete partial[cat];
    if(background)savePersonal();
   }
   stage='Tracking selected UIDs';if(!background&&allowed())trace(personal);
   if(!personal&&!fromCache&&!demo)settle108(loadedRows());
   if(depositCheck){msg='';draw()}
   let batchNo=0,missing=0;
   const book=depositCheck?localBook():{};
   const detailIds=returnProbe?[]:depositCheck
    ?deposits.filter(x=>x.owner===HQ_OWNER&&book[x.uid]?.base===x.base&&book[x.uid]?.owner===HQ_OWNER).map(x=>x.uid)
    :cats.flatMap(c=>loaded[c]?.rows.filter(x=>!personal||!automatic||x.equipped).map(x=>x.uid)||[]);
   const uids=[...new Set(detailIds)].filter(uid=>!fresh(info[uid],60));
   const batches=Math.ceil(uids.length/25);
   while(uids.length){
    stage='Item details · batch '+(++batchNo)+' of '+batches;msg=stage+' · continuing automatically';draw();const batch=uids.splice(0,25);
    const result=details(await request('/v2/torn/'+batch.join(',')+'/itemdetails'));
    for(const x of result)if(batch.includes(x.uid))info[x.uid]=x;
    missing+=batch.filter(uid=>!info[uid]||!fresh(info[uid],60)).length;
    if(!result.length)throw Error('Missing item details');
   }
   diagnostic=msg='';
   if(depositCheck)return;
   const gaps=cats.filter(c=>loaded[c].incomplete);
   summary=(personal?'Personal':'Faction')+' scan finished · '+cats.reduce((sum,c)=>sum+loaded[c].rows.length,0)+' UIDs · '+time(stamp())+'.';
   if(!personal&&gaps.length&&gaps.every(c=>tailOnly(loaded[c])))summary+=' Inventory end unconfirmed. Observed items only.';
   else if(gaps.length)summary+=' Incomplete data for '+gaps.join(', ')+'.';
   if(missing)summary+=' Missing details for '+missing+' items.';

  }catch(err){if(epoch===e){
   msg='';diagnostic='Scan incomplete · '+stage+' · '+reason(err)+'.';
  }}
  finally{if(epoch===e){
   pending=false;
   if(personal&&ok())savePersonal();
   if(!background){if(allowed()){display116(localBook());draw()}else if(canRead())showReader111();else reset()}
  }}
 }
 const time=t=>new Date(t).toISOString().slice(5,16).replace('T',' ')+' TCT';
 const label=x=>x.name+' #'+x.uid;
 const describe=x=>(x.slot==='Defensive'?'Armor '+(x.armor??'?'):'Damage '+(x.damage??'?')+' · Accuracy '+(x.accuracy??'?'))+(Number.isFinite(x.quality)?' · Quality '+x.quality+'%':'')+x.perks.map(b=>' · '+b.name+' '+b.value).join('');
 function button(p,t,fn,on=false){
  const b=el('button',t);b.type='button';b.disabled=pending||loading;b.setAttribute('aria-pressed',String(on));b.onclick=()=>{if(allowed()&&!pending&&!loading)fn();else if(!allowed())reset()};p.append(b);return b;
 }
 function card(p,t){const a=el('article');a.append(el('strong',t));p.append(a);return a}
 function practice(p){
  const book=get(key,null)||example();
  const save=(ids,action)=>{
   const next=change(get(key,null)||book,ids,action,mission);
   if(next)set(key,next);
   msg=next?action+' · '+ids.map(n=>'#'+n).join(', '):'State changed. Review the item again.';preview=null;selected.clear();draw();
  };
  const personal=[{slot:'Primary',damage:70,accuracy:61,perks:[]},{slot:'Defensive',armor:45,perks:[]}];
  if(!view){
   p.append(el('small','Sample loadout · rifle 70 damage / 61 accuracy · vest 45. Prioritizing Revitalize.'));
   button(p,mission?'Mission declared':'Declare mission use',()=>{mission=!mission;draw()},mission);
  }
  if(view===2){
   const permanent=book.items.filter(x=>!x.dispute&&x.owner==='Faction');
   p.append(el('small','Purchase review · no permanent stock for '+(slots.filter(s=>!permanent.some(x=>x.slot===s)).join(', ')||'any missing slots')+'. Private loans excluded.'));
  }
  for(const x of book.items){
   if(view===1&&x.owner!=='You'||view===0&&!available(x,mission)&&!held(x))continue;
   const a=card(p,label(x)),act=t=>button(a,t,()=>save([x.uid],t));
   a.append(el('small',x.owner+' · '+(x.dispute?'Disputed':policies[x.policy])+' · '+x.holder+' · '+time(x.at)));
   if(!view){
    a.append(el('div',describe(x)),el('small',compare(x,personal,'Revitalize')));
    if(held(x)){a.append(el('small','Held until '+time(x.until)));act('Release');act('Simulate loan')}
    else if(x.slot!=='Defensive')act('Hold');
   }else if(view===1){
    policies.forEach((t,i)=>button(a,t,()=>save([x.uid],t),i===x.policy));
    if(x.request){a.append(el('small','Pending return · '+x.holder));act('Cancel request')}
    else if(x.holder==='In armory'){
     a.append(el('small','Already in armory · still privately owned'));
     if(!held(x))button(a,selected.has(x.uid)?'Selected':'Select for donation',()=>{selected.has(x.uid)?selected.delete(x.uid):selected.add(x.uid);preview=null;draw()},selected.has(x.uid));
    }else if(x.holder!=='You')act('Return when finished');
   }else{
    if(x.dispute)act('Resolve as faction stock');
    if(held(x))act('Release');
    if(x.holder==='Rabbit C'){
     if(x.mission)a.append(el('small','Mission loan · return after use'));
     act('Simulate return');
    }
   }
  }
  if(view===1&&selected.size){
   if(!preview)button(p,'Preview permanent donation',()=>{preview=[...selected];draw()});
   else{p.append(el('div','Deposit A · '+preview.map(uid=>label(book.items.find(x=>x.uid===uid))).join(', ')+' · ownership transfers permanently in practice.'));button(p,'Confirm donation of '+preview.length,()=>save(preview,'Donate'))}
  }
  if(view===2){
   const inbox=el('details');inbox.append(el('summary','Private inbox · Rabbit C'));
   const notices=book.items.filter(x=>x.holder==='Rabbit C'&&x.request);
   if(!notices.length)inbox.append(el('small','No return requests'));
   for(const x of notices)inbox.append(el('small',label(x)+' · '+x.owner+' requested return when finished.'));
   p.append(inbox);
   const d=el('details');d.append(el('summary','History & receipts ('+book.audit.length+')'));
   for(const x of [...book.audit].reverse())d.append(el('small',time(x.at)+' · #'+x.uid+' · '+x.action+' · '+x.owner+' · '+x.holder));
   p.append(d);button(p,'Reset practice',()=>{if(window.confirm('Erase sample history and reset the practice board?')){del(key);selected.clear();msg='';draw()}});
  }
 }
 function tailOnly(s){
  return s?.uncertainEnd&&Object.keys(s.issues).length===1&&s.issues['end unconfirmed after consecutive empty pages']===3;
 }
 function factionEvidence(){
  if(!categories.every(c=>fresh(loaded[c],5)&&!partial[c]))return '';
  const scans=categories.map(c=>loaded[c]),rows=scans.flatMap(s=>s.rows);
  if(new Set(rows.map(x=>x.uid)).size!==rows.length)return '';
  if(scans.every(s=>!s.incomplete))return 'full';
  return scans.every(s=>s.at===scans[0].at&&(!s.incomplete||tailOnly(s)))?'observed':'';
 }
 function disputed(x){
  return slots.some(c=>loaded[c]?.rows.some(y=>y.uid===x.uid&&y.at>=x.at&&(!y.issued||y.base!==x.base)));
 }
 function live(p,settings){
  if(view===0&&root?.open){scheduleComparison();if(!personalCurrent()||!categories.every(c=>fresh(loaded[c],5)))previousUpgrades(p)}
  if(view===1)contributions111(p);
  const evidence=factionEvidence(),full=evidence==='full';
  const all=cats=>cats.flatMap(c=>loaded[c]?.rows||[]);
  const faction=all(categories),mine=all(slots);
  const detail=x=>fresh(info[x.uid],60)&&info[x.uid].base===x.base?{...info[x.uid],slot:x.slot}:null;
  const unique=(xs)=>new Set(xs.map(x=>x.uid)).size===xs.length;
  // Compare historical stats only. Never infer a loan, a withdrawal or ownership from this preview.
  const recent=categories.every(c=>fresh(loaded[c],15)&&!partial[c]);
  const mismatch=gearMismatch();
  const reason=!equipped?'Tap Scan my inventory & equipment to compare stats.':
   !recent?'Refresh faction gear for a recent snapshot.':
   !fresh(equipped,5)||!slots.every(c=>fresh(loaded[c],15)&&!partial[c])?'Refresh personal gear and equipment.':
   incompleteGearMessage()?incompleteGearMessage():
   mismatch?mismatchMessage(mismatch):
   !unique(faction)?'Conflicting faction UIDs. Compare again after a fresh scan.':'';
  const ready=!reason;

  settings.append(el('small','Loans and returns stay in Torn. Local sightings alone cannot verify ownership.'));
  if(pending){
   const stop=el('button','Pause scan');stop.type='button';
   stop.onclick=()=>{if(pending&&allowed()){epoch++;pending=false;autoBusy=false;paused=activeScan;msg='Scan paused. Progress kept in this tab.';draw()}};
   settings.append(stop);
   if(!view&&activeScan)p.append(el('small','Comparing your gear…'));
   for(const [cat,pages] of Object.entries(partial))settings.append(el('small',cat+' · '+pages.length+' pages read'));
   for(const [cat,s] of Object.entries(loaded))settings.append(el('small',cat+' · '+s.rows.length+' UIDs · '+time(s.at)));
   return;
  }
  cacheControls(settings);
  if(paused!==null)button(p,'Resume scan',()=>read(paused));
  button(settings,'Scan faction gear',()=>read(false));
  for(const [cat,pages] of Object.entries(partial))settings.append(el('small',cat+' · '+pages.length+(pages.length===1?' page':' pages')+' read · incomplete'));
  if(!view)button(p,'Compare my gear',()=>read(true));
  const diagnostics=el('details');
  diagnostics.append(el('summary','Scan details · '+Object.keys(loaded).length+' categories'));
  if(Object.keys(loaded).length)settings.append(diagnostics);
  for(const [cat,s] of Object.entries(loaded)){
   diagnostics.append(el('small',cat+' · '+s.rows.length+' UIDs · '+time(s.at)+(s.incomplete?' · incomplete':'')+(fresh(s,slots.includes(cat)?15:5)?'':' · stale')));
   if(s.uncertainEnd)diagnostics.append(el('small','Kept the items found. Last offset '+s.lastOffset+' · automatic ownership checks paused.'));
   if(s.incomplete)diagnostics.append(el('small',Object.entries(s.issues).map(([name,n])=>name+' ('+n+')').join(' · ')));
  }
  if(!view&&equipped){
   const d=el('details');d.append(el('summary','Worn gear · '+time(equipped.at)));
   for(const r of equipped.rows)d.append(el('small',label(r)+' · '+describe(r)));
   settings.append(d);
   const own=el('details');own.append(el('summary','Personal gear · track a deposit locally'));
   for(const x of mine.filter(x=>!x.issued&&fresh(x,5)&&!faction.some(y=>y.uid===x.uid))){
    const row=card(own,label(x));
    if(detail(x))row.append(el('small',describe(detail(x))));
    button(row,'Track before deposit',()=>{const w=get('armoryTrace95',{});if(!w[x.uid]&&fresh(x,5)){w[x.uid]=[x];set('armoryTrace95',w)}msg='Tracked in My Gear under Owner settings.';draw()});
   }
   settings.append(own);
  }
  if(!view&&faction.length){
   if(!ready){if(equipped)p.append(el('div',reason))}
   else{
    const prefs=el('details');prefs.append(el('summary','Comparison settings'));p.append(prefs);
    button(prefs,missionUse?'Mission use on':'Mission use off',()=>{missionUse=!missionUse;draw()},missionUse);
    const picker=el('select');picker.setAttribute('aria-label','Preferred bonus');
    const perks=[...new Set(faction.map(detail).filter(Boolean).flatMap(x=>x.perks.map(b=>b.name)))].sort();
    for(const t of ['',...perks]){const o=el('option',t||'All bonuses');o.value=t;picker.append(o)}
    picker.value=focus;picker.onchange=()=>{focus=picker.value;draw()};prefs.append(picker);
   }
  }
  const watch=get('armoryTrace95',{}),count=Object.keys(watch).length;
  if(view===1){
   if(!count)return;
   const watchPanel=el('details');watchPanel.className='rhq-watch';settings.append(watchPanel);watchPanel.append(el('summary','Private UID watchlist · '+count),el('small','Track from Personal gear or Manage to check a deposit, loan and return. Only selected observations are saved locally. A missing UID cannot prove withdrawal.'));
   for(const [uid,events] of Object.entries(watch)){
    const a=card(watchPanel,events[0].name+' #'+uid);
    for(const event of events)a.append(el('small',time(event.at)+' · '+event.holder+(event.partial?' · observed in partial scan':'')));
    const hits=faction.filter(x=>String(x.uid)===uid),own=mine.filter(x=>String(x.uid)===uid);
    const f=hits[0],m=own[0],latest=[...hits,...own,events.at(-1)].sort((a,b)=>b.at-a.at)[0];
    const conflict=hits.length>1||own.length>1||[...hits,...own].some(x=>x.base!==events[0].base)||(f&&m&&m.at===f.at&&!m.issued);
    const locationLabel=latest.issued?'Personal inventory · faction-issued':latest.holder;
    a.append(el('small',conflict?'Conflicting readings. Check in Torn.':'Last seen · '+locationLabel+' · '+time(latest.at)));
    if(!conflict&&f&&latest===f){
     if(f.holder==='In armory')button(a,'Find in armory',()=>findItem(f));
     reviewControls(a,f,events);
    }
    button(a,'Forget trace',()=>{const w=get('armoryTrace95',{});delete w[uid];set('armoryTrace95',w);draw()});
   }
   return;
  }
  if(!faction.length){if(view===2&&!loading)p.append(el('small','No gear loaded. Check Owner settings.'));return}
  if(!view){if(ready)upgrades112(p,faction,button);return}
  const input=el('input');input.type='search';input.placeholder='Find gear by name, UID or borrower';input.value=filter;
  const results=el('div');p.append(input,results);
  function list(limit=15){
   results.replaceChildren();let total=0;
   const query=filter.trim().toLowerCase();
   if(!query)return;
   const options=faction.filter(x=>[label(x),x.holder].join(' ').toLowerCase().includes(query));
   for(const x of options){
    if(++total>limit)break;
    const a=card(results,label(x));
    a.append(el('small',(fresh(x,5)?'':'Last seen · ')+x.holder+' · '+time(x.at)));
    if(x.holder==='In armory')button(a,'Find in armory',()=>findItem(x));
    reviewControls(a,x,watch[x.uid]);
    if(view===2&&evidence&&!disputed(x)&&!watch[x.uid])button(a,full?'Track this UID locally':'Watch observed UID',()=>{
     if(factionEvidence()!==evidence||disputed(x)||!categories.some(c=>loaded[c]?.rows.includes(x))){msg='Check the latest scan first.';draw();return}
     if(!fresh(x,5)){msg='Refresh inventory first.';draw();return}
     const w=get('armoryTrace95',{});if(!w[x.uid])w[x.uid]=[full?x:{...x,partial:true}];msg="Tracked in My Gear under Owner settings.";set('armoryTrace95',w);draw();
    });
   }
   if(!total)results.append(el('small','No matching gear in this scan.'));
   if(options.length>limit)button(results,'Show more ('+(options.length-limit)+')',()=>list(limit+15));
  }
  input.oninput=()=>{filter=input.value;list()};list();
 }
 function trace(personal){
  const evidence=factionEvidence();
  if(personal?!slots.every(c=>fresh(loaded[c],5)&&!loaded[c].incomplete&&!partial[c]):!evidence)return;
  const w=get('armoryTrace95',{}),rows=(personal?slots:categories).flatMap(c=>loaded[c].rows);
  const faction=categories.flatMap(c=>loaded[c]?.rows||[]);
  let dirty=false;
  for(const [uid,events] of Object.entries(w)){
   const matches=rows.filter(x=>String(x.uid)===uid),last=events.at(-1),x=matches[0];
   if(matches.length!==1||x.base!==last.base||!fresh(x,5)||x.at<=last.at||x.holder===last.holder)continue;
   // A newer personal sighting is local evidence only. Never infer a transaction from absence.
   if(personal){
    if(!x.personalOnly||faction.some(y=>y.uid===x.uid&&(y.at>=x.at||y.base!==x.base)))continue;
   }else if(disputed(x))continue;
   events.push(!personal&&evidence==='observed'?{...x,partial:true}:x);dirty=true;
  }
  if(dirty)set('armoryTrace95',w);
 }
 function draw(){
  if(!root||!allowed())return;
  schedule104();lastDraw=stamp();const p=root.lastElementChild;
  const settings=el('details');settings.className='rhq-settings';
  const old=p.querySelector?.('.rhq-settings');
  settings.open=!!old?.open;
  settings.append(el('summary','Owner settings'));
  p.replaceChildren();
  const exit=()=>{memberPreview=demo=false;as111=0;sandbox111={};view=0;msg=filter='';draw()};
  if(memberPreview){
   button(p,'Exit preview',exit);
   memberView(p);return;
  }
  if(demo){
   button(p,'Exit practice',exit);
   p.append(el('div','Practice only · sample gear · nothing sent to members'));
  }
  const bar=el('div');p.append(bar);
  if(bar.style){bar.style.display='flex';bar.style.flexWrap='wrap';bar.style.gap='5px';bar.style.margin='6px 0'}
  (demo?['Upgrades','My Gear','Manage']:['Upgrades','My Gear','Manage','Borrowed']).forEach((t,i)=>{
   const tab=el('button',t);tab.type='button';tab.setAttribute('aria-pressed',String(i===view));
   tab.onclick=()=>{if(allowed()){view=i;filter='';if(demo)msg='';draw()}};
   bar.append(tab);
  });
  if(demo){if(msg)p.append(el('small',msg));practice(p);return}
  button(settings,'Practice',()=>{demo=true;view=0;msg='';draw()});
  button(settings,'Member preview',()=>{memberPreview=true;sandbox111={};previewFilter111='';previewTab111='Upgrades';draw()});
  if(shared?.stockAt)settings.append(el('small','Torn inventory · '+time(shared.stockAt)+(fresh({at:shared.stockAt},5)?'':' · last seen')));
  if(shared?.offlineAt)settings.append(el('small','Background save · '+time(shared.offlineAt)));
  if(summary&&!summary.startsWith('Owner cache'))settings.append(el('small',summary));
  if(diagnostic){settings.append(el('small',diagnostic));p.append(el('small','Scan paused · see Owner settings.'))}
  if(msg){
   const status=el('small',msg);status.setAttribute('role','status');
   const routine=/^(Checking |Owner records synced|Review saved|Faction snapshot saved|Faction cache refreshed|Open Owner sync|Scan faction gear, then)/.test(msg)||msg.includes('continuing automatically');
   (routine?settings:p).append(status);
  }
  if(!pending&&(conflicts111.length||Object.keys(shared?.claims||{}).length)){
   button(p,'Review ownership changes',()=>{settings.open=true;const d=settings.querySelector('.rhq-sync');if(d){d.open=true;d.scrollIntoView({block:'nearest'})}});
  }
  if(view===3)borrowedGear135(p,ownerLoans?.borrowed||[],HQ_OWNER,roster104(),false,!!fresh(ownerLoans,5));
  else live(p,settings);
  for(const d of settings.querySelectorAll?.('.rhq-sync,.rhq-watch')||[]){
   if(old?.querySelector('.'+d.className)?.open)d.open=true;
  }
  p.append(settings);
 }
 function sync(){
  if(location.pathname==='/item.php'&&sessionStorage.getItem(missionTargetKey))findMissionTarget();
  warmPersonal();
  syncReader();
  try{watch104()}catch{news104.clear()}
  if(canRead()&&panel){deposit108();paint118();return}
  if(!panel||!allowed()||!isHQFactionPage(location.pathname,location.search,document)){detach108();if(root)reset();return}
  if(!root){
   root=el('details');root.className='hc hq-armory';root.append(el('summary','Armory Manager'),el('div'));
   document.addEventListener('visibilitychange',scheduleDepositCheck);
   root.ontoggle=()=>{if(root?.open){draw();maintain()}};
  }
  try{deposit108()}catch{detach108()}
  if(typeof MutationObserver!=='undefined')paint104();
  if(inlineList)refreshNews().catch(()=>{});
  scheduleDepositCheck();
  if(root.open||inlineList){
   maintain();
   if(active()&&!autoBusy&&!loading&&!pending&&!syncTimer111&&stamp()>=nextPolicy111){
    nextPolicy111=stamp()+minute;
    if(shared?.marks&&merge111().length)queue111();else exchange('read');
   }
  }
  if(root.open&&!pending&&stamp()-lastDraw>minute&&(memberPreview||!root.contains(document.activeElement)))draw();
  if(root.parentElement!==panel)panel.insertBefore(root,panel.querySelector('.rrr-body'));
 }
 return {sync,reset,inventory,details,compare,example,change,available,applySharedGear,backgroundAccount,backgroundPersonal,
  refreshLoanClock(data){
   const loans=report?.id===HQ_OWNER?ownerLoans:data;
   if(loans?.rev===data.rev&&loans.borrowed?.length)observeMissionLoans(loans);
  },
  idle:()=>!pending&&!loading&&!demo&&!memberPreview&&!busy104&&!readerBusy&&!autoBusy&&paused===null,
  applyPersonal(){
   if(pending||!backgroundAccount())return;
   warmPersonal();
   if(root?.open&&allowed())draw();
   else if(reader?.open&&canRead())showReader111();
  },
  canRetry:()=>!demo&&!memberPreview&&paused===null&&!(pending&&activeScan),
  comparisonOpen,personalCurrent,missionEnabled:()=>missionUse};
}
const hqArmory=armory95();
// A separate reader keeps scan progress and busy flags out of the interactive panel.

let warmingGear=false,sharedGearRevision=0;
let shortArmoryReadsUntil=0;
function cachedArmory(token,url){
 const saved=get('armoryWorker140',null);
 if(hqArmory.backgroundAccount()&&token===get('hqToken','')&&saved?.actor===report.id&&
    saved.url===url&&Date.now()>=saved.checked&&Date.now()-saved.checked<10000)return saved.data;
}
async function warmSharedArmory(){
 if(!hqArmory.backgroundAccount()||ocCombatPage()){
  document.getElementById('rhq-return-receipt')?.remove();
  document.getElementById('rhq-mission-return')?.remove();return;
 }
 const revision=sharedGearRevision,token=get('hqToken',''),actor=report.id,session=generation,url=(actor===HQ_OWNER?HQ_URL.replace('/beta/report','/owner/armory'):HQ_URL.replace('/beta/report','/beta/armory-111'))+'?sync=164'+(hqArmory.missionEnabled()?'&mission=1':'');
 const cached=get('armoryWorker140',null);
 const reusable=cached?.actor===actor&&cached.url===url&&Number.isSafeInteger(cached.data?.rev)&&Date.now()>=cached.checked&&Date.now()-cached.checked<60000;

 const watch=reusable&&Date.now()>=shortArmoryReadsUntil;
 // Time-based mission reminders still advance locally during an unchanged watch.
 const clock=watch?setInterval(()=>{
  if(!document.hidden&&!ocCombatPage()&&revision===sharedGearRevision&&session===generation&&
     hqArmory.backgroundAccount()&&report.id===actor&&get('hqToken','')===token)
   hqArmory.refreshLoanClock(cached.data);
 },2000):null;
 try{
  const readUrl=url+(reusable?'&since='+cached.data.rev:'')+(watch?'&watch=167':'');
  const reply=await hqRequest('GET',token,undefined,readUrl,'Bearer',watch?40000:15000);
  const data=reply.unchanged&&reusable&&reply.rev===cached.data.rev?cached.data:reply;
  if(revision===sharedGearRevision&&session===generation&&hqArmory.backgroundAccount()&&report.id===actor&&get('hqToken','')===token&&Number.isSafeInteger(data?.rev)){
   if(!reply.unchanged)set('armoryWorker140',{actor,url,checked:Date.now(),data});await hqArmory.applySharedGear(data);
  }
 }catch(error){
  if(watch&&session===generation&&token===get('hqToken','')&&
     ['timeout','connection failed','HTTP 502','HTTP 503','HTTP 504'].includes(error.message))
   shortArmoryReadsUntil=Date.now()+60000;
  if(session===generation&&actor===report?.id&&token===get('hqToken','')&&/^HTTP (401|403|404)$/.test(error.message))del('armoryWorker140');
 }finally{if(clock!==null)clearInterval(clock)}
}
async function warmPersonalArmory(){
 if(!hqArmory.backgroundAccount())return;
 const record=get('armoryRetry140',null);
 const due=record?.actor===report.id&&!record.tried&&Date.now()>=record.due;
 if(!(due?hqArmory.canRetry():hqArmory.idle()))return;
 warmingGear=true;
 const before=get('armoryPersonal140',null)?.at;
 try{await armory95().backgroundPersonal()}finally{
  warmingGear=false;
  if(before!==get('armoryPersonal140',null)?.at||get('armoryRetry140',null)?.actor===report?.id)hqArmory.applyPersonal();
 }
}


function readURL(path){return checkedURL(path)}
function checkedURL(path,cursor){
const u=new URL(path,'https://api.torn.com');
if(u.origin!=='https://api.torn.com'||u.username||u.password||u.hash)throw Error('Invalid API destination');
if(u.pathname==='/v2/faction/news'&&!/^\?cat=armoryDeposit&limit=100&sort=DESC(?:&nanostamp=\d{1,24})?$/.test(u.search))throw Error('Invalid deposit lookup');
const allowed={'/v2/faction/news':['cat','limit','sort','nanostamp'],'/v2/torn/calendar':[],'/v2/user/races':['limit','from','to'],'/v2/racing/races':['cat','limit','from','to'],'/v2/racing/tracks':[],'/v2/racing/cars':[],'/v2/user/personalstats':['cat'],'/user/':['selections','stat'],'/v2/user/attacks':['limit','sort','from','to'],'/v2/faction/attacks':['limit','sort','from','to','filters'],'/v2/faction/crimes':['cat','limit','offset','sort'],'/v2/user/organizedcrime':['timestamp'],'/v2/user/log':['limit','from','to','sort','timestamp','log','cat']};
const lookup=/^\/user\/[1-9]\d{0,11}$/.test(u.pathname)&&u.searchParams.getAll('selections').length===1&&u.searchParams.get('selections')==='basic';
const gearRead=/^\/v2\/(?:user\/equipment|torn\/[1-9]\d{0,15}(?:,[1-9]\d{0,15}){0,24}\/itemdetails)$/.test(u.pathname);
const stock=/^\/v2\/(?:user|faction)\/inventory$/.test(u.pathname);
if(stock){
 const mine=u.pathname.includes('/user/'),size=mine?250:100,p=u.searchParams;
 if(!['cat','limit','offset'].every(k=>p.getAll(k).length===1)||!(mine?['Primary','Secondary','Melee','Defensive','Booster','Energy Drink']:['weapons','armor','boosters','consumables','drugs']).includes(p.get('cat'))||p.get('limit')!==String(size)||!(Array.from({length:100},(_,n)=>String(n*size)).includes(p.get('offset'))||(Number.isInteger(cursor)&&cursor>0&&cursor<=99*size&&String(cursor)===p.get('offset'))))throw Error('Invalid gear selection');
}
const names=(stock?['cat','limit','offset']:gearRead?[]:null)||allowed[u.pathname]||(lookup?['selections']:null)||(/^\/v2\/racing\/[1-9]\d{0,11}\/race$/.test(u.pathname)?[]:null)||(/^\/torn\/\d+$/.test(u.pathname)&&u.searchParams.get('selections')==='rankedwarreport'?['selections']:null)||([ '/v2/faction/'+FACTION+'/basic','/v2/faction/'+FACTION+'/members'].includes(u.pathname)?[]:null)||(u.pathname==='/v2/faction/'+FACTION+'/rankedwars'?['limit']:null)||(u.pathname==='/v2/faction/'+FACTION+'/chains'?['limit','sort']:null)||(/^\/v2\/user\/\d+\/personalstats$/.test(u.pathname)?['stat','timestamp']:null);if(!names)throw Error('Unapproved API endpoint');
u.searchParams.delete('key');
if(u.pathname==='/v2/racing/races'){
const p=u.searchParams,cat=p.get('cat'),from=Number(p.get('from')),to=Number(p.get('to')),base=Date.UTC(2026,11,16)/1000;
const fixed=[3300,6900].flatMap(n=>[[base+n,base+n+900],...Array.from({length:3},(_,i)=>[base+n+i*300,base+n+(i+1)*300])]);
if(p.getAll('cat').length!==1||p.getAll('limit').length!==1||p.get('limit')!=='100'||!(cat==='available'&&!p.has('from')&&!p.has('to')||cat==='custom'&&p.getAll('from').length===1&&p.getAll('to').length===1&&fixed.some(([a,b])=>from===a&&to===b)))throw Error('Unapproved race list request');
}
for(const k of u.searchParams.keys())if(!names.includes(k))throw Error('Unapproved API parameter');
if(u.pathname==='/v2/user/races'){
const from=Number(u.searchParams.get('from')),to=Number(u.searchParams.get('to')),allowedDates=[1,2,3,7,8,9,10,14,15,16,17,18].map(d=>Date.UTC(2026,11,d)/1000-1);
if(!['limit','from','to'].every(k=>u.searchParams.getAll(k).length===1)||u.searchParams.get('limit')!=='100'||(!allowedDates.includes(from)&&!((from+1)%86400===0&&from>=Math.floor(Date.now()/86400000)*86400-7*86400-1&&from<Date.now()/1000))||to!==from+86400)throw Error('Unapproved historical race window');
}
if(u.pathname==='/user/'){
const selection=u.searchParams.get('selections'),stat=u.searchParams.get('stat');
if(selection==='personalstats'){if(stat!=='timeplayed'||u.searchParams.getAll('stat').length!==1||u.searchParams.getAll('selections').length!==1)throw Error('Unapproved selection');}
else if(!['profile','bars','bars,cooldowns','profile,bars','profile,bars,cooldowns','perks','money,refills'].includes(selection)||stat!==null)throw Error('Unapproved selection');
}
if(u.pathname==='/v2/user/personalstats'){if(u.searchParams.get('cat')!=='other'||u.searchParams.getAll('cat').length!==1)throw Error('Unapproved selection');}
else if(u.pathname.endsWith('/personalstats')&&u.searchParams.get('stat')!=='timeplayed')throw Error('Unapproved selection');
u.searchParams.set('comment','RRR Performance Tracker');return u;
}
function api(path,key){return apiAt(path,key)}
// Identical in-flight reads share a result. Account changes cancel queued work.
const pendingTornReads=new Map();
const localCallTimes=[];
let nextTornStart=0,tornBlockedUntil=0;
const waitTorn=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function localTornSlot(){
 const claim=()=>{
  const now=Date.now(),name='rhq.api164.starts';
  let times=localCallTimes;
  try{const saved=JSON.parse(localStorage.getItem(name)||'[]');if(Array.isArray(saved))times=saved}catch{}
  times=times.filter(t=>Number.isFinite(t)&&t>now-61000);
  if(times.length>=20)return Math.max(50,times[0]+61000-now);
  times.push(now);localCallTimes.splice(0,localCallTimes.length,...times);
  try{localStorage.setItem(name,JSON.stringify(times))}catch{}
  return 0;
 };
 return typeof navigator!=='undefined'&&navigator.locks?navigator.locks.request('rhq.api164.starts',claim):claim();
}
async function dispatchTorn(path,key,cursor,epoch){
 const current=()=>epoch===generation&&get('key','')===key&&!nativeFailed;
 const background=/\/attacks\?|\/log\?|\/itemdetails|stat=timeplayed&timestamp=/.test(path);
 while(current()){
  if(Date.now()<tornBlockedUntil)throw Error('Torn API error 5');
  const delay=nextTornStart-Date.now();
  if(delay>0){await waitTorn(delay);continue}
  nextTornStart=Date.now()+150;
  const token=get('hqToken',''),verified=token&&get('hqExpiry',0)>Date.now()/1000;
  if(verified&&['/v2/racing/cars','/v2/racing/tracks','/v2/torn/calendar'].includes(path)){
   const result=await hqRequest('GET',token,undefined,HQ_URL.replace('/report','/catalog-164')+'?resource='+encodeURIComponent(path));
   if(!current()||token!==get('hqToken',''))break;
   if(result.data)return result.data;
   if(result.wait>0){await waitTorn(Math.min(15000,result.wait));continue}
   throw Error('Shared catalog unavailable');
  }
  // Only these fixed faction-history requests have an actor-safe shared view.
  if(verified&&!cursor&&(
     path==='/v2/faction/'+FACTION+'/chains?limit=100&sort=DESC'||
     path==='/v2/faction/'+FACTION+'/rankedwars?limit=100'||
     /^\/v2\/faction\/crimes\?cat=all&limit=100&offset=(?:0|[1-9]00|1[0-9]00)&sort=DESC$/.test(path))&&report?.faction===FACTION&&reportKey===key){
   const url=HQ_URL.replace('/report','/catalog-164')+'?resource='+encodeURIComponent(path);
   const result=await hqRequest('GET',token,undefined,url);
   if(!current()||token!==get('hqToken',''))break;
   if(result.data)return result.data;
   if(result.wait>0){await waitTorn(Math.min(15000,result.wait));continue}
   if(!result.local)throw Error('Shared history unavailable');
  }
  const began=Date.now();
  const wait=verified?(await hqRequest('POST',token,{background},HQ_URL.replace('/report','/api-slot'))).wait:await localTornSlot();
  if(!current())break;
  if(!Number.isFinite(wait)||wait<0)throw Error('Invalid rate allowance');
  if(wait){await waitTorn(Math.min(wait,61000));continue}
  if(verified&&(get('hqToken','')!==token||Date.now()-began>=3000))continue;
  try{return await sendTorn(path,key,cursor)}
  catch(error){if(error.message==='Torn API error 5'||error.message==='HTTP 429'){
    tornBlockedUntil=Date.now()+61000;
    if(verified)void hqRequest('POST',token,{blocked:true},HQ_URL.replace('/report','/api-slot')).catch(()=>{});
   }throw error}
 }
 throw Error('Account changed');
}
async function apiAt(path,key,cursor){
 const checked=checkedURL(path,cursor),epoch=generation;
 const index=JSON.stringify([epoch,key,checked.href]);
 const existing=pendingTornReads.get(index);
 if(existing)return existing;
 const task=dispatchTorn(path,key,cursor,epoch).finally(()=>pendingTornReads.delete(index));
 pendingTornReads.set(index,task);
 return task;
}
function sendTorn(path,key,cursor){return new Promise((resolve,reject)=>{const u=checkedURL(path,cursor);u.searchParams.set('key',key);const timer=setTimeout(()=>reject(Error('Connection timed out')),25000);GM_xmlhttpRequest({method:'GET',url:u.href,timeout:20000,onload:r=>{clearTimeout(timer);try{if(r.status===429)throw Error('HTTP 429');if(r.status!==200)throw Error(/inventory|itemdetails|equipment/.test(path)?'HTTP '+Number(r.status):'API unavailable');const j=JSON.parse(r.responseText);if(j.error)throw Error('Torn API error '+j.error.code);resolve(j);}catch(e){reject(e);}},onerror:()=>{clearTimeout(timer);reject(Error('Connection failed'));},ontimeout:()=>{clearTimeout(timer);reject(Error('Connection timed out'));}});});}
let fullReportRefreshing=false;
let panel,badge,busy=false,report=null,reportKey=null,generation=0,queued=false,progress='Ready';
function showProgress(message){progress=message;const line=document.getElementById('rrr-progress');if(line)line.textContent=message;const setup=document.getElementById('rrr-setup-progress');if(setup)setup.textContent=message;}
function safeError(e){const m=e?.message||'';return /^Torn API error [0-9]+$/.test(m)||['API unavailable','Connection failed','Connection timed out','Unknown log response'].includes(m)?m:'Unexpected error (details withheld)';}
const PREF_TEXT={oc:'The Join OC button pauses for 90 seconds after a tap and hides during ranked wars and on attack pages. If your current OC score drops below 9.25 with sufficient evidence, reminders are re-enabled.',stack:'Choose how many hours before a chain or war your stacking reminders start (24–50, default 40). Reminders continue when drug cooldown ends or your energy reaches 1,000. Personal reminder timing and toggles do not change the official scoring allowance.'};
const METRIC_TEXT={'Energy usage':'40 points at your applicable weekly energy target. Normally 600 E per day; verified stacking allowances reduce the target. Extra recorded energy earns more.','Crime nerve':'10 points at your weekly nerve target; extra nerve use earns additional points.','Playtime':'20 points at the average cumulative weekly playtime of synced members. Latest recorded totals count even when a member is offline; Torn snapshots reconcile the live reading. At least two eligible members are required. Saved earlier weeks are preserved.','Organized crimes':'10 points for continuous recorded enrollment. Uncovered time reduces points; missing enrollment evidence is shown as pending; a valid saved result is retained while refreshing.','Donator':'5 points for active donator status.','War / chain':'15 baseline points for eligible war and chain participation; going beyond your 1% share earns extra points. Missing evidence remains pending.','Gym energy today':'Recorded gym energy compared with today\'s training target.','Gym energy this week':'Recorded gym energy against the applicable weekly training target.','Crime nerve today':'Recorded nerve spent on crimes against your daily target.'};
function effectiveOC(enabled,score){return enabled!==false||(number(score)!==null&&score<9.25);}
function stackReminderHours(value){return Number.isInteger(value)&&value>=24&&value<=50?value:40;}
function reminderPrefs(){const p=get('reminderPrefs',null);return p&&report&&p.id===report.id?{oc:p.oc!==false,stack:p.stack!==false,stackHours:stackReminderHours(p.stackHours)}:{oc:true,stack:true,stackHours:40};}
function saveReminderPrefs(p){if(!positiveId(report?.id))return;set('reminderPrefs',{id:report.id,oc:p.oc!==false,stack:p.stack!==false,stackHours:stackReminderHours(p.stackHours)});}
function personalStackEvent(events,now,prefs){if(!prefs.stack)return null;const hours=stackReminderHours(prefs.stackHours);const event=events.filter(e=>!(e.kind==='war'&&e.stackMuted)&&now>=e.start-hours*3600&&now<e.start).sort((a,b)=>a.start-b.start)[0];return event?{...event,hours}:null;}
function ocReminderEnabled(){const p=reminderPrefs();if(p.oc)return true;let score=null;try{if(report&&Date.parse(report.start)===windowFor(Date.now()).start)score=reportPreview(report).points.oc;}catch{}const on=effectiveOC(p.oc,score);if(on&&!p.oc)saveReminderPrefs({...p,oc:true});return on;}
function infoButton(message){const b=el('button','\u24d8');b.type='button';b.setAttribute('aria-label','Information');b.style.cssText='min-height:24px!important;padding:0 4px!important;margin:0 0 0 4px!important;background:transparent!important;border:0!important;font-size:13px!important;';b.onclick=()=>{const old=b.parentElement.querySelector('.rrr-info-text');if(old){old.remove();return;}const t=el('small',message);t.className='rrr-info-text';t.style.cssText='display:block;font-weight:normal;line-height:1.4;color:#ddd;';b.parentElement.append(t);};return b;}
function renderReminderPrefs(parent){if(!positiveId(report?.id))return;const d=el('section');d.className='rrr-section';d.append(el('h3','Reminders'));parent.append(d);for(const [k,label] of [['oc','OC reminders'],['stack','Xanax stacking reminders']]){const row=el('div');row.className='rrr-row';const caption=el('span',label);caption.style.cssText='flex:1;min-width:0;overflow-wrap:break-word';caption.append(infoButton(PREF_TEXT[k]));const b=el('button',(k==='oc'?ocReminderEnabled():reminderPrefs()[k])?'ON':'OFF');b.type='button';b.setAttribute('aria-pressed',String(b.textContent==='ON'));b.onclick=()=>{const p=reminderPrefs();p[k]=!(k==='oc'?ocReminderEnabled():p[k]);saveReminderPrefs(p);if(k==='oc')renderBadge();else{stackBadge?.remove();stackBadge=null;stackAttempt=0;void refreshStacking(true);}const on=k==='oc'?ocReminderEnabled():reminderPrefs()[k];b.textContent=on?'ON':'OFF';b.setAttribute('aria-pressed',String(on));};const controls=el('div');controls.style.cssText='display:flex;align-items:center;justify-content:flex-end;gap:4px;flex-shrink:0';if(k==='stack'){const select=el('select');select.style.cssText='font:inherit;color:#f5f5f5;background:#242424;border:1px solid #414141;border-radius:8px;min-height:32px;padding:4px;box-sizing:border-box;max-width:100%';select.title='Hours before event';select.setAttribute('aria-label','Stacking reminder lead time');for(let h=24;h<=50;h++){const o=el('option',h+'h');o.value=String(h);select.append(o);}select.value=String(reminderPrefs().stackHours);const id=report.id;select.onchange=()=>{if(report?.id!==id)return;const p=reminderPrefs();p.stackHours=stackReminderHours(Number(select.value));saveReminderPrefs(p);stackBadge?.remove();stackBadge=null;stackAttempt=0;void refreshStacking(true);};controls.append(select);}controls.append(b);row.append(caption,controls);d.append(row);}}
function ocCombatPage(){
 const {pathname,search,hash}=location;
 return !safeBadgeLocation(pathname,search)||/(?:^|[?#&/])(?:sid=|page=)?attack(?:ing)?(?:\.php)?(?:[/?&#=]|$)/i.test(search+'#'+hash);
}
let ocPauseTimer;
function ocPaused(id,now){
 let tab;
 try{tab=JSON.parse(sessionStorage.getItem('rrr.ocPause'));}catch{}
 const until=Math.max(0,...[tab,get('ocPause',null)].filter(p=>p?.id===id&&Number.isFinite(p.until)&&p.until>now&&p.until<=now+90000).map(p=>p.until));
 if(!until)return false;
 clearTimeout(ocPauseTimer);ocPauseTimer=setTimeout(renderBadge,until-now);
 return true;
}
function ocWarQuiet(id,now){
 const cache=get('ocWar',null),sec=Math.floor(now/1000);
 const valid=cache?.faction===FACTION&&Array.isArray(cache.starts)&&Number.isFinite(cache.at)&&cache.at<=now;
 const active=valid&&cache.starts.some(t=>t<=sec);
 const cal=get('calLast',null);
 const confirmed=cal?.actorId===id&&cal.faction===FACTION&&cal.until>sec&&Array.isArray(cal.events)&&
  cal.events.some(e=>e.kind==='war'&&(e.warId||e.source==='legacy')&&e.state==='confirmed'&&e.start<=sec&&(!e.end||e.end>sec));
 if(valid&&now-cache.at<(active?60000:600000)&&!(confirmed&&!active&&cal.at*1000>cache.at))return active;
 if(now>=ocWarRetryAt){
  ocWarRetryAt=now+60000;
  void rankedWarsForHQ(get('key','')).then(()=>renderBadge()).catch(()=>{});
 }
 return active||confirmed||!valid||now-cache.at>=600000;
}
function renderBadge(){
 const s=get('status',null),now=Date.now(),id=s?.id||report?.id;
 if(document.hidden||ocCombatPage()||ocPageLocation(location.pathname,location.search,location.hash)||
    !shouldBadge(s,now,Boolean(get('key','')))||!id||ocPaused(id,now)||!ocReminderEnabled()||ocWarQuiet(id,now)){
  badge?.remove();badge=null;return;
 }
 if(badge?.isConnected&&badge.dataset.actor===String(id))return;
 badge?.remove();badge=el('a','JOIN OC');badge.dataset.actor=String(id);
 badge.href='https://www.torn.com/factions.php?step=your#/tab=crimes';
 badge.className='rrr-oc rrr-oc-join';
 badge.setAttribute('aria-label','Not enrolled in organized crime. Open faction crimes.');
 badge.addEventListener('click',()=>{
  const pause={id,until:Date.now()+90000};
  try{sessionStorage.setItem('rrr.ocPause',JSON.stringify(pause));}catch{}
  set('ocPause',pause);
  badge?.remove();badge=null;
  ocPaused(id,pause.until-90000);
 });
 document.body.append(badge);
}

function hqMetric(label,value,target,missingLabel='Pending'){const card=el('div');card.className='rrr-metric';const row=el('div');row.className='rrr-row';const caption=el('span',label);try{if(METRIC_TEXT[label])caption.append(infoButton(METRIC_TEXT[label]));}catch{}row.append(caption,el('strong',value==null?missingLabel:String(value)+(target===0?' / excused':target?' / '+Math.round(target):'')));card.append(row);if(target){const track=el('div');track.className='rrr-track';const fill=el('div');fill.className='rrr-fill'+(value==null?' unknown':value>=target?' met':'');fill.style.width=value==null?'0%':Math.min(100,Math.max(0,value/target*100))+'%';track.append(fill);card.append(track);}return card;}
function renderScoreCard(body,r){const d=el('section');d.className='rrr-section';d.append(el('h3','Score breakdown'));const preview=reportPreview(r);
const note=text=>{if(!text)return;const row=el('small',text);row.style.display='block';row.style.marginTop='8px';row.style.lineHeight='1.4';d.append(row);};
const review=playReview(r,preview),week=Date.parse(r.start)/1000;
const partial=partialPlayLabel(r.playtime,week,r.id);
bars(d,preview.points,review?.estimate?'Est. '+review.estimate.points.toFixed(1)+' pts':partial?'Tracking · partial week':currentPlaytime(r.playtime,week)?'Awaiting comparison':'Awaiting weekly reading');
note(windowCaption(week));
if(partial)note('Playtime · '+partial);
if(review){
 note(review.estimate?playEstimateText(review.estimate,preview.subtotal):review.message);
 if(review.skipped)note('Local check · '+review.skipped+' inconsistent '+(review.skipped===1?'reading':'readings')+' set aside. HQ rechecks on refresh.');
 if(!currentPlaytime(r.playtime,week)){
  const status=sundayStatus(r.playtime,week);
  note(status||'Sunday baseline available. Waiting for a compatible later reading.');
 }
}
if(preview.retained?.length)note('Saved scores shown while updating');if(r.ocBackfill?.retained||(!r.ocBackfill||r.ocBackfill.error||r.ocBackfill.more||r.ocBackfill.current?.missing!==0)&&reportPreview(r).points.oc!==null)note('Organized crimes: saved or observed score · history updating');if(r.verifiedEvents?.current?.retained)note('War / chain: last recorded score · awaiting verification');body.append(d);}
function futureMenu(parent,title,items){const d=el('details');d.append(el('summary',title));for(const label of items){const b=el('button',label+' · Coming soon');b.type='button';b.disabled=true;d.append(b);}parent.append(d);}
function validDraft(kind,v){
if(kind==='afk'){const day=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(Date.parse(s)).toISOString().slice(0,10)===s;return day(v.start)&&day(v.end)&&v.start<=v.end&&typeof v.note==='string'&&v.note.length<=300;}
if(kind==='funds')return Number.isSafeInteger(v.amount)&&v.amount>0&&v.amount<=1000000000000&&typeof v.note==='string'&&v.note.trim().length>0&&v.note.length<=300;
return false;
}
function renderDraft(parent,r,kind,label){
const d=el('details');d.className='rrr-draft';d.append(el('summary',label));const saved=get('memberDrafts',{})?.[r.id]?.[kind]??{},fields={};
const field=(key,type,caption)=>{const l=el('label',caption),x=el(type==='textarea'?'textarea':'input');if(type!=='textarea')x.type=type;x.value=saved[key]??'';if(type==='textarea'){x.maxLength=300;x.rows=2;}if(type==='date')x.setAttribute('aria-label',caption);if(type==='number'){x.min='1';x.step='1';x.inputMode='numeric';}l.append(x);d.append(l);fields[key]=x;};
if(kind==='afk'){field('start','date','First AFK date (TCT)');field('end','date','Last AFK date (TCT)');}else field('amount','number','Amount ($ Torn cash)');
field('note','textarea',kind==='afk'?'Optional reason':'Reason for request');
const status=el('p',Object.keys(saved).length?'Local draft saved. Not sent.':'Private draft only; not sent to leadership.');
const save=el('button','Save draft'),clear=el('button','Clear draft');save.type=clear.type='button';
save.onclick=async()=>{const v=Object.fromEntries(Object.entries(fields).map(([k,x])=>[k,k==='amount'?Number(x.value):x.value]));if(!validDraft(kind,v)){status.textContent='Check dates, amount and reason.';return;}const all=get('memberDrafts',{});set('memberDrafts',{...all,[r.id]:{...all[r.id],[kind]:v}});status.textContent='Saving draft…';save.disabled=clear.disabled=true;try{await nativeQueue;const persisted=native?await native.get('rrr.memberDrafts',null):GM_getValue('rrr.memberDrafts',null);const actual=persisted?.[r.id]?.[kind];if(nativeFailed||!actual||Object.keys(v).some(k=>actual[k]!==v[k]))throw Error('Draft not persisted');status.textContent='Draft saved on this device. Not sent.';}catch{status.textContent='Could not verify draft save. Please retry.';}finally{save.disabled=clear.disabled=false;}};
clear.onclick=()=>{const all=get('memberDrafts',{}),mine={...all[r.id]};delete mine[kind];set('memberDrafts',{...all,[r.id]:mine});for(const x of Object.values(fields))x.value='';status.textContent='Draft cleared.';};d.append(save,clear,status);parent.append(d);
}

function historyAverage(mine,end,weeks){
const keys=['energy','nerve','playtime','oc','donator','event'],rows=[];
for(let i=0;i<weeks;i++){const row=mine[new Date(end-i*7*DAY).toISOString()];if(row&&keys.some(k=>number(row[k])!==null))rows.push(row);}
const complete=rows.filter(row=>keys.every(k=>number(row[k])!==null));
const points={},coverage={};for(const k of keys){const values=rows.map(row=>number(row[k])).filter(v=>v!==null);coverage[k]=values.length;points[k]=values.length?values.reduce((a,b)=>a+b,0)/values.length:null;}
const average=complete.length?complete.reduce((sum,row)=>sum+keys.reduce((n,k)=>n+row[k],0),0)/complete.length:null;
return {points,coverage,average,recorded:rows.length,complete:complete.length,weeks};
}
let historyRange=1;
function renderMemberMenu(body,r,faction,leadership){
const h=el('section');h.className='rrr-section';
const select=el('select');for(const [n,label] of HISTORY_RANGES){const o=el('option',label);o.value=String(n);select.append(o);}select.value=String(historyRange);const out=el('div');
const draw=()=>{out.replaceChildren();const mine=get('scoreHistory',{})[r.id]||{},v=historyAverage(mine,windowFor(Date.now()).start,historyRange);
if(!v.recorded){out.append(el('p','No data available for this period.'));return;}
const card=el('div');card.className='rrr-overview';card.append(el('p','Average weekly score'),Object.assign(el('strong',v.average===null?'Unavailable':previewLabel(v.average)+' / 100'),{className:'rrr-score'}),el('small',v.recorded+' / '+v.weeks+' weeks recorded'));
if(v.recorded<v.weeks)card.append(el('small','Data unavailable for '+(v.weeks-v.recorded)+' week(s).'));
if(v.complete<v.recorded)card.append(el('small','Average based on '+v.complete+' complete score breakdown(s).'));
out.append(card);bars(out,v.points);};select.onchange=()=>{historyRange=Number(select.value);draw();};h.append(select,out);body.append(h);draw();


}

function reportHeading(r){
 const at=Date.parse(r.coverage?.asOf);
 const previous=Date.parse(r.start)<windowFor(Date.now()).start?'Previous week · ':'';
 const through=Number.isFinite(at)?'Report through '+leaderDate(Math.floor(at/1000)):'Report time unavailable';
 return r.name+' | '+previous+through+(fullReportRefreshing?' · Refreshing':'');
}
function setFullReportRefreshing(active){
 fullReportRefreshing=active;
 const heading=document.getElementById('rrr-report-heading');
 if(heading&&report)heading.textContent=reportHeading(report);
}
function cachedReport(saved){return {...saved,status:'Cached; awaiting refresh'};}

const HQ_URL='https://renegade-hq.kukulies.workers.dev/v1/beta/report', HQ_HOUR=3600000;
function hqPayload(r,supportsEnergy=false,supportsLive=false){
if(!positiveId(r?.id)||r.faction!==FACTION||!r.week||r.status?.startsWith('Cached'))return null;
const weekStart=Date.parse(r.start)/1000,asOf=Math.floor(Date.parse(r.coverage?.asOf)/1000);
if(!Number.isSafeInteger(weekStart)||!Number.isSafeInteger(asOf)||asOf<weekStart||asOf>=weekStart+604800)return null;
const e=energyEvidence(r.week,r.attackEvidence?.current), metric=v=>number(v)!==null&&v<=10000000?v:null, p=reportPreview(r,false,false);
return {weekStart,asOf,id:r.id,faction:r.faction,gym:metric(r.week.gym),nerve:metric(r.week.nerve),energy:metric(e.total),warEnergy:metric(e.war),chainEnergy:metric(e.chainEnergy),playSeconds:metric(r.playtime?.current?.seconds),ocSeconds:metric(r.ocBackfill?.current?.seconds),donator:['active','inactive'].includes(r.donator)?r.donator:'pending',...(supportsEnergy?{energyPoints:metric(p.points.energy)}:{}),nervePoints:metric(p.points.nerve),ocPoints:metric(p.points.oc),eventPoints:metric(p.points.event),playFrom:r.playtime?.current?.from??null,playTo:r.playtime?.current?.to??null,...(supportsLive?livePlayFields(r,weekStart):{}),subtotal:metric((()=>{return p.subtotal===null?null:p.subtotal-(p.points.playtime??0)-(p.points.energy??0)+(e.total===null?0:40*e.total/4200);})())};
}
function livePlayFields(r,week){
 const live=r?.playtime?.live;
 return validPlayWindow(live,week)?{livePlaySeconds:live.seconds,livePlayTo:live.to}:{livePlaySeconds:null,livePlayTo:null};
}
function hqError(e){const m=e?.message;return /^(HTTP [1-5][0-9]{2}|timeout|connection failed|invalid response|report not accepted)$/.test(m)?m:'unexpected error';}
function hqRequest(method,token,payload,url=HQ_URL,scheme='Bearer',timeout=15000){return new Promise((resolve,reject)=>{
const timer=setTimeout(()=>reject(Error('timeout')),timeout+5000);
GM_xmlhttpRequest({method,url,headers:{Authorization:scheme+' '+token,'Content-Type':'application/json'},...(method==='POST'?{data:JSON.stringify(payload)}:{}),timeout,onload:r=>{clearTimeout(timer);if(r.status<200||r.status>=300){reject(Error('HTTP '+r.status));return;}try{resolve(JSON.parse(r.responseText));}catch{reject(Error('invalid response'));}},onerror:()=>{clearTimeout(timer);reject(Error('connection failed'));},ontimeout:()=>{clearTimeout(timer);reject(Error('timeout'));}});
});}
let hqBusy=false;
function hqStatus(s){set('hqStatus',s);const n=document.getElementById('rrr-hq-status');if(n)n.textContent=s;const setup=document.getElementById('rrr-setup-hq-status');if(setup)setup.textContent=s;}
function clearHQ(){document.getElementById('rhq-mission-return')?.remove();del('armoryMissionLoans');sessionStorage.removeItem('rhq-mission-return');hqArmory.reset();del('armorySpares144');del('armoryPersonal140');del('armoryCheck140');del('armoryRetry140');del('armoryWorker140');del("armoryTrace95");del("armoryAuto103");del("armoryMarks104");del("armoryShared118");del("armoryMyGear116");del("armoryDeposit108");del("armoryNews105");hqCalendar.reset();del('calLast');try{racing.clear();}catch{}stackBadge?.remove();stackBadge=null;del('hqConsent');del('hqVerifyConsent');const d=panel&&[...panel.querySelectorAll('details')].find(x=>x.querySelector('summary')?.textContent==='Leadership (beta)');if(d){const b=d.querySelector('button');const out=b?.nextElementSibling;if(out)out.replaceChildren(el('p','Reverify leadership to view reports.'));}for(const k of ['hqVerifiedWindow','hqToken','hqLast','hqUploadVersion','hqPlayUpload','hqUploadedWeek','hqRenewAttempt','leadEventEvidence','hqAttempt','hqStatus','sharedHQ','hqCohorts','hqLivePlayScores','hqLiveCapability','hqRole','hqExpiry','stackEvents','stackAlertState'])del(k);}
function playUploadStamp(payload){
 if(!payload||!Number.isSafeInteger(payload.weekStart))return null;
 const from=payload.weekStart,valid=(to,seconds)=>Number.isSafeInteger(to)&&to>from&&to<=from+604800&&number(seconds)!==null&&seconds<=to-from;
 const daily=payload.playFrom===from&&valid(payload.playTo,payload.playSeconds),live=valid(payload.livePlayTo,payload.livePlaySeconds);
 if(!daily&&!live)return null;
 return {id:payload.id,from,to:daily?payload.playTo:null,seconds:daily?payload.playSeconds:null,liveTo:live?payload.livePlayTo:null,liveSeconds:live?payload.livePlaySeconds:null};
}
function hasNewPlayUpload(payload,last){
 const p=playUploadStamp(payload);
 return Boolean(p&&(!last||p.id!==last.id||p.from!==last.from||(p.to!==null&&(last.to==null||p.to>last.to||p.to===last.to&&p.seconds!==last.seconds))||(p.liveTo!==null&&(last.liveTo==null||p.liveTo>=last.liveTo&&p.liveSeconds!==last.liveSeconds))));
}
function deniedHQ(e){return /^HTTP (401|403)$/.test(e?.message||'');}
function invalidateHQ(){
 for(const k of ['hqVerifiedWindow','hqExpiry','hqRole','sharedHQ','hqCohorts','hqLivePlayScores','hqLiveCapability','leadEventEvidence'])del(k);
}
function verificationDue(now){
 const expiry=Number(get('hqExpiry',0));
 return !get('hqToken','')||!Number.isFinite(expiry)||expiry<=now/1000+12*3600;
}
async function syncHQ(r,recover=false){
 let token=get('hqToken','');
 const key=get('key',''),epoch=generation,now=Date.now(),week=windowFor(now).start/1000;
 const active=()=>!nativeFailed&&epoch===generation&&key===get('key','')&&token===get('hqToken','')&&report?.id===r.id;
 const consent=()=>get('hqVerifyConsent',false)===true&&get('hqConsent',false)===true;
 if(!key||!r||r.faction!==FACTION||!active()||reportKey!==key||document.hidden||hqBusy||(!token&&!consent()))return;
 const renewal=recover||!token||consent()&&verificationDue(now);
 const currentPayload=(energy,live)=>{const p=hqPayload(r,energy,live);return p?.weekStart===windowFor(Date.now()).start/1000?p:null;};
 let payload=currentPayload(false,get('hqLiveCapability',null)===r.id);
 if(!renewal&&get('hqUploadedWeek',null)===week&&get('hqUploadVersion','')===VERSION&&now-get('hqLast',0)<HQ_HOUR&&!hasNewPlayUpload(payload,get('hqPlayUpload',null)))return;
 if(now-get('hqAttempt',0)<300000&&!recover&&!renewal||renewal&&now-get('hqRenewAttempt',0)<300000)return;
 hqBusy=true;set('hqAttempt',now);
 let renewed=false;
 async function renew(){
  if(!active()||!consent()||renewed||document.hidden||Date.now()-get('hqRenewAttempt',0)<300000)return false;
  renewed=true;set('hqRenewAttempt',Date.now());hqStatus('Checking HQ membership…');
  const data=await hqRequest('POST',key,{},HQ_URL.replace('/report','/register'),'Torn');
  if(!active()||!consent())return false;
  if(data.id!==r.id||!data.token||typeof data.token!=='string'||!['leader','member'].includes(data.role)||!(Number(data.expiresAt)>Date.now()/1000))throw Error('Registration failed');
  token=data.token;set('hqToken',token);set('hqExpiry',Number(data.expiresAt));
  set('hqRole',{id:r.id,role:data.role,expiresAt:Number(data.expiresAt),checkedAt:Date.now()});
  if(data.role!=='leader'){del('sharedHQ');del('leadEventEvidence');}
  sharedAttempt=0;return true;
 }
 try{
  if(renewal&&!await renew()){if(active()&&!consent())hqStatus('Open HQ connection and enable automatic membership verification.');return;}
  for(let attempt=0;attempt<2&&active();attempt++){
   try{
    if(!payload){del('hqAttempt');hqStatus('HQ connected · awaiting a current report');if(renewed)void refreshShared(true);return;}
    hqStatus('Sending HQ report…');
    const cap=await hqRequest('GET',token);
    if(!active())return;
    if(cap.id!==r.id)throw Error('Account mismatch');
    const live=cap.capabilities?.livePlaytimeV1===true;
    if(live)set('hqLiveCapability',r.id);else del('hqLiveCapability');
    payload=currentPayload(cap.capabilities?.energyPoints===true,live);
    if(!payload){del('hqAttempt');return;}
    const ack=await hqRequest('POST',token,payload);
    if(!active())return;
    if(ack.accepted!==true)throw Error('report not accepted');
    set('hqLast',Date.now());set('hqUploadedWeek',payload.weekStart);set('hqUploadVersion',VERSION);
    const stamp=playUploadStamp(payload);if(stamp)set('hqPlayUpload',stamp);
    sharedAttempt=0;void refreshShared(true);hqStatus('HQ sync: saved '+new Date().toISOString());return;
   }catch(e){
    if(!active())return;
    if(!deniedHQ(e))throw e;
    invalidateHQ();
    if(!await renew())throw e;
   }
  }
 }catch(e){
  if(!active())return;
  if(deniedHQ(e))invalidateHQ();
  hqStatus(deniedHQ(e)?(consent()?'HQ verification failed. Check your key and faction membership. Retry in 5 minutes.':'Open HQ connection and enable automatic membership verification.'):'HQ upload failed: '+hqError(e)+' · retry in 5 minutes.');
 }finally{hqBusy=false;if(epoch===generation&&panel?.querySelector('#rrr-setup-hq-status'))render();}
}
function renderHQ(settings){
if(!positiveId(report?.id)||report.faction!==FACTION)return;
const box=el('details');box.open=!get('hqToken','')&&!get('hqConsent',false);box.append(el('summary','HQ connection'));
const save=el('button',get('hqToken','')?'Enable automatic membership verification':'Connect HQ automatically');save.onclick=()=>{if(!get('key',''))return;set('hqConsent',true);set('hqVerifyConsent',true);del('hqAttempt');hqStatus('Connecting HQ...');refresh(true);};
const off=el('button','Disconnect HQ sync');off.onclick=()=>{clearHQ();set('hqConsent',false);hqStatus('HQ sync disabled; server history retained.');render();};
const status=el('p',get('hqStatus','HQ sync disabled'));status.id='rrr-hq-status';
const read=el('button','Check stored HQ report');read.onclick=async()=>{const token=get('hqToken',''),epoch=generation;if(!token)return;try{const data=await hqRequest('GET',token);if(epoch!==generation||token!==get('hqToken',''))return;const rows=Array.isArray(data.reports)?data.reports:[];const latest=rows.find(x=>x.report?.id===report?.id&&x.report?.faction===FACTION);status.textContent=latest?'HQ stored report: '+new Date(latest.report.asOf*1000).toISOString()+' | Gym '+(latest.report.gym??'Pending')+' | Recorded score subtotal '+(latest.report.subtotal??'Pending'):'HQ connected; no stored report yet. '+get('hqStatus','');}catch{status.textContent='HQ read failed; retry connection.';}};
const retry=el('button','Retry upload now');retry.onclick=()=>{if(!get('hqToken','')&&!get('hqConsent',false))return;if(hqBusy)return;if(get('hqUploadedWeek',null)===windowFor(Date.now()).start/1000&&get('hqExpiry',0)>Date.now()/1000+3600&&get('hqLast',0)&&Date.now()-get('hqLast',0)<HQ_HOUR){hqStatus('HQ already uploaded within the hour.');return;}del('hqAttempt');hqStatus('HQ retry queued; refreshing report.');refresh(true);};
if(!get('hqToken','')||!get('hqVerifyConsent',false)||!get('hqConsent',false))box.append(el('p','Connect once: your Torn API key is sent to the private Renegade HQ server over HTTPS to validate your identity and faction membership with Torn, initially and periodically while connected. HQ does not store the key. Your player ID, weekly activity aggregates and timestamps sync hourly while active and are visible to authorized leadership. Disconnect stops uploads; existing history remains.'),save);box.append(status,off,read,retry);settings.append(box);
}

let hqTab='performance',settingsVisible=false;
function hqNavigation(body,owner){const nav=el('nav');nav.className='rrr-nav';nav.setAttribute('aria-label','Renegade HQ sections');const panes={},buttons={};const entries=[['performance','Performance'],['member','History'],...(owner?[['leadership','Members']]:[]),...(report?.faction===FACTION?[['events','Events']]:[])];if(!entries.some(([id])=>id===hqTab))hqTab='performance';function select(id){hqTab=id;for(const [k] of entries){panes[k].hidden=k!==id;buttons[k].setAttribute('aria-pressed',String(k===id));}}for(const [id,label] of entries){const b=el('button',label);b.type='button';b.onclick=()=>{select(id);if(id==='events')hqCalendar.sources();if(watchAccess())chainWatch.resumeBoard?.()};buttons[id]=b;nav.append(b);const p=el('section');p.className='rrr-pane';p.dataset.hqTab=id;p.setAttribute('aria-label',label);panes[id]=p;}body.append(nav,...Object.values(panes));select(hqTab);if(settingsVisible){nav.hidden=true;for(const p of Object.values(panes))p.hidden=true;}return panes;}
function setupStage(key,r,token,last){if(!key||!r)return 'api';if(!positiveId(r.id)||r.faction!==FACTION)return 'ineligible';return token&&last?'done':'hq';}
function render(){if(!panel||desktopDragging||racing.renderSettings.editing?.())return;const stage=setupStage(get('key',''),report,get('hqToken',''),get('hqLast',0));const opened=new Set([...panel.querySelectorAll('details[open] > summary')].map(x=>x.textContent));const wasClosed=panel.querySelector('.rrr-body')?.hidden??(stage==='done'||stage==='ineligible');panel.replaceChildren();const header=el('div');header.className='rrr-header';const heading=el('h2','\u{1F407} RENEGADE HQ');const gear=el('button','\u2699');gear.type='button';gear.setAttribute('aria-label','Settings');gear.hidden=stage==='api'||stage==='hq';gear.setAttribute('aria-expanded',String(settingsVisible));const toggle=el('button',wasClosed?'\u2304':'\u2303');toggle.setAttribute('aria-label','Expand or collapse tracker');toggle.type='button';toggle.setAttribute('aria-expanded',String(!wasClosed));const actions=el('div');actions.className='rrr-actions';actions.append(gear,toggle);const compactScore=el('span',report?previewLabel(reportPreview(report).subtotal)+' / 100':'— / 100');compactScore.className='rrr-compact-score';compactScore.hidden=!wasClosed;compactScore.setAttribute('aria-label','Weekly performance');enableDesktopDrag(heading);header.append(heading,compactScore,actions);panel.append(header);const body=el('div');body.className='rrr-body';body.hidden=wasClosed;toggle.onclick=()=>{body.hidden=!body.hidden;compactScore.hidden=!body.hidden;toggle.textContent=body.hidden?'\u2304':'\u2303';toggle.setAttribute('aria-expanded',String(!body.hidden));};panel.append(body);hqArmory.sync();const settings=el('section');settings.className='rrr-section rrr-settings';settings.hidden=!settingsVisible;gear.onclick=()=>{body.hidden=false;compactScore.hidden=true;toggle.textContent='\u2303';toggle.setAttribute('aria-expanded','true');settingsVisible=!settingsVisible;gear.setAttribute('aria-expanded',String(settingsVisible));settings.hidden=!settingsVisible;const nav=body.querySelector('.rrr-nav');if(nav)nav.hidden=settingsVisible;for(const p of body.querySelectorAll('.rrr-pane'))p.hidden=settingsVisible||p.dataset.hqTab!==hqTab;};const input=el('input');input.type='password';input.placeholder='Paste Full Access API key';input.autocomplete='off';const save=el('button','Save & verify API key');save.onclick=()=>{if(input.value.trim()&&input.value.trim()!==get('key','')){generation++;closeShareableReport();clearHQ();set('status',null);set('history',[]);set('ocHistory',[]);del('eventContext');del('logCache');del('savedReport');del('playCache');del('stackEvidence');del('scoreHistory');del('memberDrafts');set('lastPoll',null);del('lastFullPoll');report=null;set('key',input.value.trim());input.value='';renderBadge();}refresh(true);};const forget=el('button','Remove key & local data');forget.onclick=()=>{generation++;closeShareableReport();clearHQ();for(const k of ['key','status','history','ocHistory','lastPoll','lastFullPoll','eventContext','logCache','savedReport','memberDrafts','scoreHistory','sharedHQ','hqCohorts','hqRole','hqExpiry','stackEvents','stackAlertState','reminderPrefs','stackEvidence','playCache','playBoundary','racingPrefs','racingDraft','racingSeen','racingLeague','racingCatalog','racingResults','racingForm','watchHours','calLast','calPrefs','calTorn','calSeen'])del(k);report=null;renderBadge();render();};if(stage==='api'){/* setup controls are shown above settings */}else{const advanced=el('details');advanced.append(el('summary','Change or remove API key'),input,save,forget);settings.append(advanced);}settings.append(el('p','Owner build | '+VERSION+' | Placement: '+(panel.dataset.placement||'waiting')),el('p','Auto-save: every minute while Torn is active. '+(report?.coverage?.asOf?'Data through '+new Date(report.coverage.asOf).toISOString().slice(11,16)+' TCT.':'')),Object.assign(el('p',progress),{id:'rrr-progress'}));const setup=el('div');setup.className='rrr-overview';if(stage==='api'){setup.append(el('h3','Step 1 of 2 — Connect Torn API'),el('p','Enter your Full Access API key.'),input,save,el('small','Step 2: Connect to HQ after verification.'),Object.assign(el('p',progress),{id:'rrr-setup-progress'}));body.append(setup);}else if(stage==='hq'){const consent=get('hqConsent',false)||Boolean(get('hqToken',''));const connect=el('button',consent?'Retry HQ connection':'Connect to HQ');connect.disabled=hqBusy;connect.onclick=()=>{if(hqBusy||!get('key',''))return;set('hqConsent',true);set('hqVerifyConsent',true);del('hqAttempt');hqStatus('Connecting HQ...');if(report)void syncHQ(report);refresh(true);render();};setup.append(el('h3','Step 2 of 2 — Connect to HQ'),el('p','✓ Torn API verified'),el('p','Your key is sent over HTTPS to HQ to verify identity and faction membership with Torn, initially and periodically while connected. HQ does not store the key. Your player ID, weekly activity totals and timestamps are shared with authorized leadership. Disconnect stops future uploads; existing history remains.'),connect,Object.assign(el('p',get('hqStatus','')),{id:'rrr-setup-hq-status'}));body.append(setup);}renderDesktopSettings(settings);body.append(settings);if(stage==='api'||stage==='hq'){settingsVisible=false;settings.hidden=true;}else if(get('hqToken','')&&!get('hqVerifyConsent',false)){const verify=el('button','Enable automatic HQ verification');verify.onclick=()=>{set('hqConsent',true);set('hqVerifyConsent',true);del('hqAttempt');del('hqLast');refresh(true);render();};setup.append(el('p','To keep HQ connected, allow periodic Torn identity and faction checks. Your key is not stored by HQ.'),verify);body.append(setup);}if(get('key','')){const refreshButton=el('button','Refresh report');refreshButton.onclick=()=>refresh(true);try{renderReminderPrefs(settings);}catch(e){console.warn('RRR reminder settings unavailable');}try{racing.renderSettings(settings);}catch{}settings.append(refreshButton);renderHQ(settings);}if(!report)return;const {performance,member,leadership,events}=hqNavigation(body,isHQLeader(report.id));const overview=el('div');overview.className='rrr-overview';overview.append(Object.assign(el('p',reportHeading(report)),{id:'rrr-report-heading'}),(()=>{const p=el('p','Weekly performance');p.append(infoButton('These bars represent faction minimums. Aim for 100+ by the end of Saturday (00:00 Sunday TCT). Play your way: falling short in a category can be offset by exceeding another. Going beyond your 1% share of designated wars or chains is one way to earn extra points. Missing data is not scored as zero. Scores include available categories; playtime uses matching synced snapshots.'));return p;})(),Object.assign(el('strong',previewLabel(reportPreview(report).subtotal)+' / 100'),{className:'rrr-score'}),el('small',reportPreview(report).resolvedWeight===100?'All categories available':reportPreview(report).resolvedWeight+'/100 category weight available'));const personalPace=scorePace(reportPreview(report).points,Date.parse(report.start)/1000,Date.parse(report.coverage?.asOf)/1000,Date.now()/1000);const paceText=el('small');paceText.append(paceMark(personalPace),document.createTextNode(' '+personalPace.label),infoButton(PACE_HELP));overview.append(paceText);performance.append(overview,hqMetric('Gym energy today',report.today?.gym,targetFor(windowFor(Date.now()).day,windowFor(Date.now()).day+DAY)),hqMetric('Gym energy this week',report.week?.gym,targetFor(Date.parse(report.start),Date.parse(report.cutoff))),hqMetric('Crime nerve today',report.today?.nerve,report.dailyNerveTarget));const note=el('p','Score uses available categories and full-week targets.');note.className='rrr-muted';const oc=Object.assign(el('span',(report.status.startsWith('Cached')?'Last known OC: ':'Current OC: ')+report.oc),{id:'rrr-current-oc'});oc.className='rrr-status';oc.dataset.state=report.oc;const donor=el('span',(report.status.startsWith('Cached')?'Last known donator: ':'Donator: ')+report.donator);donor.className='rrr-status';donor.dataset.state=report.donator;const statuses=el('div');statuses.className='rrr-statuses';statuses.append(oc,donor);performance.append(statuses);const credit=stackCredit(Date.parse(report.start),Date.parse(report.cutoff),stackRecords(report.id));if(credit>0)performance.append(el('small','Recorded stacking allowance: '+Math.floor(credit)+' E'));renderScoreCard(performance,report);renderMemberMenu(member,report);if(events){try{if(watchAccess())chainWatch.mount(events)}catch{}try{hqCalendar.mount(events)}catch{renderMemberStackEvents(events)}try{racing.renderSettings.eventSetup(events);racing.renderPlanner(events);}catch(e){console.warn('RRR racing planner unavailable');}}if(isHQLeader(report.id)){{renderLeadership(leadership);const leader=leadership.lastElementChild;leader.dataset.member=String(report.id);leader.dataset.generation=String(generation);}}const detailsBox=el('details');detailsBox.append(el('summary','Reports and details'));settings.append(detailsBox);const pp=weeklyPace(report.week?.gym,Date.parse(report.coverage.asOf),Date.parse(report.start),Date.parse(report.cutoff));if(pp)detailsBox.append(el('p','Public full-week gym target: '+pp.target+' E | '+pp.remainingHours+' hours to Sunday 00:00 TCT'),el('p','Recorded gym pace: '+(pp.recordedAverage??'Pending')+' E/day | elapsed-time reference: '+pp.elapsedTarget+' E'),el('p','Gym E still needed: at most '+(pp.maximumRemaining??'Pending')+' E (lower-bound tracking; full-week illustration, tenure unverified).'));const hist=get('history',[]).filter(x=>x.id===report.id);if(hist.length){const details=el('details');details.append(el('summary','Previous weeks (recorded lower bounds)'));for(const h of hist)details.append(el('p',h.cutoff.slice(0,10)+' | Gym '+(h.gym??'Pending')+' | Nerve '+(h.nerve??'Pending')));detailsBox.append(details);}const ev=ocEvidence(report.ocObservations||[],Date.parse(report.previousWeek.start),Date.parse(report.previousWeek.cutoff));detailsBox.append(el('p','Activity log retrieval: '+report.coverage.pages+' pages | '+report.coverage.pagination+' | Log-derived totals are lower bounds until older coverage is complete.'));detailsBox.append(el('p','Last completed week OC samples: '+ev.enrolled+' enrolled / '+ev.notEnrolled+' not enrolled; historical compliance Pending independent verification.'));detailsBox.append(el('p','Playtime this week: '+(partialPlayLabel(report.playtime,Date.parse(report.start)/1000,report.id)||playLabel(currentPlaytime(report.playtime,Date.parse(report.start)/1000)))),el('p','Playtime last completed week: '+playLabel(report.playtime?.previous)),el('p','Explicit non-gym energy this week: '+(report.week?.outsideExplicit??'Pending')+' E (partial; attacks may be missing)'),el('p','OC enrollment evidence this week: '+ocHours(report.ocBackfill?.current)),el('p','OC enrollment evidence last week: '+ocHours(report.ocBackfill?.previous)),el('p','Total E, historical OC, event score and final score: Pending verification'));for(const [label,a,b] of [['This week',report.week,report.attackEvidence?.current],['Last completed week',report.previousWeek?.aggregates,report.attackEvidence?.previous]]){const d=el('details');d.append(el('summary',label+' - energy breakdown'));for(const line of energyEvidenceText(a,b))d.append(el('p',line));for(const c of b?.chainEvidence??[])d.append(el('p','Chain #'+c.id+' ('+c.length+' hits total): your '+c.hits+' hits / '+c.energy+' E; '+c.warOverlap+' E also ranked war.'));detailsBox.append(d);}const scores=el('details');scores.append(el('summary','Performance points breakdown'));for(const [label,a,donor] of [['This week',report.week,report.donator],['Last completed week',report.previousWeek?.aggregates,null]]){scores.append(el('p',label));for(const line of previewLines(reportPreview(report,label==='Last completed week')))scores.append(el('p',line));}detailsBox.append(scores);const exp=el('button','Export report (includes last completed week)');exp.onclick=()=>{if(!report||reportKey!==get('key','')||report.status.startsWith('Cached')){showProgress('Refresh report before exporting.');return;}const blob=new Blob([JSON.stringify(exportReport({...report,eventContext:(()=>{const c=get('eventContext',null);return c?.member===report.id?{...c.event,stackingReference:c.note}:null;})()}),null,2)],{type:'application/json'});const a=el('a');a.href=URL.createObjectURL(blob);a.download='RRR-'+report.id+'-'+report.previousWeek.cutoff.slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);};detailsBox.append(exp);const copy=el('button','Show shareable text');copy.type='button';copy.onclick=()=>openShareableReport(report);detailsBox.append(copy);for(const d of panel.querySelectorAll('details'))if(opened.has(d.querySelector('summary')?.textContent))d.open=true;}
function cacheRows(rows,start,end){const map=new Map();for(const x of rows||[]){if(!x||(typeof x.id!=='string'&&!Number.isSafeInteger(x.id))||!Number.isFinite(x.timestamp)||x.timestamp<start||x.timestamp>end)continue;const t=x.details?.title??x.title??'';if(typeof t!=='string')continue;const gym=/^gym train/i.test(t),crime=/^crime\b/i.test(t),od=/^(?:drug overdose|overdose on |overdosed on |stack overdose)/i.test(t);const explicit=number(x.data?.energy_used);const other=!gym&&!crime&&explicit!==null&&explicit>0; if(!gym&&!crime&&!other&&!od)continue;const category=/attack|fight/i.test(t)?'attack':/reviv/i.test(t)?'revive':/hunt/i.test(t)?'hunt':/bust/i.test(t)?'bust':'other';map.set(x.id,{id:x.id,timestamp:x.timestamp,details:{title:od?'Stack overdose':gym?'Gym train':other?'Other energy: '+category:'Crime'},data:od?{}:gym?{energy_used:number(x.data?.energy_used)??number(x.data?.energy)}:other?{energy_used:explicit,attack_id:positiveId(x.data?.attack_id)??positiveId(x.data?.log),defender_id:positiveId(x.data?.defender_id)??positiveId(x.data?.defender?.id)??positiveId(x.data?.defender),attack_code:attackCode(x.data?.attack_code)??attackCode(x.data?.log)}:{nerve:number(x.data?.nerve)}});}return [...map.values()];}
// Schema 5 stores normalized rows. Normalize only newly fetched overlap; never
// evict older observations merely because this fetch covers a shorter window.
function mergeCache(c,id,rows,start,end){
 const old=c?.schema===5&&c.id===id&&Array.isArray(c.rows)?c.rows:[];
 let floor=start;
 for(const x of old)if(Number.isFinite(x?.timestamp)&&x.timestamp<floor)floor=x.timestamp;
 const incoming=new Map(cacheRows(rows,floor,end).map(x=>[x.id,x]));
 const result=[];
 for(const x of old){
  if(!x||!Number.isFinite(x.timestamp)||x.timestamp>end)continue;
  const replacement=incoming.get(x.id);
  result.push(replacement||x);
  if(replacement)incoming.delete(x.id);
 }
 for(const x of incoming.values())result.push(x);
 return result;
}
function cachePlan(c,id,start,now){return c?.schema===5&&c.id===id&&c.start<=start&&Number.isFinite(c.until)&&c.until>=start&&c.until<=now&&Array.isArray(c.rows)?Math.max(start,c.until-3600):start;}
async function refresh(manual=false,ocOnly=false){if(busy){if(manual)showProgress(progress+' (already running)');return;}const key=get('key','');if(!key)return;if(ocOnly&&!canPoll(get('lastPoll',null),Date.now(),manual))return;set('lastPoll',Date.now());if(!ocOnly)set('lastFullPoll',Date.now());busy=true;const epoch=generation;try{if(!ocOnly){setFullReportRefreshing(true);showProgress('Checking profile...');}const p=await api('/user/?selections=profile',key);if(epoch!==generation||key!==get('key',''))return;const faction=Number(p.faction?.faction_id);if(!Number.isSafeInteger(p.player_id)||p.player_id<=0||typeof p.name!=='string'||!p.name.trim()||!Number.isFinite(faction)){showProgress('Profile incomplete; saved report retained.');return;}racing.noteRacingProfile(p.player_id,faction);if(faction!==FACTION){set('status',null);del('sharedHQ');report=null;showProgress('Profile did not match RRR or was incomplete.');renderBadge();if(ocOnly)render();return;}if(report&&(report.id!==p.player_id||reportKey!==key)){del('sharedHQ');report=null;render();}if(!ocOnly)showProgress('Checking organized crime...');let oc='pending';try{oc=ocStatus(await api('/v2/user/organizedcrime',key));}catch{}if(epoch!==generation||key!==get('key',''))return;const observedAt=Date.now();set('status',{id:p.player_id,faction,oc,available:typeof p.status?.state==='string'&&p.status.state.trim().toLowerCase()==='okay',at:observedAt});set('ocHistory',rememberOC(get('ocHistory',[]),{id:p.player_id,oc,at:observedAt}));renderBadge();if(report&&report.id===p.player_id&&Date.parse(report.start)===windowFor(observedAt).start){report={...currentObservation(report,oc,observedAt),ocObservations:get('ocHistory',[]).filter(x=>x.id===p.player_id)};set('savedReport',report);archiveScores(report);if(!panel?.contains(document.activeElement)||!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName))render();}if(ocOnly)return;let dailyNerveTarget=null;try{dailyNerveTarget=nerveTarget(await api('/user/?selections=bars',key));}catch{}if(epoch!==generation||key!==get('key',''))return;const asOf=Date.now(),w=windowFor(asOf),prev=priorWindow(asOf);const startSec=Math.floor(prev.start/1000),endSec=Math.floor(asOf/1000),cached=get('logCache',null),scanStart=cachePlan(cached,p.player_id,startSec,endSec),incremental=scanStart>startSec;let logs=[];let pages=0,diagnostic={entries:0,oldest:null,newest:null,gymTitles:0,gymEnergyFields:0,crimeTitles:0,hasPrev:false,gymShapes:[],direction:null},pagination='page limit';try{let next='/v2/user/log?limit=100&sort=DESC&from='+scanStart+'&to='+Math.floor(asOf/1000);const visited=new Set();let oldestPage=Infinity;diagnostic.direction='timestamp';while(next&&pages<40){showProgress('Reading activity page '+(pages+1)+' of up to 40...');const u=new URL(next,'https://api.torn.com');if(visited.has(u.href)){pagination='timestamp repeated';break;}visited.add(u.href);if(pages)await new Promise(r=>setTimeout(r,1500));if(epoch!==generation||key!==get('key',''))return;const j=await api(u.href,key);if(epoch!==generation||key!==get('key',''))return;if(!Array.isArray(j.log))throw Error('Unknown log response');const timestamps=j.log.map(x=>x?.timestamp).filter(Number.isFinite);const pageOldest=timestamps.length?Math.min(...timestamps):Infinity;if(j.log.length&&timestamps.length!==j.log.length){pagination='missing timestamps';break;}if(pages&&j.log.length&&pageOldest>=oldestPage){pagination='timestamp did not advance';break;}oldestPage=pageOldest;logs.push(...j.log);pages++;diagnostic.hasPrev=Boolean(j._metadata?.links?.prev);if(!j.log.length){pagination='empty older page';break;}if(pageOldest<=scanStart){pagination='requested start reached';break;}if(j.log.length<100&&!diagnostic.hasPrev){pagination='short page; older coverage unconfirmed';break;}next='/v2/user/log?limit=100&sort=DESC&from='+scanStart+'&to='+pageOldest;}}catch(e){pagination='API or response error';diagnostic.error=/^Torn API error [0-9]+$/.test(e?.message||'')?e.message:['API unavailable','Connection failed','Connection timed out','Unknown log response','Unapproved API endpoint','Unapproved API parameter'].includes(e?.message)?e.message:'Other error';if(!pages)logs=null;}if(epoch!==generation||key!==get('key',''))return;const terminal=['requested start reached','empty older page','short page; older coverage unconfirmed'].includes(pagination);if(!terminal){showProgress('Update incomplete; previous saved report retained. '+pagination);return;}if(logs){diagnostic.energyShapes=[];for(const x of logs){const t=x.details?.title??x.title??'';if(typeof t!=='string'||!(/attack|fight|reviv|hunt|bust/i.test(t)||number(x.data?.energy_used)!==null))continue;const cat=/^gym train/i.test(t)?'gym':/attack|fight/i.test(t)?'attack':/reviv/i.test(t)?'revive':/hunt/i.test(t)?'hunt':/bust/i.test(t)?'bust':'other';const shape={category:cat,type:Number.isInteger(x.log)?x.log:null,fields:Object.keys(x.data||{}).filter(k=>/^[a-z_]{1,40}$/i.test(k)).sort()};if(diagnostic.energyShapes.length<30&&!diagnostic.energyShapes.some(y=>JSON.stringify(y)===JSON.stringify(shape)))diagnostic.energyShapes.push(shape);}}if(logs&&terminal){const rows=mergeCache(cached,p.player_id,logs,startSec,endSec);set('logCache',{schema:5,id:p.player_id,start:startSec,until:endSec,rows});diagnostic.retainedRows=rows.length;logs=rows.filter(x=>x.timestamp>=startSec);}diagnostic.incremental=incremental;diagnostic.cachedRows=logs?.length??0;diagnostic.outsideEnergy={};for(const x of logs||[]){const t=x.details?.title??'';if(/^Other energy: (attack|revive|hunt|bust|other)$/.test(t)){const k=t.slice(14);const b=diagnostic.outsideEnergy[k]??={count:0,energy:0};b.count++;b.energy+=number(x.data?.energy_used)??0;}}if(logs){diagnostic.entries=logs.length;for(const x of logs){if(Number.isFinite(x?.timestamp)){diagnostic.oldest=diagnostic.oldest===null?x.timestamp:Math.min(diagnostic.oldest,x.timestamp);diagnostic.newest=diagnostic.newest===null?x.timestamp:Math.max(diagnostic.newest,x.timestamp);}const title=x?.details?.title??x?.title??'';if(typeof title==='string'&&/gym|train/i.test(title)){diagnostic.gymTitles++;if((number(x.data?.energy_used)??number(x.data?.energy))!==null)diagnostic.gymEnergyFields++;const shape={type:Number.isInteger(x.log)?x.log:null,trainingTitle:/^gym train/i.test(title),fields:Object.keys(x.data||{}).filter(k=>/^[a-z_]{1,40}$/i.test(k)).sort()};if(!diagnostic.gymShapes.some(y=>JSON.stringify(y)===JSON.stringify(shape))&&diagnostic.gymShapes.length<12)diagnostic.gymShapes.push(shape);}if(typeof title==='string'&&/^crime\b/i.test(title))diagnostic.crimeTitles++;}}const saved=get('savedReport',null),sameWeek=saved?.id===p.player_id&&saved.start===new Date(w.start).toISOString();let playtime=savedPlay(p.player_id,w.start,saved?.id===p.player_id?mergePlayWindows({},saved,p.player_id,w.start):null),ocBackfill=sameWeek?saved.ocBackfill??null:null,attackEvidence=sameWeek?saved.attackEvidence??null:null,verifiedEvents=sameWeek?saved.verifiedEvents??null:retainEventScores({},saved,p.player_id,w.start),reconciledAt=sameWeek?saved.reconciledAt??null:null;if(saved?.id===p.player_id&&saved.start!==new Date(w.start).toISOString()){archiveScores(saved);del('hqLast');}if(dailyNerveTarget===null&&sameWeek)dailyNerveTarget=saved.dailyNerveTarget??null;reportKey=key;report={playtime,ocBackfill,attackEvidence,verifiedEvents,reconciledAt,schema:'RRR-report-0.18',scoringVersion:7,version:VERSION,source:'member-generated; not independently verified',id:p.player_id,name:p.name,faction,generated:new Date().toISOString(),cutoff:new Date(w.end).toISOString(),start:new Date(w.start).toISOString(),status:'Recorded activity; incomplete log coverage',today:logs?summarize(logs,w.day,asOf):null,week:logs?summarize(logs,w.start,asOf):null,oc,donator:p.donator===1?'active':p.donator===0?'inactive':'pending',score:null,dailyNerveTarget,previousWeek:{start:new Date(prev.start).toISOString(),cutoff:new Date(prev.end).toISOString(),aggregates:logs?summarize(logs,prev.start,prev.end):null},coverage:{pages,maxPages:40,complete:false,pagination,diagnostic,asOf:new Date(asOf).toISOString()},ocObservedAt:new Date(observedAt).toISOString(),eligibleDays:null,ocObservations:get('ocHistory',[]).filter(x=>x.id===p.player_id&&x.at>=prev.start&&x.at<=asOf),eventIdentifiers:[],pending:['total energy','nerve target','eligible days','event participation','playtime','historical OC compliance','final score']};set('history',remember(get('history',[]),report));if(terminal){set('savedReport',report);archiveScores(report);if(native)await nativeQueue;if(epoch!==generation||key!==get('key',''))return;if(!panel?.contains(document.activeElement)||!['INPUT','TEXTAREA'].includes(document.activeElement?.tagName))render();if(needsReconciliation(saved,p.player_id,w.start,asOf,manual)){void refreshPlaytime(manual);showProgress('Checking organized crime history...');ocBackfill=retainOCBackfill(await readOCHistory(p.player_id,prev,w,key),ocBackfill,w.start);if(epoch!==generation||key!==get('key',''))return;report={...report,playtime:savedPlay(p.player_id,w.start,playtime),ocBackfill};set('savedReport',report);archiveScores(report);render();showProgress('Checking attack energy evidence...');attackEvidence=await readAttackEvidence(logs,p.player_id,prev,w,key);if(epoch!==generation||key!==get('key',''))return;showProgress('Checking faction event hit coverage...');verifiedEvents=retainEventScores(await readVerifiedEvents(p.player_id,prev,w,key,attackEvidence?.chainList,saved?.id===p.player_id?saved.verifiedEvents:null),saved,p.player_id,w.start);if(epoch!==generation||key!==get('key',''))return;reconciledAt=asOf;}if(epoch!==generation||key!==get('key',''))return;report={...report,playtime:savedPlay(p.player_id,w.start,playtime),ocBackfill,attackEvidence,verifiedEvents,reconciledAt};set('savedReport',report);set('history',remember(get('history',[]),report));archiveScores(report);void syncHQ(report);}showProgress('Report loaded: '+pages+' pages. '+pagination+(diagnostic.error?' - '+diagnostic.error:''));}catch(e){if(!ocOnly)showProgress('Refresh failed: '+safeError(e));if(epoch===generation&&key===get('key','')){set('status',null);if(ocOnly&&report)report=currentObservation(report,'pending',Date.now());else if(!report||reportKey!==key)report=null;}}finally{busy=false;if(!ocOnly)setFullReportRefreshing(false);renderBadge();if(!ocOnly){if(!panel?.contains(document.activeElement)||!['INPUT','TEXTAREA'].includes(document.activeElement?.tagName))render();}else{const line=document.getElementById('rrr-current-oc');if(line){line.textContent='Current OC: '+(report?.oc??'pending');line.dataset.state=report?.oc??'pending';}}if(queued){queued=false;refresh(true);}}}
function isHQFactionPage(path,search,doc){
if(!/\/factions\.php$/i.test(path))return false;
const q=new URLSearchParams(search),step=q.get('step'),id=q.get('ID')||q.get('id');
if(id&&Number(id)!==FACTION)return false;
if(step==='your')return true;
if(id&&Number(id)===FACTION)return true;
if(step&&step!=='profile')return false;
const root=doc?.querySelector('#mainContainer')||doc?.body;
return /Rabbit River Renegades\s*\[54168\]/i.test(root?.innerText||'');
}
function factionPanelAnchor(doc){
const root=doc.querySelector('#mainContainer')||doc.body;
const norm=x=>(x.innerText||x.textContent||'').replace(/\s+/g,' ').trim();
const nodes=[...doc.body.querySelectorAll('*')].filter(x=>!x.closest('.rrr-panel')&&x.getClientRects().length&& !['SCRIPT','STYLE','SVG','PATH'].includes(x.tagName));
function smallest(test){return nodes.find(x=>test(norm(x))&&![...x.children].some(c=>c.getClientRects().length&&test(norm(c))));}
const status=t=>t.length<600&&/\brank\b/i.test(t)&&/\brespect\b/i.test(t)&&/\bwar\b/i.test(t);
const headline=t=>/^(?:your faction is not in a war|your faction is (?:currently )?in a war|ranked war)$/i.test(t);
let anchor=smallest(status);
if(!anchor){anchor=smallest(headline);if(anchor){for(let p=anchor.parentElement;p&&p!==doc.body;p=p.parentElement){if(status(norm(p))){anchor=p;break;}if(norm(p).length>600)break;}}}
if(anchor){
const chain=smallest(t=>/^no active chain$/i.test(t)||/^chain (?:in progress|active)$/i.test(t));
if(chain&&!anchor.contains(chain)){
let common=anchor.parentElement;
while(common&&common!==doc.body&&!common.contains(chain))common=common.parentElement;
if(common&&common!==doc.body){
let branch=anchor;
while(branch.parentElement!==common)branch=branch.parentElement;
const t=norm(common);
if(t.length<800&&!/faction announcement|faction description|member list/i.test(t)&&!nodes.some(n=>n!==common&&common.contains(n)&&/^faction$/i.test(norm(n))))branch=common;
while(branch.parentElement&&branch.parentElement!==doc.body&&branch.parentElement.children.length===1&&norm(branch.parentElement)===norm(branch))branch=branch.parentElement;
if(branch.closest('table'))branch=branch.closest('table');
return {root,before:branch,placement:'war-chain-wrapper'};
}
}
}
const heading=nodes.find(x=>/^H[1-4]$/.test(x.tagName)&&/^faction$/i.test(norm(x)));
if(heading){let section=heading.closest('[class*="title"],header')||heading;return {root,after:section,placement:'faction-heading'};}
const description=smallest(t=>/^faction description$/i.test(t));
if(description)return {root,before:description,placement:'description'};
return {root,after:null,placement:'waiting'};
}
let desktopDragging=false;
function desktopLayout(){return !native&&typeof window.innerWidth==='number'&&window.innerWidth>=1100&&typeof window.matchMedia==='function'&&window.matchMedia('(pointer: fine)').matches;}
function desktopPosition(){const p=get('desktopPosition','right');return ['left','right','floating','inline'].includes(p)?p:'right';}
function renderDesktopSettings(settings){
if(!desktopLayout())return;
const row=el('div');row.className='rrr-row';const label=el('label','Desktop placement');const select=el('select');
for(const [value,title] of [['right','Right side'],['left','Left side'],['floating','Movable'],['inline','In page']]){const opt=el('option',title);opt.value=value;select.append(opt);}
select.value=desktopPosition();select.onchange=()=>{set('desktopPosition',select.value);placePanel();};label.append(select);row.append(label);settings.append(row);
}
function applyDesktopLayout(anchor){
const mode=desktopLayout()?desktopPosition():'inline';
const reset=()=>{for(const k of ['position','top','left','right','width','maxWidth','maxHeight','overflowY','zIndex','margin'])panel.style.removeProperty(k.replace(/[A-Z]/g,m=>'-'+m.toLowerCase()));};
if(mode==='inline'){reset();return false;}
const root=anchor.root.getBoundingClientRect(),vw=window.innerWidth,vh=window.innerHeight;
const content=(anchor.before||anchor.after)?.getBoundingClientRect();
const rightEdge=content&&content.width>=450&&content.width<=1100?Math.min(root.right,Math.max(content.right,vw/2+500)):root.right;
const gap=mode==='left'?root.left:vw-rightEdge;
if(mode!=='floating'&&gap<300){reset();return false;}
const width=Math.min(400,mode==='floating'?vw-24:gap-20);
const pos=get('desktopFloat',null);const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const x=mode==='floating'?clamp(Number.isFinite(pos?.x)?pos.x:vw-width-12,8,vw-width-8):mode==='left'?Math.max(8,root.left-width-10):rightEdge+10;
const y=mode==='floating'?clamp(Number.isFinite(pos?.y)?pos.y:72,8,Math.max(8,vh-100)):72;
const style=panel.style;for(const [k,v] of Object.entries({position:'fixed',top:y+'px',left:x+'px',right:'auto',width:width+'px',maxWidth:width+'px',maxHeight:Math.max(90,vh-y-16)+'px',overflowY:'auto',zIndex:'1000',margin:'0'}))style.setProperty(k.replace(/[A-Z]/g,m=>'-'+m.toLowerCase()),v,'important');
if(panel.parentElement!==document.body)document.body.append(panel);
panel.dataset.placement='desktop-'+mode;
return true;
}
function enableDesktopDrag(heading){
if(!desktopLayout())return;
heading.title='Drag when Desktop placement is Movable';
heading.onpointerdown=e=>{if(desktopPosition()!=='floating'||e.button!==0||!panel)return;
const box=panel.getBoundingClientRect(),dx=e.clientX-box.left,dy=e.clientY-box.top;
desktopDragging=true;heading.setPointerCapture(e.pointerId);heading.style.cursor='move';
heading.onpointermove=ev=>{const x=Math.max(8,Math.min(window.innerWidth-box.width-8,ev.clientX-dx)),y=Math.max(8,Math.min(window.innerHeight-100,ev.clientY-dy));panel.style.setProperty('left',x+'px','important');panel.style.setProperty('top',y+'px','important');panel.style.setProperty('max-height',Math.max(90,window.innerHeight-y-16)+'px','important');};
const end=()=>{desktopDragging=false;if(!panel)return;const b=panel.getBoundingClientRect();set('desktopFloat',{x:b.left,y:b.top});heading.onpointermove=null;heading.onpointerup=null;heading.onpointercancel=null;heading.style.cursor='';};heading.onpointerup=end;heading.onpointercancel=end;
};
}
function placePanel(){
if(!panel||desktopDragging)return;
const anchor=factionPanelAnchor(document);
if(applyDesktopLayout(anchor))return;
panel.dataset.placement=anchor.placement;
if(anchor.before){if(panel.nextElementSibling!==anchor.before)anchor.before.before(panel);}
else if(anchor.after){if(panel.previousElementSibling!==anchor.after)anchor.after.after(panel);}
else if(panel.parentElement!==anchor.root)anchor.root.prepend(panel);
}
function ensureHQPanel(){
hqArmory.sync();
if(!isHQFactionPage(location.pathname,location.search,document)){panel?.remove();panel=null;return;}
if(panel){placePanel();return;}
panel=el('section');panel.className='rrr-panel';placePanel();
const saved=get('savedReport',null);
if(!report&&get('key','')&&saved?.faction===FACTION&&Date.parse(saved.start)>=windowFor(Date.now()).start-7*DAY&&saved.coverage?.asOf){report=cachedReport(saved);reportKey=get('key','');progress='Saved report shown; automatic refresh every minute while active.';}
render();
}
let stackBusy=false,stackAttempt=0,stackBadge=null;
const stackURL=()=>HQ_URL.replace('/report','/events');
function stackReminderCard(reason,kind,ready,dismiss,preview,energy=null,start=null){
const event=kind==='war'?'war':'chain',card=el('div');card.className='rrr-oc';card.style.cssText='top:50%;transform:translate(-50%,-50%);width:min(90vw,360px);max-width:90vw;box-sizing:border-box;white-space:normal;text-align:center;animation:none;background:#202024;border:1px solid #82404a;border-radius:12px;padding:14px;font:400 15px/1.35 system-ui;box-shadow:0 6px 24px #0009';
if(preview){const label=el('small','PREVIEW ONLY');label.style.cssText='display:block;color:#b6a9ac;font:600 11px/1.4 system-ui;margin-bottom:5px';card.append(label);}
const heading=el('div',reason==='full'?'Stack complete':reason==='ready'?'Xanax ready':'Time to start stacking');heading.style.cssText='font:700 19px/1.25 system-ui;color:#f4f4f4;margin:0 0 5px';card.append(heading);
const message=el('div',reason==='full'?'1,000 E ready. Save it for the '+event+'.':reason==='ready'?'Keep stacking to 1,000 E for the '+event+'.':'Stack to 1,000 E for the '+event+'.');message.style.cssText='font:400 15px/1.4 system-ui;color:#d6d6d8;margin-bottom:12px';card.append(message);
if(Number.isFinite(energy)){const meter=el('progress');meter.max=1000;meter.value=Math.min(1000,energy);meter.style.cssText='width:100%;height:12px;';card.append(el('div',energy+' / 1,000 E'),meter);}if(Number.isFinite(start))card.append(el('small','Event starts '+leaderDate(start)));
const actionStyle='display:block;width:100%;box-sizing:border-box;border-radius:8px;min-height:44px;padding:10px;margin:5px 0;font:600 15px/1.3 system-ui!important;text-decoration:none!important;text-align:center;color:#f4f4f4!important;cursor:pointer';
if(ready){
if(location.pathname==='/factions.php'&&/(?:^#\/?|[&?])tab=armoury(?:&|$)/i.test(location.hash)&&/(?:^#\/?|[&?])sub=drugs(?:&|$)/i.test(location.hash)){const hint=el('div','Choose Xanax in the Drugs tab.');hint.style.cssText='margin:8px 0;color:#d6d6d8';card.append(hint);}else{
const link=el('a','Go to faction Xanax');link.href='https://www.torn.com/factions.php?step=your#/tab=armoury&start=0&sub=drugs';link.style.cssText=actionStyle+';background:#81303d!important;border:1px solid #aa4a59!important';card.append(link);link.onclick=()=>dismiss(true);
}
}
const ok=el('button',reason==='ready'?'Snooze 15m':'OK');ok.type='button';ok.style.cssText=actionStyle+';background:#303036!important;border:1px solid #53535a!important;margin-bottom:0';ok.onclick=()=>dismiss(false);card.append(ok);
return card;
}
function previewStackReminder(reason='ready'){
if(report?.id!==HQ_OWNER||!isHQLeader(report.id)||!safeBadgeLocation(location.pathname,location.search)||document.hidden||!['start','ready','full'].includes(reason))return;
document.getElementById('rrr-stack-preview')?.remove();
const event=stackingEvents().find(e=>e.start>Date.now()/1000);
const card=stackReminderCard(reason,event?.kind||'chain',reason==='ready',()=>card.remove(),true);card.id='rrr-stack-preview';
document.body.append(card);setTimeout(()=>card.remove(),120000);
}
function renderMemberStackEvents(box){const upcoming=stackingEvents().filter(e=>!e.stackMuted&&e.start>Date.now()/1000);for(const e of upcoming){const row=el('div');row.className='rrr-draft';row.append(el('strong',e.kind.toUpperCase()+' · '+leaderDate(e.start)),el('p','Stacking begins '+leaderDate(e.start-e.hours*3600)+' · '+e.hours+'h'));box.append(row);}}
async function refreshStacking(force=false){
const token=get('hqToken',''),key=get('key',''),id=report?.id,epoch=generation;
const active=()=>epoch===generation&&token===get('hqToken','')&&id===report?.id;
if(!id||!token||!key||!safeBadgeLocation(location.pathname,location.search)){stackBadge?.remove();stackBadge=null;}
if(!id||!token||!key||document.hidden||stackBusy||(!force&&Date.now()-stackAttempt<60000))return;
stackBusy=true;stackAttempt=Date.now();
try{
const data=await hqCalendar.read()||active()&&await hqRequest('GET',token,undefined,stackURL());if(!active()||!Array.isArray(data?.events))return;
const events=data.events.filter(e=>Number.isSafeInteger(e.start)&&['chain','war'].includes(e.kind)&&Number.isInteger(e.hours)&&e.hours>=1&&e.hours<=40);
const changed=JSON.stringify(events)!==JSON.stringify(stackingEvents());set('stackEvents',{id,events});
if(changed){archiveScores(report);render();}
const now=Math.floor(Date.now()/1000),official=events.find(e=>now>=e.start-e.hours*3600&&now<e.start);
stackBadge?.remove();stackBadge=null;if(!official&&!personalStackEvent(events,now,reminderPrefs()))return;
const bars=await api('/user/?selections=bars,cooldowns',key);if(!active()||document.hidden)return;
const energy=number(bars.energy?.current),drug=number(bars.cooldowns?.drug),maximum=number(bars.energy?.maximum);
const cache=get('logCache',null),odTimes=cache?.id===id&&Array.isArray(cache.rows)?cache.rows.filter(x=>x.details?.title==='Stack overdose').map(x=>x.timestamp):[];
if(official){const records=recordStack(stackRecords(id),official,Math.floor(Date.now()/1000),energy,maximum,odTimes);
const before=stackCredit(Date.parse(report.start),Date.parse(report.cutoff),stackRecords(id));set('stackEvidence',{id,records});if(Math.floor(before)!==Math.floor(stackCredit(Date.parse(report.start),Date.parse(report.cutoff),records))){archiveScores(report);render();}
}
const event=personalStackEvent(events,Math.floor(Date.now()/1000),reminderPrefs());if(!event||!safeBadgeLocation(location.pathname,location.search))return;
const old=get('stackAlertState',null),seen=old?.id===id&&old.start===event.start?{...old.seen}:{};
if(drug!==null&&drug>0){seen.ready=false;seen.snoozeUntil=0;}
if(energy!==null&&energy<1000)seen.full=false;
const status=get('status',null);
const available=status?.faction===FACTION&&status.available===true&&Date.now()-status.at<=180000&&status.at<=Date.now();
set('stackAlertState',{id,start:event.start,seen});
if(!actionableStack(event,now,energy,drug,available,seen.snoozeUntil??0))return;
const reason='ready',ready=true;
const dismiss=(navigate)=>{if(!active())return;if(!navigate)seen.snoozeUntil=Math.floor(Date.now()/1000)+900;set('stackAlertState',{id,start:event.start,seen});stackBadge?.remove();stackBadge=null;};
stackBadge=stackReminderCard(reason,event.kind,ready,dismiss,false,energy,event.start);document.body.append(stackBadge);
}catch{}finally{stackBusy=false;}
}
// Shared timeline. Epoch seconds throughout, UTC for calendar arithmetic.
// BEGIN OWNER CHAIN
// Owner-only foreground experiment. A drill never uses the real feed.
function watchView(s,t){
 const age=Math.ceil(t-s.at),left=Math.floor(s.end-t);
 if(!Number.isFinite(t)||!Number.isSafeInteger(s.server)||t<s.server||s.bad||!Number.isFinite(age)||age< -6||age>(s.phase==='Idle'?40:18)||t-s.server>9)return {line:'Unverified - check Torn timer',tier:0};
 if(!s.phase||s.phase==='Drill over'||s.phase==='Cooldown'||s.phase==='Idle')return {fresh:s.phase==='Idle'||s.phase==='Cooldown',line:(s.phase||'Waiting for drill')+' | '+age+'s old',tier:0};
 if(!(left>0)||!['Active','Warm-up'].includes(s.phase))return {line:'Time unconfirmed - check Torn',tier:0};
 const tier=s.phase==='Warm-up'?0:left<=60?3:left<=90||s.pass?2:left<=120?1:0;
 const ready=k=>s[k]>t;
 const mine=ready(s.who)&&s.who;
 const claim=s.claim?.until>t&&ready(s.claim.role)?s.claim:null;
 const label=['','Primary','Backup','All savers'][tier];
 const line=s.phase+' '+s.n+(s.phase==='Warm-up'?'/10':'')+' | '+Math.floor(left/60)+':'+String(left%60).padStart(2,'0')+' | '+Math.max(age,0)+'s old';
 const call=tier&&(tier===3||mine===label.toLowerCase())?label+' - save needed':'';
 return {fresh:true,line,tier,call,label,claim,mine,canClaim:mine&&tier&&!claim&&(tier===3||(mine==='primary'?!s.pass||s.failed==='backup':tier>=2))};
}
// Owner-only. All measurements are in-memory observations, never receipts from a phone.
function watchPlan(c,t,owner,faction){
 if(c?.actorId!==owner||c.faction!==faction||!(c.until>t)||!Array.isArray(c.events))return null;
 const plans=c.events.filter(x=>x?.kind==='chain'&&x.state==='confirmed'&&Number.isSafeInteger(x.start)&&
  (x.end?x.end>t:x.start>=t)&&Number.isSafeInteger(x.target)&&x.target>0).sort((a,b)=>a.start-b.start);
 const underway=plans.filter(p=>p.start<=t);
 return underway.length>1?null:plans[0]||null;
}
function watchCoach(){
 let phase='',incident='',chain='',linked='',samples=[],entries=[],prior='',claim='',passed=false,tier=0,missing=false,minimum=null;
 const stamp=t=>new Date(t*1000).toISOString().slice(11,19);
 function record(t,text){
  entries.push(stamp(t)+'  '+text);if(entries.length>16)entries.shift();
 }
 function gap(t){
  if(!missing)record(t,'Observation gap. Check Torn.');
  missing=true;samples=[];prior='';claim='';
 }
 function planKey(p){return JSON.stringify([p.id,p.start,p.end,p.target,p.title]);}
 function sample(s,t,v,drill){
  if(!v.fresh){
   if(s.phase==='Drill over'&&!s.bad&&v.line.startsWith('Drill over')){
    if(phase!=='Drill over')record(t,'Drill ended');
    phase='Drill over';return '';
   }
   gap(t);return '';
  }
  if(missing)record(t,'Fresh data resumed');
  missing=false;
  const identity=[s.mode,s.start,s.id||0].join('/');
  if(phase!==s.phase||identity!==chain){
   samples=[];linked='';prior='';incident='';chain=identity;phase=s.phase;record(t,phase+' '+(s.n||0));
  }
  if(phase!=='Active')return '';
  if(s.incident!==incident){
   if(incident&&drill)record(t,'Simulated count advanced to '+s.n);
   incident=s.incident;tier=0;claim='';passed=false;
  }
  if(v.tier>tier){
   tier=v.tier;const lead=Math.floor(s.end-t);
   if(tier===1)minimum=minimum==null?lead:Math.min(minimum,lead);
   record(t,(drill?'Drill tier ':'Would alert ')+v.label+' at '+lead+'s left');
  }
  if(!drill){
   const last=samples.at(-1);
   if(last&&(s.at-last.at>20||s.n<last.n||s.at<last.at)){gap(t);return ''}
   if(!last||s.at>last.at)samples.push({at:s.at,n:s.n});
   samples=samples.filter(x=>x.at>=s.at-600).slice(-80);
   return '';
  }
  const open=['primary','backup'].filter(k=>!(s[k]>t));
  const coverage=open.length?'Open role: '+open.join(' + '):'Both roles checked in';
  if(coverage!==prior){record(t,coverage);prior=coverage}
  if(s.pass&&!passed){record(t,'Backup requested');passed=true}
  const role=v.claim?.role||'';
  if(role!==claim){record(t,role?role+' acknowledged':'Response released');claim=role}
  return coverage;
 }
 function pace(s,t,p,confirm=false){
  if(!p||p.start>t||!(p.end>t)||phase!=='Active'||missing||s.start<p.start||s.start>t||s.start>=p.end||!s.id){linked='';return {}}
  if(confirm)linked=planKey(p);
  if(linked!==planKey(p)){linked='';return {offer:true}}
  const left=p.target-s.n;
  if(left<=0)return {line:'Goal reached. Chain still active. Keep watching Torn.'};
  const required=Math.ceil(left*3600/(p.end-t));
  const base=left+' hits left · Need '+required+'/h by '+new Date(p.end*1000).toISOString().slice(5,16).replace('T',' ')+' TCT';
  const a=samples[0],b=samples.at(-1);
  if(!a||b.at-a.at<300)return {line:base+' · Measuring pace (5 min minimum)'};
  const rate=(x,y)=>3600*(y.n-x.n)/(y.at-x.at),avg=rate(a,b),mid=samples[Math.floor(samples.length/2)];
  const rates=[rate(a,mid),rate(mid,b)];
  let line=base+' · Recent '+avg.toFixed(1)+'/h · '+(avg*(p.end-t)>=left*3600?'On pace':'Behind pace');
  if(Math.min(...rates)>0&&b.n-a.n>=5){
   const eta=r=>new Date((t+left*3600/r)*1000).toISOString().slice(5,16).replace('T',' ');
   line+=' · If those rates hold, finish around '+eta(Math.max(...rates))+' to '+eta(Math.min(...rates))+' TCT';
  }
  return {line};
 }
 return {sample,gap,pace,summary:()=>entries.length?'TCT · This session only'+(minimum==null?'':' · Shortest primary warning '+minimum+'s')+'\n'+entries.join('\n'):''};
}

function watchHoursPlan(event,revision,profile={},exception=null){
 const {eventId,start,end,state}=event;
 if(!eventId||state!=='confirmed'||!Number.isSafeInteger(revision)||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||end<=start||end-start>31*86400)throw Error('Confirm the event and its dates first');
 const zone=profile.zone||'UTC';
 const fmt=new Intl.DateTimeFormat('en-US',{timeZone:zone,weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZoneName:'short'});
 const override=exception?.eventId===eventId&&exception.start===start&&exception.end===end?exception:null;
 const windows=override?.windows??profile.windows??[];
 if(!Array.isArray(windows)||windows.some(w=>![w.day,w.from,w.to].every(Number.isInteger)||w.day<0||w.day>6||w.from<0||w.from>1439||w.to<0||w.to>1440||w.from===w.to))throw Error('Invalid hours');
 function available(t){
  const p=Object.fromEntries(fmt.formatToParts(t*1000).map(x=>[x.type,x.value]));
  const d=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(p.weekday),m=Number(p.hour)*60+Number(p.minute);
  return windows.some(w=>w.from<w.to?w.day===d&&m>=w.from&&m<w.to:
   w.day===d&&m>=w.from||(w.day+1)%7===d&&m<w.to);
 }
 const rows=[];
 for(let at=start;at<end;at+=900){
  const until=Math.min(at+900,end);
  let hint=override?.unavailable?'unavailable':!windows.length?'unknown':'usual';
  // Walk actual instants, including both occurrences of a repeated local hour.
  if(hint==='usual')for(let s=at;s<until;s+=60-s%60)if(!available(s)){hint='outside';break}
  rows.push({at,until,local:fmt.format(at*1000),tct:new Date(at*1000).toISOString().slice(0,16),hint});
 }
 return {eventId,revision,start,end,rows};
}
function watchHoursPanel(permitted,actor=HQ_OWNER){
 const box=el('details'),body=el('div'),key='watchHours';
 box.append(el('summary','My usual hours · private preview'),body);
 const days=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
 function read(){
  const p=get(key,null);
  return p?.actor===actor&&p.faction===FACTION?p:{zone:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC',windows:[]};
 }
 function next(){
  const p=watchPlan(get('calLast',null),Date.now()/1000,actor,FACTION);
  return p?.eventId&&p.end?{...p}:null;
 }
 const tag=p=>JSON.stringify([p?.eventId,p?.start,p?.end]);
 function edit(){
  body.replaceChildren();if(!permitted())return;
  const pref=read(),event=next(),zone=el('input'),rows=el('div'),msg=el('p'),preview=el('div');
  const btn=(parent,label,fn)=>{const b=el('button',label);b.type='button';b.onclick=fn;b.style.cssText='margin:3px;padding:9px';parent.append(b)};
  const field=(parent,name,input)=>{const l=el('label',name+' ');l.append(input);parent.append(l);input.style.cssText='max-width:100%;min-width:0;box-sizing:border-box;padding:6px;font-size:16px'};
  zone.value=pref.zone;field(body,'Time zone (e.g. America/Detroit)',zone);
  btn(body,'TCT',()=>zone.value='UTC');btn(body,'Device time',()=>zone.value=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC');
  body.append(el('p','Private on this device. An earlier end means overnight. Leave blank for no preference.'),rows);
  const inputs=new Map(),clock=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
  function add(w){
   const line=el('div'),day=el('select'),from=el('input'),to=el('input');
   for(const d of days)day.append(el('option',d));
   day.selectedIndex=w.day;from.type=to.type='time';from.value=clock(w.from);to.value=clock(w.to);
   field(line,'Day',day);field(line,'From',from);field(line,'To',to);
   btn(line,'Remove',()=>{inputs.delete(line);line.remove()});rows.append(line);inputs.set(line,{day,from,to});
  }
  pref.windows.forEach(add);btn(body,'Add window',()=>add({day:1,from:1080,to:1320}));
  const skip=el('input');skip.type='checkbox';
  if(event){
   skip.checked=pref.skip===tag(event);
   body.append(el('p',event.title+' · '+new Date(event.start*1000).toISOString().slice(0,16).replace('T',' ')+' TCT'));
   field(body,'Unavailable for this chain only',skip);
  }
  function show(p){
   preview.replaceChildren();
   if(!event){preview.append(el('p','Open Events to refresh. Preview needs a confirmed chain with an end time.'));return}
   const board=watchHoursPlan(event,0,p,p.skip===tag(event)?{...event,unavailable:true}:null);
   const matches=board.rows.filter(r=>r.hint==='usual');
   preview.append(el('p',p.skip===tag(event)?'Unavailable for this chain':!p.windows.length?'No hours set':matches.length+' of '+board.rows.length+' slots fit your saved hours. No shifts booked.'));
   const fmt=new Intl.DateTimeFormat('en-US',{timeZone:p.zone,weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZoneName:'short'});
   for(const r of matches){
    const end=new Date(r.until*1000).toISOString().slice(0,16).replace('T',' ');
    preview.append(el('p',r.tct.replace('T',' ')+' – '+end+' TCT · '+r.local+' – '+fmt.format(r.until*1000)));
   }
  }
  btn(body,'Save hours',()=>{
   if(!permitted()){body.replaceChildren();return}
   if(tag(event)!==tag(next())){msg.textContent='Calendar changed. Reopen My usual hours.';preview.replaceChildren();return}
   try{
    const minutes=i=>i.value?Number(i.value.slice(0,2))*60+Number(i.value.slice(3,5)):NaN;
    const windows=[...inputs.values()].map(i=>({day:i.day.selectedIndex,from:minutes(i.from),to:minutes(i.to)}));
    const tz=zone.value.trim();
    const p={actor,faction:FACTION,zone:/^(tct|utc)$/i.test(tz)?'UTC':tz,windows,skip:event?(skip.checked?tag(event):null):pref.skip};
    if(!tz)throw Error();
    watchHoursPlan({state:'confirmed',eventId:'validate',start:1,end:2},0,p);
    show(p);set(key,p);msg.textContent='Saved on this device.';
   }catch{msg.textContent='Check the time zone and enter different start and end times for each window.'}
  });
  body.append(msg,preview);show(pref);
 }
 box.ontoggle=()=>{if(box.open)try{edit()}catch{body.replaceChildren(el('p','Shift preview unavailable.'))}else body.replaceChildren()};
 return box;
}

function watchOutreach(){
 let box,signature='',busy=false,next=0;
 const clear=()=>{box?.remove();box=null;signature=''};
 async function poll(){
  if(typeof report==='undefined'||!report||document.hidden||!watchAccess()){clear();return}
  const t=Math.floor(Date.now()/1000),actor=report.id,token=get('hqToken','');
  const plan=watchPlan(get('calLast',null),t,actor,FACTION);
  if(!plan?.end||plan.start-t>86400||plan.end<=t){clear();return}
  if(busy||t<next)return;
  next=t+(plan.start<=t?12:60);busy=true;
  const event={eventId:plan.eventId,start:plan.start,end:plan.end,revision:plan.revision||0};
  const valid=()=>!document.hidden&&watchAccess()&&report?.id===actor&&get('hqToken','')===token&&Date.now()/1000<plan.end;
  const request=(action,extra={})=>hqRequest('POST',token,{mode:'shifts',...event,action,...extra},HQ_URL.replace('/v1/beta/report','/v1/owner/chain'));
  try{
   const r=await request('outreach');
   if(!valid()||!['signup','gap'].includes(r.reason)){clear();return}
   const sig=JSON.stringify([actor,event,r.reason,r.version,r.reason==='gap'?r.current:0]);
   if(sig===signature&&box)return;
   clear();signature=sig;box=el('section');box.setAttribute('aria-label','Chain Watch volunteer request');
   box.style.cssText='position:fixed;bottom:16%;left:4%;width:92%;max-width:440px;box-sizing:border-box;z-index:99998;background:#241d23;color:white;border:2px solid #ec6676;border-radius:8px;padding:12px';
   const gap=r.reason==='gap',stamp=n=>new Date(n*1000).toISOString().slice(5,16).replace('T',' ');
   box.append(el('strong',plan.title),el('p',gap?'No watcher is online for this shift. Can you cover until '+stamp(Math.min(r.current+900,plan.end))+' TCT?':'Can you take a 15-minute Chain Watch shift? All times TCT.'));
   const select=el('select');select.style.maxWidth='100%';
   if(!gap){
    for(let at=plan.start;at<plan.end;at+=900){
     if(at+900<=r.server)continue;
     for(const role of ['primary','backup']){
      const seat=r.seats?.[at]?.[role];
      if(seat&&(seat.id||seat.invite!==actor))continue;
      const option=el('option',stamp(at)+' · '+role);option.value=at+' '+role;select.append(option);
     }
    }
    if(!select.children.length){clear();return}
    box.append(select);
   }
   const action=(label,op)=>{
    const button=el('button',label);button.type='button';button.style.cssText='margin:5px;padding:8px';
    button.onclick=async()=>{
     if(!valid()||busy||signature!==sig)return;
     busy=true;
     try{
      const [slot,role]=String(select.value||'').split(' ');
      const reply=await request(op,{version:r.version,current:r.current,reason:r.reason,...(op==='join'?{at:Number(slot),role}:{})});
      if(!valid())return;
      if(op==='cover'&&reply.accepted)chainWatch.takeShift();
      clear();
     }catch{clear()}finally{busy=false;next=0;void poll()}
    };
    box.append(button);
   };
   action(gap?'Take this shift':'Sign up',gap?'cover':'join');
   action(gap?'Dismiss this slot':'Remind me in 6 hours','snooze');
   document.body.append(box);
  }catch{clear()}finally{busy=false}
 }
 return {poll};
}
const watchRequests=watchOutreach();
setInterval(()=>void watchRequests.poll(),12000);
document.addEventListener('visibilitychange',()=>void watchRequests.poll());

function watchShiftBoard(permitted,actor=HQ_OWNER){
 const box=el('details'),status=el('p'),controls=el('div'),list=el('div');
 box.append(el('summary','15-minute shift board'),status,controls,list);
 status.setAttribute('aria-live','polite');
 let practice=false,rabbit=1,gaps=false,seq=0,timer,busy=false,last='',selected='',expanded=0;
 const roles=['primary','backup'],stamp=t=>new Date(t*1000).toISOString().slice(0,16).replace('T',' ');
 const name=id=>practice?'Drill '+['','A','B','C'][id]:id===actor?'You':'#'+id;
 const active=()=>box.open&&box.isConnected&&box.closest('details[open]')===box&&!box.parentElement?.closest('details:not([open]),[hidden]')&&!document.hidden&&permitted();
 function button(host,text,fn){
  const b=el('button',text);b.type='button';b.style.cssText='padding:9px;margin:3px;max-width:100%';b.onclick=()=>{if(active()&&!busy)fn()};host.append(b);
 }
 function menus(events){
  controls.replaceChildren();
  if(events.length>1){
   const sel=el('select');sel.style.maxWidth='100%';sel.setAttribute('aria-label','Choose chain');
   for(const e of events){const o=el('option',stamp(e.start)+' '+e.title);o.value=e.eventId;sel.append(o)}
   sel.value=selected;sel.onchange=()=>{if(!busy){selected=sel.value;expanded=0;sync()}};controls.append(sel);
  }
  button(controls,'Refresh',()=>sync('read',{},true));
  if(actor===HQ_OWNER)button(controls,practice?'Return to shared board':'Practice on one phone',()=>{practice=!practice;rabbit=1;gaps=false;expanded=0;sync()});
  if(practice){
   for(const i of [1,2,3])button(controls,(rabbit===i?'✓ ':'')+name(i),()=>{rabbit=i;sync()});
   button(controls,'Reset practice',()=>sync('reset',{version:currentVersion}));
  }
  button(controls,gaps?'All shifts':'Gaps only',()=>{gaps=!gaps;sync()});
 }
 let currentVersion=0;
 function paint(e,b){
  const pref=get('watchHours',null),profile=pref?.actor===actor&&pref.faction===FACTION?pref:{zone:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC'};
  const skip=profile.skip===JSON.stringify([e.eventId,e.start,e.end]);
  const rows=watchHoursPlan(e,e.revision||0,profile,skip?{...e,unavailable:true}:null).rows.filter(r=>r.until>b.server);
  const local=new Intl.DateTimeFormat('en-US',{timeZone:profile.zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZoneName:'short'});
  let missing=0,relief=0;
  list.replaceChildren();
  for(const r of rows){
   const at=r.at,row=b.seats[at]||{},seats=Object.values(row).filter(x=>x.id),n=seats.length,open=seats.some(x=>x.open),mine=seats.some(x=>x.id===b.actor);
   if(n<2)missing++;
   if(open)relief++;
   if(gaps&&n===2&&!open)continue;
   const d=el('details'),head=el('summary',stamp(at)+' – '+stamp(r.until).slice(11)+' TCT · '+n+'/2'+(open?' · Relief needed':'')+(mine?' · Yours':''));
   head.style.cssText='padding:10px 0;color:'+(open||n<2?'#ffc86a':'#61d699');
   d.append(head,el('p',r.local+' – '+local.format(r.until*1000)+(r.hint==='usual'?' · Usual hours':r.hint==='unavailable'?' · Marked unavailable':'')));
   d.open=expanded===at;d.ontoggle=()=>{if(d.isConnected){if(d.open)expanded=at;else if(expanded===at)expanded=0}};
   for(const role of roles){
    const seat=row[role],line=el('div'),label=role==='primary'?'Primary':'Backup';
    line.append(el('strong',label+' · '+(seat?.invite?'Invited '+name(seat.invite)+' · Pending':seat?name(seat.id)+(seat.from?' · Took over from '+name(seat.from):'')+(seat.checked?' · Checked in '+stamp(seat.checked)+' TCT':' · Scheduled')+(seat.open?' · Awaiting relief':''):'Open')));
    const action=(title,key)=>button(line,title,()=>sync(key,{at,role,version:b.version}));
    if(!practice&&actor===HQ_OWNER){
     const invite=()=>{const target=Number(prompt('Verified pilot member ID'));if(!target)return;if(target!==HQ_OWNER&&!watchPilotIds.includes(target)){status.textContent='This member is outside the approved pilot. No invitation sent.';return}sync('invite',{at,role,target,version:b.version})};
     if(!seat)button(line,'Invite',invite);
     else button(line,'Clear role',()=>{if(confirm('Remove this assignment and reopen the role?'))sync('remove',{at,role,version:b.version})});
    }
    if(seat?.invite===b.actor){if(!mine)action('Accept invitation','join');action('Decline','decline')}
    if(!seat&&!mine)action('Volunteer as '+role,'join');
    if(seat?.id===b.actor){
     if(at-300<=b.server&&!seat.checked)action('Check in','check');
     if(seat.open)action('Cancel request','cancel');else action('Request relief','offer');
     button(line,'Withdraw',()=>{if(confirm('Leave this role open without waiting for relief?'))sync('leave',{at,role,version:b.version})});
    }else if(seat?.open&&!mine)action('Accept handoff','accept');
    d.append(line);
   }
   list.append(d);
  }
  status.textContent=(practice?'PRACTICE · '+name(rabbit)+' · Simulated volunteers only':actor===HQ_OWNER&&!watchPilotIds.length?'Shared · Owner access only':'Shared · Pilot')+' — '+e.title+' · '+missing+' of '+rows.length+' slots short · '+relief+' awaiting relief. Scheduled coverage only. Check-ins do not guarantee readiness. Updated '+stamp(b.server)+' TCT.';
 }
 async function sync(action='read',args={},refresh=false,auto=false){
  if(!active()){resume();return}if(busy)return;
  const ticket=++seq,token=get('hqToken',''),gen=generation;
  const valid=()=>ticket===seq&&active()&&gen===generation&&token===get('hqToken','');
  busy=true;clearTimeout(timer);
  if(!auto){list.replaceChildren();controls.replaceChildren();last='';status.textContent='Checking shift board…'}
  try{
   if(refresh)await hqCalendar.read();
   if(!valid()){if(ticket===seq)resume();return}
   const c=get('calLast',null),t=Date.now()/1000;
   const events=c?.actorId===actor&&c.faction===FACTION&&c.until>t?c.events.filter(e=>e.kind==='chain'&&e.state==='confirmed'&&e.end>t&&e.end>e.start&&e.eventId).sort((a,b)=>a.start-b.start):[];
   if(!selected)selected=events[0]?.eventId;
   const e=events.find(x=>x.eventId===selected);
   if(!e||!token)throw Error('calendar');
   const event={eventId:e.eventId,start:e.start,end:e.end,revision:e.revision||0};
   const tag=JSON.stringify(event);
   if(action!=='read'&&tag!==shown)throw Error('HTTP 409');
   const b=await hqRequest('POST',token,{mode:'shifts',practice,rabbit,...event,action,...args},HQ_URL.replace('/v1/beta/report','/v1/owner/chain'));
   if(!valid()){if(ticket===seq)resume();return}
   if(b.actor!==(practice?rabbit:actor)||b.practice!==practice||!b.seats||!Number.isSafeInteger(b.version)||!Number.isSafeInteger(b.server))throw Error();
   const key=JSON.stringify([tag,b.version,Math.floor(b.server/60),events.map(x=>x.eventId)]);
   if(key!==last){shown=tag;currentVersion=b.version;menus(events);paint(e,b);last=key}
  }catch(err){
   if(!valid()){if(ticket===seq)resume();return}
   list.replaceChildren();controls.replaceChildren();last='';selected='';
   status.textContent=err.message==='calendar'?'Refresh for a confirmed chain with a start and end time.':err.message==='HTTP 409'?'Shift or calendar changed. Refresh and reconfirm.':'Shift board unavailable. Coverage unknown. Refresh before retrying.';
   button(controls,'Refresh',()=>sync('read',{},true));return;
  }finally{if(ticket===seq)busy=false}
  if(valid())timer=setTimeout(()=>sync('read',{},false,true),30000);
 }
 let shown='';
 function resume(){
  clearTimeout(timer);seq++;busy=false;last='';list.replaceChildren();controls.replaceChildren();status.textContent='';
  if(active())sync('read',{},true);
 }
 box.ontoggle=resume;document.addEventListener('visibilitychange',resume);window.addEventListener('pageshow',resume);
 return {box,resume};
}

// No non-owner accounts in this release. Pilot IDs must also be enabled on the Worker.
const watchPilotIds=[];
function watchAccess(){
 const id=report?.id,role=get('hqRole',null);
 return report?.faction===FACTION&&!!get('hqToken','')&&role?.id===id&&role.expiresAt>Date.now()/1000&&
 (id===HQ_OWNER?role.role==='leader':watchPilotIds.includes(id));
}
function watchReadiness(x,id){
 if(x?.player_id!==id||Number(x.faction?.faction_id)!==FACTION)return 'Identity unconfirmed';
 if(x.status?.state!=='Okay')return ['Traveling','Abroad','Hospital','Jail','Federal','Fallen'].includes(x.status?.state)?x.status.state:'Status unconfirmed';
 if(!Number.isFinite(x.energy?.current)||!Number.isFinite(x.life?.current))return 'Bars unconfirmed';
 if(x.life.current<=0)return 'No life';
 return x.energy.current>=25?'Ready':'Under 25 energy';
}
function watchDispatch(s,t,ready){
 const v=watchView(s,t);
 if(!v.fresh||s.phase!=='Active')return {v,tier:0,call:false};
 const tier=Math.max(v.tier,s.tier||0);
 const responding=s.claim?.until>t?s.claim:null;
 const eligible=ready&&(tier===3||s.called||tier>s.tier&&(tier===2&&s.who==='backup'||tier===1&&s.who==='primary'));
 return {v,tier,responding,call:!!(eligible&&tier&&(!responding||tier>=2))};
}

function watchSignal(role,v,tier,left,responding){
 if(!['primary','backup'].includes(role))return null;
 if(!v.fresh)return ['unknown','Check Torn timer · reading unconfirmed'];
 if(responding||tier===3||tier===1&&role==='primary'||tier===2&&role==='backup'){
  return ['urgent',responding?'Responding · waiting for hit confirmation':'Save needed now'];
 }
 if(tier===1)return ['warning','Primary is up · stand by'];
 if(tier===2)return ['warning','Backup is up · stand by'];
 if(role==='primary'&&left<=150)return ['warning','Stand by · primary call within 30s'];
 return ['safe','On watch · all good'];
}

const chainWatch=(()=>{
 let opted=false,health='',healthAt=0,nextHealth=0,checking=false,alertKey='',pendingAction='';
 const coordinated=()=>mode==='live'||mode==='team';
 const fit=()=>opted&&(mode==='team'||health==='Ready'&&Date.now()-healthAt<45000);
 const canEnergy=new Map([
  ['Can of Goose Juice',5],['Can of Damp Valley',10],['Can of Crocozade',15],
  ['Can of Munster',20],['Can of Santa Shooters',20],['Can of Red Cow',25],
  ['Can of Rockstar Rudolph',25],['Can of Taurine Elite',30],['Can of X-MASS',30]
 ]);
 const coupon='Feathery Hotel Coupon',focusKey='rrr.watchSupply180';
 let supply=null,supplyButton,drugButton,stockCache=null,focusTimer;
 function eligibleRole(){return s?.phase==='Active'&&(s.who||s.mine)&&(mode==='drill'||mode==='team'||mode==='live'&&opted)}
 function pickSupply(rows,maximum,energy){
  let best=null,gain=0;
  for(const row of rows){
   if(!(row.amount>0)||row.loaned||row.equipped)continue;
   const points=row.name===coupon?maximum-energy:canEnergy.get(row.name)||0;
   if(points>gain){gain=points;best=row}
  }
  return best;
 }
 async function supplyStock(personal,category,key,valid){
  const endpoint='/v2/'+(personal?'user':'faction')+'/inventory',limit=personal?250:100,rows=[];
  let offset=0,stamp;
  while(valid()&&offset<=99*limit){
   const page=await apiAt(endpoint+'?cat='+encodeURIComponent(category)+'&limit='+limit+'&offset='+offset,key,offset);
   const items=personal?page.inventory?.items:page.inventory;
   const time=personal?page.inventory?.timestamp:page.inventory_timestamp;
   if(!Array.isArray(items)||!time||stamp&&time!==stamp)throw Error('Incomplete inventory');
   stamp=time;rows.push(...items);
   const next=page._metadata?.links?.next;
   if(!next){
    if(Number(page._metadata?.total)>offset+items.length||items.length===limit&&page._metadata?.links===undefined){offset+=limit;continue}
    return rows;
   }
   const cursor=new URL(next,'https://api.torn.com'+endpoint).searchParams.get('offset');
   if(!cursor||!/^\d+$/.test(cursor)||Number(cursor)<=offset)throw Error('Invalid inventory cursor');
   offset=Number(cursor);
  }
  throw Error('Inventory scan interrupted');
 }
 async function recovery(x,key,valid){
  const line=x.energy.current+'E · 0 attacks';
  supply={line};draw();
  const drug=x.cooldowns?.drug,booster=x.cooldowns?.booster;
  if(drug===0){
   let drugs;try{drugs=await supplyStock(false,'drugs',key,valid)}catch{}
   if(!valid())return;
   supply.drugReady=drugs?.some(row=>row.name==='Xanax'&&row.amount>0&&!row.loaned);
   supply.line+=supply.drugReady?' · Drug ready':drugs?' · No faction Xanax':' · Xanax stock unknown';
  }else supply.line+=Number.isFinite(drug)&&drug>0?' · Drug cooldown '+Math.ceil(drug/60)+'m':' · Drug cooldown unknown';
  let limit=86400;
  if(booster>=86400&&booster<172800){
   let p;try{p=await api('/user/?selections=perks',key)}catch{}
   if(!valid())return;
   const perk=p?.faction_perks?.find(t=>/booster cooldown/i.test(t));
   const hours=perk&&String(perk).match(/(\d+)\s*hours?/i);
   limit=Array.isArray(p?.faction_perks)&&(!perk||hours&&Number(hours[1])<=24)?(24+Number(hours?.[1]||0))*3600:null;
  }
  const boost=Number.isFinite(booster)&&booster>=0&&limit!==null&&booster<limit;
  if(!boost)supply.line+=limit===null||!Number.isFinite(booster)||booster<0?' · Booster cooldown unknown':' · Booster cooldown full';
  const status=supply.line;
  for(const personal of [false,true]){
   if(personal){
    if(supply.drugReady){supply.line=status;return}
    let wallet;try{wallet=await api('/user/?selections=money,refills',key)}catch{}
    if(!valid())return;
    if(wallet?.refills?.energy_refill_used===false&&wallet.refills.special_refills_available===0&&Number.isSafeInteger(wallet.points)&&wallet.points>=30){
     supply={line:status,name:'Energy refill · 30 points',refill:true};return;
    }
   }
   if(!boost)continue;
   supply.line=status+' · Checking boosters';draw();
   const cached=stockCache?.[personal];
   let rows=cached?.rows;
   if(!cached||Date.now()-cached.at>=30000){
    rows=[];
    for(const cat of personal?['Booster','Energy Drink']:['boosters','consumables']){
     try{rows.push(...await supplyStock(personal,cat,key,valid))}catch{rows=null}
     if(!valid())return;if(!rows)break;
    }
    if(!rows){supply.line=status+' · Inventory unavailable';continue}
    (stockCache??={})[personal]={rows,at:Date.now()};
   }
   const row=pickSupply(rows,x.energy.maximum,x.energy.current);
   if(row){supply={drugReady:supply.drugReady,line:status,name:row.name,personal,cat:row.name===coupon?'boosters':'consumables'};return}
  }
  supply={drugReady:supply.drugReady,line:supply.line.endsWith('unavailable')?supply.line:status+(boost?' · No FHC or energy cans found':'')};
 }
 function openSupply(drug=false){
  if(!eligibleRole()||!(drug?supply?.drugReady:supply?.name)||!visible()||!permitted()||Date.now()-healthAt>=45000)return;
  if(!drug&&supply.refill){location.assign('/points.php');return}
  const {name,personal,cat}=drug?{name:'Xanax',personal:false,cat:'drugs'}:supply;
  const path=personal?'/item.php':'/factions.php?step=your#/tab=armoury&start=0&sub='+cat;
  sessionStorage.setItem(focusKey,JSON.stringify({name,cat,personal,actor:report.id,at:Date.now()}));
  location.assign(path);beginFocus();
 }
 function beginFocus(){
  let target;try{target=JSON.parse(sessionStorage.getItem(focusKey))}catch{return}
  if(!target||target.actor!==report?.id||Date.now()-target.at>60000||!permitted())return;
  if(target.personal?location.pathname!=='/item.php':location.pathname!=='/factions.php'||!location.hash.includes('sub='+target.cat))return;
  clearInterval(focusTimer);let tries=0,switched=false;
  focusTimer=setInterval(()=>{
   if(++tries>40||!permitted()||!visible()){clearInterval(focusTimer);if(tries>40&&supply){supply.line+=' · Open the item category to find '+target.name;draw()}return}
   const scope=target.personal?document.querySelector('#mainContainer'):document.querySelector('#faction-armoury');
   if(!scope)return;
   const rows=scope.querySelectorAll('li[data-item],li[data-itemid],.item-list > li,.items-list > li,ul[id$="-items"] > li,.items-cont > li,tr');
   for(const row of rows){
    if(!row.getClientRects().length||row.closest('#inventory-container.armoury-donate-wrap,.armoury-donate-wrap')||!row.textContent.toLowerCase().includes(target.name.toLowerCase()))continue;
    clearInterval(focusTimer);sessionStorage.removeItem(focusKey);
    const old=row.style.outline;row.style.outline='3px solid #ff5275';row.scrollIntoView({block:'center'});
    setTimeout(()=>{row.style.outline=old},15000);return;
   }
   if(target.personal&&!switched){
    const labels=target.name===coupon?['booster','boosters']:['energy drink','energy drinks'];
    for(const tab of scope.querySelectorAll('[role=tab],#category-wrap li,.items-categories li,[data-category]')){
     if(tab.getClientRects().length&&[tab.textContent,tab.title,tab.dataset.category,tab.querySelector('[title]')?.title].some(x=>labels.includes(x?.trim().toLowerCase()))){
      switched=true;(tab.querySelector('a,button')||tab).click();break;
     }
    }
   }
  },400);
 }
 async function readiness(){
  if(!(mode==='live'&&opted||eligibleRole())||!get('key','')||checking||Date.now()<nextHealth||!visible())return;
  const serial=seq,k=get('key',''),at=Date.now();checking=true;nextHealth=at+30000;
  try{
   const x=await api('/user/?selections=profile,bars,cooldowns',k);
   if(serial!==seq||k!==get('key','')||!permitted())return;
   health=Date.now()-at<8000?watchReadiness(x,report.id):'Reading delayed';healthAt=at;last=0;supply=null;
   const valid=()=>serial===seq&&k===get('key','')&&permitted()&&visible()&&eligibleRole()&&Date.now()-at<45000;
   if(health==='Under 25 energy'&&valid()){
    try{await recovery(x,k,valid)}catch{if(valid()&&supply)supply.line=supply.line.replace(' · Checking boosters','')+' · Supply check unavailable'}
   }
  }catch{if(serial===seq){health='Unknown';supply=null}}
  finally{if(serial===seq){checking=false;draw()}}
 }
 let targetMessage='',targetMessageUntil=0,lastTargetTap=-Infinity;
 function openScouterTarget(){
  if(!visible()||!permitted()||notice?.hidden||notice?.dataset.tone!=='urgent'||Date.now()-lastTargetTap<1200)return;
  lastTargetTap=Date.now();
  const finder=document.getElementById('ff-scouter-chain-btn');
  if(finder?.tagName==='A'){
   // FF Scouter prepares its native target link on mouse-down.
   finder.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0,view:window}));
   const href=finder.getAttribute('href');
   if(href&&href!=='#'){
    if(finder.origin===location.origin&&(['/profiles.php','/loader.php','/attack.php'].includes(finder.pathname)||finder.pathname==='/page.php'&&new URLSearchParams(finder.search).get('sid')==='attack')){
     finder.click();return;
    }
   }
  }
  targetMessage=finder?'No FF target link yet · tap again when ready':'Enable the green FF Scouter button';
  targetMessageUntil=Date.now()+3500;draw();
 }
 let targetButton,helpButton,requestedIncident='',queuedHelp='';
 function mayAskForHelp(){
  if(!s||problem||!visible()||!permitted()||!mode||s.phase!=='Active'||s.who!=='primary'||s.pass||s.helpRound===s.incident)return false;
  const t=s.server+(Date.now()-since)/1000;
  return s.primary>t&&watchView(s,t).fresh&&(!coordinated()||fit());
 }
 function askForHelp(){
  if(!mayAskForHelp()||requestedIncident===s.incident)return;
  requestedIncident=s.incident;
  if(busy)queuedHelp=s.incident;else void send('pass');
  draw();
 }
 function banner(text,id,tone='unknown'){
  const low=eligibleRole()&&supply&&Date.now()-healthAt<45000&&!problem&&visible();
  if(low){text=(text||String(s.who||s.mine)+' on watch')+' · '+supply.line;if(mode==='live')tone='warning'}
  if(!text){if(notice)notice.hidden=true;alertKey='';return}
  if(!notice){
   notice=el('div');targetButton=el('button');targetButton.type='button';targetButton.onclick=openScouterTarget;
   helpButton=el('button','Need help');helpButton.type='button';helpButton.onclick=askForHelp;
   supplyButton=el('button');supplyButton.type='button';supplyButton.onclick=()=>openSupply();drugButton=el('button','Armory · Xanax');drugButton.type='button';drugButton.onclick=()=>openSupply(true);notice.append(targetButton,helpButton,drugButton,supplyButton);document.body.append(notice);
  }
  targetButton.disabled=tone!=='urgent';
  if(!targetButton.disabled)text+=' · '+(Date.now()<targetMessageUntil?targetMessage:mode==='live'?'Open FF target':'Open real FF target');
  notice.className='rhq-watch-signal';notice.dataset.tone=tone;
  if(s?.phase==='Active'&&(s.pass||s.helpRound===s.incident)&&s.who==='backup'&&tone==='urgent')text+=' · You are up!';
  if(s?.phase==='Active'&&(s.pass||s.helpRound===s.incident)&&s.who==='primary')text+=' · Backup called';
  if(alertKey!==id||targetButton.textContent!==text){targetButton.textContent=text;alertKey=id}
  helpButton.hidden=!mayAskForHelp();helpButton.disabled=!!s&&requestedIncident===s.incident;
  helpButton.textContent=helpButton.disabled?'Calling backup…':'Need help';
  drugButton.hidden=!(low&&supply.drugReady);
  supplyButton.hidden=!(low&&supply.name);if(!supplyButton.hidden)supplyButton.textContent=supply.refill?supply.name:(supply.personal?'My items':'Armory')+' · '+supply.name;
  notice.hidden=false;
 }
 function liveDraw(show){
  const team=mode==='team',title=team?'TEAM DRILL':'LIVE TEST',owner=report.id===HQ_OWNER;
  const ready=fit(),now=Date.now();
  info.textContent=title+' · Watching this Torn tab. '+(!opted?'Unavailable':team?'Simulated ready':ready?'Ready · confirm target manually':health==='Ready'?'Reading expired':health||'Checking energy and status');
  show('available',!opted);show('away',opted);
  if(!visible()){banner('');coverage.textContent='Monitoring paused';return}
  if(problem||!s){
   state.textContent=problem||'Connecting…';coverage.textContent='Coverage unknown';
   banner(title+(problem?' · Monitoring uncertain. Check Torn timer.':' · Checking watcher status…'),'offline');return;
  }
  const t=s.server+(now-since)/1000,{v,tier,responding,call}=watchDispatch(s,t,ready);
  state.textContent=v.line;
  if(team){
   show('start',owner&&s.phase!=='Active');show('stop',owner&&s.phase==='Active');show('advance',owner&&s.phase==='Active');
   for(const k of ['primary','backup'])show(k,ready&&!s.who&&!(s[k]>t)&&s.phase==='Active');
  }
  const missing=['primary','backup'].filter(k=>!(s[k]>t));
  coverage.textContent=(missing.length?'Missing ready '+missing.join(' and '):'Both roles ready')+(s.who?' · You are '+s.who:s.mine?' · Scheduled '+s.mine+(s.checked?' · Waiting for readiness':' · Check in on board'):' · Reserve');
  if(!team&&!s.linked&&s.phase==='Active')coverage.textContent+=' · No unique matching shift. All ready reserves may be called.';
  const reminder=s.reminder&&s.soon>t?'Your '+s.reminder+' shift starts soon. Check in on the 15-minute board.':s.mine&&!s.checked?'Your shift is due. Check in on the 15-minute board.':'';
  goal.textContent=responding?'#'+responding.id+' responding · '+Math.ceil(responding.until-t)+'s left to confirm a hit.':reminder;
  show('claim',call&&!responding);show('pass',!!responding?.mine||!!s.who&&tier>0);
  const warn=!v.fresh&&s.phase!=='Drill over';
  const gap=owner&&opted&&s.phase==='Active'&&missing.length?'Coverage gap · No ready '+missing.join(' or '):'';
  const text=warn?'Data stale. Check Torn timer.':call?(tier===3?'Emergency · All ready savers':tier===2?'Backup needed':'Primary needed')+(team?' · Simulated save only.':' · Check Torn and save manually.'):reminder||gap;
  const role=s.who||s.mine;
  const signal=s.phase==='Active'&&role&&ready&&s.who===role?watchSignal(role,v,tier,s.end-t,responding?.mine):null;
  if(signal)banner(title+' | '+role+' · '+signal[1]+(gap?' · '+gap:''),s.incident+'-'+tier,signal[0]);
  else banner(text?title+' · '+text:role&&s.phase==='Active'?title+' · '+role+' · Check readiness':'',s.incident+'-'+tier,call&&!warn?'urgent':'unknown');
 }

 let shifts,coach=watchCoach(),recap,log,coverage,draft,linkOffer='';
 const calendar=t=>watchPlan(get('calLast',null),t,HQ_OWNER,FACTION);
 function recapText(){
  const text=coach.summary();recap.hidden=!text;
  if(log.textContent!==text)log.textContent=text;
 }
 function unavailable(){
  if(mode){coach.gap(s?s.server+(Date.now()-since)/1000:Date.now()/1000);recapText()}
  coverage.textContent='';draft.hidden=true;draft.value='';linkOffer='';
  if(notice)notice.hidden=true;
 }
 function preflight(t){
  const p=calendar(t);if(!p)return;
  const opening=p.start>t;
  const fmt=x=>new Date(x*1000).toISOString().slice(0,16).replace('T',' ')+' TCT';
  const pref=reminderPrefs();
  goal.textContent=p.title+' · '+fmt(p.start)+' · '+p.target+' hits'+(p.hours?' · Stack '+fmt(p.start-p.hours*3600):'')+(pref.stack&&p.hours?' · Personal '+fmt(p.start-pref.stackHours*3600):'');
  state.textContent='Open the board for assignments. Start Live save alerts for shift reminders and readiness. Check Torn directly during a chain.';
  draft.value=opening?'Renegades, we need a primary and backup to watch the chain at '+fmt(p.start)+'. Who can cover the opening shift? Please confirm in chat.':'Renegades, who can watch the chain now? Please confirm primary and backup in chat and check the Torn timer.';
  draft.hidden=false;
 }

 const newId=()=>Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,'0')).join('');
 let solo=false,partner='',run=0,asBackup=false;
 let root,info,state,notice,goal,buttons={},mode='',device='',timer,seq=0,busy=false,last=0,s,token,gen,since,problem='';
 const visible=()=>!document.hidden;
 const permitted=watchAccess;
 const sessionKey='rrr.watchSession175';
 function rememberSession(){
  if(!mode||!permitted()||(!coordinated()&&mode!=='drill')||(solo&&!run))return;
  try{sessionStorage.setItem(sessionKey,JSON.stringify({actor:report.id,mode,device,solo,partner,run,asBackup,opted,at:Date.now()}));}catch{}
 }
 function resumeSession(){
  if(!mode&&visible()&&permitted())beginFocus();
  if(mode||!visible()||!permitted())return;
  let record;
  try{record=JSON.parse(sessionStorage.getItem(sessionKey));}catch{return}
  if(!record)return;
  if(record.actor!==report.id||!['drill','team','live'].includes(record.mode)||!Number.isFinite(record.at)||record.at>Date.now()||Date.now()-record.at>120000||
     !/^[0-9a-f]{24}$/.test(record.device)||(record.solo&&(record.mode!=='drill'||!Number.isSafeInteger(record.run)||record.run<=0||!/^[0-9a-f]{24}$/.test(record.partner)))){
   try{sessionStorage.removeItem(sessionKey)}catch{}return;
  }
  if(!root)mount(null);
  mode=record.mode;device=record.device;solo=record.solo===true;partner=record.partner;run=record.run;
  asBackup=record.asBackup===true;opted=record.opted===true;gen=generation;token=get('hqToken','');
  timer=setInterval(tick,1000);tick();
 }
 function reset(preserve=false){
  if(!preserve)try{sessionStorage.removeItem(sessionKey)}catch{}
  opted=checking=false;health=pendingAction=alertKey='';healthAt=nextHealth=0;clearInterval(timer);coach=watchCoach();linkOffer='';solo=false;partner='';run=0;asBackup=false;mode='';s=null;seq++;busy=false;last=0;problem='';
  supply=stockCache=null;clearInterval(focusTimer);notice?.remove();notice=null;queuedHelp=requestedIncident='';
 }
 function draw(){
  if(!root)return;
  if(mode&&(gen!==generation||!permitted()||token!==get('hqToken','')))reset();
  const show=(a,on)=>buttons[a].style.display=on?'inline-block':'none';
  for(const a in buttons)show(a,false);
  state.textContent=goal.textContent=coverage.textContent='';
  recapText();draft.hidden=true;linkOffer='';
  if(mode&&(!visible()||problem))unavailable();
  if(notice&&(!s||problem||!visible()))notice.hidden=true;
  if(!mode){if(visible()&&permitted())preflight(Date.now()/1000);else draft.value='';info.textContent='Foreground only. Watch alerts follow this Torn tab. Use Torn for real saves.';for(const k of ['solo','shadow','drill'])show(k,report.id===HQ_OWNER);show('live',true);show('team',true);return}
  show('leave',true);if(coordinated()){draft.hidden=true;liveDraw(show);return}
  const drill=mode==='drill',tag=solo?'SOLO DRILL':drill?'DRILL':'SHADOW';
  if(drill&&visible()&&(problem||!s))banner(problem?'DRILL | Monitoring uncertain · check Torn timer':'DRILL | Checking watcher status…','offline');
  if(solo&&problem){info.textContent='SOLO DRILL | '+problem+'. Leave watcher to reset.';return}
  if(!visible()||!s||problem){info.textContent=tag+' | '+(problem||'Checking')+' - check Torn timer';return}
  const t=s.server+(Date.now()-since)/1000;
  if(solo&&s.phase==='Active'&&s.end-t<=90){asBackup=true;s.who='backup'}
  const v=watchView(s,t);
  const roles=coach.sample(s,t,v,drill);recapText();
  if(roles){
   coverage.textContent=(solo?'Simulated · ':'Drill · ')+roles;
   coverage.style.color=roles.startsWith('Open')?'#ffad91':'inherit';
  }
  const lost=drill&&!solo&&roles.startsWith('Open')&&v.mine;
  if(drill){
   const role=v.mine||s.who;
   const signal=s.phase==='Active'?(v.mine||!v.fresh?watchSignal(role,v,v.tier,s.end-t,v.claim&&v.claim.role===role):null):null;
   if(signal)banner('DRILL | '+role+' · '+signal[1]+(lost?' · '+roles:''),s.incident,signal[0]);
   else banner(v.call?'DRILL | '+v.call:'',s.incident,'urgent');
  }
  info.textContent=tag+' | '+v.line;
  if(!drill){
   const plan=calendar(t),forecast=coach.pace(s,t,plan);
   if(forecast.offer){show('link',true);linkOffer=JSON.stringify([plan,s.start,s.id])}
   state.textContent='Live coverage unconfirmed. '+(v.label?'Would alert '+v.label+'. ':'')+'No dispatch.';
   goal.textContent=(plan?(forecast.line?'Comparing · ':'Calendar only · ')+plan.title+' · Goal '+plan.target+' · ':'')+'Cap and eligibility unverified.';
   coverage.style.color='inherit';coverage.textContent=forecast.line||(Number.isFinite(s.ms)&&!s.bad&&v.fresh?'Source request '+s.ms+' ms':'');
   return;
  }
  if(solo){
   if(s.phase==='Drill over'){state.textContent='Drill ended. Leave watcher to reset.';return}
   show('stop',true);
   if(!v.mine||!v.fresh||s.phase!=='Active'){state.textContent='Waiting for fresh role confirmation';return}
   state.textContent='You are '+v.mine+' | Both roles simulated on this phone';
   goal.textContent=s.n>4998?'Hit confirmed in drill. Timer reset. End drill when ready.':
    v.tier===3?'Emergency! Both roles alerted. Tap Simulate hit.':
    !v.tier?'Wait for the primary alert at 2:00.':
    v.claim?(v.mine==='primary'?'Tap Pass / failed to hand off.':'Wait for the 1:00 emergency or tap Simulate hit.'):
    v.mine==='backup'?'Backup on duty. Tap Responding.':'Tap Responding, then Pass / failed.';
   show('claim',v.canClaim);show('pass',v.mine==='primary'&&v.tier>0);
   show('advance',v.mine==='backup'||v.tier===3);
  }else{
  if(!s.phase||s.phase==='Drill over'){show('start',!s.bad&&t-s.server<=9);return}
  if(!v.fresh||s.phase!=='Active')return;
  state.textContent=['primary','backup'].map(k=>k+' '+(s[k]>t?'ready':'open')).join(' | ')+(v.mine?' | You are '+v.mine:' | Check in below');
  goal.textContent=(v.label?v.label+' needed. ':'')+(v.claim?v.claim.role+' responding for '+Math.ceil(v.claim.until-t)+'s. ':'')+'Only a simulated hit resets this clock.';
  for(const k of ['primary','backup'])show(k,!v.mine&&!(s[k]>t));
  show('claim',v.canClaim);show('pass',v.claim?.role===v.mine&&!!v.mine||v.mine==='primary'&&v.tier&&!s.pass);
  show('advance',v.mine);show('stop',v.mine==='primary');
  }

 }
 async function send(action=''){
  if(busy||!visible()||!mode)return;
  const serial=seq,at=Date.now();busy=true;last=at;
  try{
   const request=async(id,op,inc=s?.incident||'')=>{
    if(serial!==seq||!visible()||generation!==gen||!permitted()||token!==get('hqToken',''))throw Error();
    return hqRequest('POST',token,{mode,device:id,action:op,incident:inc,ready:coordinated()&&fit()},HQ_URL.replace('/v1/beta/report','/v1/owner/chain'));
   };
   let r;
   if(solo){
    // Two independent role leases on the existing owner drill. Never take over another run.
    if(!run){
     const prior=await request(device,'');
     if(prior.end>prior.server)throw Error('Drill already running. Leave and use Open drill or wait for it to finish.');
     const started=await request(device,'start');
     if(serial!==seq)return;
     run=started.start;
     const primary=await request(device,'primary',started.incident);
     if(primary.who!=='primary'||primary.start!==run)throw Error();
     r=await request(partner,'backup',primary.incident);
     if(r.who!=='backup'||r.start!==run)throw Error();
    }else{
     const usePartner=asBackup&&action!=='stop';
     const other=await request(usePartner?device:partner,'');
     if(other.start!==run)throw Error('Drill changed. Leave and reopen.');
     if(other.phase==='Active'&&other.who!==(usePartner?'primary':'backup'))throw Error('Check-in expired. Leave and reopen.');
     r=await request(usePartner?partner:device,action);
     if(serial!==seq)return;
     if(r.start!==run||r.phase==='Active'&&r.who!==(usePartner?'backup':'primary'))throw Error('Check-in expired. Leave and reopen.');
    }
    if(serial!==seq)return;
    asBackup=!!r.pass||r.end-r.server<=90;
    r.who=asBackup?'backup':'primary';
   }else r=await request(device,action);
   if(serial!==seq)return;
   if(!visible()||!permitted()||generation!==gen||token!==get('hqToken','')||r.mode!==mode||!Number.isSafeInteger(r.server)||Date.now()-at>6000||s&&r.version<s.version)throw Error();
   since=at;s=r;problem='';if(r.phase==='Drill over'){try{sessionStorage.removeItem(sessionKey)}catch{}}else rememberSession();
  }catch(e){if(serial===seq&&action==='pass')requestedIncident='';if(serial===seq)problem=/^(Drill |Check-in )/.test(e.message)?e.message:/401|403/.test(e.message)?'Reconnect HQ':'Connection uncertain'}
  finally{if(serial===seq){busy=false;draw();if(queuedHelp){const incident=queuedHelp;queuedHelp='';if(s?.incident===incident&&mayAskForHelp())void send('pass');else requestedIncident='';}else if(pendingAction&&coordinated()){const op=pendingAction;pendingAction='';send(op)}}}
 }
 function tick(){
  if(!mode){draw();return;}
  if(gen!==generation||!permitted()||get('hqToken','')!==token){reset();draw();return}
  if(!visible()){unavailable();seq++;s=null;busy=checking=false;health=pendingAction='';nextHealth=last=0;draw();return}
  void readiness();if(coordinated()){if(!fit()&&s?.who&&!busy&&Date.now()-last>=1000)last=0}draw();if(!(solo&&(problem||s?.phase==='Drill over'))&&Date.now()-last>=4000)send();
 }
 function act(a){
  if(a==='leave'){if(solo){if(run&&s?.phase==='Active'&&visible()&&permitted()&&get('hqToken','')===token)hqRequest('POST',token,{mode,device,action:'stop',incident:s.incident},HQ_URL.replace('/v1/beta/report','/v1/owner/chain')).catch(()=>{});}else send('leave');reset();draw();return}
  if(!permitted()||!visible())return;
  if(coordinated()&&['away','available'].includes(a)){
   opted=a==='available';rememberSession();health='';draw();if(opted)void readiness();
   if(busy)pendingAction='status';else send();return;
  }
  if(busy){state.textContent='Syncing - tap again when ready';return;}
  if(!mode){
   if(!['solo','drill','shadow','live','team'].includes(a))return;
   coach=watchCoach();
   if(a==='solo'){solo=true;partner=newId();a='drill'}
   device=newId();
   gen=generation;token=get('hqToken','');mode=a;rememberSession();timer=setInterval(tick,1000);tick();return;
  }
  if(a==='link'){
   const t=s.server+(Date.now()-since)/1000,p=calendar(t);
   if(mode==='shadow'&&!problem&&watchView(s,t).line.startsWith('Active')&&p&&linkOffer===JSON.stringify([p,s.start,s.id]))coach.pace(s,t,p,true);
   draw();return;
  }
  send(a);
 }
 function mount(host){
  if(!permitted())return;
  if(!root){
   const css=el('style');
   css.textContent='.rhq-watch-signal{position:fixed;top:max(4px,env(safe-area-inset-top));left:5%;width:90%;box-sizing:border-box;z-index:2147483646;pointer-events:none;display:flex;align-items:center;justify-content:center;gap:6px;text-align:center;padding:4px;font:bold 16px sans-serif;background:#41444c;color:white}.rhq-watch-signal:has(button:nth-child(3):not([hidden])),.rhq-watch-signal:has(button:nth-child(4):not([hidden])){flex-wrap:wrap}.rhq-watch-signal:has(button:nth-child(4):not([hidden])) button:first-child{flex-basis:100%}.rhq-watch-signal[data-tone=safe]{background:#176239}.rhq-watch-signal[data-tone=warning]{background:#ffce57;color:#211900}.rhq-watch-signal[hidden],.rhq-watch-signal button[hidden]{display:none}.rhq-watch-signal button{font:inherit;color:inherit;pointer-events:auto;padding:8px;border-radius:5px}.rhq-watch-signal button:first-child{flex:1;background:transparent;border:0}.rhq-watch-signal button:disabled{opacity:1;pointer-events:none}.rhq-watch-signal button:nth-child(2){background:#27282c;color:white;border:1px solid #aaa}.rhq-watch-signal[data-tone=urgent]{background:#a01c30;pointer-events:auto;cursor:pointer}@keyframes rhq-watch-pulse{50%{background-color:#671726}}@media(prefers-reduced-motion:no-preference){.rhq-watch-signal[data-tone=urgent]{animation:rhq-watch-pulse 1.4s ease-in-out infinite}}';
   document.head.append(css);
   root=el('details');info=el('p');state=el('p');goal=el('p');
   root.append(el('summary','Chain Watcher | Owner test'),info,state,goal);
   coverage=el('p');draft=el('textarea');draft.readOnly=true;draft.rows=4;draft.style.cssText='width:100%;box-sizing:border-box';draft.setAttribute('aria-label','Optional opening shift message. Select to copy.');draft.onclick=()=>draft.select();
   root.append(coverage);
   for(const [a,label] of Object.entries({live:'Live save alerts',team:'Multiplayer drill',available:'I can help',away:'Unavailable',link:'Compare this chain to the plan',solo:'Start solo drill',shadow:'Observe Torn',drill:'Open drill',start:'Start 130s drill',primary:'Ready as primary',backup:'Ready as backup',claim:'Responding',pass:'Pass / failed',advance:'Simulate hit',stop:'End drill',leave:'Leave watcher'})){
    const b=buttons[a]=el('button',label);b.type='button';b.style.cssText='margin:4px;padding:10px';b.onclick=()=>act(a);root.append(b);
   }
   recap=el('details');log=el('div');log.style.cssText='white-space:pre-wrap;font-size:13px;line-height:1.6';
   recap.append(el('summary','Session recap'),log);shifts=watchShiftBoard(permitted,report.id);root.append(recap,draft,shifts.box,watchHoursPanel(permitted,report.id));root.ontoggle=shifts.resume;
   document.addEventListener('visibilitychange',tick);
   window.addEventListener('pagehide',()=>{reset(true)});
   window.addEventListener('pageshow',resumeSession);
  }
  host?.append(root);draw();
  if(shifts?.box.open&&!shifts.box.children[1].textContent)queueMicrotask(shifts.resume);
 }
 function takeShift(){
  if(!permitted()||!visible())return;
  if(mode&&mode!=='live')act('leave');
  if(!root)mount(null);
  if(!mode)act('live');
  act('available');
 }
 return {mount,resumeSession,takeShift,resumeBoard:()=>shifts?.resume()};
})();

// END OWNER CHAIN
const hqCalendar=(()=>{
 const day=86400,now=()=>Math.floor(Date.now()/1000),iso=t=>new Date(t*1000).toISOString(),
 date=t=>iso(t).slice(0,10),stamp=t=>iso(t).slice(0,16).replace('T',' ')+' TCT',
 url=()=>HQ_URL.replace('/report','/calendar'),actor=()=>report?.faction===FACTION&&get('key','')?report.id:null;
 const kinds={war:['War','W','#ff8797'],chain:['Chain','C','#ffc767'],race:['Racing','R','#81cafb'],official:['Torn','T','#beabff'],custom:['Other','+','#88dfb7']};
 let id,token,epoch,root,selected,cache,pref,pending,officialBusy,failed,editor,notice,toast,retry=0;
 function reset(){
  practiceWars.clear();
  root?.remove();toast?.remove();id=token=root=editor=cache=pending=officialBusy=toast=null;failed=notice='';retry=0;
 }
 function start(){
  const who=actor(),auth=get('hqToken','');
  if(who!==id||generation!==epoch||token!==auth){
   reset();if(!who)return false;
   id=who;token=auth;epoch=generation;selected=date(now());
   const saved=get('calPrefs'),last=get('calLast');
   pref=saved?.id===id?saved:{id,hidden:[],slot:null,lead:60};
   if(token&&last?.actorId===id&&last.faction===FACTION&&last.until>now()&&last.until<=get('hqExpiry',0))cache=last;
  }
  return !!id;
 }
 const guard=()=>{const i=id,t=token,g=epoch;return ()=>i&&i===id&&actor()===i&&g===generation&&get('hqToken','')===t};
 const fresh=()=>!!cache&&!failed&&now()-cache.at<150;
 const savePref=()=>set('calPrefs',pref);
 const leader=()=>fresh()&&cache.leader&&isHQLeader(id);
 function normalize(data){
  if(!Array.isArray(data?.events)||!Array.isArray(data.competitions))throw Error();
  const out=new Map();
  for(const e of [...data.events,...data.competitions]){
   if(typeof e.title!=='string'||!e.title.trim()||!Number.isSafeInteger(e.start)||!Number.isSafeInteger(e.end)||e.start<1||e.end<=e.start||e.end>4102444800||typeof e.fixed_start_time!=='boolean')throw Error();
   const eventId='torn-'+e.start+'-'+e.title;
   out.set(eventId,{eventId,kind:'official',state:'confirmed',title:e.title,source:'Torn',start:e.start,end:e.end,early:e.earliest_start,late:e.latest_end,fixed:e.fixed_start_time});
  }
  return [...out.values()];
 }
 function slot(e,h){
  if(e.fixed)return e;
  const shift=h===null?NaN:Math.round(h*3600)-(e.start%day);
  if(!Number.isFinite(shift)||!Number.isSafeInteger(e.early)||!Number.isSafeInteger(e.late)||e.start+shift<e.early||e.end+shift>e.late)return {...e,baseline:true};
  return {...e,start:e.start+shift,end:e.end+shift,personal:true};
 }
 const year=()=>selected.slice(0,4),official=()=>get('calTorn',{})?.[year()];
 async function loadOfficial(){
  const y=date(now()).slice(0,4);
  if(officialBusy||now()<retry||now()-get('calTorn',{})?.[y]?.at<21600)return;
  const valid=guard();officialBusy=true;
  try{
   const items=normalize((await api('/v2/torn/calendar',get('key',''))).calendar);
   if(valid())set('calTorn',{...get('calTorn',{}),[y]:{at:now(),items}});
  }catch{if(valid())retry=now()+600;}
  finally{if(valid()){officialBusy=false;paint()}}
 }
 function sources(){
  if(!start()||document.hidden)return;
  void loadOfficial();
  const active=guard(),month=selected.slice(0,7);
  if(token)racing.renderSettings.calRead(id,month).then(x=>{if(x&&active())paint()}).catch(()=>{if(active())paint()});
 }
 const legacy=()=>stackingEvents().map(e=>({...e,eventId:'legacy-'+e.start,state:'confirmed',title:'Scheduled '+e.kind,source:'legacy'}));
 const races=()=>racing.renderSettings.calView(id,selected.slice(0,7));
 function list(){
  const a=cache?.events||legacy(),b=races().items,c=(official()?.items||[]).map(e=>slot(e,pref.slot));
  return [...a,...b,...c].sort((x,y)=>x.start-y.start);
 }
 function conflict(e,x){
  if([e,x].some(v=>v.kind==="official"&&v.end-v.start>=day)||e.eventId===x.eventId||[e,x].some(v=>v.state==='cancelled'))return '';
  const [a,b]=e.start<x.start?[e,x]:[x,e];
  if(a.end?a.end<=b.start:date(a.start)!==date(b.start))return '';
  return !a.end||!b.end||[a,b].some(v=>v.state!=='confirmed'||v.baseline||v.source==='Private')?'Possible overlap':'Overlap';
 }
 function status(e,t){
  if(e.state==='draft')return 'Draft';
  if(e.state==='cancelled')return 'Cancelled';
  if(e.state==='optional')return 'Optional';
  if(e.state==='planned')return e.kind==='war'?'Planned · awaiting match':'Planned';
  if(e.end&&e.end<=t)return 'Completed';
  if(e.start<=t)return e.end?'Active':'Started · end unknown';
  return 'Confirmed';
 }
 function intents(old,items,t,p){
  const result=[];
  for(const e of items){
   const prior=old?.find(x=>x.eventId===e.eventId);
   if(!e.stackMuted&&['war','chain'].includes(e.kind)&&reminderPrefs().stack&&e.revision&&old&&(!prior||prior.revision!==e.revision)&&e.state!=='optional'&&e.state!=='planned'&&e.start>t&&t-e.updatedAt<day)
    result.push({key:e.eventId+'-'+e.revision,text:e.title+' · '+(e.state==='cancelled'?'Cancelled':stamp(e.start)),priority:2});
   if(p[e.kind]===true&&['official','custom'].includes(e.kind)&&!e.baseline&&e.state==='confirmed'&&e.start>t&&e.start-t<=p.lead*60)
    result.push({key:e.eventId+'-'+(e.revision||e.start)+'-prep',text:e.title+' · '+stamp(e.start),priority:1});
  }
  return result.sort((a,b)=>b.priority-a.priority);
 }
 function notify(old){
  if(document.hidden||!safeBadgeLocation(location.pathname,location.search)||stackBadge)return;
  const snapshot=get('calTorn',{})?.[date(now()).slice(0,4)];
  const q=intents(old,[...cache.events,...(now()-snapshot?.at<=21600?snapshot.items:[]).map(e=>slot(e,pref.slot))],now(),pref);
  const seen=get('calSeen',{}),already=k=>{try{return JSON.parse(localStorage.getItem('rrr.cal.last'))?.key===id+'|'+k}catch{return false}};
  const item=q.find(x=>!seen[id+'|'+x.key]&&!already(id+'|'+x.key));
  if(!item)return;
  try{localStorage.setItem('rrr.cal.last',JSON.stringify({key:id+'|'+item.key}))}catch{}
  toast?.remove();const n=toast=el('button',item.text+'  ×');
  n.type='button';n.style.cssText='position:fixed;bottom:22%;left:5%;width:90%;max-width:390px;background:#251d23;color:white;border:2px solid #fd6375;padding:12px;border-radius:10px;z-index:99998';
  n.onclick=()=>n.remove();document.body.append(n);setTimeout(()=>n.remove(),18000);
  set('calSeen',Object.fromEntries([...Object.entries(seen).filter(x=>x[1]>now()-31*day),[id+'|'+item.key,now()]]));
 }
 async function read(){
  if(!start()||!token)return null;
  if(pending)return pending;
  const active=guard(),old=cache;
  pending=(async()=>{
   try{
    const r=await hqRequest('GET',token,undefined,url()+(old?'?since='+old.revision:''));
    if(!active())return null;
    if(r.actorId!==id||r.faction!==FACTION||r.version!==1||!Number.isSafeInteger(r.revision)||r.revision<(old?.revision||0)||Math.abs(now()-r.at)>120||!Number.isSafeInteger(r.at))throw Error();
    const events=r.events??(old?.revision===r.revision?old.events:null);
    if(!Array.isArray(events)||events.some(e=>!Object.hasOwn(kinds,e.kind)||!Number.isSafeInteger(e.start)||typeof e.title!=='string'))throw Error();
    cache={...r,events,until:Math.min(get('hqExpiry',0),now()+1800)};failed='';
    if(r.events||cache.until-(old?.until||0)>600)set('calLast',cache);
    if(old?.revision!==r.revision)toast?.remove();
    if(pref.official)void loadOfficial();
    try{notify(old?.events)}catch{}
    try{paint()}catch{}
    if(hqTab==='events'&&root?.isConnected&&!races().fresh){try{sources()}catch{}}
    return {events:events.filter(e=>e.state==='confirmed'&&(e.stackingHours||e.hours)>0&&['war','chain'].includes(e.kind)&&e.start>=now()-366*day).map(e=>({kind:e.kind,start:e.start,hours:e.stackingHours||e.hours,...(e.stackMuted?{stackMuted:true}:{})}))};
   }catch(err){
    if(active()){
     failed='Calendar unavailable';
     if(/HTTP (401|403)/.test(err.message)||cache?.until<=now()){cache=null;del('calLast');editor=null;failed='Reconnect HQ'}
     paint();
    }
    return null;
   }finally{if(active())pending=null}
  })();return pending;
 }
 const btn=(text,fn)=>{const b=el('button',text);b.type='button';b.onclick=fn;return b};
 const fold=title=>{const d=el('details');d.append(el('summary',title));return d};
 function field(d,name,type,value){
  const l=el('label',name),i=el('input');i.type=type;
  if(type==='checkbox')i.checked=!!value;else i.value=value??'';
  l.append(i);d.append(l);return i;
 }
 function move(s){selected=s;paint();sources()}
 function monthBy(n){const d=new Date(selected.slice(0,7)+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+n);move(d.toISOString().slice(0,10))}
 async function write(p,rev){
  if(!leader()||!guard()()||cache.revision!==rev){notice='Schedule changed. Review the latest dates.';paint();return}
  const active=guard();
  try{
   const r=await hqRequest('POST',token,{...p,expectedRevision:rev},url());
   if(!active()||!r.accepted)return;
   editor=null;notice='Saved · revision '+r.revision;
  }catch(e){if(!active())return;notice=e.message==='HTTP 409'?'Schedule changed or stacking overlaps. Reopen and check.':'Save unconfirmed. Check dates and stacking locks.'}
  if(pending)await pending;
  if(active()){await read();paint();void refreshStacking(true)}
 }
 function edit(e){
  const rev=cache.revision,d=editor=el('section');d.className='hc-edit';
  d.append(el('strong',e?'Edit event':'New faction event'));
  const kind=el('select');kind.setAttribute('aria-label','Event type');
  for(const k of ['chain','war','custom']){const o=el('option',k==='war'?'War plan':k==='chain'?'Chain':'Custom');o.value=k;kind.append(o)}
  kind.value=e?.kind||'chain';kind.disabled=!!e;d.append(kind);
  const title=field(d,'Title','text',e?.title),from=field(d,'Start TCT','datetime-local',e?iso(e.start).slice(0,16):selected+'T16:00'),
   to=field(d,'End TCT if known','datetime-local',e?.end?iso(e.end).slice(0,16):''),
   target=field(d,'Chain goal','number',e?.target||5000),hours=field(d,'Official stacking hours (1–40)','number',e?.hours||40),
   opt=field(d,'Optional','checkbox',e?.state==='optional'),notes=field(d,'Notes','text',e?.notes),
   recurrence=el('label','Repeat'),interval=el('select'),hint=el('div');
  for(const [n,label] of [[0,'Does not repeat'],[1,'Daily'],[7,'Weekly'],[14,'Every 2 weeks'],[28,'Every 4 weeks']]){
   const o=el('option',label);o.value=String(n);interval.append(o)
  }
  interval.value='0';recurrence.append(interval);recurrence.hidden=!!e;d.append(recurrence);
  const repeat=field(d,'Total occurrences (2–52)','number',2);
  repeat.min='2';repeat.max='52';title.maxLength=64;notes.maxLength=240;
  hint.setAttribute('aria-live','polite');
  const save=btn('Save to faction',()=>{const p=preview();if(p&&confirm('Save '+p.repeat+' event(s) to the faction calendar?\n'+p.title+'\n'+hint.textContent))void write(p,rev)});
  save.className='hc-save';
  const endShortcut=btn('Set end (+48 hours)',()=>{const n=Date.parse(from.value+'Z')/1000;if(Number.isFinite(n)){to.value=iso(n+2*day).slice(0,16);preview()}});
  to.parentNode.after?.(endShortcut);
  const preview=()=>{
   const k=kind.value,start=Date.parse(from.value+'Z')/1000,end=to.value?Date.parse(to.value+'Z')/1000:null;
   const recurring=!e&&interval.value!=='0',goal=+target.value;
   repeat.parentNode.hidden=!recurring;
   to.min=from.value;endShortcut.hidden=k!=='chain'||!!to.value;
   const month=Number.isFinite(start)?new Date(start*1000).toLocaleString('en-US',{month:'long',timeZone:'UTC'}):'';
   title.placeholder=k==='custom'?'Faction event':k==='war'?'War weekend':month+' '+(goal%1000===0?goal/1000+'K':goal)+' chain';
   const p={action:'save',eventId:e?.eventId,title:title.value.trim()||title.placeholder,kind:k,start,end,
    state:opt.checked?'optional':k==='war'?'planned':'confirmed',target:+target.value,hours:k==='custom'?0:+hours.value,notes:notes.value,repeat:recurring?+repeat.value:1,interval:recurring?+interval.value:7};
   hours.parentNode.hidden=k==='custom';target.parentNode.hidden=k!=='chain';
   const prep=p.state==='confirmed'&&p.hours;
   save.disabled=true;
   const invalid=msg=>{hint.textContent=msg;hint.style.color='#ffabb5'};
   if(!Number.isInteger(start))return invalid('Choose a start date and time.');
   if(start<=now())return invalid('Choose a future start time.');
   if(to.validity?.badInput||end!==null&&(!Number.isInteger(end)||end<=start))return invalid('End must be after '+stamp(start)+'. Choose a later time or clear the end.');
   if(end!==null&&end-start>31*day)return invalid('Events can last up to 31 days.');
   if(k==='chain'&&(!Number.isInteger(goal)||goal<1||goal>1000000))return invalid('Enter a whole chain goal from 1 to 1,000,000.');
   if(k!=='custom'&&(!Number.isInteger(p.hours)||p.hours<1||p.hours>40))return invalid('Enter 1–40 whole stacking hours.');
   if(prep&&start-prep*3600<=now())return invalid('Stacking would start at '+stamp(start-prep*3600)+'. Reduce the hours or move the start later.');
   if(recurring&&(![1,7,14,28].includes(p.interval)||!Number.isInteger(p.repeat)||p.repeat<2||p.repeat>52))return invalid('Choose a repeat interval and 2–52 occurrences.');
   if(start+(p.repeat-1)*day*p.interval>now()+366*day)return invalid('The last start must be within 366 days.');
   save.disabled=false;hint.style.color='';
   const warnings=new Set(),items=list();
   for(let i=0;i<p.repeat;i++){
    const dt=i*p.interval*day,x={...p,eventId:'preview'+i,start:start+dt,end:end?end+dt:null};
    for(const y of items)if(y.eventId!==p.eventId&&conflict(x,y))warnings.add(conflict(x,y)+' · '+y.title);
    items.push(x);
   }
   hint.textContent=[stamp(start)+(end?' to '+stamp(end):''),p.repeat>1?'Next '+stamp(start+day*p.interval)+' · through '+date(items.at(-1).start):'',prep?'Stack from '+stamp(start-p.hours*3600)+' · personal reminder '+reminderPrefs().stackHours+'h':k==='war'?'Pending match. No stacking credit.':'',...warnings,'Only loaded dates checked for conflicts.'].filter(Boolean).join('\n');
   return p;
  };
  d.oninput=preview;d.onchange=preview;
  d.append(hint,save,btn('Close editor',()=>{editor=null;paint()}));preview();paint();d.scrollIntoView({block:'nearest'});
 }
 function settings(){
  const d=fold('Filters & reminders');
  for(const [k,[name]] of Object.entries(kinds)){
   const i=field(d,name,'checkbox',!pref.hidden.includes(k));
   i.onchange=()=>{pref.hidden=Object.keys(kinds).filter(x=>x===k?!i.checked:pref.hidden.includes(x));savePref();paint()};
  }
  for(const [key,name] of [['local','Also show local time'],['official','Torn reminders'],['custom','Custom reminders']]){
   const i=field(d,name,'checkbox',pref[key]);i.onchange=()=>{pref[key]=i.checked;savePref();paint();if(pref.official)void loadOfficial()};
  }
  const lead=field(d,'Torn / custom lead (minutes)','number',pref.lead);
  lead.onchange=()=>{lead.value=pref.lead=Math.max(1,Math.min(1440,Math.round(+lead.value)||60));savePref()};
  const slotTime=field(d,'Personal Torn slot (TCT)','time',pref.slot===null?'':iso(pref.slot*3600).slice(11,16));
  slotTime.onchange=()=>{
   const h=slotTime.value?Date.parse('2000-01-01T'+slotTime.value+'Z')/3600000%24:null;
   const example=official()?.items.find(x=>!x.fixed),shifted=example&&slot(example,h);
   if(confirm('Preview · '+(shifted&&!shifted.baseline?example.title+' '+stamp(shifted.start)+' to '+stamp(shifted.end):'Only verified personal windows can shift.')+' Save on this device?')){pref.slot=h;savePref()}
   paint();
  };
  d.append(el('small','TCT is UTC. Optional events and war plans give no credit. Filters only change visibility. Manage stacking and opt-in race alerts in Settings. Personal time only affects flexible Torn events here.'));
  return d;
 }
 const practiceWars=new Map();
 function warControls(card,e,rev){
  const key=e.eventId,owner=id===HQ_OWNER,practice=owner&&practiceWars.has(key);
  const muted=practice?practiceWars.get(key):!!e.stackMuted;
  if(owner)card.append(btn(practice?'Exit practice':'Practice toggle on this device',()=>{
   if(practice)practiceWars.delete(key);else practiceWars.set(key,!!e.stackMuted);
   paint();
  }));
  if(practice)card.append(el('strong','Practice · reminders '+(muted?'OFF':'ON')));
  const change=muted?'Enable':'Turn off';
  card.append(btn(practice?change+' practice reminders':change+' faction stacking reminders for this war',()=>{
   if(practice){practiceWars.set(key,!muted);paint();return}
   if(confirm(change+' stacking reminders for the whole faction for '+e.title+'?'))
    void write({action:'war-reminders',eventId:key,warId:e.warId||null,muted:!muted},rev);
  }));
 }
 function details(e,all){
  const card=el('article'),[kind,,color]=kinds[e.kind],rev=cache?.revision;
  card.style.borderLeft='3px solid '+color;
  card.append(el('strong',e.title),el('small',[...new Set([kind,status(e,now()),e.source])].join(' · ')),
   el('div',stamp(e.start)+(e.end?' to '+stamp(e.end):'')));
  if(pref.local)card.append(el('small','Local · '+new Date(e.start*1000).toLocaleString()));
  if(e.baseline)card.append(el('small','Torn baseline · personal slot unverified'));
  if(e.personal)card.append(el('small','Personal start · local setting'));
  if(e.plannedStart)card.append(el('small','Planned '+stamp(e.plannedStart)));
  if(e.target)card.append(el('div',e.target.toLocaleString()+' hits'));
  if(Number.isSafeInteger(e.actual))card.append(el('small','Actual start '+stamp(e.actual)));
  if(e.notes)card.append(el('div',e.notes));
  if(e.state==='confirmed'&&['war','chain'].includes(e.kind)){
   const p=reminderPrefs();
   card.append(el('small',e.stackMuted?'Termed war · faction stacking reminders off':e.hours?'Stack '+stamp(e.start-e.hours*3600)+' · '+e.hours+'h allowance · '+(p.stack?'Personal '+stamp(e.start-p.stackHours*3600):'Alerts off'):'Late match · review required, no retroactive credit'));
  }
  if(e.kind==='war'&&(e.warId||e.source==='legacy')&&e.state==='confirmed'&&e.start>now()&&leader()){
   warControls(card,e,rev);
  }
  if(e.kind==='race'){
   const p=races().prefs;
   card.append(el('small',p.enabled?(p.lead%60?p.lead+' minutes':p.lead/60+(p.lead===60?' hour':' hours'))+' before start':'Race reminders off'));
   const link=el('a','Open Racing');link.href='https://www.torn.com/page.php?sid=racing';card.append(link);
   if(id===HQ_OWNER&&isHQLeader(id))card.append(btn('League planner',()=>{const box=[...root.parentNode.querySelectorAll('details')].find(x=>x.querySelector('summary')?.textContent.startsWith('Racing league planner'));if(box){box.open=true;box.scrollIntoView({block:'start'})}}));
  }
  if(e.kind==='official'){const link=el('a','Torn calendar');link.href='https://www.torn.com/calendar.php';card.append(link)}
  if(e.opponent){const link=el('a','Opponent #'+e.opponent);link.href='https://www.torn.com/factions.php?step=profile&ID='+e.opponent;card.append(link)}
  for(const x of all){const msg=conflict(e,x);if(msg)card.append(el('small',msg+' · '+x.title))}
  if(leader()&&['HQ','legacy'].includes(e.source)&&e.start>now()){
   if(e.state==='confirmed'&&e.start-e.hours*3600<=now())card.append(el('small','Stacking locked'));
   else{
    const off=e.state==='cancelled',action=off?'restore':'cancel';
    if(!off)card.append(btn('Edit',()=>edit(e)));
    card.append(btn(off?'Restore':'Cancel event',()=>{if(confirm('Confirm '+action+' · '+e.title+'?'))void write({action,eventId:e.eventId},rev)}));
   }
  }
  return card;
 }
 function paint(){
  if(!root||!guard()())return;
  if(cache&&cache.until<=now()&&now()-cache.at>150){cache=null;editor=null;del('calLast')}
  const opened=[...root.querySelectorAll('details[open]')].map(d=>d.firstChild.textContent);
  const month=selected.slice(0,7),first=Date.parse(month+'-01T00:00Z')/1000,all=list(),visible=all.filter(e=>!pref.hidden.includes(e.kind)),t=now();
  const next=visible.find(e=>e.start>t&&e.state!=='cancelled'&&e.source!=='Private');
  const nav=el('header'),grid=el('div'),legend=el('div'),agenda=el('div');
  nav.append(btn('‹',()=>monthBy(-1)),el('strong',new Date(first*1000).toLocaleString('en-US',{month:'long',year:'numeric',timeZone:'UTC'})),btn('›',()=>monthBy(1)),btn('Today',()=>move(date(t))));
  nav.firstChild.setAttribute('aria-label','Previous month');nav.children[2].setAttribute('aria-label','Next month');
  grid.className='hc-grid';legend.className='hc-key';
  for(const [k,[name,code,color]] of Object.entries(kinds))if(!pref.hidden.includes(k)){const n=el('span',code+' '+name);n.style.color=color;legend.append(n)}
  const stacks=visible.filter(e=>['war','chain'].includes(e.kind)&&e.state==='confirmed'&&e.hours>0);
  if(stacks.some(e=>date(e.start-e.hours*3600).startsWith(month))){const n=el('span','S Stack');n.style.color='#a4efa2';legend.append(n)}
  for(const x of ['M','T','W','T','F','S','S'])grid.append(el('span',x));
  for(let i=(new Date(first*1000).getUTCDay()+6)%7;i>0;i--)grid.append(el('span'));
  for(let d=first;date(d).slice(0,7)===month;d+=day){
   const key=date(d),starts=stacks.filter(e=>date(e.start-e.hours*3600)===key),items=visible.filter(e=>e.start<d+day&&(e.end||e.start+1)>d);
   const b=btn(String(+key.slice(-2)),()=>{selected=key;paint()});
   b.setAttribute('aria-pressed',String(key===selected));b.setAttribute('aria-label',key+' · '+items.length+' events'+(starts.length?' · Stacking starts':''));
   if(key===date(t))b.className='hc-today';
   const tags=el('span'),codes=[...new Set(items.filter(e=>e.state!=='cancelled').map(e=>e.kind))];
   if(starts.length){const n=el('span','S');n.style.color='#a4efa2';tags.append(n)}
   for(const k of codes.slice(0,starts.length?1:2)){const n=el('span',kinds[k][1]);n.style.color=kinds[k][2];tags.append(n)}
   if(codes.length>(starts.length?1:2))tags.append(el('span','+'));
   b.append(tags);grid.append(b);
   if(key===selected){agenda.append(el('strong',key+' · TCT'));for(const e of starts){const a=el('article');a.style.borderLeft='3px solid #a4efa2';a.append(el('strong','Stacking begins · '+e.title),el('div',stamp(e.start-e.hours*3600)),btn('View event',()=>move(date(e.start))));agenda.append(a)}
    for(const e of items)agenda.append(details(e,visible));if(!items.length&&!starts.length)agenda.append(el('small',fresh()?'No visible events in loaded sources.':'No events loaded for this day.'))}
  }
  const sync=el('small',[(fresh()?'Shared · r'+cache.revision:failed||'Shared data pending')+(cache&&!fresh()?' · cached '+stamp(cache.at):''),!races().fresh?'Race month unverified':'',!official()?'Torn events unavailable for '+month.slice(0,4):now()-official().at>21600?'Torn cached':'',!cache?.poll?'Match sync offline':t>cache.poll.due+120?'Match sync stale':cache.poll.status!=='Verified'?cache.poll.status:''].filter(Boolean).join(' · '));
  const top=el('div');top.className='hc-top';top.append(el('strong','Faction calendar'));
  if(next){const m=Math.ceil((next.start-t)/60);top.append(btn('Next · '+next.title+' · '+Math.floor(m/60)+'h '+m%60+'m · '+status(next,t),()=>move(date(next.start))))}
  const nodes=[top,nav,grid,legend,sync,settings(),agenda];
  const copy=fold('Copy month agenda'),text=el('textarea');
  text.rows=6;text.readOnly=true;text.style.cssText='width:100%;background:#18181d;color:white';
  text.value=visible.filter(e=>date(e.start).startsWith(month)&&e.source!=='Private'&&!e.personal&&!e.baseline&&e.state!=='cancelled').map(e=>stamp(e.start)+' · '+e.title+' · '+status(e,t)).join('\n')||'No shareable events loaded';
  copy.append(el('small','Loaded events only. Private drafts and personal times are excluded.'),text,btn('Select agenda',()=>{text.focus();text.select()}));nodes.push(copy);
  if(notice)nodes.push(el('div',notice));
  if(leader())nodes.push(editor||btn('Add faction event',()=>edit()));
  if(id===HQ_OWNER&&isHQLeader(id)){
   const info=fold('Source checks & preview'),p=cache?.poll;
   const when=field(info,'Simulate TCT','datetime-local',selected+'T12:00'),simulation=el('small');
   const simulate=()=>{const t=Date.parse(when.value+'Z')/1000;
    simulation.textContent=all.filter(x=>x.state==='confirmed'&&x.hours&&x.start>t).map(x=>x.title+' · '+(t>=x.start-x.hours*3600?'Official stacking open':'Credit window closed')+' · '+(!reminderPrefs().stack?'Reminders off':t>=x.start-reminderPrefs().stackHours*3600?'Inside reminder window':'Outside reminder window')).slice(0,3).join('\n')||'No confirmed stacking ahead.'};
   when.onchange=simulate;simulate();info.append(simulation);
   info.append(el('small',['Schedule '+(cache?stamp(cache.at):'unknown'),'Torn '+(official()?stamp(official().at):'unknown'),p?'Match '+stamp(p.checked)+' · '+p.status+' · due '+stamp(p.due):'Match lookup not configured'].join('\n')),btn('Preview stacking reminder',()=>previewStackReminder('ready')));
   nodes.push(info);
  }
  const active=document.activeElement;
  if(editor&&editor.contains(active)&&leader()){root.querySelector('.hc-sync')?.replaceWith(sync);sync.className='hc-sync';return}
  sync.className='hc-sync';root.replaceChildren(...nodes);
  for(const d of root.querySelectorAll('details'))d.open=opened.includes(d.firstChild.textContent);
 }
 function mount(box){
  if(!start())return;
  if(!root){root=el('section');root.className='hc'}
  box.append(root);paint();if(hqTab==='events')sources();
 }
 return {mount,read,sources,reset};
})();

const racing=(()=>{
const URL='https://www.torn.com/page.php?sid=racing&tab=customrace',CREATE_URL=URL+'&section=createCustomRace';
const leads=[30,...Array.from({length:12},(_,i)=>(i+1)*60)];
const identity=()=>racingIdentity();
const prefs=id=>{const p=get('racingPrefs',null);return p?.id===id?{enabled:p.enabled===true,lead:leads.includes(p.lead)?p.lead:30}:{enabled:false,lead:30};};
const save=(id,p)=>{if(identity()===id)set('racingPrefs',{id,enabled:p.enabled===true,lead:leads.includes(p.lead)?p.lead:30});};
const events=id=>{const d=get('racingDraft',null);return d?.id===id&&Array.isArray(d.events)?d.events:[];};
const valid=e=>e&&Number.isSafeInteger(e.start)&&e.start>0&&typeof e.name==='string'&&e.name.trim().length>0&&e.name.length<=80&&typeof e.track==='string'&&e.track.trim().length>0&&e.track.length<=80&&typeof e.car==='string'&&e.car.length<=80&&Number.isInteger(e.laps)&&e.laps>=1&&e.laps<=100&&typeof e.password==='string'&&e.password.length<=80&&(e.prize===undefined||(typeof e.prize==='string'&&e.prize.length<=500&&positiveId(e.hostId)))&&raceCapacity(e)&&raceFee(e);
const upcoming=(id,now)=>scheduledEvents(id).filter(e=>valid(e)&&e.start>now).sort((a,b)=>a.start-b.start)[0]||null;
const due=(e,now,lead)=>Boolean(e&&e.start>now&&e.start-now<=lead*60);
const isRacePage=()=>location.pathname==='/page.php'&&new URLSearchParams(location.search).get('sid')==='racing';
let racingView='home',reviewRaceId=null;
let card=null,cardKey='',highlight=null,highlightStyles=[],tickAt=0,racePanel=null,racePanelId=null,discovery=null,queryBusy=false,queryAt=0,scanContext='',seasonView='',panelStamp='';
function clearHighlight(){clearPasscodeAssist();for(const [node,outline,offset] of highlightStyles){node.style.outline=outline;node.style.outlineOffset=offset;}highlightStyles=[];highlight=null;}
function clearReminder(){card?.remove();card=null;cardKey='';clearHighlight();}
function clear(){historyDraft=null;raceSharedCache.clear();raceSharedAttempt.clear();guestAccess=null;racingView='home';reviewRaceId=null;watchDraft=null;forgetRaceFindIntent();clearReminder();racePanel?.remove();racePanel=null;racePanelId=null;panelStamp='';discovery=null;scanContext='';queryAt=0;seasonView='';}
function mark(e,id){set('racingSeen',{id,start:e.start,name:e.name});}
function seen(e,id){const d=get('racingSeen',null);return d?.id===id&&d.start===e.start&&d.name===e.name;}
function raceCapacity(e){const v=e.maxDrivers??100,m=e.minDrivers??2;return Number.isInteger(v)&&v>=2&&v<=100&&Number.isInteger(m)&&m>=1&&m<=6&&m<=v;}
function raceFee(e){const v=e.fee??0;return Number.isInteger(v)&&v>=0&&v<=100000000;}
function raceTitle(value){
 return typeof value==='string'?value.replace(/[\u200B\uFEFF]/g,'').replace(/\s+/g,' ').trim():'';
}
function raceRecord(x){const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
if(!x||typeof x.title!=='string'||!x.title.trim()||!int(x.id,1,999999999999)||!int(x.track_id,1,999999)||!int(x.creator_id,1,999999999999)||!['open','in_progress','finished'].includes(x.status)||!int(x.laps,1,100)||typeof x.is_official!=='boolean')return null;
const p=x.participants,q=x.schedule,r=x.requirements;
if(!p||!q||!r||!int(p.minimum,1,100)||!int(p.maximum,p.minimum,100)||!int(p.current,0,p.maximum)||!int(q.start,1,9999999999)||!int(q.join_until,1,9999999999)||!(r.car_item_id===null||int(r.car_item_id,1,999999))||typeof r.requires_stock_car!=='boolean'||typeof r.requires_password!=='boolean'||!int(r.join_fee,0,100000000))return null;
return {id:x.id,title:raceTitle(x.title),track:x.track_id,creator:x.creator_id,status:x.status,laps:x.laps,official:x.is_official,min:p.minimum,max:p.maximum,count:p.current,start:q.start,joinUntil:q.join_until,car:r.car_item_id,stock:r.requires_stock_car,password:r.requires_password,fee:r.join_fee,driverClass:r.driver_class??null,carClass:r.car_class??null};
}
function raceCatalog(t,c){const build=(a,id,name)=>{if(!Array.isArray(a))throw Error('Catalog unavailable');const m={};for(const x of a)if(Number.isSafeInteger(x?.[id])&&x[id]>0&&typeof x[name]==='string')m[x[name].trim().toLowerCase()]=x[id];return m;};const tracks=build(t?.tracks,'id','title'),cars=build(c?.cars,'car_item_id','car_item_name');if(!Object.keys(tracks).length||!Object.keys(cars).length)throw Error('Catalog unavailable');return {tracks,cars};}
function raceCompare(e,r,c,trackedStarted=false){const stock=e.car.startsWith('Stock '),carName=e.car.replace(/^Stock /,'').trim().toLowerCase(),track=c?.tracks?.[e.track.trim().toLowerCase()],car=c?.cars?.[carName];const errors=[];
if(!track||!car)return ['track/car catalog unknown'];
if(r.official)errors.push('official race');if(r.track!==track)errors.push('track');if(r.car!==car||r.stock!==stock)errors.push('vehicle/stock');if(r.laps!==e.laps)errors.push('laps');if(r.max!==(e.maxDrivers??100)||r.min!==(e.minDrivers??2))errors.push('driver limits');if(r.fee!==(e.fee??0))errors.push('entry fee');if(r.password!==(e.passwordRequired??Boolean(e.password)))errors.push('password required');if(r.start-e.start< -60||r.start-e.start>(trackedStarted&&['in_progress','finished'].includes(r.status)?300:60))errors.push('start time');return errors;}
function raceDiscovery(e,rows,c,now,partial=false){const candidates=rows.filter(x=>x.title===raceTitle(e.name)&&!x.official);if(candidates.length===0)return {state:'unknown',notFound:!partial,note:partial?'Race not found on checked page; more races may exist.':'No joinable match found; absence is not proof no race exists.'};if(candidates.length!==1)return {state:'ambiguous',note:'Multiple races use this title. Verify manually.'};const r=candidates[0],diff=raceCompare(e,r,c);if(diff.length)return {state:'mismatch',note:'Race settings differ: '+diff.join(', '),race:r};if(r.status!=='open'||r.count>=r.max||now>=r.joinUntil)return {state:'unavailable',note:r.count>=r.max?'Matching race is full.':r.status!=='open'?'Matching race has already started or finished.':'Race joining window has closed.',race:r};if(partial)return {state:'partial',note:'Settings match on checked page; uniqueness not confirmed. Verify manually.',race:r};return {state:'matched',note:'Settings match; verify password and join manually.',race:r};}
function raceResult(x,rules){const r=raceRecord(x);if(!r||r.official||r.status!=='finished'||!validRules(rules)||!Array.isArray(x.results)||x.results.length===0||x.results.length>r.max)return null;
const ids=new Set(),places=new Set(),rows=[];const starters=x.results.length;for(const v of x.results){if(!Number.isSafeInteger(v?.driver_id)||v.driver_id<=0||ids.has(v.driver_id))return null;ids.add(v.driver_id);const place=v.position,finish=Number.isSafeInteger(place)&&place>=1&&place<=starters&&v.has_crashed===false&&Number.isFinite(v.race_time)&&v.race_time>0,crash=v.has_crashed===true;if(!finish&&!crash)return null;if(finish&&places.has(place))return null;if(finish)places.add(place);const pts=scoreRace(rules,finish?'finish':'crash',finish?place:null,starters);if(!Number.isFinite(pts))return null;rows.push({id:v.driver_id,place:finish?place:null,points:pts,crash});}
if(starters!==r.count)return null;return {id:r.id,title:r.title,start:r.start,at:Date.now(),rules:{...rules},rows};}
function raceStandings(records,month){const m=new Map(),seen=new Set();for(const r of records){if(!r||seen.has(r.id)||!Array.isArray(r.rows)||new Date(r.start*1000).toISOString().slice(0,7)!==month)continue;seen.add(r.id);for(const x of r.rows){const a=m.get(x.id)||{id:x.id,points:0,races:0,places:[0,0,0,0,0]};a.points+=x.points;a.races++;if(x.place>=1&&x.place<=5)a.places[x.place-1]++;m.set(x.id,a);}}const cmp=(a,b)=>b.points-a.points||a.places.reduce((d,n,i)=>d||b.places[i]-n,0);const list=[...m.values()].sort((a,b)=>cmp(a,b)||a.id-b.id);let rank=0;return list.map((a,i)=>{if(i===0||cmp(a,list[i-1])!==0)rank=i+1;return {...a,rank};});}
function raceStore(id){const saved=get('racingResults',null);return saved?.id===id&&Array.isArray(saved.records)?saved.records:[];}
// Owner-only local result queue. Dates/settings are revalidated against the saved schedule.
const raceWatchDelay=300000,raceWatchLifetime=7*86400000;
let raceWatchBusy=false,watchDraft=null;
function raceData(id){const v=get('racingResults',null);return v?.id===id?{...v,records:Array.isArray(v.records)?v.records:[],watches:Array.isArray(v.watches)?v.watches:[]}:{id,records:[],watches:[]};}
function raceWatches(id){return raceData(id).watches;}
function leagueEvent(e){return valid(e)&&e.kind!=='oneOff'&&(e.kind==='league'||typeof e.leagueMonth==='string'||/^R3 league \d{2}-\d{2}-\d{2}$/.test(e.name));}
function watchEvent(id,w){const a=scheduledEvents(id).filter(e=>leagueEvent(e)&&e.start===w.start&&e.name===w.name);return a.length===1&&raceFingerprint(a[0])===w.fingerprint?a[0]:null;}
function trackRaceResult(id,e,rid){
 if(id!==HQ_OWNER||identity()!==id||!isHQLeader(id)||(!prefs(id).enabled&&!isRacePage())||!leagueEvent(e)||!positiveId(rid)||rid>999999999999)return 'Not an eligible saved league race.';
 const now=Date.now(),data=raceData(id),w={raceId:rid,start:e.start,name:e.name,fingerprint:raceFingerprint(e),nextAt:Math.max(now,e.start*1000+raceWatchDelay),state:'scheduled'};
 if(e.shared&&e.kind==='league'&&validRules(e.rules)&&e.start*1000>now&&sharedFresh(id,sharedMonthAt(e.start))?.data.scope==='leader')w.autoRules=JSON.stringify(e.rules);
 if(!watchEvent(id,w)||e.start*1000<now-raceWatchLifetime)return 'Saved race missing, changed or too old.';
 if(data.records.some(r=>r.id===rid))return 'Race already imported.';
 if(data.records.some(r=>r.title===e.name&&r.id!==rid))return 'A different result already exists for this title. Review manually.';
 const existing=data.watches.find(x=>x.start===w.start&&x.name===w.name);
 if(existing){
  if(existing.raceId===rid&&existing.fingerprint===w.fingerprint){
   if(w.autoRules&&!existing.autoRules&&existing.state==='scheduled'){
    existing.autoRules=w.autoRules;set('racingResults',data);
   }
   return 'Result already tracked.';
  }
  if(existing.fingerprint===w.fingerprint&&['pending','scheduled'].includes(existing.state)){
   existing.checkHistory=true;set('racingResults',data);
   return 'Multiple lobbies tracked for this event. HQ will check for a finished result.';
  }
  if(existing.state!=='review'){data.watches=data.watches.map(x=>x===existing?{...x,state:'review',note:'Race ID or schedule changed. Review replacement manually.'}:x);set('racingResults',data);}
  return 'Conflicting race ID or schedule. Review manually.';
 }
 if(data.watches.length>=60)return 'Result queue is full. Remove reviewed entries first.';
 data.watches=[...data.watches,w];set('racingResults',data);return 'Result tracked. Checks begin after the scheduled start.';
}
function nextRaceWatch(id,now){
 const data=raceData(id);
 return data.watches.filter(w=>['scheduled','pending'].includes(w.state)&&positiveId(w.raceId)&&Number.isFinite(w.start)&&w.start*1000+raceWatchDelay<=now&&w.start*1000+raceWatchLifetime>=now&&Number.isFinite(w.nextAt)&&w.nextAt<=now&&!data.records.some(r=>r.id===w.raceId)).sort((a,b)=>a.nextAt-b.nextAt)[0]||null;
}
function patchRaceWatch(id,w,patch,record=null){
 const data=raceData(id),current=data.watches.find(x=>x.raceId===w.raceId&&x.fingerprint===w.fingerprint);
 if(!current||current.state==='review')return false;
 if(record){
  if(data.records.some(r=>r.title===record.title&&r.id!==record.id)){patch={state:'review',note:'Different result already imported. Review manually.'};record=null;}
  else if(!data.records.some(r=>r.id===record.id))data.records=[...data.records,record];
 }
 data.watches=record?data.watches.filter(x=>x!==current):data.watches.map(x=>x===current?{...x,...patch}:x);
 set('racingResults',data);return Boolean(record);
}
function evaluateWatchedRace(w,e,response,c,rules){
 const meta=raceRecord(response);
 if(!meta||meta.id!==w.raceId)return {state:'pending',note:'Race details unavailable.'};
 // Torn can report the actual start after a short delay. Only a tracked race ID uses the bounded late-start allowance.
 const differences=raceCompare(e,meta,c,true);if(meta.title!==raceTitle(e.name))differences.unshift('title');
 if(differences.length){const details=differences.map(k=>{
  if(k==='title')return 'title: expected '+e.name+'; returned '+meta.title;
  if(k==='track')return 'track ID: expected '+c?.tracks?.[e.track.trim().toLowerCase()]+'; returned '+meta.track;
  if(k==='vehicle/stock')return 'car ID/stock: expected '+c?.cars?.[e.car.replace(/^Stock /,'').trim().toLowerCase()]+'/'+e.car.startsWith('Stock ')+'; returned '+meta.car+'/'+meta.stock;
  if(k==='laps')return 'laps: expected '+e.laps+'; returned '+meta.laps;
  if(k==='driver limits')return 'driver limits: expected '+(e.minDrivers??2)+'-'+(e.maxDrivers??100)+'; returned '+meta.min+'-'+meta.max;
  if(k==='entry fee')return 'entry fee: expected '+(e.fee??0)+'; returned '+meta.fee;
  if(k==='password required')return 'password required: expected '+(e.passwordRequired??Boolean(e.password))+'; returned '+meta.password;
  if(k==='start time')return 'start time: expected '+new Date(e.start*1000).toISOString()+'; returned '+new Date(meta.start*1000).toISOString();
  return k;
 });return {state:'review',note:'Settings differ: '+details.join(' | ')+'. No result imported.'};}
 if(meta.count<meta.min)return {state:'pending',note:'Too few drivers. Checking for a finished league lobby.'};
 if(meta.status!=='finished')return {state:'pending',note:'Race has not finished.'};
 const record=raceResult(response,rules);
 // Anchor league results to the verified scheduled event for scoring/month matching; preserve actual Torn start separately.
 return record?{record:{...record,title:e.name,actualStart:record.start,start:e.start}}:{state:'pending',note:'Finished race result is not complete yet.'};
}
// Only new watches tied to a published league schedule may write to shared standings.
function autoRaceMatch(snap,w,r){
 const key=w.start+'|'+w.name;
 const hits=snap.results.filter(x=>x.id===r.id||x.title===w.name||x.eventKey===key||x.sourceRaceIds?.includes(r.id));
 if(!hits.length)return 'missing';
 const x=hits[0];
 return hits.length===1&&x.id===r.id&&x.eventKey===key&&x.title===w.name&&x.start===w.start&&JSON.stringify(x.rules)===w.autoRules&&historyRowsMatch(x.rows,r.rows)?'same':'conflict';
}
function writeVerifiedRace(id,month,w,r,revision){
 return sharedWrite(id,month,{action:'publishResult',eventKey:w.start+'|'+w.name,raceId:r.id,
    start:r.start,title:r.title,rows:r.rows.map(({id,place,crash})=>({id,place,crash})),names:knownRaceNames(id,[r])},revision);
}
async function publishWatchedRace(id,w,r,active,token){
 const month=sharedMonthAt(w.start),review=note=>patchRaceWatch(id,w,{state:'review',note});
 const stillQueued=()=>active()&&id===HQ_OWNER&&localRaceIdentity()===id&&token&&get('hqToken','')===token&&
  raceWatches(id).some(x=>x.state==='pending'&&x.raceId===w.raceId&&x.fingerprint===w.fingerprint&&x.autoRules===w.autoRules);
 let stage='Reading shared standings';
 try{
  if(!stillQueued()||document.hidden||(!prefs(id).enabled&&!isRacePage()))return;
  const snap=await sharedRead(id,month,true);
  if(!stillQueued()||document.hidden||(!prefs(id).enabled&&!isRacePage()))return;
  stage='Verifying schedule and points';
  const events=snap.events.filter(e=>e.name===w.name&&e.kind==='league'),e=events[0];
  if(snap.scope!=='leader'||!snap.revision||events.length!==1||raceFingerprint(e)!==w.fingerprint||
     JSON.stringify(e.rules)!==w.autoRules||JSON.stringify(r.rules)!==w.autoRules||
     r.id!==w.raceId||r.title!==w.name||r.start!==w.start||r.rows.length<e.minDrivers||
     r.rows.some(x=>x.points!==scoreRace(e.rules,x.crash?'crash':'finish',x.place,r.rows.length))||
     raceStore(id).some(x=>x.id===r.id||x.title===w.name))
   return review('Schedule, permissions or scoring changed. Check manually.');
  const match=autoRaceMatch(snap,w,r);
  if(match==='conflict')return review('Conflicting shared result. Check standings manually.');
  if(match==='missing'){
   stage='Publishing result';
   const saved=await writeVerifiedRace(id,month,w,r,snap.revision);
   if(!stillQueued())return;
   stage='Verifying published standings';
   if(autoRaceMatch(saved,w,r)!=='same')return review('Could not verify published points. Check standings.');
  }
  patchRaceWatch(id,w,{},r);
 }catch(err){
  if(!stillQueued())return;
  if(/HTTP (400|401|403|409)/.test(err.message||''))return review(raceStepFailure(stage,err)+' Review the shared standings.');
  patchRaceWatch(id,w,{state:'pending',note:raceStepFailure(stage,err)+' HQ will recheck standings before retrying.'});
 }
}
// A shared schedule retains the scoring revision assigned before the start.
// Look up one missing slot at a time, then verify the ID via the normal watcher.
let recoveryAt=0;
// Recheck a saved single race against Torn before sharing it. Never replace local history.
function localRaceCandidate(data,e,snap){
 const matches=data.records.filter(r=>r.title===e.name||r.start===e.start);
 if(!matches.length)return {};
 const r=matches[0];
 if(matches.length!==1||r.title!==e.name||!Number.isSafeInteger(r.id)||r.id<=0||r.id>999999999999||
    !Number.isSafeInteger(r.start)||r.start<e.start-60||r.start>e.start+300||r.historicalBackfill||r.sourceRaceIds||
    data.records.some(x=>x!==r&&x.id===r.id)||data.watches.some(x=>x.raceId===r.id)||
    snap.results.some(x=>x.id===r.id||x.sourceRaceIds?.includes(r.id)))
  return {error:'Local race identity conflict. Check by ID.'};
 if(!validRules(r.rules)||!Object.keys(defaultRules()).every(k=>e.rules?.[k]===r.rules[k])||
    !Array.isArray(r.rows)||r.rows.length<e.minDrivers||r.rows.length>e.maxDrivers)
  return {error:'Check local scoring rules and driver count.'};
 return {local:r};
}
async function publishLocalRace(id,gap,c,key,active,defer){
 const {e,local:r,snap}=gap,stamp=JSON.stringify(r);
 const w={raceId:r.id,start:e.start,name:e.name,fingerprint:raceFingerprint(e),autoRules:JSON.stringify(e.rules)};
 const unchanged=()=>active()&&JSON.stringify(raceGaps(id,snap.month).find(x=>x.e.start===e.start&&x.canCheck)?.local)===stamp;
 const detail=await api('/v2/racing/'+r.id+'/race',key);
 if(!unchanged())return;
 const verified=evaluateWatchedRace(w,e,detail.race,c,e.rules);
 if(!verified.record)return defer(verified.note,verified.state==='pending'?raceWatchDelay:1800000);
 const result=verified.record;
 if(!historyRowsMatch(result.rows,r.rows)||(r.start!==e.start&&r.start!==result.actualStart)||
    (r.actualStart!=null&&r.actualStart!==result.actualStart))
  return defer('Local results differ from Torn. Check the race by ID.');
 const fresh=await sharedRead(id,snap.month,true);
 if(!unchanged()||!fresh||fresh.scope!=='leader'||!fresh.revision)return;
 const matched=watchEvent(id,w);
 if(!matched?.shared||matched.rulesRevision!==e.rulesRevision||JSON.stringify(matched.rules)!==w.autoRules||
    fresh.events.filter(x=>x.name===e.name).length!==1||autoRaceMatch(fresh,w,result)!=='missing')
  return defer('Schedule or scoring changed. Check manually.');
 // Reserve the retry before the write. A lost response must trigger another shared read first.
 defer('Sharing unconfirmed. Will recheck standings.',raceWatchDelay);
 const saved=await writeVerifiedRace(id,snap.month,w,result,fresh.revision);
 if(!active())return;
 const data=raceData(id),attempt=data.recovery?.[e.start];
 if(!attempt||attempt.paused)return;
 if(autoRaceMatch(saved,w,result)==='same')delete data.recovery[e.start];
 else data.recovery[e.start]={...attempt,note:'Shared points unconfirmed. Check standings.'};
 set('racingResults',data);
}
function raceGaps(id,month){
 if(id!==HQ_OWNER||!isHQLeader(id))return [];
 const now=Date.now(),data=raceData(id),out=[];
 for(const e of scheduledEvents(id)){
  const m=sharedMonthAt(e.start),snap=sharedFresh(id,m)?.data;
  if(!e.shared||e.kind!=='league'||(month&&m!==month)||snap?.scope!=='leader'||!snap.revision||
     e.start*1000+raceWatchDelay>now||now-e.start*1000>raceWatchLifetime||
     snap.results.some(r=>r.title===e.name||r.start===e.start||r.eventKey===e.start+'|'+e.name))continue;
  const w=data.watches.find(x=>x.name===e.name||x.start===e.start),prior=data.recovery?.[e.start];
  const {local,error}=localRaceCandidate(data,e,snap);
  const blocked=w?raceWatchNote(w,now):error?error:
    prior?.paused?'Tracking removed. Check by ID.':!positiveId(e.rulesRevision)||e.rulesRevision>snap.revision||!validRules(e.rules)?'Scoring revision unavailable. Check by ID.':'';
  out.push({e,snap,local,canCheck:!blocked&&!(prior?.nextAt>now),note:blocked||prior?.note||(local?'Local result awaiting automatic verification.':'Waiting for history check.')});
 }
 return out.sort((a,b)=>a.e.start-b.e.start);
}
function showRaceGaps(body,id,month){
 const cache=sharedFresh(id,month||sharedMonthAt(Math.floor(Date.now()/1000)));
 if(!cache||cache.data.scope!=='leader')body.append(el('small','Waiting for verified shared schedule.'));
 else if(!cache.data.events.some(e=>e.kind==='league'))body.append(el('small','No shared league schedule for this month. Check results by ID.'));
 const gaps=raceGaps(id,month);if(!gaps.length)return;
 const box=el('details');box.append(el('summary',gaps.length+' recent scheduled race'+(gaps.length===1?'':'s')+' without shared results'));
 for(const {e,note} of gaps)box.append(el('p',e.name+' · '+e.track+' · '+note));
 body.append(box);
}
// Confirmed from the two Torn race logs. Only the 15-driver lobby completed.
function uptownResult(e){
 return e.name==='R3 league 26-12-25'&&e.track==='Uptown'&&e.start===Date.UTC(2026,11,25,1)/1000?22128739:null;
}
async function finishedHistoryId(e,c,key){
 const from=Math.floor(e.start/86400)*86400-1;
 const res=await api('/v2/user/races?limit=100&from='+from+'&to='+(from+86400),key);
 if(!Array.isArray(res.races)||res.races.length>=100||res._metadata?.links?.next||res._metadata?.links?.prev)
  return {note:'Incomplete race history. Will recheck.'};
 const ids=new Set();
 for(const row of res.races){
  if(raceTitle(row?.title)!==raceTitle(e.name))continue;
  const meta=raceRecord(row);
  if(!meta)return {note:'Incomplete details for a matching lobby. Will recheck.'};
  if(meta.status==='finished'&&meta.count>=meta.min&&!raceCompare(e,meta,c,true).length)ids.add(meta.id);
 }
 if(ids.size===1)return {id:[...ids][0]};
 return {note:ids.size?'Multiple eligible finishes. Review the heats before scoring.':'No eligible finish in race history yet.',ambiguous:ids.size>1};
}
async function recoverRace(id){
 const now=Date.now(),token=get('hqToken',''),epoch=generation,key=get('key','');
 const active=()=>id===HQ_OWNER&&identity()===id&&localRaceIdentity()===id&&isHQLeader(id)&&!document.hidden&&(prefs(id).enabled||isRacePage())&&
  epoch===generation&&token&&get('hqToken','')===token&&key&&key===get('key','');
 if(!active()||raceWatchBusy||queryBusy||now<recoveryAt)return;
 const gap=raceGaps(id).find(x=>x.canCheck);if(!gap)return;
 const {e,snap}=gap;
 const current=()=>active()&&(gap.local||sharedFresh(id,snap.month)?.data===snap)&&raceGaps(id).some(x=>x.e.start===e.start&&x.canCheck&&JSON.stringify(x.local)===JSON.stringify(gap.local));
 function defer(note,delay=1800000){
  if(!current())return;
  const data=raceData(id);
  data.recovery=Object.fromEntries(Object.entries(data.recovery||{}).filter(([t])=>Number(t)*1000>=now-raceWatchLifetime));
  data.recovery[e.start]={note,nextAt:now+delay};set('racingResults',data);
 }
 raceWatchBusy=true;recoveryAt=now+15000;
 try{
  let c=get('racingCatalog',null);
  if(c?.id!==id||!c.tracks||!c.cars||!(now-c.at<7*DAY)){
   const tracks=await api('/v2/racing/tracks',key);if(!current())return;
   const cars=await api('/v2/racing/cars',key);if(!current())return;
   c={id,at:now,...raceCatalog(tracks,cars)};set('racingCatalog',c);
  }
  if(gap.local)return await publishLocalRace(id,gap,c,key,active,defer);
  const candidate=uptownResult(e)?{id:uptownResult(e)}:await finishedHistoryId(e,c,key);
  if(!current())return;
  if(!candidate.id)return defer(candidate.note);
  const rid=candidate.id,data=raceData(id);
  if(!Number.isSafeInteger(rid)||rid<=0||rid>999999999999||data.watches.some(w=>w.raceId===rid)||data.records.some(r=>r.id===rid)||snap.results.some(r=>r.id===rid||r.sourceRaceIds?.includes(rid)))
   return defer('Race ID unavailable or already used. Check manually.');
  const resDetail=await api('/v2/racing/'+rid+'/race',key);if(!current())return;
  const w={raceId:rid,start:e.start,name:e.name,fingerprint:raceFingerprint(e),autoRules:JSON.stringify(e.rules),state:'pending',nextAt:now+1800000};
  const outcome=evaluateWatchedRace(w,e,resDetail.race,c,e.rules);
  if(!outcome.record)return defer(outcome.note,outcome.state==='pending'?raceWatchDelay:1800000);
  if(!outcome.record.rows.some(x=>x.id===id)||!watchEvent(id,w))return defer('Owner participation or schedule unverified. Check by ID.');
  const latest=raceData(id);
  if(latest.watches.length>=60||latest.watches.some(x=>x.raceId===rid)||latest.records.some(x=>x.id===rid))return defer('Check queue and local results.');
  latest.watches.push(w);set('racingResults',latest);
  await publishWatchedRace(id,w,outcome.record,active,token);
 }catch{defer('History check unavailable. Will retry.',raceWatchDelay);}
 finally{raceWatchBusy=false;panelStamp='';if(active()&&isRacePage())renderRacePage(id,upcoming(id,Math.floor(Date.now()/1000)));}
}
function raceStepFailure(stage,error){
 const reason=String(error?.message||'');
 const safe=reason.match(/^(?:HTTP \d{3}|Torn API error \d+|Connection timed out|Network error|API unavailable)$/i);
 return stage+' failed'+(safe?' ('+safe[0]+')':'')+'.';
}
async function pollRaceWatch(id,retryId=null){
 if(raceWatchBusy||queryBusy||id!==HQ_OWNER||identity()!==id||!isHQLeader(id)||(!prefs(id).enabled&&!isRacePage())||document.hidden)return;
 // Wake the previously queued empty Uptown lobby once on upgrade, including old review states.
 const saved=raceData(id);
 const stale=saved.watches.find(x=>x.raceId===22140767&&x.name==='R3 league 26-12-25'&&
  x.start===Date.UTC(2026,11,25,1)/1000&&x.uptownRepair!==158);
 if(stale){
  Object.assign(stale,{uptownRepair:158,state:'pending',nextAt:0});
  set('racingResults',saved);
 }
 const now=Date.now(),w=retryId===null?nextRaceWatch(id,now):raceWatches(id).find(x=>x.raceId===retryId);
 if(!w)return retryId===null?recoverRace(id):undefined;
 if(!['scheduled','pending'].includes(w.state)||now<w.start*1000+raceWatchDelay||now>w.start*1000+raceWatchLifetime)return;
 const key=get('key',''),epoch=generation,token=get('hqToken','');
 const active=()=>identity()===id&&get('key','')===key&&generation===epoch&&isHQLeader(id)&&(prefs(id).enabled||isRacePage());
 let stage='Reading shared schedule';
 raceWatchBusy=true;
 try{
  patchRaceWatch(id,w,{state:'pending',nextAt:now+(now-w.start*1000>7200000?1800000:raceWatchDelay),note:'Checking race #'+w.raceId+'.'});
  const month=sharedMonthAt(w.start);
  if((w.autoRules||w.uptownRepair)&&!sharedFresh(id,month)){
   if(!sharedRaceAccess(id)||!await sharedRead(id,month)||!sharedFresh(id,month))throw Error();
   if(!active())return;
  }
  const event=watchEvent(id,w),rules=event?.rules||league(id).rules;
  if(!event||w.autoRules&&(!event.shared||JSON.stringify(rules)!==w.autoRules))
   return patchRaceWatch(id,w,{state:'review',note:'Schedule verification failed. Check the shared event and its scoring rules.'});
  const catalog=get('racingCatalog',null);
  if(!validRules(rules)||catalog?.id!==id||!catalog.tracks||!catalog.cars)
   return patchRaceWatch(id,w,{state:'pending',note:'Comparison setup incomplete. Check saved rules and load the race catalog.'});
  const confirmed=uptownResult(event);
  let rid=confirmed||w.raceId;
  if(!confirmed&&w.checkHistory){
   stage='Checking finished race history';
   const candidate=await finishedHistoryId(event,catalog,key);
   if(!active())return;
   if(candidate.ambiguous)return patchRaceWatch(id,w,{state:'review',note:candidate.note});
   rid=candidate.id||w.raceId;
  }
  stage='Fetching Torn race #'+rid;
  const res=await api('/v2/racing/'+rid+'/race',key);
  if(!active())return;
  stage='Checking race details and scoring';
  const current=watchEvent(id,w);
  if(!current||JSON.stringify(current.rules||league(id).rules)!==JSON.stringify(rules))
   return patchRaceWatch(id,w,{state:'review',note:'Schedule or scoring changed during the check. Review the event.'});
  const checked={...w,raceId:rid};
  const outcome=evaluateWatchedRace(checked,current,res.race,catalog,rules);
  if(outcome.record&&rid!==w.raceId){
   const data=raceData(id),index=data.watches.findIndex(x=>x.raceId===w.raceId&&x.fingerprint===w.fingerprint&&x.state==='pending');
   if(index<0)return;
   if(data.watches.some(x=>x.raceId===rid)||data.records.some(x=>x.title===w.name||x.id===rid))
    return patchRaceWatch(id,w,{state:'review',note:'Finished result already tracked or imported. Check standings.'});
   if(confirmed&&current.shared&&validRules(current.rules))checked.autoRules=JSON.stringify(current.rules);
   checked.state='pending';checked.nextAt=data.watches[index].nextAt;checked.checkHistory=false;
   data.watches[index]=checked;set('racingResults',data);
   if(checked.autoRules)return await publishWatchedRace(id,checked,outcome.record,active,token);
   return patchRaceWatch(id,checked,{state:'ready',record:outcome.record,note:'Finished replacement verified. Review points before importing.'});
  }
  if(outcome.state==='pending')outcome.checkHistory=true;
  if(outcome.record&&w.autoRules){
   await publishWatchedRace(id,w,outcome.record,active,token);return;
  }
  patchRaceWatch(id,w,outcome.record?{state:'ready',note:'Complete result collected. Review eligibility and points before importing.',record:outcome.record}:outcome);
 }catch(error){if(active())patchRaceWatch(id,w,{state:'pending',checkHistory:w.checkHistory||error?.message==='Torn API error 20',note:raceStepFailure(stage,error)+' Will retry.'});}
 finally{raceWatchBusy=false;if(active()&&isRacePage()&&!document.hidden){panelStamp='';renderRacePage(id,upcoming(id,Math.floor(Date.now()/1000)));}}
}
function retryRaceWatch(id,raceId){
 if(raceWatchBusy||queryBusy||id!==HQ_OWNER||identity()!==id||!isHQLeader(id)||document.hidden||!isRacePage())return false;
 const data=raceData(id),w=data.watches.find(x=>x.raceId===raceId),now=Date.now();
 if(!w||!['pending','scheduled','review'].includes(w.state)||!positiveId(raceId)||w.start*1000+raceWatchDelay>now||w.start*1000+raceWatchLifetime<now||data.records.some(r=>r.id===raceId))return false;
 if(w.state==='review'){
  data.watches=data.watches.map(x=>x===w?{...x,state:'scheduled',nextAt:now}:x);
  set('racingResults',data);
 }
 void pollRaceWatch(id,raceId);return true;
}
function knownRaceNames(id,records){const known=raceNames(id);return Object.fromEntries([...new Set(records.flatMap(r=>r.rows.map(x=>x.id)))].filter(x=>known.has(x)).map(x=>[x,known.get(x)]));}
let nameBusy=false,nameNext=0;
const nameRetry=new Map();
function savedDriverNames(id){const c=get('raceDriverNames',null);return c?.id===id&&c.entries&&typeof c.entries==='object'?c.entries:{};}
async function resolveDriverName(id,rows,names){
 const key=get('key',''),epoch=generation,t=Date.now();
 if(nameBusy||!key||t<nameNext||document.hidden||!racePanel?.open||racingView!=='standings'||!isRacePage()||identity()!==id)return;
 const driver=rows.find(r=>positiveId(r.id)&&!names.has(r.id)&&(nameRetry.get(id+':'+r.id)||0)<=t)?.id;
 if(!driver)return;
 nameBusy=true;nameNext=t+5000;
 try{
  const p=await api('/user/'+driver+'?selections=basic',key);
  if(epoch!==generation||identity()!==id||get('key','')!==key)return;
  const name=typeof p.name==='string'?p.name.trim():'';
  if(Number(p.player_id)!==driver||!name||name.length>40)throw Error('Name not verified');
  set('raceDriverNames',{id,entries:{...savedDriverNames(id),[driver]:{name,at:t}}});
  nameRetry.delete(id+':'+driver);
  if(!document.hidden&&racingView==='standings'&&isRacePage()){panelStamp='';renderRacePage(id,upcoming(id,Math.floor(Date.now()/1000)));}
 }catch{ nameRetry.set(id+':'+driver,t+15*60000);nameNext=Date.now()+60000; }finally{nameBusy=false;}
}
function raceNames(id){const s=get('sharedHQ',null),m=new Map();
for(const [driver,v] of Object.entries(savedDriverNames(id)))if(v&&typeof v.name==='string'&&v.name&&Date.now()-v.at<30*86400000)m.set(Number(driver),v.name);for(const c of raceSharedCache.values())if(c.data.actorId===id&&c.token===get('hqToken','')&&c.epoch===generation)for(const r of c.data.results)for(const x of r.rows){const name=r.names?.[x.id];if(typeof name==='string'&&name.length<=40&&name.trim())m.set(x.id,name);} if(s?.owner===id&&Array.isArray(s.roster))for(const v of s.roster)if(Number.isSafeInteger(v.id)&&typeof v.name==='string')m.set(v.id,v.name);if(report?.id===id)m.set(id,report.name);return m;}
async function scanRace(id,e,manual=false){const key=get('key',''),epoch=generation,k=id+':'+e.start+':'+e.name,active=()=>identity()===id&&get('key','')===key&&epoch===generation&&(prefs(id).enabled||isRacePage());if(!active()||queryBusy||(!manual&&scanContext===k&&Date.now()-queryAt<300000))return;
clearHighlight();queryBusy=true;scanContext=k;queryAt=Date.now();try{let c=get('racingCatalog',null);if(c?.id!==id||Date.now()-c.at>7*DAY||!c.tracks||!c.cars){const t=await api('/v2/racing/tracks',key);if(!active())return;const a=await api('/v2/racing/cars',key);if(!active())return;c={id,at:Date.now(),...raceCatalog(t,a)};set('racingCatalog',c);}
const v=await api('/v2/racing/races?cat=available&limit=100',key);if(!active())return;if(!Array.isArray(v.races)||v.races.length>100)throw Error('Unexpected race list');const parsed=v.races.map(raceRecord);const hit=raceDiscovery(e,parsed.filter(Boolean),c,Math.floor(Date.now()/1000),v.races.length===100||parsed.some(x=>!x)||Boolean(v._metadata?.links?.next));discovery={key:k,fingerprint:raceFingerprint(e),at:Date.now(),...hit};if(hit.state==='matched'){try{trackRaceResult(id,e,hit.race.id);}catch{}}}
catch{if(active())discovery={key:k,at:Date.now(),state:'unknown',note:'Race discovery unavailable; check the native list.'};}finally{queryBusy=false;if(active()){panelStamp='';if(isRacePage())renderRacePage(id,e);else {clearReminder();tick(true);}}}}
function canPrepareRace(id,e,result,now){return Boolean(e&&valid(e)&&e.start>Math.floor(now/1000)&&result&&result.key===id+':'+e.start+':'+e.name&&result.fingerprint===raceFingerprint(e)&&result.state==='unknown'&&result.notFound===true&&Number.isFinite(result.at)&&result.at<=now&&now-result.at<300000);}

function raceFingerprint(e){return JSON.stringify([e.start,e.name,e.track,e.car,e.laps,e.minDrivers??2,e.maxDrivers??100,e.fee??0,e.passwordRequired??Boolean(e.password)]);}
function canLocateRace(id,e,result,now){return Boolean(e&&valid(e)&&e.start>Math.floor(now/1000)&&result&&result.key===id+':'+e.start+':'+e.name&&result.fingerprint===raceFingerprint(e)&&result.state==='matched'&&positiveId(result.race?.id)&&result.race.status==='open'&&result.race.count<result.race.max&&Math.floor(now/1000)<result.race.joinUntil&&Number.isFinite(result.at)&&result.at<=now&&now-result.at<300000);}
function nativeRaceRows(root){
 if(!root)return [];
 return [...new Set([...root.querySelectorAll('ul.events-list > li'),...root.querySelectorAll('.events-list > li')])].filter(x=>x.isConnected&&x.getClientRects().length);
}
function locateNativeRace(root,e,r){
 if(!root||!positiveId(r?.id)||!e)return {note:'Open the Torn Custom Events list first.',needsList:true};
 const rows=nativeRaceRows(root);
 if(!rows.length)return {note:'Custom Events list is not loaded.',needsList:true};
 const clean=v=>String(v||'').replace(/\s+/g,' ').trim(),field=(row,selector,alternate)=>row.querySelector(selector)||row.querySelector(alternate),names=row=>[...new Set([...row.querySelectorAll('ul.event-info > li.name'),...row.querySelectorAll('.event-info > .name')])],ids=row=>Array.from(row.querySelectorAll('form.join-password-form[id]')).map(f=>f.id).filter(v=>/^joinPasswordForm\d+$/.test(v));
 const matching=rows.filter(row=>names(row).some(x=>clean(x.textContent)===clean(e.name))),byId=rows.filter(row=>ids(row).includes('joinPasswordForm'+r.id));
 if(matching.length!==1||byId.length>1||(byId.length===1&&!matching.includes(byId[0])))return {note:matching.length>1?'Multiple native rows share this title. Verify manually.':'Race not found in this native list. Refresh the list and check again. (Rows: '+rows.length+', title matches: '+matching.length+', ID matches: '+byId.length+')'};
 const row=matching[0],rowIds=ids(row),idVerified=byId.length===1&&rowIds.length===1;
 if(rowIds.length&&!idVerified)return {note:'Native race ID differs or is ambiguous. Verify manually.'};
 const drivers=field(row,'ul.event-info > li.drivers','.event-info > .drivers'),count=drivers?.textContent.match(/(\d+)\s*\/\s*(\d+)/),track=field(row,'li.track','.track'),car=field(row,'li.car','.car'),join=field(row,'ul.event-info > li.join a','.event-info > .join a');
 if(!count||Number(count[2])!==r.max||Number(count[1])>=Number(count[2]))return {note:'Native race capacity changed or race is full. Check again.'};
 if(!track||clean(track.textContent)!==e.track+' ('+e.laps+' '+(e.laps===1?'lap':'laps')+')'||!car||!(Boolean(e.car)&&(clean(car.textContent)===e.car||clean(car.textContent).startsWith(e.car+' ')))||!join||join.getAttribute('aria-disabled')==='true')return {note:'Native race settings or join control could not be verified. Check manually.'};
 if(!idVerified){
  const fee=field(row,'ul.event-info > li.fee','.event-info > .fee'),fm=clean(fee?.textContent).match(/\$\s*([\d,.]+)\s*([kmb])?$/i),value=fm?Number(fm[1].replace(/,/g,''))*({k:1000,m:1000000,b:1000000000}[String(fm[2]||'').toLowerCase()]||1):NaN;
  const protectedRow=Boolean(row.classList?.contains('protected')||row.querySelector('.password.protected'));
  if(value!==(e.fee??0)||protectedRow!==Boolean(e.password))return {note:'Native race ID was not exposed and fee/password protection could not be verified. Check manually.'};
 }
 return {row,track,car,join,note:idVerified?'Exact race highlighted. Use the native Torn Join control and verify the password.':'Matching race highlighted by unique title and settings. Native ID not exposed; verify the password before joining.',idVerified};
}
// Only assist after the player opens the verified native race passcode prompt.
let passcodeAssist=null,passcodeTimer=null;
function clearPasscodeAssist(){
 if(passcodeTimer!==null){clearTimeout(passcodeTimer);passcodeTimer=null;}
 if(passcodeAssist){document.removeEventListener('click',passcodeAssist.handler,true);passcodeAssist=null;}
}
function fillNativeJoinPasscode(root,row,raceId,name,passcode){
 if(!root||!row?.isConnected||!positiveId(raceId)||typeof passcode!=='string'||!passcode.length||passcode.length>80)return 'stop';
 const visible=x=>Boolean(x?.isConnected&&x.getClientRects().length&&getComputedStyle(x).visibility!=='hidden');
 const forms=Array.from(root.querySelectorAll('form[id="joinPasswordForm'+raceId+'"]'));
 if(forms.length>1)return 'stop';
 let form=forms[0];
 if(!form){
  // A mobile form without an exposed ID is accepted only inside a single-title verified row.
  const names=[...new Set([...row.querySelectorAll('ul.event-info > li.name'),...row.querySelectorAll('.event-info > .name')])];
  const local=Array.from(row.querySelectorAll('form.join-password-form'));
  if(names.length!==1||String(names[0].textContent).replace(/\s+/g,' ').trim()!==name||local.length>1)return 'stop';
  if(!local.length)return 'wait';
  if(local[0].id)return 'stop';
  form=local[0];
 }
 if(!visible(form))return 'wait';
 const fields=Array.from(form.querySelectorAll('input[type="password"],input[type="text"],input:not([type])')).filter(visible);
 if(!fields.length)return 'wait';
 if(fields.length!==1)return 'stop';
 const input=fields[0];
 if(!form.contains(input)||input.disabled||input.readOnly||input.value!==''||(input.maxLength>=0&&passcode.length>input.maxLength))return 'stop';
 input.value=passcode;
 input.dispatchEvent(new Event('input',{bubbles:true}));
 // Do not click, submit or invoke a native join handler.
 return input.value===passcode?'filled':'stop';
}
function armPasscodeAssist(id,e,s,result){
 clearPasscodeAssist();
 if(!e?.password||s.race?.password!==true||!result.join||!document.addEventListener)return;
 const active=()=>{const current=upcoming(id,Math.floor(Date.now()/1000));return identity()===id&&(prefs(id).enabled||isRacePage())&&!document.hidden&&isRacePage()&&!queryBusy&&discovery===s&&canLocateRace(id,current,s,Date.now())?current:null;};
 const handler=ev=>{
  if(ev.isTrusted!==true)return;
  const tapped=ev.target?.closest?.('a');
  if(!tapped||!/join this race/i.test(tapped.textContent||''))return;
  try{
   const current=active();if(!current)return;
   const fresh=nativeRaceResult(current,s);
   if(fresh.join!==tapped||!fresh.row)return;
   document.removeEventListener('click',handler,true);
   const ends=Date.now()+2500;
   let tries=25;
   const attempt=()=>{passcodeTimer=null;try{const live=active();if(!live||passcodeAssist?.handler!==handler||!fresh.row.isConnected||Date.now()>ends){clearPasscodeAssist();return;}
    const root=document.getElementById('racingMainContainer')||document.getElementById('racingAdditionalContainer');
    const state=fillNativeJoinPasscode(root,fresh.row,s.race.id,live.name,live.password);
    if(state==='wait'&&--tries>0){passcodeTimer=setTimeout(attempt,100);return;}
    clearPasscodeAssist();
   }catch{clearPasscodeAssist();}};
   passcodeTimer=setTimeout(attempt,0);
  }catch{clearPasscodeAssist();}
 };
 passcodeAssist={handler};document.addEventListener('click',handler,true);
}
// The mobile outer list row can span many races. Target the verified track/car cells instead.
function focusNativeRace(result){
 const visibleCell=node=>{if(!node?.isConnected||!node.getClientRects().length)return false;const rect=node.getBoundingClientRect();return rect.height>0&&rect.height<=160&&rect.width>0;};
 if(!visibleCell(result.track)||!visibleCell(result.car))return false;
 clearHighlight();
 highlight=result.track;
 const cells=[...new Set([result.track,result.car])];
 for(const node of cells){highlightStyles.push([node,node.style.outline,node.style.outlineOffset]);node.style.outline='3px solid #ff4a62';node.style.outlineOffset='-3px';}
 result.track.scrollIntoView({block:'center',inline:'nearest',behavior:'auto'});
 return true;
}
const RACE_FIND_INTENT='rrr.raceFindIntent';
let raceFindRetry=null;
function retryRaceFind(p){if(raceFindRetry!==null||Date.now()>p.until-75000)return;raceFindRetry=setTimeout(()=>{raceFindRetry=null;try{if(!document.hidden&&readRaceFindIntent())tick(true);}catch{}},500);}
function readRaceFindIntent(){try{return JSON.parse(sessionStorage.getItem(RACE_FIND_INTENT)||'null');}catch{return null;}}
function forgetRaceFindIntent(){if(raceFindRetry!==null){clearTimeout(raceFindRetry);raceFindRetry=null;}try{sessionStorage.removeItem(RACE_FIND_INTENT);}catch{}}
function saveRaceFindIntent(id,s){try{sessionStorage.setItem(RACE_FIND_INTENT,JSON.stringify({id,until:Date.now()+90000,result:s}));return true;}catch{return false;}}
function nativeRaceResult(e,s){const inner=document.getElementById('racingAdditionalContainer'),outer=document.getElementById('racingMainContainer');return locateNativeRace(nativeRaceRows(inner).length?inner:outer,e,s.race);}
function resumeRaceFind(id,e){
 const p=readRaceFindIntent();
 if(!p)return false;
 const now=Date.now();
 if(p.id===id&&Number.isFinite(p.until)&&p.until>=now&&p.until<=now+90000&&!e&&sharedRaceAccess(id)&&!sharedFresh(id,sharedMonthAt(now/1000)))return true;
 if(p.id!==id||!Number.isFinite(p.until)||p.until<now||p.until>now+90000||!canLocateRace(id,e,p.result,now)){forgetRaceFindIntent();return false;}
 if(new URLSearchParams(location.search).get('tab')!=='customrace'){forgetRaceFindIntent();return false;}
 if(queryBusy)return true;
 if(discovery&&discovery.at>=p.result.at&&(!canLocateRace(id,e,discovery,now)||discovery.race.id!==p.result.race.id)){forgetRaceFindIntent();return false;}
 const s=discovery&&discovery.at>=p.result.at?discovery:p.result,result=nativeRaceResult(e,s);
 if(result.needsList){retryRaceFind(p);return true;}
 forgetRaceFindIntent();
 if(!result.row||!focusNativeRace(result))return false;
 discovery=s;queryAt=s.at;scanContext=s.key;
 armPasscodeAssist(id,e,s,result);
 return true;
}
// Torn can retain tab=customrace in its URL while another native racing tab is active.
function openNativeRaceList(id,s){
 const saved=saveRaceFindIntent(id,s);
 if(location.href===URL)location.reload();else location.assign(URL);
 return saved;
}
function findRaceButton(id,e,s){const b=el('button','Find exact race'),status=el('small','');b.type='button';b.className='rrr-race-primary';b.onclick=()=>{try{clearHighlight();forgetRaceFindIntent();const current=upcoming(id,Math.floor(Date.now()/1000));if(identity()!==id||(!prefs(id).enabled&&!isRacePage())||document.hidden||!isRacePage()||queryBusy||discovery!==s||!canLocateRace(id,current,s,Date.now())){status.textContent='Race check expired or changed. Check race again.';return;}const result=nativeRaceResult(current,s);status.textContent=result.note;if(result.needsList||(!result.row&&new URLSearchParams(location.search).get('tab')!=='customrace')){status.textContent='Opening Custom Races and locating the scheduled race...';openNativeRaceList(id,s);return;}if(result.row){if(focusNativeRace(result)){armPasscodeAssist(id,current,s,result);status.textContent='Race cells highlighted in pink. Expand the race and tap Join this Race. Review the passcode and confirm manually.';}else status.textContent='Matched race but could not safely focus its visible cells. Verify manually.';}}catch{clearHighlight();status.textContent='Could not locate the native row. Verify manually.';}};return [b,status];}
const FILL_INTENT='rrr.leagueFill.v1';let fillFloat=null,fillTimer=null;
function endFloat(){fillFloat?.remove();fillFloat=null;clearTimeout(fillTimer);fillTimer=null;try{sessionStorage.removeItem(FILL_INTENT);}catch{}}
function armFloat(id,e,s){if(!leagueEvent(e))return;endFloat();try{sessionStorage.setItem(FILL_INTENT,JSON.stringify({id,key:s.key,fingerprint:s.fingerprint,at:s.at,state:'unknown',notFound:true}));}catch{}}
function checkFloat(){
 let p;try{p=JSON.parse(sessionStorage.getItem(FILL_INTENT)||'null');}catch{return;}
 if(!p){fillFloat?.remove();fillFloat=null;return;}
 const id=identity(),e=id&&upcoming(id,Math.floor(Date.now()/1000)),form=nativeRaceForm();
 if(Date.now()-p.at>=300000||!isRacePage()||(id&&id!==p.id)){endFloat();return;}
 if(document.hidden||!id||!e||!form){fillFloat?.remove();fillFloat=null;return;}
 if(!leagueEvent(e)||!canPrepareRace(id,e,p,Date.now())||(discovery?.key===p.key&&discovery.at>=p.at&&!canPrepareRace(id,e,discovery,Date.now()))){endFloat();return;}
 if(fillFloat?.isConnected)return;
 const box=el('aside'),fill=el('button','Fill race details'),close=el('button','Dismiss'),note=el('small',e.name);
 box.style.cssText='position:fixed;z-index:9999;top:50%;left:50%;transform:translate(-50%,-50%);display:grid;gap:8px;max-width:86vw;background:#211d20;color:white;border:2px solid #ec405b;border-radius:12px;padding:14px;text-align:center';
 fill.type=close.type='button';fill.style.cssText='min-height:44px;background:#9b223a;color:white;font-weight:bold';close.onclick=endFloat;
 fill.onclick=()=>{const current=identity()===id&&upcoming(id,Math.floor(Date.now()/1000));
 if(document.hidden||!isRacePage()||queryBusy||nativeRaceForm()!==form||!canPrepareRace(id,current,p,Date.now())||(discovery?.key===p.key&&discovery.at>=p.at&&!canPrepareRace(id,current,discovery,Date.now()))){note.textContent='Race or form changed. Recheck the race.';return;}
 try{const basic=fillRaceBasics(form,current),result=basic.startsWith('Basic details filled.')?fillRaceExtras(form,current):basic;
 if(result.startsWith('All race settings filled.'))endFloat();else note.textContent=result;}catch{note.textContent='Review the native fields before retrying.';}};
 box.append(note,fill,close);fillFloat=box;document.body.append(box);
}
function watchFloat(){clearTimeout(fillTimer);checkFloat();try{if(sessionStorage.getItem(FILL_INTENT)&&!fillFloat&&!document.hidden)fillTimer=setTimeout(watchFloat,500);}catch{}}
function nativeRaceForm(){try{const f=document.getElementById('createCustomRace');return f&&f.isConnected&&f.getClientRects().length?f:null;}catch{return null;}}
function fillRaceBasics(form,e){
 if(!valid(e)||e.name.length>25||e.password.length>25)return 'Check race name and passcode limits. No fields changed.';
 const fields=[['race name','input[name="title"][type="text"]',e.name],['required drivers','input[name="minDrivers"]',String(e.minDrivers??2)],['maximum drivers','input[name="maxDrivers"]',String(e.maxDrivers??100)],['laps','input[name="laps"]',String(e.laps)],['passcode','input[name="passcode_temp"]',e.password]];
 const plan=[];
 for(const [label,selector,value] of fields){const a=form.querySelectorAll(selector),input=a[0];if(a.length!==1||!input.isConnected||input.disabled||input.readOnly||!['text','number','password'].includes(input.type)||!input.getClientRects().length||(input.maxLength>=0&&value.length>input.maxLength))return 'Cannot safely locate '+label+'. No fields changed.';plan.push({label,input,value});}
 for(const {label,input,value} of plan){if(!form.isConnected||!input.isConnected||!form.contains(input)||input.disabled||input.readOnly||!input.getClientRects().length)return 'Form changed during filling. Review all fields manually.';input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));if(input.value!==value)return 'Could not verify '+label+'. Review all fields manually.';}
 if(plan.some(p=>!p.input.isConnected||p.input.value!==p.value))return 'Some values changed. Review all fields manually.';
 return 'Basic details filled. Set track, vehicle, stock restriction, fee and start time manually, then verify all settings before starting.';
}
function fillRaceExtras(form,e){
 const pending=[],checks=[],visible=x=>Boolean(x&&x.isConnected&&x.getClientRects().length),one=selector=>{const a=form.querySelectorAll(selector);return a.length===1&&a[0].isConnected&&!a[0].disabled?a[0]:null;},change=x=>{x.dispatchEvent(new Event('input',{bubbles:true}));x.dispatchEvent(new Event('change',{bubbles:true}));};
 const choices=[['track','select#select-racing-track',e.track],['vehicle','select#select-racing-cars',e.car.replace(/^Stock /,'')],['stock restriction','select#select-allow-upgrades',e.car.startsWith('Stock ')?'Stock cars only':'Allow upgrades'],['start time','select#wait-time',String(e.start)]];
 for(const [label,selector,target] of choices){
  try{const input=one(selector);if(!form.isConnected||!input){pending.push(label);continue;}const options=Array.from(input.options).filter(o=>!o.disabled&&(label==='start time'?(o.value===target&&!/^asap$/i.test(o.textContent.trim())):o.textContent.trim()===target));
   if(options.length!==1){pending.push(label);continue;}
   const opt=options[0],original=input.value,widget=document.getElementById(input.id+'-button'),status=widget&&widget.querySelector('.ui-selectmenu-status'),matches=()=>{const w=document.getElementById(input.id+'-button'),t=w&&w.querySelector('.ui-selectmenu-status');return one(selector)===input&&input.value===opt.value&&((visible(w)&&t&&t.textContent.trim()===opt.textContent.trim())||(!visible(w)&&visible(input)));};
   input.value=opt.value;change(input);
   if(!matches()&&widget&&typeof window.jQuery==='function'){try{const jq=window.jQuery(input);if(typeof jq.selectmenu==='function'){try{jq.selectmenu('value',opt.value);}catch{}try{jq.selectmenu('refresh');}catch{}}}catch{}}
   if(!matches()&&widget&&form.contains(widget)&&input.isConnected&&input.value===opt.value){input.style.setProperty('display','inline-block','important');input.style.setProperty('max-width','100%');input.style.setProperty('color-scheme','dark');if(visible(input))widget.style.setProperty('display','none','important');}
   if(!matches()){if(input.isConnected){input.value=original;change(input);}pending.push(label);}else checks.push([label,matches]);
  }catch{pending.push(label);}
 }
 try{const fee=one('input.input-money[type="text"]'),mirror=one('input[type="hidden"][name="betAmount"]'),target=String(e.fee??0),money=v=>String(v).replace(/[$,\s]/g,'');
  const matches=()=>one('input.input-money[type="text"]')===fee&&one('input[type="hidden"][name="betAmount"]')===mirror&&visible(fee)&&mirror&&mirror.isConnected&&money(fee.value)===target&&String(mirror.value)===target;
  if(!form.isConnected||!visible(fee)||fee.readOnly||!mirror){pending.push('entry fee');}else{if(!matches()){fee.value=target;change(fee);}if(!matches())pending.push('entry fee');else checks.push(['entry fee',matches]);}
 }catch{pending.push('entry fee');}
 for(const [label,check] of checks){try{if(!form.isConnected||!check())pending.push(label);}catch{pending.push(label);}}
 for(const [label,selector,value] of [['race name','input[name="title"][type="text"]',e.name],['required drivers','input[name="minDrivers"]',String(e.minDrivers??2)],['maximum drivers','input[name="maxDrivers"]',String(e.maxDrivers??100)],['laps','input[name="laps"]',String(e.laps)],['passcode','input[name="passcode_temp"]',e.password]]){try{const x=one(selector);if(!visible(x)||x.value!==value)pending.push(label);}catch{pending.push(label);}}
 return pending.length?'Basic details filled. Set or verify manually: '+[...new Set(pending)].join(', ')+('. Scheduled start '+new Date(e.start*1000).toISOString().slice(0,16).replace('T',' ')+' TCT.')+' Do not start until all settings match.':'All race settings filled. Verify the native form and race list, then start and join manually.';
}
// Shared racing cache is account/token scoped and memory-only. Local drafts/results remain separate.
let raceSharedCache=new Map(),raceSharedBusy=new Map(),raceSharedAttempt=new Map(),guestProfile=null,guestAccess=null;
const raceSharedEndpoint=()=>HQ_URL.replace('/report','/racing-v2');
const sharedMonthAt=s=>new Date(s*1000).toISOString().slice(0,7);
const localRaceIdentity=()=>positiveId(report?.id)&&report?.faction===FACTION&&get('key','')?report.id:null;
function noteRacingProfile(id,faction){
 if(faction===FACTION){guestProfile=null;guestAccess=null;return;}
 if(!positiveId(id)||!get('key','')){guestProfile=null;guestAccess=null;return;}
 if(guestProfile?.id!==id||guestProfile?.key!==get('key','')){raceSharedCache.clear();raceSharedAttempt.clear();guestAccess=null;}
 guestProfile={id,key:get('key',''),at:Date.now(),epoch:generation};
}
function guestCandidate(){return guestProfile&&guestProfile.epoch===generation&&guestProfile.key===get('key','')&&Date.now()-guestProfile.at<600000&&get('hqToken','')?guestProfile.id:null;}
function racingIdentity(){const id=localRaceIdentity();if(id)return id;const g=guestCandidate();return g&&guestAccess?.id===g&&guestAccess.token===get('hqToken','')&&guestAccess.until>Date.now()?g:null;}
function sharedActor(){return localRaceIdentity()||guestCandidate();}
function sharedKey(id,m){return id+'|'+m;}
function sharedRaceAccess(id){return sharedActor()===id&&Boolean(get('hqToken',''));}
function sharedCurrent(id,m){const c=raceSharedCache.get(sharedKey(id,m));return c&&c.token===get('hqToken','')&&c.epoch===generation?c:null;}
function sharedFresh(id,m){const c=sharedCurrent(id,m);return c&&Date.now()-c.at<(isRacePage()?15000:300000)?c:null;}
function validSharedEvent(e,m){return valid(e)&&sharedMonthAt(e.start)===m&&['league','oneOff'].includes(e.kind)&&positiveId(e.hostId)&&typeof e.passwordRequired==='boolean'&&(e.start<=Date.now()/1000||e.passwordRequired===Boolean(e.password))&&(e.kind==='oneOff'||validRules(e.rules));}
function validSharedRecord(r,m){return r&&positiveId(r.id)&&typeof r.title==='string'&&Number.isSafeInteger(r.start)&&sharedMonthAt(r.start)===m&&validRules(r.rules)&&Array.isArray(r.rows)&&r.rows.length>0&&r.rows.length<=100&&r.rows.every(x=>positiveId(x.id)&&typeof x.crash==='boolean'&&(x.crash?x.place===null:Number.isInteger(x.place)&&x.place>=1&&x.place<=r.rows.length)&&Number.isInteger(x.points))&&new Set(r.rows.map(x=>x.id)).size===r.rows.length;}
function acceptShared(id,m,r,token,epoch){
 if(!sharedRaceAccess(id)||get('hqToken','')!==token||generation!==epoch||r?.version!==2||r.actorId!==id||r.month!==m||!['leader','member','guest'].includes(r.scope)||!Number.isSafeInteger(r.revision)||r.revision<0||!Array.isArray(r.events)||r.events.length>60||!r.events.every(x=>validSharedEvent(x,m))||!Array.isArray(r.results)||r.results.length>60||!r.results.every(x=>validSharedRecord(x,m)))throw Error('Shared racing response not verified.');
 if(guestCandidate()===id&&localRaceIdentity()!==id&&r.scope!=='guest')throw Error('Guest scope not verified.');
 if(r.scope==='guest')guestAccess={id,token,until:Date.now()+300000};
 raceSharedCache.set(sharedKey(id,m),{token,epoch,at:Date.now(),data:r});
 // Keep at most 14 month snapshots in memory. Never touch local storage history.
 while(raceSharedCache.size>14)raceSharedCache.delete(raceSharedCache.keys().next().value);
 panelStamp='';return r;
}
async function sharedRead(id,m,force=false){
 if(!sharedRaceAccess(id)||!validMonth(m))throw Error('Connect HQ to shared racing.');
 const k=sharedKey(id,m),fresh=sharedFresh(id,m);if(!force&&fresh)return fresh.data;
 if(raceSharedBusy.has(k))return raceSharedBusy.get(k);
 if(!force&&Date.now()-(raceSharedAttempt.get(k)||0)<10000)return null;
 raceSharedAttempt.set(k,Date.now());const token=get('hqToken',''),epoch=generation;
 const promise=(async()=>{try{
 const r=await hqRequest('GET',token,undefined,raceSharedEndpoint()+'?month='+encodeURIComponent(m)+(guestCandidate()===id&&localRaceIdentity()!==id?'&guest=1':''));return acceptShared(id,m,r,token,epoch);
 }catch(e){if(get('hqToken','')===token&&generation===epoch&&/HTTP (401|403)/.test(e.message||'')){raceSharedCache.clear();guestAccess=null;panelStamp='';}throw e;}finally{raceSharedBusy.delete(k);}})();
 raceSharedBusy.set(k,promise);return promise;
}
async function sharedWrite(id,m,p,revision){
 if(!localRaceIdentity()||localRaceIdentity()!==id||!sharedRaceAccess(id))throw Error('Member access required.');
 const token=get('hqToken',''),epoch=generation,k=sharedKey(id,m);
 if(raceSharedBusy.has(k))throw Error('Racing update in progress; retry.');
 const promise=(async()=>{try{const r=await hqRequest('POST',token,{...p,month:m,expectedRevision:revision},raceSharedEndpoint());if(r.accepted!==true)throw Error('Not accepted');return acceptShared(id,m,r,token,epoch);}catch(e){if(get('hqToken','')===token&&generation===epoch&&/HTTP (401|403|409)/.test(e.message||'')){raceSharedCache.delete(k);panelStamp='';}throw e;}finally{raceSharedBusy.delete(k);}})();
 raceSharedBusy.set(k,promise);return promise;
}
function refreshSharedRacing(){
 const id=sharedActor();if(!id||(!prefs(id).enabled&&!isRacePage())||document.hidden||!safeBadgeLocation(location.pathname,location.search)||!sharedRaceAccess(id))return;
 const now=new Date(Date.now()),current=now.toISOString().slice(0,7),next=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+1,1)).toISOString().slice(0,7);
 if(id===HQ_OWNER&&isHQLeader(id)&&isRacePage()&&now.getUTCDate()<=7){
  const prior=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-1,1)).toISOString().slice(0,7);
  if(!sharedFresh(id,prior))void sharedRead(id,prior).catch(()=>{});
 }
 void sharedRead(id,current).then(r=>r?sharedRead(id,next):null).then(()=>{if(racingIdentity()===id&&isRacePage())renderRacePage(id,upcoming(id,Math.floor(Date.now()/1000)));}).catch(()=>{});
}
function scheduledEvents(id){
 const fresh=[...raceSharedCache.values()].filter(c=>c.token===get('hqToken','')&&c.epoch===generation&&c.data.actorId===id&&Date.now()-c.at<300000);
 const published=new Set(fresh.filter(c=>c.data.revision>0).map(c=>c.data.month));
 const shared=[...raceSharedCache.values()].filter(c=>c.data.actorId===id&&c.token===get('hqToken','')&&c.epoch===generation).flatMap(c=>c.data.events.filter(e=>Date.now()-c.at<300000||e.start<=Date.now()/1000).map(e=>({...e,shared:true,leagueMonth:e.kind==='league'?c.data.month:undefined})));
 // Stale previously published months must not silently revert to potentially obsolete local drafts.
 for(const c of raceSharedCache.values())if(c.data.actorId===id&&c.token===get('hqToken','')&&c.epoch===generation&&c.data.revision>0)published.add(c.data.month);
 const locals=localRaceIdentity()===id?events(id).filter(e=>!published.has(sharedMonthAt(e.start))||e.start<=Date.now()/1000&&!shared.some(x=>x.start===e.start&&x.name===e.name)):[];
 return [...shared,...locals];
}
function sharedRecords(id,m){const c=sharedFresh(id,m);return c?c.data.results:[];}
function publicEvent(e){return {start:e.start,name:e.name,track:e.track,car:e.car,laps:e.laps,maxDrivers:e.maxDrivers??100,minDrivers:e.minDrivers??2,fee:e.fee??0,password:e.password,prize:e.prize||''};}
function sharedMonthControls(parent,id,state){
 const box=el('section'),load=el('button','Load shared month'),publish=el('button','Publish saved league month'),note=el('small');load.type=publish.type='button';publish.disabled=true;let loaded=null;
 const permitted=()=>localRaceIdentity()===id&&isHQLeader(id);
 load.onclick=async()=>{if(!permitted())return;const m=state.plan.month;publish.disabled=true;loaded=null;try{const r=await sharedRead(id,m,true);if(!r||state.plan.month!==m||!permitted())return;loaded=r;note.textContent='Shared revision '+r.revision+'; '+r.events.length+' scheduled.';publish.disabled=false;}catch{note.textContent='Shared service unavailable; local schedule unchanged.';}};
 publish.onclick=async()=>{if(!permitted()||!loaded||state.plan.month!==loaded.month)return;const m=loaded.month,local=league(id),saved=savedPlans(local)[m],planned=events(id).filter(e=>valid(e)&&e.start>Date.now()/1000&&sharedMonthAt(e.start)===m&&leagueEvent(e));if(!saved||!validRules(local.rules)||!planned.length){note.textContent='Save the local month and scoring rules first.';return;}
 if(!confirm('Publish '+planned.length+' future league races for '+m+' to authorized HQ racing members? Existing one-offs and started races stay.'))return;
 publish.disabled=true;try{const r=await sharedWrite(id,m,{action:'publishLeague',events:planned.map(publicEvent),rules:local.rules},loaded.revision);loaded=r;note.textContent='Published shared revision '+r.revision;tick(true);}catch{loaded=null;note.textContent='Publish not confirmed. Reload shared month.';}};
 box.append(el('strong','Shared league schedule'),load,publish,note);parent.append(box);
}
function renderRacingGuestControls(parent,id){
 if(localRaceIdentity()!==id||!isHQLeader(id))return;
 const panel=el('details');panel.append(el('summary','Manage racing guests'),el('small','Grant racing-only read access to a verified former faction member for up to 30 days. HQ reporting and leadership permissions do not change.'));
 const player=el('input'),days=el('input'),grant=el('button','Grant racing access'),revoke=el('button','Revoke racing access'),note=el('small');
 player.type='text';player.inputMode='numeric';player.placeholder='Player ID';days.type='number';days.min=1;days.max=30;days.value='7';days.setAttribute('aria-label','Guest access days');grant.type=revoke.type='button';
 const submit=async action=>{if(localRaceIdentity()!==id||!isHQLeader(id))return;const target=Number(player.value),duration=Number(days.value);if(!positiveId(target)||target===id||!Number.isInteger(duration)||duration<1||duration>30){note.textContent='Enter a player ID and 1-30 days.';return;}if(!confirm((action==='grantGuest'?'Grant racing-only access to ':'Revoke racing-only access from ')+target+'?'))return;
 const token=get('hqToken',''),epoch=generation;grant.disabled=revoke.disabled=true;try{const r=await hqRequest('POST',token,{action,id:target,expiresAt:Math.floor(Date.now()/1000)+duration*86400},raceSharedEndpoint());if(epoch!==generation||token!==get('hqToken','')||localRaceIdentity()!==id)return;if(r.accepted!==true)throw Error();note.textContent='Guest access updated.';}catch{note.textContent='Guest change not confirmed; eligibility and service must be verified.';}finally{grant.disabled=revoke.disabled=false;}};
 grant.onclick=()=>void submit('grantGuest');revoke.onclick=()=>void submit('revokeGuest');panel.append(player,days,grant,revoke,note);parent.append(panel);
}
function shareOneOff(id,e,note,button){
 if(localRaceIdentity()!==id||e.kind!=='oneOff')return;
 void (async()=>{button.disabled=true;try{const m=sharedMonthAt(e.start),r=await sharedRead(id,m,true);if(!r)return;const old=r.events.find(x=>x.kind==='oneOff'&&x.hostId===id&&x.name===e.name&&x.start===e.start);
 if(!confirm('Share '+e.name+' and its optional prize/passcode with authorized faction racers?'))return;
 await sharedWrite(id,m,{action:'publishOneOff',event:publicEvent(e),replaceKey:old?old.start+'|'+old.name:undefined},r.revision);note.textContent='Shared successfully.';tick(true);
 }catch{note.textContent='Not shared; reload or check conflicts. Local draft retained.';}finally{button.disabled=false;}})();
}
function renderSharedOneOffs(parent,id){
 const now=Date.now()/1000,items=scheduledEvents(id).filter(e=>e.shared&&e.kind==='oneOff'&&e.start>now);
 if(!items.length)return;
 const box=el('section');box.append(el('strong','Shared member races'));
 for(const e of items.slice(0,8)){const line=el('div');line.append(el('p',e.name+' | '+new Date(e.start*1000).toISOString().slice(0,16)+' TCT'));if(e.prize)line.append(el('small','Host prize: '+e.prize));
 if(localRaceIdentity()===id&&(e.hostId===id||isHQLeader(id))){const b=el('button','Cancel shared race'),status=el('small');b.type='button';b.onclick=async()=>{if(!confirm('Cancel this shared schedule entry? This does not cancel the Torn race.'))return;b.disabled=true;try{const m=sharedMonthAt(e.start),r=await sharedRead(id,m,true);if(!r)throw Error();await sharedWrite(id,m,{action:'cancelOneOff',eventKey:e.start+'|'+e.name},r.revision);line.remove();tick(true);}catch{status.textContent='Not cancelled; check shared revision.';b.disabled=false;}};line.append(b,status);}
 box.append(line);}parent.append(box);
}
// One-time December 2026 historical reconciliation, read-only until the owner approves a separate migration.
const decemberHistory=Object.freeze([[1,'Speedway'],[2,'Mudpit'],[3,'Uptown'],[7,'Two Islands'],[8,'Commerce'],[9,'Hammerhead'],[10,'Underdog'],[14,'Stone Park'],[15,'Docks'],[16,'Parkland'],[17,'Vector'],[18,'Withdrawal']]);
const decemberCandidateIds=Object.freeze({1:21809066,2:21825951,3:21839434,7:21893248,8:21908376,9:21917275,10:21929509,14:21987486,15:21996108,16:22017207,17:22027822,18:22039349});
const historyDate=d=>'2026-12-'+String(d).padStart(2,'0');
function historyParse(raw){
 const found=new Map(),ids=new Set();
 for(const line of raw.trim().split(/\n/)){
  if(!line.trim())continue;
  const m=/^(\d{1,2})\s*:\s*(.*?)\s*$/.exec(line.trim()),day=Number(m?.[1]);
  if(!m||!decemberHistory.some(x=>x[0]===day)||found.has(day))throw Error('Use one line per listed date: day: race ID(s).');
  const values=m[2]?m[2].split(/[ ,]+/):[];
  if(values.length>(day===16?2:1)||values.some(v=>!/^[1-9]\d{0,11}$/.test(v)||ids.has(Number(v))))throw Error('Invalid or repeated race ID; only Dec 16 can have two IDs.');
  const nums=values.map(Number);for(const n of nums){if(ids.has(n))throw Error('Repeated race ID.');ids.add(n);}found.set(day,nums);
 }
 return decemberHistory.map(([day,track])=>({day,track,ids:found.get(day)||[]}));
}
function historyHeat(raw,day,track,id,c,rules){
 const meta=raceRecord(raw),result=raceResult(raw,rules),date=historyDate(day),title='R3 league '+date.slice(2);
 if(!meta)throw Error('Race metadata incomplete or invalid.');
 const differences=[],compare=(name,expected,actual)=>{if(expected!==actual)differences.push(name+': expected '+expected+'; returned '+actual);};
 compare('race ID',id,meta.id);compare('official race',false,meta.official);compare('status','finished',meta.status);
 const trackId=c?.tracks?.[track.toLowerCase()],carId=c?.cars?.trident;
 if(!trackId)differences.push('track catalog unavailable');else compare('track ID',trackId,meta.track);
 if(!carId)differences.push('Trident catalog unavailable');else compare('car ID',carId,meta.car);
 compare('stock only',true,meta.stock);compare('laps',15,meta.laps);compare('entry fee',0,meta.fee);
 if(meta.max>100)differences.push('driver limit exceeds 100');
 // Owner supplied native race info for this exact historical race: unpadded day.
 const firstRaceAlias=day===1&&id===21809066&&meta.id===21809066&&['R3 league 26-12-1','R3 league 26-12-01'].includes(meta.title.normalize('NFKC').replace(/[\u200B-\u200D\uFEFF]/g,'').replace(/[\u2010-\u2015\u2212]/g,'-').replace(/\s+/g,' ').trim());
 if(!firstRaceAlias&&meta.title!==title){compare('title',title,meta.title);if(day===1&&id===21809066)differences.push('title code points: '+Array.from(meta.title).map(x=>x.codePointAt(0).toString(16)).join(' '));}
 compare('date',date,new Date(meta.start*1000).toISOString().slice(0,10));
 if(!result)differences.push('complete eligible results unavailable');
 if(differences.length)throw Error(differences.join('; '));
 return {id,day,track,start:meta.start,title,rows:result.rows.map(r=>({...r,time:r.crash?null:raw.results.find(x=>x.driver_id===r.id).race_time}))};
}
function historyCombine(day,heats,rules){
 if(!validRules(rules)||heats.length!==(day===16?2:1)||heats.some(h=>h.day!==day)||new Set(heats.map(h=>h.id)).size!==heats.length)throw Error('Missing or repeated heat.');
 const all=heats.flatMap(h=>h.rows),n=all.length;
 if(!n||n>100||new Set(all.map(r=>r.id)).size!==n)throw Error('Repeated driver or invalid field size; manual review required.');
 const finish=all.filter(r=>!r.crash);
 if(heats.length===2){finish.sort((a,b)=>a.time-b.time);if(finish.some((r,i)=>!Number.isFinite(r.time)||r.time<=0||(i&&r.time===finish[i-1].time)))throw Error('Equal or missing times; manual review required.');}
 else finish.sort((a,b)=>a.place-b.place);
 const rows=[...finish.map((r,i)=>({id:r.id,place:heats.length===2?i+1:r.place,crash:false})),...all.filter(r=>r.crash).map(r=>({id:r.id,place:null,crash:true}))].map(r=>({...r,points:scoreRace(rules,r.crash?'crash':'finish',r.place,n)}));
 return {id:heats[0].id,sourceRaceIds:heats.map(h=>h.id),title:heats[0].title,start:Math.min(...heats.map(h=>h.start)),rules:{...rules},rows,track:heats[0].track};
}
// December 16's original and delayed heats: two bounded public custom-race windows.
// A full page is not proof of uniqueness; subdivide once and refuse incomplete searches.
async function findParklandHeats(known,c,read,active){
 const base=Date.UTC(2026,11,16)/1000,found=[];
 if(!c?.tracks?.parkland||!c?.cars?.trident)throw Error('Parkland or Trident catalog unavailable');
 async function scan(from,to,split){
  if(!active())throw Error('Parkland search paused');
  const res=await read('/v2/racing/races?cat=custom&limit=100&from='+from+'&to='+to);
  if(!active())throw Error('Parkland search paused');
  if(!Array.isArray(res?.races)||res.races.length>100)throw Error('Parkland race list unavailable');
  if(res.races.length===100||res._metadata?.links?.next){
   if(!split)throw Error('Parkland race list incomplete; no IDs added');
   const rows=[];for(let t=from;t<to;t+=300)rows.push(...await scan(t,t+300,false));return rows;
  }
  return res.races;
 }
 for(const offset of [3300,6900]){
  const from=base+offset,to=from+900,rows=await scan(from,to,true),matches=new Map();
  for(const raw of rows){
   if(raw?.title!=='R3 league 26-12-16')continue;
   const r=raceRecord(raw);
   if(!r||r.start<=from||r.start>to)throw Error('Parkland race metadata incomplete or outside requested window; no IDs added');
   if(!r.official&&r.status==='finished'&&r.track===c.tracks.parkland&&r.car===c.cars.trident&&r.stock&&r.laps===15&&r.fee===0)matches.set(r.id,r);
  }
  if(matches.size!==1)throw Error('Parkland '+(offset===3300?'01:00':'02:00')+' window: '+matches.size+' eligible candidates; no IDs added');
  found.push([...matches.keys()][0]);
 }
 if(new Set(found).size!==2||known.some(x=>!found.includes(x)))throw Error('Parkland candidates conflict with known ID; no IDs added');
 return found;
}
// Compare the actual scoring fields rather than JSON object insertion order.
function historyRowsMatch(a,b){
 if(!Array.isArray(a)||!Array.isArray(b)||a.length!==b.length)return false;
 const ordered=rows=>[...rows].sort((x,y)=>x.id-y.id);
 const left=ordered(a),right=ordered(b);
 return left.every((x,i)=>['id','place','points','crash'].every(k=>x[k]===right[i][k]));
}
// Keep a selectable plain-text report visible after any completed check. Some PDA WebViews
// lack clipboard support or reject it; a manual copy stays available in either case.
async function copyHistoryReport(value,box,field,note,clipboard,selectCopy,active){
 if(!active())return;
 box.hidden=false;field.value=value;
 note.textContent='If Paste is empty, press and hold the report, then Select All and Copy.';
 let copied=false;
 try{if(typeof clipboard?.writeText==='function'){await clipboard.writeText(value);copied=true;}}catch{}
 if(!active()||field.value!==value)return;
 if(!copied){try{field.focus();field.select();field.setSelectionRange(0,value.length);copied=selectCopy()===true;}catch{}}
 if(active()&&field.value===value)note.textContent=copied?'Copied. If Paste is empty, press and hold the report, then Select All and Copy.':'Copy automatically unavailable. Press and hold the report, then Select All and Copy.';
}
function historyReportReady(state){return !state.busy&&(state.records.length>0||Boolean(state.status));}
let historyDraft=null;
function renderHistoryBackfill(body,id){
 if(id!==HQ_OWNER||identity()!==id||!isHQLeader(id))return;
 const epoch=generation,key=get('key',''),rules=league(id).rules,stamp=JSON.stringify(rules);
 if(historyDraft?.id!==id||historyDraft.epoch!==epoch||historyDraft.key!==key||historyDraft.stamp!==stamp)historyDraft={id,epoch,key,stamp,raw:decemberHistory.map(([d])=>d+': '+(d===16?'22015745, 22017207':decemberCandidateIds[d]||'')).join('\n'),heats:new Map(),busy:false,status:'',records:[]};
 const state=historyDraft,publish=el('button','Publish verified December results'),section=el('details'),input=el('textarea'),status=el('p'),preview=el('div'),check=el('button','Check historical races'),discover=el('button','Find missing race IDs'),copy=el('button','Copy reconciliation'),exportBox=el('div'),exportField=el('textarea'),exportNote=el('p');
 section.id='rrr-history-backfill';section.open=state.open===true;section.ontoggle=()=>{state.open=section.open;};input.value=state.raw;input.rows=12;input.style.cssText='display:block;width:100%;box-sizing:border-box;background:#29292e;color:#fff;border:1px solid #555;border-radius:6px;padding:8px;font:inherit';input.setAttribute('aria-label','December race IDs by day');check.type=copy.type=discover.type='button';exportBox.hidden=true;exportField.readOnly=true;exportField.rows=12;exportField.setAttribute('aria-label','Selectable December reconciliation report');exportField.style.cssText='display:block;width:100%;box-sizing:border-box;background:#29292e;color:#fff;border:1px solid #555;border-radius:6px;padding:8px;font:inherit;user-select:text;-webkit-user-select:text';exportBox.append(exportNote,exportField);
 function reportText(){const names=raceNames(id),lines=raceStandings(state.records,'2026-12').map(a=>(names.get(a.id)||'#'+a.id)+' ['+a.id+'] | '+a.races+' starts | '+a.places[0]+' wins | '+a.points+' pts');return ['December reconciliation: '+state.records.length+'/12 dates | owner build 1.0.70',state.status,...(()=>{try{return historyParse(state.raw).map(g=>'Dec '+g.day+': '+(g.ids.join(', ')||'missing'));}catch{return ['Race ID input needs correction'];}})(),...state.records.map(r=>r.title+' '+r.sourceRaceIds.join(',')),...lines].join('\n');}
 function show(){status.textContent=state.status;
  publish.type='button';publish.disabled=state.busy||state.records.length!==12||state.status!=='All 12 dates checked. Compare totals with the existing December leaderboard before any publication.';publish.hidden=publish.disabled&&!state.published;preview.replaceChildren();const rows=state.records;preview.append(el('p',rows.length+'/'+decemberHistory.length+' race dates verified. '+(state.published?'Published to shared standings.':'Preview only; no results saved or shared.')));
  for(const r of rows)preview.append(el('div',r.title+' | '+r.track+' | '+r.rows.length+' drivers'+(r.sourceRaceIds.length===2?' | combined heats':'')));
  if(rows.length){const names=raceNames(id);for(const a of raceStandings(rows,'2026-12'))preview.append(el('div',(names.get(a.id)||'#'+a.id)+' | '+a.races+' starts | '+a.points+' pts'));}
  const reportReady=historyReportReady(state);copy.disabled=!reportReady;check.disabled=discover.disabled=input.disabled=state.busy;
  exportBox.hidden=!reportReady;exportBox.style.display=reportReady?'block':'none';exportField.value=reportReady?reportText():'';exportNote.textContent='Reconciliation report: press and hold the text, then Select All and Copy. The button is optional.';}
 const active=()=>historyDraft===state&&identity()===id&&generation===epoch&&get('key','')===key&&JSON.stringify(league(id).rules)===stamp&&isHQLeader(id)&&isRacePage()&&!document.hidden&&section.isConnected;
 input.oninput=()=>{state.raw=input.value;state.records=[];state.status='IDs changed. Check again.';show();};
 discover.onclick=async()=>{if(!active()||state.busy||queryBusy||raceWatchBusy)return;let groups;try{groups=historyParse(state.raw);}catch(e){state.status=e.message;show();return;}state.busy=true;state.status='Looking for missing race IDs...';show();const notes=[];
  try{for(const g of groups){if(!active())return;if(nextRaceWatch(id,Date.now())){notes.push('Paused for live race results; retry missing dates later.');break;}const needed=g.day===16?2:1;if(g.ids.length===needed)continue;
   if(g.day===16){
    try{let c=get('racingCatalog',null);const searchActive=()=>active()&&!nextRaceWatch(id,Date.now())&&!queryBusy&&!raceWatchBusy;
     if(c?.id!==id||!c.tracks||!c.cars||Date.now()-c.at>7*DAY){if(!searchActive())throw Error('Parkland search paused');const t=await api('/v2/racing/tracks',key);if(!searchActive())throw Error('Parkland search paused');const a=await api('/v2/racing/cars',key);if(!searchActive())throw Error('Parkland search paused');c={id,at:Date.now(),...raceCatalog(t,a)};set('racingCatalog',c);}
     const ids=await findParklandHeats(g.ids,c,path=>api(path,key),searchActive);if(!active())return;if(ids.some(x=>groups.some(other=>other!==g&&other.ids.includes(x))))throw Error('Parkland ID already used on another date');g.ids=ids;notes.push('Dec 16: both candidate IDs located; check results');
     state.raw=groups.map(x=>x.day+': '+x.ids.join(', ')).join('\n');input.value=state.raw;
    }catch(e){if(!active())return;notes.push('Dec 16: '+(e.message||'Parkland search unavailable'));}
    continue;
   }
   const date=historyDate(g.day),from=Date.parse(date+'T00:00:00Z')/1000-1,to=from+86400,title='R3 league '+date.slice(2);
   const res=await api('/v2/user/races?limit=100&from='+from+'&to='+to,key);if(!active())return;
   if(!Array.isArray(res.races)||res.races.length>=100||res._metadata?.links?.next){notes.push('Dec '+g.day+': history incomplete');continue;}
   const candidates=res.races.filter(x=>x?.title===title&&positiveId(x.id)&&Number.isSafeInteger(x.schedule?.start)&&sharedMonthAt(x.schedule.start)==='2026-12'&&new Date(x.schedule.start*1000).toISOString().slice(0,10)===date).map(x=>x.id),all=[...new Set([...g.ids,...candidates])];
   if(all.length>needed){notes.push('Dec '+g.day+': ambiguous IDs, review manually');continue;}g.ids=all;if(all.length<needed)notes.push('Dec '+g.day+': still needs '+(needed-all.length)+' ID(s)');
   // User race history includes details. Reuse verified normalized rows rather than refetching the same race.
   const catalog=get('racingCatalog',null);if(catalog?.id===id&&Date.now()-catalog.at<=7*DAY&&validRules(rules))for(const rx of res.races){if(!all.includes(rx?.id))continue;try{state.heats.set(g.day+':'+rx.id,historyHeat(rx,g.day,g.track,rx.id,catalog,rules));}catch{}}
   state.raw=groups.map(x=>x.day+': '+x.ids.join(', ')).join('\n');input.value=state.raw;
  }state.records=[];state.status=notes.length?notes.join(' | '):'IDs located. Check historical races to verify details.';}catch{if(active())state.status='Race history unavailable; retained IDs already found. Enter missing IDs manually.';}finally{state.busy=false;if(active())show();}};
 check.onclick=async()=>{if(!active()||state.busy)return;let groups;try{groups=historyParse(state.raw);if(!validRules(rules))throw Error('Save December scoring rules first.');}catch(e){state.status=e.message;show();return;}
  if(queryBusy||raceWatchBusy){state.status='Live racing check in progress; try again shortly.';show();return;}
  state.busy=true;state.status='Checking completed races...';state.records=[];show();let c=get('racingCatalog',null),issues=[];
  try{if(c?.id!==id||!c.tracks||!c.cars||Date.now()-c.at>7*DAY){const t=await api('/v2/racing/tracks',key);if(!active())return;const a=await api('/v2/racing/cars',key);if(!active())return;c={id,at:Date.now(),...raceCatalog(t,a)};set('racingCatalog',c);}
   for(const g of groups){if(!active())return;if(nextRaceWatch(id,Date.now())){issues.push('Paused for live race results; retry missing dates later.');break;}if(g.ids.length!==(g.day===16?2:1)){issues.push('Dec '+g.day+': missing ID(s)');continue;}
    const heats=[];try{for(const rid of g.ids){if(!active())return;const cacheKey=g.day+':'+rid;let h=state.heats.get(cacheKey);if(!h){const res=await api('/v2/racing/'+rid+'/race',key);if(!active())return;h=historyHeat(res.race,g.day,g.track,rid,c,rules);state.heats.set(cacheKey,h);}heats.push(h);}state.records.push(historyCombine(g.day,heats,rules));}catch(e){issues.push('Dec '+g.day+': '+(e.message||'check failed'));}}
   // Preserve on-device existing reviewed records; report conflicts instead of altering them.
   for(const rec of state.records){const old=raceStore(id).find(r=>r.title===rec.title);if(old&&(old.id!==rec.id||!historyRowsMatch(old.rows,rec.rows)))issues.push(rec.title+': differs from local reviewed result');}
   if(active())state.status=issues.length?issues.join(' | '):'All 12 dates checked. Compare totals with the existing December leaderboard before any publication.';
  }catch{if(active())state.status='Race catalog or result service unavailable. Retry only missing checks.';}finally{state.busy=false;if(active())show();}};
 copy.onclick=()=>{if(!active()||!historyReportReady(state))return;let clipboard=null;try{clipboard=navigator.clipboard;}catch{};void copyHistoryReport(reportText(),exportBox,exportField,exportNote,clipboard,()=>typeof document.execCommand==='function'&&document.execCommand('copy'),active);};
 publish.onclick=async()=>{
  if(!active()||publish.disabled||state.busy||!confirm('Publish all 12 verified historical race dates to the shared December standings? Existing schedule and later results are retained.'))return;
  const records=state.records.map(r=>({sourceRaceIds:r.sourceRaceIds,start:r.start,title:r.title,rows:r.rows.map(x=>({id:x.id,place:x.place,crash:x.crash}))}));
  state.busy=true;show();try{
   const snap=await sharedRead(id,'2026-12',true);if(!active()||!snap||snap.scope!=='leader')throw Error();
   const result=await sharedWrite(id,'2026-12',{action:'backfillDecember2026',rules,records,names:knownRaceNames(id,records)},snap.revision);
   if(!active())return;
   if(!records.every(r=>result.results.some(x=>x.historicalBackfill&&x.title===r.title&&JSON.stringify(x.sourceRaceIds)===JSON.stringify(r.sourceRaceIds))))throw Error();
   state.published=true;state.status='Historical results published; shared revision '+result.revision+'.';
  }catch{if(active())state.status='Publication not confirmed. Reload shared standings before retrying; no local data removed.';}
  finally{state.busy=false;if(active())show();}
 };
 section.append(el('summary','December historical import preview'),el('small','Enter race IDs by date, two IDs for Dec 16. Checking is read-only. Publishing requires explicit confirmation and verified matching totals.'),input,discover,check,status,publish,exportBox,copy,preview);body.append(section);show();
}

function renderPublishResults(body,id,records){
 if(localRaceIdentity()!==id||!isHQLeader(id))return;
 const available=records.filter(r=>{const c=sharedFresh(id,sharedMonthAt(r.start));const e=c?.data.events.find(e=>e.kind==='league'&&e.name===r.title&&Math.abs(e.start-r.start)<=60);return e&&!c.data.results.some(x=>x.id===r.id||x.eventKey===e.start+'|'+e.name)&&JSON.stringify(e.rules)===JSON.stringify(r.rules)&&r.rows.every(x=>x.points===scoreRace(e.rules,x.crash?'crash':'finish',x.place,r.rows.length));});
 if(!available.length)return;
 const button=el('button',available.length===1?'Share '+available[0].title:'Share '+available.length+' reviewed results'),status=el('small');button.type='button';
 button.onclick=async()=>{if(!confirm('Publish reviewed league results to authorized faction racing standings?\n'+available.map(r=>r.title+' (#'+r.id+')').join('\n')))return;button.disabled=true;let done=0;try{for(const r of available){const m=sharedMonthAt(r.start),snap=await sharedRead(id,m,true),e=snap?.events.find(x=>x.kind==='league'&&x.name===r.title&&Math.abs(x.start-r.start)<=60);if(!e||JSON.stringify(e.rules)!==JSON.stringify(r.rules))throw Error();await sharedWrite(id,m,{action:'publishResult',eventKey:e.start+'|'+e.name,raceId:r.id,start:r.start,title:r.title,rows:r.rows.map(x=>({id:x.id,place:x.place,crash:x.crash})),names:knownRaceNames(id,[r])},snap.revision);done++;}status.textContent=done+' results shared.';panelStamp='';renderRacePage(id,upcoming(id,Math.floor(Date.now()/1000)));}catch{status.textContent=done+' shared; remaining not confirmed. Local results retained.';button.disabled=false;}};
 body.append(button,status);
}

function raceViewButton(label,fn,primary=false){const b=el('button',label);b.type='button';if(primary)b.className='rrr-race-primary';b.onclick=fn;return b;}
function raceWatchNote(w,now){return w.state!=='ready'&&now>w.start*1000+raceWatchLifetime?'Tracking expired. Review manually.':w.note||(w.autoRules?'Waiting for start. Automatic sharing enabled.':'Waiting for scheduled start.');}
function raceWatchAttention(w,now){return w.state==='review'||w.state==='ready'||now>w.start*1000+raceWatchLifetime;}
function renderRacePage(id,e){
 if(!isRacePage()||identity()!==id||(!prefs(id).enabled&&!isRacePage())||document.hidden){racePanel?.remove();racePanel=null;return;}
 const anchor=document.getElementById('racingMainContainer')||document.getElementById('racing-leaderboard-header-root');if(!anchor?.parentNode)return;
 if(!racePanel?.isConnected||racePanelId!==id){
  racePanel?.remove();racePanel=el('details');racePanel.id='rrr-racing-panel';racePanel.className='rrr-panel rrr-race-panel';anchor.parentNode.insertBefore(racePanel,anchor);panelStamp='';
  if(racePanelId!==id){racingView='home';reviewRaceId=null;seasonView='';}racePanelId=id;
 }
 const now=Date.now(),owner=id===HQ_OWNER&&isHQLeader(id),localRecords=raceStore(id),sharedSnapshots=[...raceSharedCache.values()].filter(c=>c.data.actorId===id&&c.token===get('hqToken','')&&c.epoch===generation&&now-c.at<300000),records=localRecords,watch=owner?raceWatches(id):[];
 if(!owner&&(racingView==='manage'||racingView==='review')){racingView='home';reviewRaceId=null;}
 const ready=watch.filter(w=>w.state==='ready'&&w.record),attention=watch.filter(w=>raceWatchAttention(w,now));
 const selected=ready.find(w=>w.raceId===reviewRaceId);if(racingView==='review'&&!selected){racingView='manage';reviewRaceId=null;}
 const currentMonth=new Date(now).toISOString().slice(0,7),months=[...new Set([currentMonth,...records.map(x=>new Date(x.start*1000).toISOString().slice(0,7)),...sharedSnapshots.map(c=>c.data.month)])].sort().reverse(),month=validMonth(seasonView)?seasonView:currentMonth;
 const s=e&&discovery?.key===id+':'+e.start+':'+e.name?discovery:null,prepare=!queryBusy&&canPrepareRace(id,e,s,now),locate=!queryBusy&&canLocateRace(id,e,s,now),nativeForm=prepare?nativeRaceForm():null;
 const ruleReady=owner&&(validRules(league(id).rules)||watch.some(w=>validRules(watchEvent(id,w)?.rules))),catalogReady=owner&&get('racingCatalog',null)?.id===id;
 const fresh=Boolean(s&&Number.isFinite(s.at)&&s.at<=now&&now-s.at<300000&&(s.fingerprint===raceFingerprint(e)||(s.state==='unknown'&&!s.fingerprint&&!s.notFound)));
 const stamp=JSON.stringify([racingView,reviewRaceId,owner,month,sharedSnapshots.map(c=>[c.data.month,c.data.revision]),e?raceFingerprint(e):null,e?.kind,e?.prize,s?.at,s?.state,fresh,records.map(x=>[x.id,x.at]),watch.map(x=>[x.raceId,x.state,x.note,x.nextAt,raceWatchAttention(x,now)]),queryBusy,prepare,locate,Boolean(nativeForm),ruleReady,catalogReady]);
 if(racingView==='standings'&&racePanel.open){
  const snapshot=sharedCurrent(id,month),shown=snapshot?.data.revision?snapshot.data.results:localRecords;
  if(!nameBusy&&Date.now()>=nameNext)void resolveDriverName(id,shown.filter(r=>sharedMonthAt(r.start)===month).flatMap(r=>r.rows),raceNames(id));
 }
 if(stamp===panelStamp)return;
 // Do not disrupt owner-entered text or a reviewed manual import while its view is open.
 if(racingView==='manage'&&racePanel.querySelector('#rrr-race-manage')&&(racePanel.contains(document.activeElement)&&document.activeElement?.tagName==='INPUT'||racePanel.querySelector('#rrr-race-import')?.dataset.busy==='true'||historyDraft?.busy||racePanel.querySelector('#rrr-history-backfill')?.contains(document.activeElement)))return;
 panelStamp=stamp;const wasOpen=racePanel.open;
 const header=el('summary'),mark=el('span','R3'),title=el('span','Renegade Racing League'),chevron=el('span');header.className='rrr-race-header';mark.className='rrr-race-mark';mark.setAttribute('aria-hidden','true');title.className='rrr-race-title';chevron.className='rrr-race-chevron';chevron.setAttribute('aria-hidden','true');header.append(mark,title,chevron);
 const body=el('div');body.className='rrr-race-body';racePanel.replaceChildren(header,body);racePanel.open=wasOpen;
 const openView=(v,rid=null)=>{if(identity()!==id||!isRacePage())return;if((v==='manage'||v==='review')&&(id!==HQ_OWNER||!isHQLeader(id)))return;racingView=v;reviewRaceId=rid;panelStamp='';renderRacePage(id,upcoming(id,Math.floor(Date.now()/1000)));};
 const back=(v='home')=>raceViewButton('Back',()=>openView(v));
 const compact=(label,fn)=>{const b=raceViewButton(label,fn);b.className='rrr-race-secondary';return b;};
 if(racingView==='home'){
  if(e){
   const info=el('p',e.name+' - '+new Date(e.start*1000).toISOString().slice(11,16)+' TCT');info.className='rrr-race-event';
   const settings=el('small',e.track+' | '+e.car+' | '+e.laps+(e.laps===1?' lap':' laps')+(fresh&&s.race?' | '+s.race.count+'/'+s.race.max+' drivers':' | '+(e.maxDrivers??100)+' max')+((e.fee??0)>0?' | $'+e.fee:'')+((e.minDrivers??2)!==2?' | '+e.minDrivers+' required':''));
   settings.className='rrr-race-discovery';body.append(info,settings);
   if(e.kind==='oneOff')body.append(el('small','One-off race; not league scoring'));if(e.prize)body.append(el('p','Host prize: '+e.prize));
   const discoveryNote=el('small',queryBusy?'Checking race...':locate?'Matching race available; verify and join manually.':prepare?'No matching race on checked list. Verify before creating.':fresh?s.note:s?'Race check expired; check again.':'Race not checked yet');
   discoveryNote.className='rrr-race-discovery';body.append(discoveryNote);
   const actions=el('div');actions.className='rrr-race-actions';const check=()=>{const current=upcoming(id,Math.floor(Date.now()/1000));if(identity()===id&&(prefs(id).enabled||isRacePage())&&isRacePage()&&current&&raceFingerprint(current)===raceFingerprint(e))void scanRace(id,current,true);};
   if(queryBusy){const busy=raceViewButton('Checking race...',()=>{},true);busy.disabled=true;actions.append(busy);}
   else if(locate){const [find,findStatus]=findRaceButton(id,e,s);find.textContent='Find league race';if(e.kind==='oneOff')find.textContent='Find race';actions.append(find,findStatus);}
   else if(prepare&&nativeForm){const fill=el('button','Fill race details'),status=el('small','Fills scheduled settings. Review every field before starting. No race is created.');fill.type='button';fill.className='rrr-race-primary';fill.onclick=()=>{try{if(identity()!==id||(!prefs(id).enabled&&!isRacePage())||document.hidden||!isRacePage()||queryBusy||discovery!==s||nativeRaceForm()!==nativeForm||!canPrepareRace(id,upcoming(id,Math.floor(Date.now()/1000)),s,Date.now())){status.textContent='Race check or form changed. Check race again before filling.';return;}const current=upcoming(id,Math.floor(Date.now()/1000)),basic=fillRaceBasics(nativeForm,current);status.textContent=basic.startsWith('Basic details filled.')?fillRaceExtras(nativeForm,current):basic;}catch{status.textContent='Form filling interrupted. Review all fields manually.';}};actions.append(fill,status);}
   else if(prepare){const create=racingLink();create.textContent='Prepare race';create.href=CREATE_URL;create.className='rrr-race-primary';create.onclick=ev=>{if(identity()!==id||(!prefs(id).enabled&&!isRacePage())||document.hidden||!isRacePage()||queryBusy||discovery!==s||!canPrepareRace(id,upcoming(id,Math.floor(Date.now()/1000)),s,Date.now())){ev.preventDefault();panelStamp='';renderRacePage(id,upcoming(id,Math.floor(Date.now()/1000)));}else {armFloat(id,e,s);watchFloat();}};actions.append(create);}
   else actions.append(raceViewButton('Check race',check,true));
   body.append(actions);
   if(!queryBusy&&(locate||prepare))body.append(compact('Recheck race',check));
   if(!queryBusy&&!locate&&!prepare&&s){const link=racingLink();link.className='rrr-race-secondary';link.textContent='Browse custom races';body.append(link);}
  }else body.append(el('p','No upcoming scheduled race available.'));
  const lower=el('div');lower.className='rrr-race-footer';lower.append(compact('League standings',()=>openView('standings')));
  if(owner){const pending=watch.filter(w=>!raceWatchAttention(w,now)).length;if(pending)lower.append(el('small',pending===1?'1 race tracked; waiting for results':pending+' races tracked; waiting for results'));
   if(!ruleReady)lower.append(el('small','Save scoring rules in Events to collect results.'));
   if(ready.length===1)lower.append(raceViewButton('Review result',()=>openView('review',ready[0].raceId),true));
   else if(ready.length>1)lower.append(raceViewButton('Review '+ready.length+' results',()=>openView('manage'),true));
   else if(attention.length)lower.append(raceViewButton('Review tracking issue',()=>openView('manage'),true));
   lower.append(compact('Manage results',()=>openView('manage')));
  }body.append(lower);body.append(el('small',e?.shared?'Shared faction schedule':sharedFresh(id,currentMonth)?.data.revision?'Shared racing connected; no upcoming shared race':'Local draft / shared schedule not available'));return;
 }
 if(racingView==='standings'){
  const header=el('div'),backButton=back();header.className='rrr-race-standings-title';backButton.className='rrr-race-standings-back';header.append(el('strong','League standings'),backButton);body.append(header);
  const monthNav=el('div');monthNav.className='rrr-race-season';const move=delta=>{const d=new Date(month+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+delta);seasonView=d.toISOString().slice(0,7);panelStamp='';renderRacePage(id,e);};const previous=raceViewButton('‹',()=>move(-1)),next=raceViewButton('›',()=>move(1));previous.setAttribute('aria-label','Previous');next.setAttribute('aria-label','Next');previous.disabled=month<=sharedMonthAt(now/1000-366*86400);next.disabled=month>=currentMonth;
  monthNav.append(previous,el('strong',new Date(month+'-01T00:00:00Z').toLocaleString('en-US',{month:'long',year:'numeric',timeZone:'UTC'})),next);body.append(monthNav);if(sharedRaceAccess(id)&&!sharedFresh(id,month))void sharedRead(id,month).then(r=>{if(r&&racingView==='standings'&&identity()===id){panelStamp='';renderRacePage(id,upcoming(id,Math.floor(Date.now()/1000)));}}).catch(()=>{});
  const snapshot=sharedCurrent(id,month),shown=snapshot?.data.revision?snapshot.data.results:localRecords,rows=raceStandings(shown,month),names=raceNames(id);const imported=shown.filter(x=>new Date(x.start*1000).toISOString().slice(0,7)===month).length,summary=el('small',imported+(imported===1?' race':' races')+(snapshot?.data.revision?(sharedFresh(id,month)?' shared':' shared · Last saved view'):' imported · Local only'));summary.className='rrr-race-standings-status';body.append(summary);if(owner)showRaceGaps(body,id,month);
  if(rows.length){const table=el('div');table.className='rrr-race-standings';table.setAttribute('role','table');table.setAttribute('aria-label','League standings');const head=el('div');head.className='rrr-race-rankrow rrr-race-rankhead';head.setAttribute('role','row');for(const [i,t] of ['#','Driver','Races','Wins','Pts'].entries()){const cell=el('span',t);cell.setAttribute('role','columnheader');if(i===0)cell.setAttribute('aria-label','Rank');head.append(cell);}table.append(head);for(const a of rows){const row=el('div');row.className='rrr-race-rankrow';row.setAttribute('role','row');if(a.id===id)row.classList.add('rrr-race-own');if(a.rank<=3)row.dataset.podium=String(a.rank);for(const [i,v] of [a.rank,names.get(a.id)||('#'+a.id),a.races,a.places[0],a.points].entries()){const cell=el('span',String(v));cell.className='rrr-race-cell';cell.setAttribute('role','cell');if(i===1)cell.classList.add('rrr-race-driver');if(i===4)cell.classList.add('rrr-race-points');row.append(cell);}table.append(row);}body.append(table);const copy=el('button','Copy standings');copy.type='button';copy.onclick=()=>{const text=['Renegade Racing League '+month+(snapshot?.data.revision?' (shared)':' (local pilot)'),...rows.map(x=>x.rank+'. '+(names.get(x.id)||'#'+x.id)+' — '+x.points+' pts')].join('\n');if(navigator.clipboard?.writeText)navigator.clipboard.writeText(text).then(()=>{copy.textContent='Copied';}).catch(()=>{copy.textContent='Copy unavailable';});};body.append(copy);}else body.append(el('p','No finished races imported for this season.'));
return;
 }
 if(racingView==='review'){
  const w=selected;body.append(back('manage'),el('strong',w.name+' - review result'),el('small',w.record.rows.length+' drivers. Confirm eligibility and captured scoring rules.'));
  if(Number.isSafeInteger(w.record.actualStart)&&w.record.actualStart!==w.start){body.append(el('small','Scheduled '+new Date(w.start*1000).toISOString().slice(11,19)+' TCT; actual '+new Date(w.record.actualStart*1000).toISOString().slice(11,19)+' TCT ('+(w.record.actualStart-w.start)+'s difference).'));}
  const drivers=raceNames(id);for(const v of w.record.rows)body.append(el('small',(drivers.get(v.id)||'#'+v.id)+' | '+(v.crash?'Crash':'Place '+v.place)+' | '+v.points+' pts'));
  const accept=raceViewButton('Add reviewed result',()=>{},true);accept.onclick=()=>{if(identity()!==id||!isHQLeader(id)||!watchEvent(id,w))return;const latest=raceWatches(id).find(x=>x.raceId===w.raceId&&x.state==='ready'&&x.fingerprint===w.fingerprint);if(!latest||!latest.record)return;if(!confirm('Add '+w.name+' ('+latest.record.rows.length+' drivers) using the captured scoring rules? Confirm driver eligibility before importing.'))return;patchRaceWatch(id,latest,{},latest.record);racingView='manage';reviewRaceId=null;panelStamp='';renderRacePage(id,upcoming(id,Math.floor(Date.now()/1000)));};body.append(accept);return;
 }
 body.id='rrr-race-manage';body.append(back(),el('strong','Manage results'),el('small','With Racing enabled, HQ checks finished races while Torn is open. Verified league results share automatically.'));renderPublishResults(body,id,localRecords);
 if(!ruleReady)body.append(el('small','Scoring rules not saved. Save them in Events.'));if(!catalogReady)body.append(el('small','Check race once to load the catalog.'));
 showRaceGaps(body,id);if(!watch.length)body.append(el('small','No results in the tracking queue.'));
 for(const w of watch){
  const line=el('div'),remove=raceViewButton('Remove from queue',()=>{});line.className='rrr-race-manage-row';line.append(el('p',w.name+' | #'+w.raceId),el('small',raceWatchNote(w,now)),remove);remove.onclick=()=>{if(identity()!==id||!isHQLeader(id)||!confirm('Remove this race from the queue? A later matching race check can track it again. Imported standings are unchanged.'))return;const data=raceData(id);data.recovery={...data.recovery,[w.start]:{paused:true}};data.watches=data.watches.filter(x=>x.raceId!==w.raceId);set('racingResults',data);panelStamp='';renderRacePage(id,upcoming(id,Math.floor(Date.now()/1000)));};
  if(w.state==='ready'&&w.record)line.append(raceViewButton('Review result',()=>openView('review',w.raceId),true));
  if(['pending','review','scheduled'].includes(w.state)&&now>=w.start*1000+raceWatchDelay&&now<=w.start*1000+raceWatchLifetime){
   const retry=raceViewButton('Retry now',()=>{},true),note=el('small','');
   retry.onclick=()=>{
    if(retryRaceWatch(id,w.raceId)){retry.disabled=true;note.textContent='Checking race #'+w.raceId+'...';}
    else note.textContent='Another check may be running. Try again shortly.';
   };
   line.append(retry,note);
  }
  body.append(line);
 }
 if(leagueEvent(e)&&!watch.some(w=>w.start===e.start&&w.name===e.name)){const label=el('label','Track scheduled race by ID'),input=el('input'),track=el('button','Track result'),status=el('small','');input.type='text';input.inputMode='numeric';input.placeholder='Race ID';const draftKey=id+':'+e.start+':'+e.name;input.value=watchDraft?.key===draftKey?watchDraft.value:s?.state==='matched'?String(s.race.id):'';input.oninput=()=>{watchDraft={key:draftKey,value:input.value};};label.append(input);track.type='button';track.onclick=()=>{const raw=input.value.trim();if(!/^[1-9]\d{0,11}$/.test(raw)){status.textContent='Enter the actual league race ID.';return;}status.textContent=trackRaceResult(id,e,Number(raw));if(status.textContent.startsWith('Result tracked')){panelStamp='';renderRacePage(id,e);}};body.append(label,el('small',e.name),track,status);}

 const edit=el('section'),field=el('input'),b=el('button','Check finished race'),status=el('p'),verify=el('button','Import reviewed race');edit.id='rrr-race-import';edit.append(el('strong','Import result by race ID'),el('small','Save league scoring rules first. Only import actual league races; imports stay on this device.'),field,b,status,verify);field.type='text';field.inputMode='numeric';field.placeholder='Race ID';b.type=verify.type='button';verify.disabled=true;let candidate=null;field.oninput=()=>{candidate=null;verify.disabled=true;status.textContent='';};
b.onclick=async()=>{const raw=field.value.trim(),rules=league(id).rules,epoch=generation,key=get('key','');if(!/^[1-9]\d{0,11}$/.test(raw)||!validRules(rules)){status.textContent='Enter a valid race ID and save scoring rules first.';return;}candidate=null;verify.disabled=true;b.disabled=true;edit.dataset.busy='true';try{const res=await api('/v2/racing/'+raw+'/race',key);if(identity()!==id||generation!==epoch||get('key','')!==key||!isRacePage()||!edit.isConnected||field.value.trim()!==raw)return;const rec=raceResult(res.race,rules),meta=raceRecord(res.race);if(!rec||!meta)throw Error();const month=new Date(rec.start*1000).toISOString().slice(0,7),plan=savedPlans(league(id))[month],prefix=plan?.prefix||'R3 league';if(events(id).some(e=>e.kind==='oneOff'&&e.name===rec.title)||rec.id!==Number(raw)||!rec.title.startsWith(prefix+' ')||!/^\d{2}-\d{2}-\d{2}$/.test(rec.title.slice(prefix.length+1))||meta.laps!==Number(plan?.laps??15)||meta.stock!==((plan?.restriction??'Stock')==='Stock')||meta.fee!==Number(plan?.fee??0))throw Error();candidate=rec;status.textContent=rec.title+' · '+rec.rows.length+' results · '+new Date(rec.start*1000).toISOString().slice(0,16)+' TCT. Confirm this is the official league race, vehicle and eligibility are correct, and these saved rules apply.';verify.disabled=false;}catch{status.textContent='No complete eligible result verified. Check ID, race completion and scoring evidence.';}finally{b.disabled=false;edit.dataset.busy='false';}};
verify.onclick=()=>{if(!candidate||identity()!==id||!isHQLeader(id)||!isRacePage())return;const list=raceStore(id);if(list.some(r=>r.id!==candidate.id&&r.title===candidate.title)){status.textContent='A result with this title exists. Resolve replacement before importing.';return;}if(list.some(r=>r.id===candidate.id)){status.textContent='Already imported; existing scoring retained.';return;}if(!confirm('Import '+candidate.title+' using the saved scoring rules?'))return;const data=raceData(id);set('racingResults',{...data,records:[...list,candidate],watches:data.watches.filter(w=>w.raceId!==candidate.id)});seasonView=new Date(candidate.start*1000).toISOString().slice(0,7);racingView='standings';panelStamp='';renderRacePage(id,e);};body.append(edit);renderHistoryBackfill(body,id);
}
function tick(force=false){
watchFloat();refreshSharedRacing();const id=identity();if(!id||(!prefs(id).enabled&&!isRacePage())){if(card||highlight||racePanel)clear();return;}
if(document.hidden||!safeBadgeLocation(location.pathname,location.search)){clearReminder();racePanel?.remove();racePanel=null;return;}
if(!isRacePage()&&racePanel){forgetRaceFindIntent();clearHighlight();racePanel.remove();racePanel=null;panelStamp='';}
if(!force&&Date.now()-tickAt<15000)return;tickAt=Date.now();
const now=Math.floor(Date.now()/1000),e=upcoming(id,now);
if(isRacePage()){if(card)clearReminder();if(highlight&&(!highlight.isConnected||!(canLocateRace(id,e,discovery,Date.now())))){clearHighlight();}const seeking=resumeRaceFind(id,e);renderRacePage(id,e);if(!seeking&&!historyDraft?.busy&&(prefs(id).enabled||id===HQ_OWNER)&&due(e,now,prefs(id).lead))void scanRace(id,e);if(!seeking&&!historyDraft?.busy)void pollRaceWatch(id);return;}
if(id===HQ_OWNER&&!historyDraft?.busy)void pollRaceWatch(id);
if(!due(e,now,prefs(id).lead)){clearReminder();return;}
void scanRace(id,e);clearHighlight();
if(seen(e,id)||document.getElementById('rrr-stack-preview')||document.querySelector('.rrr-oc')){if(card){card.remove();card=null;cardKey='';}return;}
const k=id+':'+e.start+':'+e.name;if(card&&cardKey===k&&card.isConnected)return;clearReminder();
card=el('aside');card.id='rrr-racing-reminder';cardKey=k;
card.style.cssText='position:fixed;z-index:9998;bottom:calc(env(safe-area-inset-bottom,0px) + 100px);left:50%;transform:translateX(-50%);width:min(85vw,340px);box-sizing:border-box;background:#202024;color:#f5f5f5;border:1px solid #53535a;border-radius:12px;padding:12px;font:14px/1.4 system-ui;box-shadow:0 4px 14px #0008;text-align:center';
const found=discovery?.key===id+':'+e.start+':'+e.name&&Date.now()-discovery.at<300000?discovery:null;const title=el('strong','Upcoming race'),info=el('div',e.name+' · '+new Date(e.start*1000).toISOString().slice(11,16)+' TCT'+(found?' · '+found.note+(found.race?' #'+found.race.id+' '+found.race.count+'/'+found.race.max:''):'')),link=racingLink(),dismiss=el('button','Dismiss');
if(canLocateRace(id,e,found,Date.now()))link.textContent='Open racing · #'+found.race.id;link.style.margin='4px';dismiss.type='button';dismiss.style.cssText='padding:9px;margin:4px;border:1px solid #53535a;border-radius:8px;background:#303036;color:white';
const done=()=>{if(identity()===id)mark(e,id);clearReminder();};link.onclick=()=>{if(canLocateRace(id,e,found,Date.now()))saveRaceFindIntent(id,found);done();};dismiss.onclick=done;card.append(title,info);if(e.prize)card.append(el('p','Host prize: '+e.prize));card.append(link,dismiss);document.body.append(card);
}
function racingLink(){const a=el('a','Open custom races');a.href=URL;a.className='rrr-race-link';a.style.cssText='display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;min-height:36px;padding:8px 10px;border:1px solid #666269;border-radius:8px;background:#29292e;color:#fff!important;text-decoration:none!important;font-weight:600;line-height:1.3;white-space:normal;text-align:center';return a;}
function renderSettings(parent){
const id=identity();if(!id)return;
const box=el('section');box.className='rrr-section';const row=el('div');row.className='rrr-row';
const caption=el('span','Racing league');caption.style.cssText='flex:1;min-width:0;overflow-wrap:break-word';caption.append(infoButton('Optional racing reminders. Off by default. Choose how long before a race to be reminded. No effect on performance scores. Race joining and creation remain manual.'));
const p=prefs(id),toggle=el('button',p.enabled?'ON':'OFF');toggle.type='button';toggle.setAttribute('aria-pressed',String(p.enabled));
toggle.onclick=()=>{if(identity()!==id)return;save(id,{...prefs(id),enabled:!prefs(id).enabled});clear();render();tick(true);};
const controls=el('div');controls.style.cssText='display:flex;align-items:center;justify-content:flex-end;gap:4px;flex-shrink:0';
if(p.enabled){
const select=el('select');select.style.cssText='font:inherit;color:#f5f5f5;background:#242424;border:1px solid #414141;border-radius:8px;min-height:32px;padding:4px;box-sizing:border-box;max-width:100%';select.title='Time before race';select.setAttribute('aria-label','Racing reminder lead time');
for(const lead of leads){const o=el('option',lead===30?'30 min':lead/60+'h');o.value=String(lead);select.append(o);}select.value=String(p.lead);
select.onchange=()=>{if(identity()!==id)return;save(id,{...prefs(id),lead:Number(select.value)});tick(true);};controls.append(select);
}
controls.append(toggle);row.append(caption,controls);box.append(row);parent.append(box);
if(!p.enabled)return;
const e=upcoming(id,Math.floor(Date.now()/1000));
if(e){box.append(el('p',e.name+' · '+new Date(e.start*1000).toISOString().slice(0,16).replace('T',' ')+' TCT'),el('small',e.track+' · '+e.laps+' laps · '+e.car));box.append(racingLink());}else box.append(el('small','No upcoming race available.'));
}
function renderSingleRace(box){
const id=identity();if(!id)return;
const ownerAllowed=()=>identity()===id;
const canLeague=()=>id===HQ_OWNER&&isHQLeader(id);
if(singleForm?.id!==id||singleForm?.epoch!==generation){
const defaults={date:'',time:'01:00',name:'',track:'Docks',car:'Stock Trident',laps:'15',maxDrivers:'100',minDrivers:'2',fee:'0',password:'',kind:canLeague()?'league':'oneOff',offerPrize:'no',prize:''};
const saved=get('racingForm',null), values={...defaults};
if(saved?.id===id)for(const k of Object.keys(defaults))if(typeof saved.values?.[k]==='string')values[k]=saved.values[k];
if(!canLeague()||!['league','oneOff'].includes(values.kind))values.kind='oneOff';if(!['yes','no'].includes(values.offerPrize))values.offerPrize='no';values.prize=values.prize.slice(0,500);
singleForm={id,epoch:generation,values,auto:saved?.id===id?saved.auto!==false:true,node:null,saving:false};
}
const state=singleForm;
if(!ownerAllowed())return;
if(!canLeague()&&state.values.kind==='league'){singleForm=null;return renderSingleRace(box);}
if(state.node){state.refreshList();box.append(state.schedule,state.node);renderSharedOneOffs(box,id);return;}
const draft=el('details');state.node=draft;draft.className='rrr-draft';draft.style.cssText='max-width:100%;box-sizing:border-box;overflow:hidden';draft.append(el('summary','Set up a race'),el('small','Local draft only. Create the race in Torn manually; copy an announcement to invite others.'));
const allowed=()=>ownerAllowed()&&state===singleForm&&state.epoch===generation;
const fields={},msg=el('small'),button=el('button','Save local race'),schedule=el('section'),list=el('details'),scheduleStatus=el('small');state.schedule=schedule;schedule.className='rrr-section';schedule.append(list,scheduleStatus);schedule.hidden=true;
const generatedName=date=>{if(!/^20\d{2}-\d{2}-\d{2}$/.test(date))return '';const ms=Date.parse(date+'T00:00:00Z');if(!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==date)return '';const prefix=state.values.kind==='oneOff'?'R3 race '+id:(savedPlans(league(id))[date.slice(0,7)]?.prefix?.trim()||'R3 league');return prefix+' '+date.slice(2);};
const persist=()=>{if(!allowed())return;const value={id,values:{...state.values},auto:state.auto};if(JSON.stringify(get('racingForm',null))!==JSON.stringify(value))set('racingForm',value);};
function edit(k,v){
if(!allowed()||state.saving)return;
state.values[k]=v;
if(k==='name')state.auto=!v.trim()||v===generatedName(state.values.date);
if(k==='date'||k==='kind'){if(state.auto){state.values.name=generatedName(state.values.date);fields.name.value=state.values.name;}}
if(k==='offerPrize')prizeLabel.hidden=v!=='yes';msg.textContent='';persist();
}
const prizeLabel=el('label','Prize details (up to 500 characters)');
if(canLeague()){const l=el('label','Race type'),select=el('select');for(const [v,t] of [['league','League race'],['oneOff','One-off race']]){const opt=el('option',t);opt.value=v;select.append(opt);}select.value=state.values.kind;fields.kind=select;select.onchange=()=>edit('kind',select.value);l.append(select);draft.append(l);}
for(const [key,label,type] of [['date','Date (TCT)','date'],['time','Start time (24-hour TCT)','text'],['name','Race name','text'],['track','Track','text'],['car','Vehicle / restrictions','text'],['laps','Laps','number'],['maxDrivers','Maximum drivers','number'],['minDrivers','Required drivers','number'],['fee','Entry fee','number'],['password','Race password (optional)','text']]){
const input=el(key==='track'||key==='car'?'select':'input');if(key==='track'||key==='car'){const choices=key==='track'?tracks:cars.flatMap(c=>['Stock '+c,c]);for(const v of choices){const opt=el('option',v);opt.value=v;input.append(opt);}}else input.type=type;
input.style.cssText='width:100%;min-width:0;max-width:100%;box-sizing:border-box;background:#242424;color:#f5f5f5;border:1px solid #444;border-radius:8px;padding:8px;font:inherit';
input.value=state.values[key];if(type==='text')input.maxLength=80;if(key==='laps'){input.min=1;input.max=100;}
if(key==='time'){input.placeholder='HH:MM';input.maxLength=5;input.pattern='(?:[01][0-9]|2[0-3]):[0-5][0-9]';}
if(key==='date')input.style.cssText+=';appearance:none;-webkit-appearance:none';
fields[key]=input;input.oninput=input.onchange=()=>{if(state.values[key]!==input.value)edit(key,input.value);};const l=el('label',label);l.append(input);draft.append(l);
}
const offer=el('select'),offerLabel=el('label','Offer a prize?');for(const [v,t] of [['no','No'],['yes','Yes']]){const opt=el('option',t);opt.value=v;offer.append(opt);}offer.value=state.values.offerPrize;fields.offerPrize=offer;offer.onchange=()=>edit('offerPrize',offer.value);offerLabel.append(offer);draft.append(offerLabel);
const prize=el('textarea');prize.maxLength=500;prize.rows=4;prize.placeholder='1st: 3 Xanax; 2nd: 2 Xanax; 3rd: 1 Xanax';prize.style.cssText='width:100%;max-width:100%;box-sizing:border-box;background:#242424;color:#f5f5f5;border:1px solid #444;border-radius:8px;padding:8px;font:inherit';prize.value=state.values.prize;fields.prize=prize;prize.oninput=prize.onchange=()=>edit('prize',prize.value);prizeLabel.append(prize);prizeLabel.hidden=offer.value!=='yes';draft.append(prizeLabel);
button.type='button';
async function writeSchedule(next,success){
const epoch=generation,key=get('key',''),value={id,events:next};
state.saving=true;button.disabled=true;for(const field of Object.values(fields))field.disabled=true;
try{set('racingDraft',value);await nativeQueue;if(!allowed()||epoch!==generation||key!==get('key',''))return;
const stored=native?await native.get('rrr.racingDraft',null):get('racingDraft',null);
if(!allowed()||epoch!==generation||key!==get('key',''))return;
if(nativeFailed||stored?.id!==id||JSON.stringify(stored.events)!==JSON.stringify(next))throw Error('Save could not be confirmed. Check the local schedule before retrying.');
msg.textContent=success;scheduleStatus.textContent=success;state.refreshList();render();tick(true);
}catch(e){msg.textContent=e.message||'Could not save. Check the local schedule before retrying.';scheduleStatus.textContent=msg.textContent;schedule.hidden=false;}finally{state.saving=false;button.disabled=false;for(const field of Object.values(fields))field.disabled=false;}
}
button.onclick=async()=>{if(!allowed()||state.saving)return;
for(const [k,field] of Object.entries(fields))if(state.values[k]!==field.value)edit(k,field.value);
const time=state.values.time.trim(),date=state.values.date;if(!state.values.name.trim()&&state.auto&&generatedName(date)){state.values.name=generatedName(date);fields.name.value=state.values.name;}if(!/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(time)){msg.textContent='Enter start time as HH:MM (24-hour TCT).';return;}
const e={start:Date.parse(date+'T'+time+':00Z')/1000,name:state.values.name.trim(),track:state.values.track.trim(),car:state.values.car.trim(),laps:Number(state.values.laps),maxDrivers:Number(state.values.maxDrivers),minDrivers:Number(state.values.minDrivers),fee:Number(state.values.fee),password:state.values.password};
if(!generatedName(date)||!valid(e)||!tracks.includes(e.track)||!cars.flatMap(c=>['Stock '+c,c]).includes(e.car)||e.start<=Date.now()/1000){msg.textContent='Choose a future TCT date/time, race name and valid race settings.';return;}
const kind=state.values.kind==='league'&&canLeague()?'league':'oneOff',prizeText=state.values.offerPrize==='yes'?state.values.prize.trim():'';
if(state.values.offerPrize==='yes'&&(!prizeText||prizeText.length>500)){msg.textContent='Enter prize details (1–500 characters) or switch prizes off.';return;}
if(kind==='oneOff'&&['R3 league',...Object.values(savedPlans(league(id))).map(p=>p.prefix)].some(p=>p&&e.name.toLowerCase().startsWith(p.toLowerCase()+' '))){msg.textContent='Choose a one-off race name distinct from the league title.';return;}
if(kind==='oneOff')e.kind='oneOff';if(prizeText){e.prize=prizeText;e.hostId=id;}
const existing=events(id),same=existing.filter(x=>x.start===e.start),conflict=existing.some(x=>x.start!==e.start&&x.start>Date.now()/1000&&x.name===e.name);
if(conflict){msg.textContent='A race with that name already exists at a different time. Edit or delete that draft first.';return;}
if(same.some(x=>(x.kind==='oneOff')!==(kind==='oneOff'))){msg.textContent='A different race type is already scheduled at this time. Choose another time.';return;}
if(same.length&&!confirm('Replace the existing local race at this TCT date/time? Other races will remain.'))return;
const next=existing.filter(x=>x.start!==e.start);
if(next.filter(x=>valid(x)&&x.start>Date.now()/1000).length>=366){msg.textContent='Limit of 366 upcoming local drafts.';return;}
persist();await writeSchedule([...next,e],e.name+' saved locally. Other races unchanged.');
};
let listStamp=null;const openMonths=new Set();
function raceCard(x,heading){
const r=el('div');r.className='rrr-draft rrr-race-event-card';r.style.cssText='margin:6px 0;display:flex;flex-direction:column;gap:6px;overflow-wrap:anywhere';
if(heading){const h=el('small',heading);h.style.cssText='color:#ff909d;font-weight:700;letter-spacing:.02em';r.append(h);}
const title=el('strong',x.name);title.style.cssText='display:block;line-height:1.35';r.append(title,el('p',new Date(x.start*1000).toISOString().slice(0,16).replace('T',' ')+' TCT'),el('small',x.track+' · '+x.laps+' laps · '+x.car));
if(x.kind==='oneOff')r.append(el('small','One-off race · not league scoring'));if(x.prize)r.append(el('p','Host prize: '+x.prize));
const actions=el('div');actions.style.cssText='display:flex;flex-wrap:wrap;gap:6px;align-items:center';const remove=el('button','Delete local draft'),copy=el('button','Copy announcement'),link=racingLink();remove.type=copy.type='button';
remove.onclick=async()=>{if(!allowed()||state.saving||(!canLeague()&&x.kind!=='oneOff')||!confirm('Delete only '+x.name+' from local drafts?'))return;await writeSchedule(events(id).filter(y=>y.start!==x.start),x.name+' deleted locally.');};
copy.onclick=()=>{if(!allowed())return;const announcement=[x.name,new Date(x.start*1000).toISOString().slice(0,16).replace('T',' ')+' TCT',x.track+' · '+x.car+' · '+x.laps+' laps',(x.maxDrivers??100)+' maximum drivers · $'+(x.fee??0)+' entry fee',x.prize?'Prizes offered by host #'+x.hostId+': '+x.prize:'','Check Torn custom races to join.'].filter(Boolean).join('\n');const manualCopy=()=>{const manual=el('textarea');manual.value=announcement;manual.readOnly=true;r.append(manual);manual.select?.();copy.textContent='Select and copy';};if(navigator.clipboard?.writeText)navigator.clipboard.writeText(announcement).then(()=>{copy.textContent='Copied';}).catch(manualCopy);else manualCopy();};
actions.append(link,copy,remove);if(x.kind==='oneOff'&&sharedRaceAccess(id)){const publish=el('button','Share race'),status=el('small');publish.type='button';publish.onclick=()=>shareOneOff(id,x,status,publish);actions.append(publish,status);}r.append(actions);return r;
}
state.refreshList=()=>{const upcoming=events(id).filter(x=>valid(x)&&x.start>Date.now()/1000&&(canLeague()||x.kind==='oneOff')).sort((a,b)=>a.start-b.start),stamp=JSON.stringify(upcoming);if(stamp===listStamp)return;listStamp=stamp;list.replaceChildren();
schedule.hidden=!upcoming.length&&!scheduleStatus.textContent;if(!upcoming.length)return;
list.append(el('summary','Manage local race drafts ('+upcoming.length+')'),el('small','Device copies. Deleting a draft leaves shared races unchanged.'));
const first=upcoming[0],special=upcoming.find(x=>x.kind==='oneOff');list.append(raceCard(first,'Next local draft'));
if(special&&special!==first)list.append(raceCard(special,'🏆 Next one-off race'));
const groups=new Map();for(const x of upcoming){if(x===first||x===special)continue;const month=new Date(x.start*1000).toISOString().slice(0,7);if(!groups.has(month))groups.set(month,[]);groups.get(month).push(x);}
for(const [month,races] of groups){const group=el('details'),summary=el('summary',new Date(month+'-01T00:00:00Z').toLocaleString('en-US',{month:'long',year:'numeric',timeZone:'UTC'})+' · '+races.length+' more '+(races.length===1?'race':'races')),content=el('div');group.className='rrr-draft';group.style.margin='6px 0';group.append(summary,content);list.append(group);let populated=false;const populate=()=>{if(populated)return;populated=true;for(const x of races)content.append(raceCard(x,''));};group.open=openMonths.has(month);if(group.open)populate();group.ontoggle=()=>{if(group.open){openMonths.add(month);populate();}else openMonths.delete(month);};}
};
draft.append(button,msg);state.refreshList();box.append(schedule,draft);renderSharedOneOffs(box,id);
}
let singleForm=null;
renderSettings.eventSetup=renderSingleRace;
renderSettings.editing=()=>Boolean(singleForm?.node?.isConnected&&singleForm.id===identity()&&singleForm.epoch===generation&&singleForm.node.contains(document.activeElement)&&['INPUT','SELECT','TEXTAREA'].includes(document.activeElement?.tagName));

const tracks=['Uptown','Withdrawal','Underdog','Parkland','Docks','Commerce','Two Islands','Industrial','Vector','Mudpit','Hammerhead','Sewage','Meltdown','Speedway','Stone Park','Convict'];
const cars=['Alpha Milano 156','Bavaria M5','Bavaria X5','Bavaria Z8','Bedford Nova','Bedford Racer','Chevalier CVR','Chevalier CZ06','Coche Basurero','Colina Tanprice','Cosmos EX','Çagoutte 10-6','Dart Rampager','Echo Quadrato','Echo R8','Echo S3','Echo S4','Edomondo ACD','Edomondo IR','Edomondo Localé','Edomondo NSX','Edomondo S2','Invader H3','Knight Firebrand','Lambrini Torobravo','Limoen Saxon','Lolo 458','Mercia SLR','Nano Cavalier','Nano Pioneer','Oceania SS','Papani Colé','Stormatti Casteon','Sturmfahrt 111','Stålhög 860','Tabata RM2','Trident','Tsubasa Impressor','Veloria LFA','Verpestung Insecta','Verpestung Sport','Vita Bravo','Volt GT','Volt MNG','Volt RS','Weston Marlin 177','Wington GGU','Yotsuhada EVX','Zaibatsu GT-R','Zaibatsu Macro'].sort();
const defaultRules=()=>({start:1,noStart:0,first:6,second:4,third:3,fourth:2,fifth:1,other:0,dnf:0,crash:0,topPct:10,topBonus:2,nextPct:25,nextBonus:1});
const ruleNames={start:'Starting points',noStart:'Joined but did not start',first:'1st place bonus',second:'2nd place bonus',third:'3rd place bonus',fourth:'4th place bonus',fifth:'5th place bonus',other:'Other finish bonus',dnf:'DNF adjustment',crash:'Confirmed crash adjustment',topPct:'Top tier (%)',topBonus:'Top tier bonus',nextPct:'Second tier (%)',nextBonus:'Second tier bonus'};
function validRules(r){return Object.keys(defaultRules()).every(k=>Number.isInteger(r?.[k])&&Math.abs(r[k])<=1000)&&r.topPct>=0&&r.nextPct<=100&&r.topPct<=r.nextPct;}
function scoreRace(r,status,place,starters){
if(!validRules(r)||!['noStart','finish','dnf','crash'].includes(status)||!Number.isInteger(starters)||starters<0)return null;
if(status==='noStart')return r.noStart;
if(starters<1)return null;
if(status==='dnf'||status==='crash')return r.start+r.dnf+(status==='crash'?r.crash:0);
if(!Number.isInteger(place)||place<1||place>starters)return null;
const bonus=r[['first','second','third','fourth','fifth'][place-1]||'other'];
return r.start+bonus+(place<=Math.floor(starters*r.topPct/100)?r.topBonus:place<=Math.floor(starters*r.nextPct/100)?r.nextBonus:0);
}
const defaultPlan=()=>({month:new Date(Date.now()).toISOString().slice(0,7),time:'01:00',prefix:'R3 league',track:'Docks',rotation:'Rotate tracks',vehicle:'Trident',restriction:'Stock',laps:'15',maxDrivers:'100',minDrivers:'2',fee:'0',password:'',excluded:''});
const league=id=>{const s=get('racingLeague',null);return s?.id===id?s:{};};
const validMonth=m=>typeof m==='string'&&/^20\d{2}-(0[1-9]|1[0-2])$/.test(m);
function savedPlans(s){const out={};if(validMonth(s?.plan?.month))out[s.plan.month]={...s.plan};for(const [m,p] of Object.entries(s?.plansByMonth||{}))if(validMonth(m)&&p?.month===m)out[m]={...p};return out;}
function mergeSavedPlan(s,id,p){return {...s,id,plan:{...p},plansByMonth:{...savedPlans(s),[p.month]:{...p}}};}
function switchPlan(state,m){const old=state.plan;if(m===old.month)return;state.monthEdits??={};if(validMonth(old.month))state.monthEdits[old.month]={...old};if(!validMonth(m)){state.plan={...old,month:m};return;}const found=state.monthEdits[m]||state.savedMonths?.[m];state.plan=found?{...defaultPlan(),...found,month:m}:{...old,month:m,excluded:''};}
function selectedMonthEvent(e,m,now){return e?.leagueMonth===m&&Number.isFinite(e.start)&&e.start>now&&new Date(e.start*1000).toISOString().slice(0,7)===m;}
function planMonth(p,existing,now){
if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(p.month)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(p.time)||!tracks.includes(p.track)||!cars.includes(p.vehicle)||!['Stock','Upgrades allowed'].includes(p.restriction)||!['Rotate tracks','Same track'].includes(p.rotation)||!p.prefix.trim()||p.prefix.trim().length>65||!/^\d+$/.test(p.laps)||Number(p.laps)<1||Number(p.laps)>100||p.password.length>80||!raceCapacity({maxDrivers:Number(p.maxDrivers??100),minDrivers:Number(p.minDrivers??2)})||!raceFee({fee:Number(p.fee??0)}))throw Error('Check month, time, title and race settings.');
const exclusions=new Set(p.excluded.split(/[\s,;]+/).filter(Boolean));
for(const d of exclusions){const ms=Date.parse(d+'T00:00:00Z');if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==d||!d.startsWith(p.month+'-'))throw Error('Excluded dates must be valid YYYY-MM-DD dates in the chosen month.');}
const kept=existing.filter(e=>!selectedMonthEvent(e,p.month,now));
const race=[],skipped=[];let n=0;
for(let d=1;d<=31;d++){const date=p.month+'-'+String(d).padStart(2,'0'),start=Date.parse(date+'T'+p.time+':00Z')/1000;if(!Number.isFinite(start)||new Date(start*1000).toISOString().slice(0,10)!==date)continue;
if(start<=now)continue;
if(exclusions.has(date)){skipped.push(date+' · excluded');continue;}
if(kept.some(e=>e.start===start)){skipped.push(date+' · existing race kept');continue;}
const track=tracks[(tracks.indexOf(p.track)+(p.rotation==='Rotate tracks'?n:0))%tracks.length];n++;
race.push({start,name:p.prefix.trim()+' '+date.slice(2),track,car:(p.restriction==='Stock'?'Stock ':'')+p.vehicle,laps:Number(p.laps),maxDrivers:Number(p.maxDrivers??100),minDrivers:Number(p.minDrivers??2),fee:Number(p.fee??0),password:p.password,leagueMonth:p.month});
}
if(kept.filter(e=>valid(e)&&e.start>now).length+race.length>366)throw Error('Limit of 366 upcoming local races. Remove some first.');
return {race,skipped,all:[...kept,...race],replaced:existing.filter(e=>selectedMonthEvent(e,p.month,now)).length};
}
let plannerEdits=null,plannerNode=null;
function renderPlanner(parent){
const id=identity(),allowed=()=>identity()===id&&id===HQ_OWNER&&isHQLeader(id);if(!allowed())return;
const saved=league(id);
if(plannerEdits?.id!==id||plannerEdits?.epoch!==generation){plannerNode=null;plannerEdits={id,epoch:generation,plan:{...defaultPlan(),...saved.plan},savedMonths:savedPlans(saved),monthEdits:{},status:'',preview:null,saving:false,rules:validRules(saved.rules)?{...saved.rules}:defaultRules()};}
if(plannerNode){parent.append(plannerNode);return;}
const state=plannerEdits,box=el('details');plannerNode=box;box.className='rrr-draft';box.append(el('summary','Racing league planner (owner test)'),el('small','Local drafts only. No races are created or shared automatically.'));
const control=(parent,label,key,value,options,type='text',change)=>{const l=el('label',label),i=el(options?'select':'input');i.style.cssText='width:100%;min-width:0;max-width:100%;box-sizing:border-box;background:#242424;color:#f5f5f5;border:1px solid #444;border-radius:8px;padding:8px;font:inherit';if(options){for(const v of options){const o=el('option',v);o.value=v;i.append(o);}}else i.type=type;i.value=String(value);i.oninput=i.onchange=()=>change(key,i.value);l.append(i);parent.append(l);return i;};
const fields=[['month','Month (YYYY-MM)'],['time','Start time (24-hour TCT)'],['prefix','Race name prefix'],['rotation','Track schedule',['Rotate tracks','Same track']],['track','Starting / fixed track',tracks],['vehicle','Vehicle',cars],['restriction','Restrictions',['Stock','Upgrades allowed']],['laps','Laps',null,'number'],['maxDrivers','Maximum drivers',null,'number'],['minDrivers','Required drivers',null,'number'],['fee','Entry fee',null,'number'],['password','Race password (optional)']];
const output=el('div'),preview=el('button','Preview month'),commit=el('button','Save local schedule'),fieldControls={};preview.type=commit.type='button';commit.disabled=state.saving;
const showOutput=()=>{output.replaceChildren();if(state.status)output.append(el('p',state.status));const result=state.preview;if(!result)return;output.append(el('p',result.race.length+' races · '+result.skipped.length+' skipped · '+result.replaced+' upcoming generated drafts replaced'));for(const e of result.race)output.append(el('small',new Date(e.start*1000).toISOString().slice(0,16).replace('T',' ')+' TCT · '+e.track+' · '+e.maxDrivers+' slots'));for(const x of result.skipped)output.append(el('small',x));};
const dateBox=el('details'), dateSummary=el('summary'), calendar=el('div');
dateBox.append(dateSummary,calendar);
dateBox.open=Boolean(state.calendarOpen);dateBox.ontoggle=()=>{state.calendarOpen=dateBox.open;};
function renderCalendar(){
 const month=state.plan.month, validMonth=/^\d{4}-(0[1-9]|1[0-2])$/.test(month);
 const selected=new Set(String(state.plan.excluded||'').split(/[\s,;]+/).filter(Boolean));
 dateSummary.textContent='Exclude dates';
 calendar.replaceChildren();
 if(!validMonth){calendar.append(el('small','Enter a valid month above first.'));return;}
 const first=new Date(month+'-01T00:00:00Z');
 if(!Number.isFinite(first.getTime()))return;
 const year=first.getUTCFullYear(), monthIndex=first.getUTCMonth(), last=new Date(first.getTime());last.setUTCMonth(monthIndex+1,0);
 calendar.append(el('strong',selected.size+' excluded · '+first.toLocaleString('en-US',{month:'long',year:'numeric',timeZone:'UTC'})),el('small','Tap days to exclude them. Red days will be skipped.'));
 const grid=el('div');grid.style.cssText='display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px;max-width:100%;margin:8px 0;';
 for(const day of ['Su','Mo','Tu','We','Th','Fr','Sa']){const label=el('small',day);label.style.textAlign='center';grid.append(label);}
 for(let i=0;i<first.getUTCDay();i++)grid.append(el('span'));
 for(let d=1;d<=last.getUTCDate();d++){
  const date=month+'-'+String(d).padStart(2,'0'), b=el('button',String(d));b.type='button';
  b.setAttribute('aria-label',date);b.setAttribute('aria-pressed',String(selected.has(date)));
  const excluded=selected.has(date);b.textContent=excluded?String(d)+' ×':String(d);b.setAttribute('aria-label',date+(excluded?' excluded':' included'));
  b.style.cssText='margin:0;padding:6px 0;min-width:0;min-height:36px;border-radius:6px;font:inherit;';
  for(const [k,v] of Object.entries(excluded?{'background':'#a31627','color':'#fff','border':'2px solid #ff596c','text-decoration':'line-through','font-weight':'700'}:{'background':'#242424','color':'#fff','border':'1px solid #555','text-decoration':'none','font-weight':'400'}))b.style.setProperty(k,v,'important');
  b.onclick=()=>{if(!allowed())return;if(selected.has(date))selected.delete(date);else selected.add(date);updatePlan('excluded',[...selected].sort().join(', '));};grid.append(b);
 }
 const clear=el('button','Clear dates'),done=el('button','Done');clear.type=done.type='button';clear.onclick=()=>{if(allowed())updatePlan('excluded','');};done.onclick=()=>{dateBox.open=false;state.calendarOpen=false;};
 calendar.append(grid,clear,done);
}
function updatePlan(k,v){
 if(state.saving||!allowed())return;
 if(k==='month'){if(v===state.plan.month)return;switchPlan(state,v);for(const [key,input] of Object.entries(fieldControls))if(key!=='month')input.value=String(state.plan[key]??'');}
 else {if(state.plan[k]===v)return;state.plan[k]=v;}
 state.preview=null;state.status='';commit.disabled=false;showOutput();if(k==='month'||k==='excluded')renderCalendar();
}
for(const [k,l,o,t] of fields)fieldControls[k]=control(box,l,k,state.plan[k],o,t,updatePlan);
box.append(dateBox);renderCalendar();showOutput();
preview.onclick=()=>{if(!allowed()||state.saving)return;try{state.preview=planMonth(state.plan,events(id),Date.now()/1000);state.status='Preview for '+state.plan.month+' — other months unchanged.';}catch(e){state.preview=null;state.status=e.message;}showOutput();};
commit.onclick=async()=>{if(!allowed()||state.saving)return;const epoch=generation,key=get('key',''),p={...state.plan};try{
const result=planMonth(p,events(id),Date.now()/1000);
if(result.replaced>0&&!confirm('Replace '+result.replaced+' upcoming generated races for '+p.month+' ONLY? All other months and completed races will remain.'))return;
state.saving=true;commit.disabled=true;preview.disabled=true;for(const input of Object.values(fieldControls))input.disabled=true;
state.preview=null;state.status='Saving '+p.month+'…';showOutput();
const draft={id,events:result.all},meta=mergeSavedPlan(league(id),id,p);
set('racingDraft',draft);set('racingLeague',meta);
await nativeQueue;
if(!allowed()||epoch!==generation||key!==get('key',''))return;
const persisted=native?await native.get('rrr.racingDraft',null):get('racingDraft',null),settings=native?await native.get('rrr.racingLeague',null):get('racingLeague',null);
if(!allowed()||epoch!==generation||key!==get('key',''))return;
if(nativeFailed||persisted?.id!==id||JSON.stringify(persisted.events)!==JSON.stringify(draft.events)||settings?.id!==id||JSON.stringify(savedPlans(settings)[p.month])!==JSON.stringify(p))throw Error('Save could not be confirmed. Refresh and check the selected month before retrying.');
state.savedMonths=savedPlans(settings);state.monthEdits[p.month]={...p};state.status=p.month+' saved: '+result.race.length+' generated races. All other months unchanged.';showOutput();if(singleForm?.id===id&&singleForm.epoch===generation)singleForm.refreshList?.();tick(true);
}catch(e){state.status=e.message||'Save failed. Check your schedule before retrying.';state.preview=null;showOutput();}finally{state.saving=false;commit.disabled=false;preview.disabled=false;for(const input of Object.values(fieldControls))input.disabled=false;}};
box.append(preview,output,commit);
const scoring=el('details');scoring.append(el('summary','League scoring'),el('small','Place bonuses are added to starting points. Crash adjustment is added to ordinary DNF points, only for confirmed crashes. Percentage bonuses apply exclusively to finishers and use the number of starters. These rules are for racing only.'));
const sample=el('p'),message=el('small');const updateSample=()=>{const r=state.rules;sample.textContent=validRules(r)?'Base totals: 1st '+(r.start+r.first)+' · 2nd '+(r.start+r.second)+' · 3rd '+(r.start+r.third)+' · 4th '+(r.start+r.fourth)+' · 5th '+(r.start+r.fifth)+' · DNF '+(r.start+r.dnf)+' · Crash '+(r.start+r.dnf+r.crash):'Enter valid whole-number points and percentage tiers.';};
for(const [k,l] of Object.entries(ruleNames))control(scoring,l,k,state.rules[k],null,'number',(key,v)=>{state.rules[key]=v.trim()===''?null:Number(v);updateSample();});
updateSample();const saveRules=el('button','Save scoring rules'),reset=el('button','Reset to standard rules');saveRules.type=reset.type='button';
saveRules.onclick=()=>{if(!allowed())return;if(!validRules(state.rules)){message.textContent='Use whole numbers from -1000 to 1000; tiers must be ordered from 0 to 100%.';return;}set('racingLeague',{...league(id),id,rules:{...state.rules}});message.textContent='Local scoring rules saved.';};
reset.onclick=()=>{if(!allowed()||state.saving)return;state.rules=defaultRules();plannerNode=null;render();};scoring.append(sample,saveRules,reset,message,el('small','Tie-break: most wins, then seconds through fifths, then race-off. Results can be reviewed and imported locally on the racing page.'));box.append(scoring);parent.append(box);sharedMonthControls(box,id,state);renderRacingGuestControls(box,id);
}
let shareBusy=false,shareRevision=null;
function shareControls(box,id,state){
const section=el('details'),open=el('button','Open shared scheduling');
section.append(el('summary','Shared schedule (owner test)'),open);box.append(section);
open.type='button';open.onclick=()=>{
try{
const load=el('button','Load shared revision'),publish=el('button','Publish saved month'),note=el('p');
load.type=publish.type='button';publish.disabled=true;
const auth=()=>identity()===id&&id===HQ_OWNER&&isHQLeader(id)&&get('hqToken','');
const endpoint=HQ_URL.replace('/report','/racing');
const active=(token,epoch,month)=>auth()===token&&generation===epoch&&state.plan.month===month;
load.onclick=async()=>{
if(shareBusy||!auth())return;
const token=auth(),epoch=generation,month=state.plan.month;
if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)){note.textContent='Choose a valid month first.';return;}
shareBusy=true;shareRevision=null;publish.disabled=true;note.textContent='Loading…';
try{
const r=await hqRequest('GET',token,undefined,endpoint+'?month='+month);
if(!active(token,epoch,month))return;
if(r.month!==month||!Number.isSafeInteger(r.revision)||r.revision<0||!Array.isArray(r.events)||r.events.length>60||!r.events.every(valid))throw Error();
shareRevision={id,token,epoch,month,revision:r.revision};
note.textContent='Revision '+r.revision+' · '+r.events.length+' races. Publish replaces future races only.';publish.disabled=false;
}catch{note.textContent='Shared schedule unavailable. Local drafts unchanged.';}finally{shareBusy=false;}
};
publish.onclick=async()=>{
const a=shareRevision;if(shareBusy||!a||!active(a.token,a.epoch,a.month))return;
try{
const s=league(id);if(s.plan?.month!==a.month||!validRules(s.rules))throw Error('Save local schedule and scoring rules first.');
const now=Date.now()/1000;
const future=events(id).filter(e=>valid(e)&&e.start>now&&new Date(e.start*1000).toISOString().slice(0,7)===a.month).map(e=>({start:e.start,name:e.name,track:e.track,car:e.car,laps:e.laps,password:e.password}));
if(!future.length)throw Error('No upcoming saved races. Nothing published.');
if(!confirm('Publish '+future.length+' upcoming races for '+a.month+'? This replaces the shared upcoming schedule.'))return;
if(!active(a.token,a.epoch,a.month))return;
shareBusy=true;shareRevision=null;publish.disabled=true;note.textContent='Publishing…';
try{
const r=await hqRequest('POST',a.token,{month:a.month,expectedRevision:a.revision,rules:s.rules,events:future},endpoint);
if(!active(a.token,a.epoch,a.month))return;
if(r.accepted!==true||r.month!==a.month||r.revision!==a.revision+1)throw Error();
note.textContent='Published revision '+r.revision+'.';
}catch{note.textContent='Publish not confirmed. Reload revision before retrying.';}finally{shareBusy=false;}
}catch(e){note.textContent=e.message||'Check your saved drafts.';}
};
section.replaceChildren(el('summary','Shared schedule (owner test)'),el('small','Save your month and scoring rules, then load the revision before publishing. No automatic race actions.'),load,publish,note);
}catch{section.append(el('small','Shared scheduling unavailable. HQ remains active.'));}
};
}
renderSettings.calRead=sharedRead;
renderSettings.calView=(id,m)=>{
 const fresh=sharedFresh(id,m);
 return {prefs:prefs(id),fresh:!!fresh,items:scheduledEvents(id).filter(valid).map(e=>({
  eventId:'race-'+e.start+'-'+e.name,kind:'race',title:e.name+' · '+e.track,source:e.shared?'Shared':'Private',
  state:e.shared?'confirmed':'draft',start:e.start,actual:raceStore(id).find(r=>r.title===e.name&&r.start===e.start)?.actualStart
 }))};
};
return {renderSettings,renderPlanner,tick,clear,planMonth,scoreRace,defaultRules,defaultPlan,noteRacingProfile};
})();

function autoRefresh(){if(typeof watchRequests!=='undefined')void watchRequests.poll();if(document.hidden||!get('key',''))return;if(typeof chainWatch!=='undefined')chainWatch.resumeSession();void captureSunday().catch(()=>{});void refreshStacking();
if(report&&!hqBusy&&get('hqConsent',false)&&get('hqVerifyConsent',false)&&verificationDue(Date.now()))void syncHQ(report);
if(!hqBusy){void refreshShared();}void refreshPlaytime();if(busy)return;if(report&&hasNewPlayUpload(hqPayload(report,false,get('hqLiveCapability',null)===report?.id),get('hqPlayUpload',null)))void syncHQ(report);return refresh(false,!canFullPoll(get('lastFullPoll',null),Date.now()));}
async function loadPdaKeys(bridge,keys,target){
 // Bound bridge concurrency; commit a batch only after all reads succeed.
 for(let i=0;i<keys.length;i+=4){
  const group=keys.slice(i,i+4);
  const values=await Promise.all(group.map(k=>bridge.get('rrr.'+k,null)));
  group.forEach((k,j)=>{if(values[j]!=null)target[k]=values[j];});
 }
}
// Each job owns its cadence. New time-sensitive jobs can request shorter intervals.
function startBackgroundChecks(jobs){
 let timer;
 const wake=()=>{
  clearTimeout(timer);
  if(document.hidden||ocCombatPage())document.getElementById('rhq-mission-return')?.remove();
  if(document.hidden)return;
  const now=Date.now();
  for(const job of jobs){
   if(job.next>now||job.running)continue;
   job.next=now+job.interval;
   job.running=true;
   const run=()=>document.hidden?undefined:job.run();
   const locks=typeof navigator!=='undefined'&&navigator.locks;
   const work=()=>job.shared&&locks?locks.request('rrr.hq.'+job.name,{ifAvailable:true},lock=>lock?run():undefined):run();
   Promise.resolve().then(work).catch(()=>{}).finally(()=>{job.running=false});
  }
  timer=setTimeout(wake,Math.max(100,Math.min(...jobs.map(j=>j.next>now?j.next-now:j.interval))));
 };
 document.addEventListener('visibilitychange',wake);
 window.addEventListener('popstate',wake);
 window.addEventListener('pageshow',wake);
 window.addEventListener('hashchange',wake);
 wake();
}
async function mount(){let startupNote;if(!document.body||window.top!==window.self)return;
const bridge=typeof PDA_storage!=='undefined'?PDA_storage:window.PDA_storage;
const pda=typeof PDA_httpGet==='function'||typeof window.PDA_httpGet==='function'||typeof bridge!=='undefined'||Boolean(window.flutter_inappwebview);
if(pda){
if(!bridge||!['get','set','delete'].every(k=>typeof bridge[k]==='function')){
if(isHQFactionPage(location.pathname,location.search,document))(document.querySelector('#mainContainer')||document.body).append(el('p','RRR Tracker: PDA credential entry disabled; native storage unavailable.'));
return;
}
native=bridge;
try{const probe='rrr.storageProbe.'+Date.now()+'.'+Math.random();await native.set(probe,'ok');if(await native.get(probe,null)!=='ok')throw Error('Storage verification failed');await native.delete(probe);if(await native.get(probe,null)!==null)throw Error('Storage removal failed');const essential=['key','savedReport','status','reminderPrefs'];
const keys=['armoryReturnLedger154','armoryReturnReceipts153','armoryMissionLoans','armorySpares144','armoryPersonal140','armoryCheck140','armoryRetry140','armoryWorker140','armoryUpgradeList138','armoryOwnerRoster','armoryAvailableOnly','armoryShared118','armoryMyGear116','armoryDeposit108','armoryNews105','armoryMarks104','armoryAuto103','armoryPractice95','armoryTrace95','key','status','ocPause','ocWar','history','ocHistory','lastPoll','lastFullPoll','eventContext','logCache','savedReport','hqToken','hqLast','hqUploadVersion','hqPlayUpload','hqUploadedWeek','hqRenewAttempt','leadEventEvidence','hqAttempt','hqStatus','hqConsent','memberDrafts','scoreHistory','sharedHQ','hqCohorts','hqVerifiedWindow','hqLivePlayScores','hqLiveCapability','hqRole','hqExpiry','hqVerifyConsent','stackEvents','stackAlertState','reminderPrefs','stackEvidence','playCache','playBoundary','racingPrefs','racingDraft','racingSeen','racingLeague','racingCatalog','racingResults','racingForm','watchHours','calLast','calPrefs','calTorn','calSeen','raceDriverNames'];
await loadPdaKeys(native,essential,nativeCache);
const saved=nativeCache.savedReport;
if(nativeCache.key&&saved?.faction===FACTION&&isHQFactionPage(location.pathname,location.search,document)){
 startupNote=el('p','Renegade HQ · Opening saved report…');
 (document.querySelector('#mainContainer')||document.body).append(startupNote);
}
// Nothing can edit cached settings until hydration completes.
await loadPdaKeys(native,keys.filter(k=>!essential.includes(k)),nativeCache);
startupNote?.remove();}catch{startupNote?.remove();failNative();if(isHQFactionPage(location.pathname,location.search,document))(document.querySelector('#mainContainer')||document.body).append(el('p','RRR Tracker: native storage verification failed; credential entry disabled.'));return;}
}else if(typeof GM_getValue!=='function'||typeof GM_setValue!=='function'||typeof GM_deleteValue!=='function')return;
if(typeof GM_xmlhttpRequest!=='function')return;const css=el('style');css.textContent=`.rrr-panel .hc{color:#f8f5fa;background:#19191e;border:1px solid #40363e;border-radius:12px;padding:10px;min-width:0;margin:6px 0 12px;font:14px/1.45 system-ui;overflow-wrap:anywhere}
.rrr-panel .hc *{box-sizing:border-box;max-width:100%}
.rrr-panel .hc header,.rrr-panel .hc .hc-key{display:flex;align-items:center;justify-content:space-between;gap:4px;flex-wrap:wrap;margin:8px 0}
.rrr-panel .hc button{background:#302d34;color:#fff;border:1px solid #514a54;border-radius:7px;padding:6px 10px;margin:0;min-height:40px;font:600 13px system-ui;white-space:normal;cursor:pointer}
.rrr-panel .hq-armory button{margin:3px 4px 3px 0!important}
.rrr-panel .hq-armory button[aria-pressed=true]{background:#892537!important;border-color:#ff6178!important;color:white!important}
.rrr-panel .hq-armory button:disabled{opacity:.6}
.rrr-panel .hq-armory small[role=status]{color:#ffcf8a;font-weight:600}
.rrr-panel .hc .hc-top strong{display:block;font-size:18px;margin-bottom:6px}
.rrr-panel .hc .hc-top button{width:100%;background:#45232e;color:#ffd8dc;text-align:left;border-color:#914453}
.rrr-panel .hc .hc-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:3px;text-align:center;color:#baafb9;font-size:12px}
.rrr-panel .hc .hc-grid button{padding:3px 0;min-width:0;width:100%;font-size:14px;background:#24242a;border-color:transparent;min-height:44px}
.rrr-panel .hc .hc-grid button.hc-today{border-color:#ff7987}
.rrr-panel .hc .hc-grid button[aria-pressed=true]{background:#83263c;box-shadow:inset 0 0 0 2px #ff98a3}
.rrr-panel .hc .hc-grid button>span{display:flex;justify-content:center;gap:1px;font:bold 10px/14px system-ui;min-height:14px}
.rrr-panel .hc .hc-key{font-size:11px;font-weight:600}
.rrr-panel .hc small,.rrr-panel .hc .hc-edit div{display:block;color:#ccc4ce;font:12px/1.5 system-ui;white-space:pre-line;margin:4px 0}
.rrr-panel .hc article,.rrr-panel .hc .hc-edit{padding:9px;background:#25252b;border-radius:6px;margin:8px 0}
.rrr-panel .hc label{display:block;padding:6px 0;color:#eee}
.rrr-panel .hc input:not([type=checkbox]),.rrr-panel .hc select{display:block;width:100%;min-width:0;background:#18181d;color:white;border:1px solid #575760;padding:8px;font-size:16px;color-scheme:dark}
.rrr-panel .hc input[type=checkbox]{accent-color:#ef435a;float:right;width:20px;height:20px;margin:0}
.rrr-panel .hc summary,.rrr-panel .hc a{display:block;cursor:pointer;color:#ffb5be;font-weight:600;padding:11px 0}
.rrr-panel .hc summary:before{content:'+ '}
.rrr-panel .hc details[open]>summary:before{content:'− '}
.rrr-panel .hc label,.rrr-panel .hc .hc-edit{min-width:0;max-width:100%}
.rrr-panel .hc label input:not([type=checkbox]),.rrr-panel .hc select{box-sizing:border-box!important;min-width:0!important;width:100%!important;max-width:100%!important;border-radius:8px;min-height:42px}
.rrr-panel .hc input[type=datetime-local]{-webkit-appearance:none;appearance:none;overflow:hidden;font:16px system-ui!important}
.rrr-panel .hc input::-webkit-date-and-time-value{text-align:left;min-width:0}
.rrr-panel .hc .hc-edit button,.rrr-panel .hc article button{margin:4px 6px 4px 0!important;min-height:42px}
.rrr-panel .hc .hc-edit .hc-save{width:100%;background:#99273c!important;color:white!important;border-color:#e34e66!important;font-weight:700!important}
.rrr-panel .hq-armory article.rhq-mine{display:flex;align-items:center;flex-wrap:wrap;gap:2px 6px;padding:4px 8px;margin:4px 0}
.rrr-panel .hq-armory article.rhq-mine>button{margin:0!important;min-height:44px!important;font-size:12px!important;padding:4px 7px!important}
.rrr-panel .hq-armory article.rhq-mine>:first-child{display:flex;flex:1 1 130px;width:auto!important;min-width:0;flex-wrap:wrap;gap:2px 6px!important;position:relative;padding:4px 15px 4px 0!important;background:transparent!important;border:0!important;font-size:14px!important;line-height:1.25!important;overflow-wrap:anywhere}
.rrr-panel .rhq-mine>button:first-child>span:last-child{position:absolute;right:0;top:50%;transform:translateY(-50%)}
.rrr-panel .rhq-mine .rhq-holder{flex-basis:100%;color:#c7c6ce!important;font:400 12px/1.3 system-ui}
.rrr-panel .rhq-mine .rhq-holder.rhq-available{color:#76e3aa!important}
.rrr-panel .hc .hc-save:disabled{opacity:.55}
.rrr-panel .hc .hc-grid button{padding:2px!important;margin:0!important}
.rrr-panel .hc .hc-grid button[aria-pressed=true]{background:#83263c!important}
.rrr-panel .hc .hc-key{justify-content:flex-start;gap:4px 12px}

`+'.rrr-panel .rrr-section{min-width:0;box-sizing:border-box}.rrr-panel .rrr-section h3{font-size:14px;margin:10px 0 6px}.rrr-panel [hidden]{display:none!important}.rrr-panel{background:#18181b;color:#fff;border:1px solid #a52230;border-radius:8px;padding:12px;margin:12px 0;font:14px system-ui;box-sizing:border-box}.rrr-panel p{margin:5px 0;line-height:1.35}.rrr-panel details{margin:6px 0}.rrr-panel h2{margin:4px 0;color:#ff5866;font-size:18px}.rrr-panel button,.rrr-panel input{margin:4px;padding:8px;max-width:100%;box-sizing:border-box}.rrr-oc{display:block;position:fixed;top:calc(env(safe-area-inset-top,0px) + 8px);left:50%;transform:translateX(-50%);z-index:9999;background:#a31627;color:white!important;padding:10px 16px;border:2px solid #ff6a78;border-radius:10px;font:bold 14px system-ui;text-decoration:none;white-space:nowrap;box-shadow:0 2px 10px #0009;animation:rrrpulse 1.4s ease-in-out infinite}.rrr-oc.rrr-oc-join{top:50%;transform:translate(-50%,-50%);padding:20px 28px;min-width:180px;max-width:85vw;text-align:center;font:bold 22px system-ui;box-sizing:border-box}@keyframes rrrpulse{50%{background:#f04455;box-shadow:0 0 12px #f04455}}@media(prefers-reduced-motion:reduce){.rrr-oc{animation:none}}.rrr-panel{max-width:540px;margin:12px auto!important;padding:12px!important;border:1px solid #393939!important;background:#131313!important;border-radius:16px!important;font:14px/1.4 system-ui,sans-serif!important;color:#f5f5f5!important}.rrr-panel .rrr-header{display:flex;align-items:center;justify-content:space-between;gap:8px}.rrr-panel h2{font-size:18px!important;letter-spacing:.04em;margin:0!important;color:#f04455!important}.rrr-panel button{background:#242424!important;color:#f5f5f5!important;border:1px solid #414141!important;border-radius:8px!important;padding:7px 10px!important;font:inherit!important;min-height:32px}.rrr-panel .rrr-body[hidden],.rrr-panel .rrr-compact-score[hidden]{display:none!important}.rrr-panel .rrr-compact-score{font-weight:700;font-size:15px;white-space:nowrap;color:#eee;margin-left:auto}.rrr-panel .rrr-header h2{min-width:0;flex:1}.rrr-panel .rrr-actions{flex-shrink:0}.rrr-panel .rrr-overview{border-bottom:1px solid #333;padding:8px 0 12px}.rrr-panel .rrr-score{font-size:26px;color:#aaa}.rrr-panel .rrr-metric{padding:8px 0}.rrr-panel .rrr-row{display:flex;justify-content:space-between;gap:8px;align-items:center}.rrr-panel .rrr-track{height:6px;background:#383838;border-radius:999px;margin-top:6px;overflow:hidden}.rrr-panel .rrr-fill{height:100%;background:#f04455;border-radius:999px}.rrr-panel .rrr-fill.met{background:#55d682}.rrr-panel .rrr-muted,.rrr-panel #rrr-progress{font-size:12px;color:#aaa}.rrr-panel .rrr-status{font-weight:600;padding:5px 0}.rrr-panel details{border-top:1px solid #333;padding-top:6px}.rrr-panel textarea{max-width:100%;box-sizing:border-box;color:#111;background:#fff}.rrr-panel{padding:9px!important}.rrr-panel .rrr-actions{display:flex;gap:3px}.rrr-panel .rrr-actions button{min-width:30px;padding:3px 7px!important;margin:0!important}.rrr-panel .rrr-metric{padding:4px 0}.rrr-panel .rrr-overview{padding:3px 0 6px}.rrr-panel .rrr-statuses{display:flex;gap:6px;flex-wrap:wrap;margin:5px 0}.rrr-panel .rrr-status{background:#303030;color:#ddd;border-radius:999px;padding:3px 8px;font-size:12px}.rrr-panel .rrr-status[data-state=enrolled],.rrr-panel .rrr-status[data-state=active]{background:#163526;color:#62db89}.rrr-panel .rrr-status[data-state="not enrolled"],.rrr-panel .rrr-status[data-state=inactive]{background:#451b26;color:#ff8993}.rrr-panel label{display:block;margin:6px 0;color:#ddd}.rrr-panel label input,.rrr-panel label textarea{display:block;width:100%;margin:3px 0!important}.rrr-panel summary{cursor:pointer;font-weight:600}.rrr-panel .rrr-row{min-height:26px}.rrr-panel .rrr-draft{padding:8px;border:1px solid #38383c;border-radius:10px;background:#1b1b1d;min-width:0}.rrr-panel .rrr-draft label{font-size:12px;margin:8px 0}.rrr-panel .rrr-draft input,.rrr-panel .rrr-draft textarea{box-sizing:border-box!important;width:100%!important;min-width:0!important;max-width:100%!important;background:#252528!important;color:#f5f5f5!important;border:1px solid #45454a!important;border-radius:8px!important;padding:8px!important;font:inherit!important;color-scheme:dark;min-height:36px}.rrr-panel .rrr-draft input[type=date]{appearance:none;-webkit-appearance:none}.rrr-panel .rrr-draft input[type=date]::-webkit-date-and-time-value{text-align:left}.rrr-panel .rrr-draft button:first-of-type{background:#8e2635!important;border-color:#a93646!important}.rrr-panel .rrr-nav{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px;margin:12px 0}.rrr-panel .rrr-nav button{margin:0!important;min-height:40px;font-weight:600!important}.rrr-panel .rrr-nav button[aria-pressed=true]{background:#8e2635!important;border-color:#f04455!important;color:#fff!important}.rrr-panel .rrr-pane{min-width:0}.rrr-panel .rrr-overview{background:linear-gradient(135deg,#292024,#1b1b1d);border:1px solid #483139;border-radius:12px;padding:12px!important;margin-bottom:8px}.rrr-panel .rrr-overview small{display:block;margin-top:4px}.rrr-panel .rrr-score{display:block;font-size:32px;color:#fff;letter-spacing:-.03em}.rrr-panel .rrr-pane>details{padding:8px;border:1px solid #38383c;border-radius:10px;background:#19191b}.rrr-panel .rrr-pane>.rrr-row{padding:8px;border-bottom:1px solid #38383c}.rrr-panel{display:flow-root!important;position:relative!important;float:none!important;clear:both!important;isolation:isolate;flex:0 0 auto;align-self:stretch;width:100%;height:auto!important;max-height:none!important;text-align:left!important;text-transform:none!important}.rrr-panel [hidden]{display:none!important}';css.textContent+='.rrr-panel .rrr-pace-dot{display:inline-block;font-size:.85em;line-height:1;vertical-align:baseline;color:#969696;margin-right:2px}.rrr-panel .rrr-pace-dot[data-pace=green]{color:#55d682}.rrr-panel .rrr-pace-dot[data-pace=yellow]{color:#f6c85f}.rrr-panel .rrr-pace-dot[data-pace=red]{color:#ff6676}';css.textContent+="#rrr-racing-panel.rrr-panel{margin:8px 0!important;max-width:100%!important;border:1px solid #6d303a!important;border-left:3px solid #f04455!important;border-radius:10px!important;background:linear-gradient(105deg,#27171b 0%,#19191b 60%,#1c1c1f 100%)!important;padding:0!important;overflow:hidden;box-shadow:0 2px 9px #0003}\n#rrr-racing-panel>.rrr-race-header{display:flex!important;align-items:center;gap:9px;min-height:43px;padding:7px 11px;cursor:pointer;list-style:none;position:relative;isolation:isolate;font:600 15px/1.18 system-ui,sans-serif!important;box-sizing:border-box}\n#rrr-racing-panel>.rrr-race-header::-webkit-details-marker{display:none}\n#rrr-racing-panel>.rrr-race-header::after{content:\"\";position:absolute;inset:0 0 0 auto;width:76px;background:repeating-conic-gradient(#ffffff0f 0% 25%,transparent 0% 50%) 0 0/14px 14px;mask-image:linear-gradient(90deg,transparent,#000);pointer-events:none;z-index:-1}\n#rrr-racing-panel .rrr-race-mark{background:#bd263b;color:white;font:bold italic 15px/1 system-ui,sans-serif;letter-spacing:-.08em;padding:7px 8px;border-radius:5px;flex-shrink:0;box-shadow:inset 0 1px #ffffff38}\n#rrr-racing-panel .rrr-race-title{color:#fff;flex:1;min-width:0;overflow-wrap:anywhere;letter-spacing:.015em}\n#rrr-racing-panel .rrr-race-chevron{width:8px;height:8px;border:solid #ff6676;border-width:0 2px 2px 0;transform:rotate(45deg);margin:0 4px 4px 4px;flex-shrink:0}\n#rrr-racing-panel[open] .rrr-race-chevron{transform:rotate(225deg);margin-top:6px}\n#rrr-racing-panel[open]>.rrr-race-header{border-bottom:1px solid #60313a;margin-bottom:7px}\n#rrr-racing-panel[open]{padding-bottom:9px!important}\n#rrr-racing-panel>:not(summary){margin-left:10px!important;margin-right:10px!important}\n#rrr-racing-panel .rrr-race-note,#rrr-racing-panel .rrr-race-discovery{display:block;color:#b8b5ba;font-size:12px;line-height:1.4}\n#rrr-racing-panel .rrr-race-event{font-size:15px;font-weight:700;color:#ffd6db;margin-top:7px}\n#rrr-racing-panel .rrr-race-actions{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-top:6px;margin-bottom:8px}\n#rrr-racing-panel .rrr-race-actions button,#rrr-racing-panel .rrr-race-actions a{flex:1 1 115px;min-height:36px;box-sizing:border-box;text-align:center;border-radius:7px;margin:0!important;padding:8px;font:600 12px/1.3 system-ui!important;text-decoration:none!important;color:#fff!important}\n#rrr-racing-panel .rrr-race-actions .rrr-race-primary{background:#98283b!important;border-color:#d04456!important}\n#rrr-racing-panel .rrr-race-link{background:#29292e;border:1px solid #555158;display:flex;align-items:center;justify-content:center}\n#rrr-racing-panel .rrr-race-body{display:flex;flex-direction:column;align-items:stretch;gap:5px;padding:0 10px 10px} #rrr-racing-panel .rrr-race-body small{display:block;overflow-wrap:anywhere} #rrr-racing-panel .rrr-race-body .rrr-race-actions{margin:2px 0;flex-direction:column;align-items:stretch} #rrr-racing-panel .rrr-race-body .rrr-race-actions button,#rrr-racing-panel .rrr-race-body .rrr-race-actions a{flex:0 1 auto;width:100%} #rrr-racing-panel .rrr-race-body .rrr-race-primary{background:#98283b!important;border-color:#d04456!important;color:#fff!important} #rrr-racing-panel .rrr-race-secondary{align-self:flex-start;background:transparent!important;border:0!important;color:#f2d9dd!important;text-decoration:underline!important;padding:4px 0!important;margin:0!important;min-height:30px;text-align:left} #rrr-racing-panel .rrr-race-footer{display:flex;flex-direction:column;gap:4px;border-top:1px solid #38343a;padding-top:5px;margin-top:2px} #rrr-racing-panel .rrr-race-manage-row,#rrr-racing-panel #rrr-race-import{border-top:1px solid #38343a;padding-top:7px;margin-top:5px} #rrr-racing-panel .rrr-race-body input{display:block;width:100%;background:#29292e;color:#fff;border:1px solid #5b565e;border-radius:7px} #rrr-racing-panel .rrr-race-body>small:last-child{color:#b8b5ba;font-size:11px} #rrr-racing-panel .rrr-race-season{display:flex;align-items:center;gap:8px;justify-content:space-between}\n#rrr-racing-panel select{background:#29292e;color:#f5f5f5;border:1px solid #5b565e;border-radius:6px;padding:6px;min-height:32px;font:inherit;color-scheme:dark}\n#rrr-racing-panel .rrr-race-standings-title{display:flex;align-items:center;justify-content:space-between;gap:8px;color:#fff!important;font-size:15px}\n#rrr-racing-panel .rrr-race-standings-back{margin:0!important;padding:4px 10px!important;min-height:30px;font:600 12px/1.3 system-ui!important;width:auto!important}\n#rrr-racing-panel .rrr-race-season{gap:6px;margin:3px 0 0}\n#rrr-racing-panel .rrr-race-season button{flex:0 0 34px;min-width:34px!important;min-height:32px;margin:0!important;padding:0!important;font:600 21px/1 system-ui!important;color:#fff!important}\n#rrr-racing-panel .rrr-race-season button:disabled{opacity:.38}\n#rrr-racing-panel .rrr-race-season strong{font:700 14px/1.3 system-ui!important;color:#fff!important;text-align:center}\n#rrr-racing-panel .rrr-race-standings-status{color:#c2b9c0!important;font:12px/1.35 system-ui!important;margin:2px 0 4px}\n#rrr-racing-panel .rrr-race-standings{display:block;width:100%;min-width:0;box-sizing:border-box;background:#18181d!important;border:1px solid #3c353b;border-radius:8px;overflow:hidden;color:#f5f3f5!important;font:12px/1.3 system-ui!important}\n#rrr-racing-panel .rrr-race-rankrow{display:grid!important;grid-template-columns:24px minmax(0,1fr) 34px 28px 34px;column-gap:6px;align-items:center;box-sizing:border-box;min-height:31px;padding:5px 7px;border-top:1px solid #353138;color:#f5f3f5!important;background:#1d1c21!important}\n#rrr-racing-panel .rrr-race-rankrow:nth-child(odd){background:#222126!important}\n#rrr-racing-panel .rrr-race-rankrow>span{display:block;min-width:0;color:#f5f3f5!important;background:transparent!important;font:inherit!important;text-align:right;font-variant-numeric:tabular-nums}\n#rrr-racing-panel .rrr-race-rankrow>span:nth-child(-n+2){text-align:left}\n#rrr-racing-panel .rrr-race-rankrow.rrr-race-rankhead{min-height:28px;background:#29242a!important;border-top:0;border-bottom:1px solid #75404a}\n#rrr-racing-panel .rrr-race-rankhead>span{color:#d2c7ce!important;font:600 10px/1.25 system-ui!important}\n#rrr-racing-panel .rrr-race-rankrow>span.rrr-race-driver{font-weight:600!important;overflow-wrap:anywhere}\n#rrr-racing-panel .rrr-race-rankrow>span.rrr-race-points{font-weight:800!important;color:#ffcad2!important}\n#rrr-racing-panel .rrr-race-rankrow[data-podium=\"1\"]>span:first-child{color:#ffd06e!important;font-weight:800!important}\n#rrr-racing-panel .rrr-race-rankrow[data-podium=\"2\"]>span:first-child{color:#d5ddeb!important;font-weight:800!important}\n#rrr-racing-panel .rrr-race-rankrow[data-podium=\"3\"]>span:first-child{color:#f1ae86!important;font-weight:800!important}\n#rrr-racing-panel .rrr-race-rankrow.rrr-race-own{background:#263b31!important;box-shadow:inset 3px 0 #4eac77}\n#rrr-racing-panel .rrr-race-rankrow.rrr-race-own>span{color:#e6ffed!important}\n#rrr-racing-panel .rrr-race-rankrow.rrr-race-own[data-podium=\"1\"]>span:first-child{color:#ffd06e!important}\n#rrr-racing-panel .rrr-race-rankrow.rrr-race-own[data-podium=\"2\"]>span:first-child{color:#d5ddeb!important}\n#rrr-racing-panel .rrr-race-rankrow.rrr-race-own[data-podium=\"3\"]>span:first-child{color:#f1ae86!important}\n#rrr-racing-panel>.rrr-race-header:focus-visible,#rrr-racing-panel a:focus-visible,#rrr-racing-panel button:focus-visible{outline:2px solid #ff7887;outline-offset:1px}\n@media(max-width:380px){#rrr-racing-panel>.rrr-race-header{font-size:14px!important;gap:7px;padding:6px 8px}#rrr-racing-panel .rrr-race-mark{font-size:13px;padding:6px 7px}}";document.head.append(css);const saved=get('savedReport',null);if(get('key','')&&saved?.faction===FACTION&&Date.parse(saved.start)>=windowFor(Date.now()).start-7*DAY){report=cachedReport(saved);reportKey=get('key','');}ensureHQPanel();renderBadge();try{racing.tick()}catch{}
if(typeof chainWatch!=='undefined')chainWatch.resumeSession();
startBackgroundChecks([
 {name:'activity',interval:30000,run:autoRefresh},
 {name:'shared-armory',interval:2000,run:warmSharedArmory},
 {name:'personal-armory',interval:30000,shared:true,run:warmPersonalArmory}
]);document.addEventListener('visibilitychange',()=>{if(!document.hidden){renderBadge();try{racing.tick()}catch{}}});window.addEventListener('resize',()=>{if(panel)placePanel();});window.addEventListener('popstate',renderBadge);window.addEventListener('pageshow',renderBadge);window.addEventListener('hashchange',()=>{ensureHQPanel();renderBadge();try{racing.tick()}catch{}});setInterval(()=>{ensureHQPanel();renderBadge();try{racing.tick()}catch{}},15000);}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();

