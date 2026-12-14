const racingSchedule=(()=>{
// Additive racing endpoint. Call only AFTER existing HQ identity and access checks.
// Actor derives from verified membership, never the request body. No Torn API calls here.
const fields=['start','noStart','first','second','third','fourth','fifth','other','dnf','crash','topPct','topBonus','nextPct','nextBonus'];
const tracks=['Uptown','Withdrawal','Underdog','Parkland','Docks','Commerce','Two Islands','Industrial','Vector','Mudpit','Hammerhead','Sewage','Meltdown','Speedway','Stone Park','Convict'];
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const exact=(x,ks)=>obj(x)&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
const rulesOk=r=>exact(r,fields)&&fields.every(k=>Number.isInteger(r[k])&&Math.abs(r[k])<=1000)&&r.topPct>=0&&r.topPct<=r.nextPct&&r.nextPct<=100;
const monthOk=m=>typeof m==='string'&&/^20\d{2}-(0[1-9]|1[0-2])$/.test(m);
const string=(s,max,min=0)=>typeof s==='string'&&s.length<=max&&s.trim().length>=min&&!/[\x00-\x1f\x7f]/.test(s);
const eventOk=(e,m,now)=>exact(e,['start','name','track','car','laps','password'])&&Number.isSafeInteger(e.start)&&e.start>now&&e.start<=now+366*86400&&new Date(e.start*1000).toISOString().slice(0,7)===m&&string(e.name,80,1)&&tracks.includes(e.track)&&string(e.car,80,1)&&Number.isInteger(e.laps)&&e.laps>=1&&e.laps<=100&&string(e.password,80);
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
async function read(request){
 if(!request.headers.get('Content-Type')?.startsWith('application/json'))return null;
 const reader=request.body?.getReader();if(!reader)return null;let chunks=[],size=0;
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>32768){await reader.cancel();return null;}chunks.push(value);}
 const bytes=new Uint8Array(size);let p=0;for(const chunk of chunks){bytes.set(chunk,p);p+=chunk.length;}try{return JSON.parse(new TextDecoder().decode(bytes));}catch{return null;}
}
const schema=db=>db.prepare('CREATE TABLE IF NOT EXISTS hq_racing_revisions (faction_id INTEGER NOT NULL, month TEXT NOT NULL, revision INTEGER NOT NULL, updated_at INTEGER NOT NULL, updated_by INTEGER NOT NULL, schedule_json TEXT NOT NULL, PRIMARY KEY(faction_id,month,revision))').run();
const latest=(db,faction,month)=>db.prepare('SELECT revision,updated_at,schedule_json FROM hq_racing_revisions WHERE faction_id=? AND month=? ORDER BY revision DESC LIMIT 1').bind(faction,month).first();
function clean(row,month,leader,now){
 if(!row)return {month,revision:0,updatedAt:null,rules:null,events:[]};
 const data=JSON.parse(row.schedule_json);
 return {month,revision:row.revision,updatedAt:row.updated_at,rules:data.rules,events:data.events.filter(e=>leader||e.start>now).map(e=>leader?e:{start:e.start,name:e.name,track:e.track,car:e.car,laps:e.laps,password:e.password})};
}
async function racingSchedule(request,db,actor,now=Math.floor(Date.now()/1000)){
 // Integration contract: actor exists only after server-side verification for the configured faction.
 if(!actor||!Number.isSafeInteger(actor.id)||actor.id<=0||!Number.isSafeInteger(actor.faction)||actor.faction<=0||!['leader','member'].includes(actor.role))return json({error:'Unauthorized'},401);
 const leader=actor.role==='leader',faction=actor.faction;
 if(request.method==='POST'&&!leader)return json({error:'Forbidden'},403);
 if(!['GET','POST'].includes(request.method))return json({error:'Method not allowed'},405);
 const url=new URL(request.url);
 try{
  if(request.method==='GET'){
   const month=url.searchParams.get('month');if(!monthOk(month))return json({error:'Invalid month'},400);
   // Ordinary opt-in clients only need the current or next month. Historical reads are separate.
   const date=new Date(now*1000),current=date.toISOString().slice(0,7),next=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,1)).toISOString().slice(0,7);
   if(!leader&&month!==current&&month!==next)return json({error:'Unavailable month'},403);
   await schema(db);return json(clean(await latest(db,faction,month),month,leader,now));
  }
  const p=await read(request);
  if(!exact(p,['month','expectedRevision','rules','events'])||!monthOk(p.month)||!Number.isSafeInteger(p.expectedRevision)||p.expectedRevision<0||!rulesOk(p.rules)||!Array.isArray(p.events)||p.events.length>60||!p.events.every(e=>eventOk(e,p.month,now))||new Set(p.events.map(e=>e.start)).size!==p.events.length)return json({error:'Invalid schedule'},400);
  const date=new Date(now*1000),first=date.toISOString().slice(0,7),last=new Date((now+366*86400)*1000).toISOString().slice(0,7);
  if(p.month<first||p.month>last)return json({error:'Month outside scheduling window'},400);
  await schema(db);const old=await latest(db,faction,p.month),rev=old?.revision??0;
  if(rev!==p.expectedRevision)return json({error:'Schedule changed; reload before publishing',revision:rev},409);
  const prior=old?JSON.parse(old.schedule_json).events:[];
  // Started races and their versioned scoring snapshot are immutable. Future races may be replaced.
  const events=[...prior.filter(e=>e.start<=now),...p.events.map(e=>({...e,rules:{...p.rules},rulesRevision:rev+1}))].sort((a,b)=>a.start-b.start);
  if(events.length>60)return json({error:'Month limit exceeded'},400);
  const schedule=JSON.stringify({rules:p.rules,events});
  const result=await db.prepare('INSERT OR IGNORE INTO hq_racing_revisions(faction_id,month,revision,updated_at,updated_by,schedule_json) SELECT ?,?,?,?,?,? WHERE COALESCE((SELECT MAX(revision) FROM hq_racing_revisions WHERE faction_id=? AND month=?),0)=?').bind(faction,p.month,rev+1,now,actor.id,schedule,faction,p.month,rev).run();
  if(result.meta.changes!==1)return json({error:'Schedule changed; reload before publishing'},409);
  return json({accepted:true,...clean({revision:rev+1,updated_at:now,schedule_json:schedule},p.month,true,now)});
 }catch{return json({error:'Racing service unavailable'},503);}
}

return racingSchedule;
})();
const FACTION=54168, OWNER=3765043, CKUK=3776628, KUK=3781007, WEEK=604800, TTL=86400, GRACE=3*86400;
const legacy=[OWNER,CKUK,KUK];
const headers={'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const json=(body,status=200)=>new Response(JSON.stringify(body),{headers,status});
const enc=new TextEncoder();
const positiveId=x=>Number.isSafeInteger(x)&&x>0;
const num=v=>v===null||(typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=10000000);
async function equal(a,b){const [x,y]=await Promise.all([a,b].map(v=>crypto.subtle.digest('SHA-256',enc.encode(v))));let d=0;for(let i=0;i<32;i++)d|=new Uint8Array(x)[i]^new Uint8Array(y)[i];return d===0;}
async function token(secret,id){const k=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',k,enc.encode('rrr-beta-v1:'+id))),x=>x.toString(16).padStart(2,'0')).join('');}
async function schema(db,now){
 await db.prepare('CREATE TABLE IF NOT EXISTS hq_access (player_id INTEGER PRIMARY KEY, role TEXT NOT NULL, verified_at INTEGER NOT NULL)').run();
 // Existing users retain their role and token during a limited migration period. No reset on subsequent requests.
 for(const id of legacy) await db.prepare('INSERT OR IGNORE INTO hq_access(player_id,role,verified_at) VALUES(?,?,?)').bind(id,id===OWNER||id===CKUK?'leader':'member',now-TTL+GRACE).run();
}
async function access(db,id,now){const row=await db.prepare('SELECT role,verified_at FROM hq_access WHERE player_id=?').bind(id).first();return row&&row.verified_at+TTL>=now?row:null;}
async function identity(req,env,alpha){
 const h=req.headers.get('Authorization')||'';if(!h.startsWith('Bearer ')||h.length>256)return null;
 const v=h.slice(7),secret=env.ALPHA_TOKEN;if(await equal(v,secret))return OWNER;if(alpha)return null;
 const m=/^([1-9][0-9]{0,15})\.([a-f0-9]{64})$/.exec(v);
 if(m){const id=Number(m[1]);return positiveId(id)&&await equal(m[2],await token(secret,id))?id:null;}
 for(const id of legacy)if(await equal(v,await token(secret,id)))return id;
 return null;
}
async function readJson(request,max=4096){
 if(!request.headers.get('Content-Type')?.startsWith('application/json'))return null;
 const reader=request.body?.getReader();if(!reader)return null;let size=0,chunks=[];
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();return null;}chunks.push(value);}
 const bytes=new Uint8Array(size);let pos=0;for(const x of chunks){bytes.set(x,pos);pos+=x.length;}try{return JSON.parse(new TextDecoder().decode(bytes));}catch{return null;}
}
async function verifyTorn(key){
 const c=new AbortController(),timer=setTimeout(()=>c.abort(),10000);
 try{const r=await fetch('https://api.torn.com/user/?selections=profile&key='+encodeURIComponent(key),{redirect:'manual',signal:c.signal});if(!r.ok)return null;return await r.json();}catch{return null;}finally{clearTimeout(timer);}
}
const fields=['weekStart','asOf','id','faction','gym','nerve','energy','warEnergy','chainEnergy','playSeconds','ocSeconds','donator','subtotal'];
const optional=['energyPoints','nervePoints','ocPoints','eventPoints','playFrom','playTo'];
// Merge only same member/week reports. Missing fields never erase recorded evidence.
function mergeReport(old,fresh){
 const out={...fresh}, stamps={};
 const metrics=['gym','nerve','energy','warEnergy','chainEnergy','ocSeconds','donator','energyPoints','nervePoints','ocPoints','eventPoints'];
 for(const k of metrics){
  if(fresh[k]==null||fresh[k]==='pending'){
   if(old?.[k]!=null&&old[k]!=='pending'){out[k]=old[k];stamps[k]=old.fieldAsOf?.[k]??old.asOf;}
  }else stamps[k]=fresh.asOf;
 }
 const validPlay=p=>p&&Number.isFinite(p.playSeconds)&&p.playFrom===p.weekStart&&Number.isInteger(p.playTo)&&p.playTo>p.playFrom&&p.playTo<=p.weekStart+WEEK&&p.playSeconds<=p.playTo-p.playFrom;
 const play=validPlay(fresh)&&(!validPlay(old)||fresh.playTo>=old.playTo)?fresh:validPlay(old)?old:null;
 for(const k of ['playSeconds','playFrom','playTo']){out[k]=play?.[k]??null;if(play)stamps[k]=play===fresh?fresh.asOf:old.fieldAsOf?.[k]??old.asOf;}
 // Legacy subtotal uses unadjusted energy; modern clients use the actual component scores.
 const parts=[out.energy==null?null:40*out.energy/4200,out.nervePoints,out.ocPoints,out.eventPoints,out.donator==='active'?5:out.donator==='inactive'?0:null].filter(Number.isFinite);
 if(['nervePoints','ocPoints','eventPoints'].some(k=>Number.isFinite(out[k])))out.subtotal=parts.length?parts.reduce((a,b)=>a+b,0):null;
 else if(out.subtotal==null&&old?.subtotal!=null)out.subtotal=old.subtotal;
 out.fieldAsOf=stamps;return out;
}
export default {async fetch(request,env){
 const url=new URL(request.url),now=Math.floor(Date.now()/1000),secret=env.ALPHA_TOKEN,enabled=typeof secret==='string'&&secret.length>=32;
 try{
 if(request.method==='GET'&&url.pathname==='/health'){const r=await env.DB.prepare('SELECT 1 AS ready').first();return json({service:'renegade-hq',status:'closed-beta',databaseReady:r?.ready===1,reportsEnabled:enabled});}
 const events=url.pathname==='/v1/beta/events', racing=url.pathname==='/v1/beta/racing';
 const alpha=url.pathname==='/v1/alpha/report',register=url.pathname==='/v1/beta/register',roles=url.pathname==='/v1/beta/roles',invite=url.pathname==='/v1/beta/invites';
 if(!racing&&!events&&!alpha&&!register&&!roles&&!invite&&url.pathname!=='/v1/beta/report')return json({error:'Not found'},404);
 if(!enabled)return json({error:'Report service not enabled'},503);
 if(register){
 if(request.method!=='POST')return json({error:'Method not allowed'},405);
 const h=request.headers.get('Authorization')||'';if(!/^Torn [A-Za-z0-9]{16}$/.test(h))return json({error:'Invalid credentials'},401);
 const p=await verifyTorn(h.slice(5));if(!p)return json({error:'Verification unavailable'},503);
 const id=Number(p.player_id);if(p.error||!positiveId(id))return json({error:'Invalid credentials'},401);
 await schema(env.DB,now);
 if(Number(p.faction?.faction_id)!==FACTION){await env.DB.prepare("UPDATE hq_access SET verified_at=0, role=CASE WHEN player_id=3765043 THEN 'leader' ELSE 'member' END WHERE player_id=?").bind(id).run();return json({error:'Not a faction member'},403);}
 await env.DB.prepare('INSERT INTO hq_access(player_id,role,verified_at) VALUES(?,?,?) ON CONFLICT(player_id) DO UPDATE SET verified_at=excluded.verified_at').bind(id,id===OWNER?'leader':'member',now).run();
 const r=await access(env.DB,id,now);return json({id,role:r.role,token:id+'.'+await token(secret,id),expiresAt:now+TTL});
 }
 const id=await identity(request,env,alpha);if(!id)return json({error:'Unauthorized'},401);
 await schema(env.DB,now);
 const entry=await access(env.DB,id,now);if(!entry)return json({error:'Membership verification expired'},401);
 const leader=entry.role==='leader';
 if(racing)return racingSchedule(request,env.DB,{id,faction:FACTION,role:entry.role},now);
 if(events){
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS hq_events (start INTEGER PRIMARY KEY, kind TEXT NOT NULL, hours INTEGER NOT NULL, cancelled INTEGER NOT NULL DEFAULT 0)").run();
 if(request.method==='GET'){
 const rows=await env.DB.prepare("SELECT start,kind,hours FROM hq_events WHERE cancelled=0 AND start>=? ORDER BY start LIMIT 250").bind(now-366*86400).all();
 return json({events:rows.results});
 }
 if(!leader)return json({error:'Forbidden'},403);
 if(request.method!=='POST')return json({error:'Method not allowed'},405);
 const p=await readJson(request,1024);
 if(!p||!Number.isSafeInteger(p.start)||p.start<=now||p.start>now+366*86400)return json({error:'Invalid event start'},400);
 if(p.cancel===true&&Object.keys(p).length===2){const r=await env.DB.prepare("UPDATE hq_events SET cancelled=1 WHERE start=? AND start-hours*3600>? AND cancelled=0").bind(p.start,now).run();return json({accepted:r.meta.changes===1});}
 if(!['chain','war'].includes(p.kind)||!Number.isInteger(p.hours)||p.hours<1||p.hours>40||Object.keys(p).length!==3||p.start-p.hours*3600<=now)return json({error:'Invalid event or stacking already started'},400);
 const result=await env.DB.prepare("INSERT INTO hq_events(start,kind,hours,cancelled) VALUES(?,?,?,0) ON CONFLICT(start) DO UPDATE SET kind=excluded.kind,hours=excluded.hours,cancelled=0 WHERE hq_events.start-hq_events.hours*3600>?").bind(p.start,p.kind,p.hours,now).run();
 return json({accepted:result.meta.changes===1},result.meta.changes===1?200:409);
 }
 if(invite)return json({error:'Invites retired; use verified enrollment'},410);
 if(roles){
 if(id!==OWNER)return json({error:'Forbidden'},403);
 if(request.method==='GET'){const r=await env.DB.prepare('SELECT player_id AS id,role,verified_at+86400 AS expiresAt FROM hq_access ORDER BY player_id').all();return json({members:r.results});}
 if(request.method!=='POST')return json({error:'Method not allowed'},405);
 const p=await readJson(request,1024);if(!p||!positiveId(p.id)||p.id===OWNER||!['member','leader'].includes(p.role)||Object.keys(p).length!==2)return json({error:'Invalid role change'},400);
 const result=await env.DB.prepare('UPDATE hq_access SET role=? WHERE player_id=? AND (role=? OR verified_at>=? OR ?=?)').bind(p.role,p.id,p.role,now-TTL,p.role,'member').run();return json({accepted:result.meta.changes===1},result.meta.changes===1?200:404);
 }
 if(request.method==='GET'){
 const all=!alpha&&leader;
 const q=all?'SELECT week_start,submitted_at,report_json FROM reports WHERE faction_id=? AND week_start>=? ORDER BY week_start DESC LIMIT 1200':'SELECT week_start,submitted_at,report_json FROM reports WHERE faction_id=? AND player_id=? ORDER BY week_start DESC LIMIT 12';
 const current=now-((now+345600)%WEEK);
 const rows=await env.DB.prepare(q).bind(FACTION,all?current-11*WEEK:id).all();
 const reports=rows.results.map(r=>({weekStart:r.week_start,submittedAt:r.submitted_at,report:JSON.parse(r.report_json)}));
 const cohortRows=all?reports:(await env.DB.prepare('SELECT report_json FROM reports WHERE faction_id=? AND week_start>=? ORDER BY week_start DESC LIMIT 1200').bind(FACTION,current-11*WEEK).all()).results.map(r=>({report:JSON.parse(r.report_json)}));
 const cohorts=[];for(const {report:p} of reports.filter(x=>x.report.id===id)){if(!Number.isInteger(p.playFrom)||p.playFrom!==p.weekStart||!Number.isInteger(p.playTo)||p.playTo<=p.playFrom||p.playTo>p.weekStart+WEEK||!Number.isFinite(p.playSeconds))continue;const values=cohortRows.map(x=>x.report).filter(x=>x.weekStart===p.weekStart&&x.playFrom===p.playFrom&&x.playTo===p.playTo&&Number.isFinite(x.playSeconds));if(values.length>=2)cohorts.push({weekStart:p.weekStart,from:p.playFrom,to:p.playTo,count:values.length,mean:values.reduce((n,x)=>n+x.playSeconds,0)/values.length});}
 const members=all?(await env.DB.prepare('SELECT player_id AS id,verified_at+86400 AS expiresAt FROM hq_access WHERE verified_at>=? ORDER BY player_id').bind(now-TTL).all()).results:undefined;
 return json({id,role:leader?'leader':'member',reports,cohorts,expiresAt:entry.verified_at+TTL,capabilities:{energyPoints:true,reportRetention:true},...(all?{members}:{})});
 }
 if(request.method!=='POST')return json({error:'Method not allowed'},405);
 const p=await readJson(request);
 if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).some(k=>!fields.includes(k)&&!optional.includes(k))||fields.some(k=>!Object.hasOwn(p,k))||optional.some(k=>Object.hasOwn(p,k)&&p[k]!==null&&(!Number.isFinite(p[k])||p[k]<0||p[k]>(k==='playFrom'||k==='playTo'?4102444800:10000000))))return json({error:'Invalid fields'},400);
 const current=now-((now+345600)%WEEK);
 if(p.id!==id||p.faction!==FACTION||!Number.isInteger(p.weekStart)||![current,current-WEEK].includes(p.weekStart)||!Number.isInteger(p.asOf)||p.asOf<p.weekStart||p.asOf>Math.min(now+60,p.weekStart+WEEK)||!['active','inactive','pending'].includes(p.donator)||fields.slice(4).filter(k=>k!=='donator').some(k=>!num(p[k])))return json({error:'Invalid report'},400);
 const clean=Object.fromEntries([...fields,...optional.filter(k=>Object.hasOwn(p,k))].map(k=>[k,p[k]]));clean.source='member-generated; provisional';
 // Compare-and-swap protects a newer concurrent upload without changing the schema.
 for(let attempt=0;attempt<4;attempt++){
  const previous=await env.DB.prepare('SELECT report_json,submitted_at FROM reports WHERE faction_id=? AND player_id=? AND week_start=?').bind(FACTION,id,p.weekStart).first();
  const old=previous?JSON.parse(previous.report_json):null;
  if(old&&old.asOf>clean.asOf)return json({accepted:false,submittedAt:now});
  const merged=mergeReport(old,clean);
  const result=await env.DB.prepare("INSERT INTO reports(faction_id,player_id,week_start,submitted_at,schema_version,report_json) VALUES(?,?,?,?,1,?) ON CONFLICT(faction_id,player_id,week_start) DO UPDATE SET submitted_at=excluded.submitted_at,report_json=excluded.report_json WHERE reports.report_json=? AND reports.submitted_at=? AND excluded.submitted_at>=reports.submitted_at").bind(FACTION,id,p.weekStart,now,JSON.stringify(merged),previous?.report_json??null,previous?.submitted_at??null).run();
  if(result.meta.changes>0)return json({accepted:true,submittedAt:now});
 }
 return json({error:'Concurrent report update; retry'},409);
 }catch{return json({error:'Service unavailable'},503);}
}};
