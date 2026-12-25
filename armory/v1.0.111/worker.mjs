const hqRacingV2=(()=>{
// Staging module only. Mount behind verified HQ authentication; never deploy as standalone Worker.
// Actor {id,faction,role} derives from server verification. For scoped guests, the adapter must
// authenticate identity (not current faction membership), then call racingGuestActor below.
const DAY=86400, LIMIT=60;
const TRACKS=['Uptown','Withdrawal','Underdog','Parkland','Docks','Commerce','Two Islands','Industrial','Vector','Mudpit','Hammerhead','Sewage','Meltdown','Speedway','Stone Park','Convict'];
const RULES=['start','noStart','first','second','third','fourth','fifth','other','dnf','crash','topPct','topBonus','nextPct','nextBonus'];
const json=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const integer=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
const text=(x,n,min=0)=>typeof x==='string'&&x.length<=n&&x.trim().length>=min&&!/[\x00-\x1f\x7f]/.test(x);
const month=x=>typeof x==='string'&&/^20\d{2}-(0[1-9]|1[0-2])$/.test(x);
const monthOf=s=>new Date(s*1000).toISOString().slice(0,7);
const exact=(x,keys)=>obj(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const rulesOk=r=>exact(r,RULES)&&RULES.every(k=>integer(r[k],-1000,1000))&&r.topPct>=0&&r.topPct<=r.nextPct&&r.nextPct<=100;
const actorOk=a=>a&&integer(a.id,1,1e12)&&integer(a.faction,1,1e12)&&['leader','member','guest'].includes(a.role);
const eventFields=['start','name','track','car','laps','maxDrivers','minDrivers','fee','password','prize'];
function eventOk(e,m,now){
 return exact(e,eventFields)&&integer(e.start,now+1,now+366*DAY)&&monthOf(e.start)===m&&text(e.name,25,1)&&TRACKS.includes(e.track)&&text(e.car,80,1)&&integer(e.laps,1,100)&&integer(e.maxDrivers,2,100)&&integer(e.minDrivers,1,Math.min(6,e.maxDrivers))&&integer(e.fee,0,1e8)&&text(e.password,25)&&text(e.prize,500);
}
const schema=async db=>{
 await db.prepare('CREATE TABLE IF NOT EXISTS hq_racing_v2_revisions (faction_id INTEGER NOT NULL, month TEXT NOT NULL, revision INTEGER NOT NULL, updated_at INTEGER NOT NULL, actor_id INTEGER NOT NULL, state_json TEXT NOT NULL, PRIMARY KEY(faction_id,month,revision))').run();
 await db.prepare('CREATE TABLE IF NOT EXISTS hq_racing_v2_guests (faction_id INTEGER NOT NULL, player_id INTEGER NOT NULL, expires_at INTEGER NOT NULL, granted_by INTEGER NOT NULL, PRIMARY KEY(faction_id,player_id))').run();
};
const empty=()=>({rules:null,events:[],results:[]});
async function latest(db,f,m){
 const row=await db.prepare('SELECT revision,updated_at,state_json FROM hq_racing_v2_revisions WHERE faction_id=? AND month=? ORDER BY revision DESC LIMIT 1').bind(f,m).first();
 return row?{revision:row.revision,updatedAt:row.updated_at,state:JSON.parse(row.state_json)}:{revision:0,updatedAt:null,state:empty()};
}
async function save(db,f,m,old,state,a,now){
 const r=await db.prepare('INSERT OR IGNORE INTO hq_racing_v2_revisions(faction_id,month,revision,updated_at,actor_id,state_json) SELECT ?,?,?,?,?,? WHERE COALESCE((SELECT MAX(revision) FROM hq_racing_v2_revisions WHERE faction_id=? AND month=?),0)=?').bind(f,m,old.revision+1,now,a.id,JSON.stringify(state),f,m,old.revision).run();
 return r.meta.changes===1;
}
const eventKey=e=>e.start+'|'+e.name;
function score(r,row,n){
 if(row.crash)return r.start+r.dnf+r.crash;
 const p=row.place;return r.start+r[['first','second','third','fourth','fifth'][p-1]||'other']+(p<=Math.floor(n*r.topPct/100)?r.topBonus:p<=Math.floor(n*r.nextPct/100)?r.nextBonus:0);
}
function buildResult(p,e,now,actor){
 if(!e||e.kind!=='league'||e.start>now||!rulesOk(e.rules)||!integer(p.raceId,1,999999999999)||!integer(p.start,e.start-60,e.start+60)||p.start>now||p.title!==e.name||!Array.isArray(p.rows)||p.rows.length<1||p.rows.length>e.maxDrivers)return null;
 const ids=new Set(),places=new Set(),rows=[];
 for(const r of p.rows){
  if(!exact(r,['id','place','crash'])||!integer(r.id,1,1e12)||ids.has(r.id)||typeof r.crash!=='boolean'||(r.crash?r.place!==null:!integer(r.place,1,p.rows.length)||places.has(r.place)))return null;
  ids.add(r.id);if(!r.crash)places.add(r.place);rows.push({...r,points:score(e.rules,r,p.rows.length)});
 }
 return {id:p.raceId,title:e.name,start:p.start,at:now,rules:{...e.rules},rows,reviewedBy:actor.id,eventKey:eventKey(e)};
}
function resultNames(input,rows){
 const ids=new Set(rows.map(x=>String(x.id))),out={};
 if(!obj(input))return out;
 for(const [id,name] of Object.entries(input))if(ids.has(id)&&text(name,40,1))out[id]=name;
 return out;
}
function view(old,m,a,now){
 // A guest may read only the racing data to which a scoped, expiring grant entitles them.
 // Historical passcodes are never returned, regardless of role.
 const events=old.state.events.map(e=>({...e,passwordRequired:Boolean(e.password),password:e.start<=now?'':e.password}));
 return {version:2,actorId:a.id,scope:a.role,month:m,revision:old.revision,updatedAt:old.updatedAt,rules:old.state.rules,events,results:old.state.results};
}
async function readBody(req){
 if(!req.headers.get('Content-Type')?.startsWith('application/json'))return null;
 const reader=req.body?.getReader();if(!reader)return null;let size=0,chunks=[];
 while(true){let {value,done}=await reader.read();if(done)break;size+=value.length;if(size>65536){await reader.cancel();return null;}chunks.push(value);}
 const b=new Uint8Array(size);let i=0;for(const c of chunks){b.set(c,i);i+=c.length;}
 try{return JSON.parse(new TextDecoder().decode(b));}catch{return null;}
}
// This function does not authenticate tokens. Call only with an authenticated server-derived
// player id from the existing token verifier and the configured faction id.
async function racingGuestActor(db,verifiedPlayerId,faction,now=Math.floor(Date.now()/1000)){
 if(!integer(verifiedPlayerId,1,1e12)||!integer(faction,1,1e12))return null;
 await schema(db);const x=await db.prepare('SELECT expires_at FROM hq_racing_v2_guests WHERE faction_id=? AND player_id=?').bind(faction,verifiedPlayerId).first();
 return x&&x.expires_at>now?{id:verifiedPlayerId,faction,role:'guest',expiresAt:x.expires_at}:null;
}
async function racingSharedV2(req,db,a,now=Math.floor(Date.now()/1000),options={}){
 if(!actorOk(a))return json({error:'Unauthorized'},401);
 try{
  await schema(db);
  if(a.role==='guest'&&!(await racingGuestActor(db,a.id,a.faction,now)))return json({error:'Guest grant expired'},403);
  const url=new URL(req.url),f=a.faction;
  if(req.method==='GET'){
   const m=url.searchParams.get('month');if(!month(m))return json({error:'Invalid month'},400);
   // Bounded historical and planning window, rather than unrestricted access.
   if(m<monthOf(now-366*DAY)||m>monthOf(now+366*DAY))return json({error:'Month unavailable'},403);
   return json(view(await latest(db,f,m),m,a,now));
  }
  if(req.method!=='POST')return json({error:'Method not allowed'},405);
  if(a.role==='guest')return json({error:'Guest read only'},403);
  const p=await readBody(req);if(!obj(p)||typeof p.action!=='string')return json({error:'Invalid request'},400);
  if(p.action==='grantGuest'||p.action==='revokeGuest'){
   if(a.role!=='leader')return json({error:'Forbidden'},403);
   if(!integer(p.id,1,1e12)||p.id===a.id)return json({error:'Invalid guest'},400);
   if(p.action==='grantGuest'){
    // Required integration hook verifies prior enrolled member from existing trusted database.
    if(!integer(p.expiresAt,now+60,now+30*DAY)||typeof options.verifiedFormerMember!=='function'||!await options.verifiedFormerMember(p.id,f))return json({error:'Guest eligibility unverified'},403);
    await db.prepare('INSERT INTO hq_racing_v2_guests(faction_id,player_id,expires_at,granted_by) VALUES(?,?,?,?) ON CONFLICT(faction_id,player_id) DO UPDATE SET expires_at=excluded.expires_at,granted_by=excluded.granted_by').bind(f,p.id,p.expiresAt,a.id).run();
   }else await db.prepare('DELETE FROM hq_racing_v2_guests WHERE faction_id=? AND player_id=?').bind(f,p.id).run();
   return json({accepted:true});
  }
  const m=p.month;if(!month(m)||m<monthOf(now-366*DAY)||m>monthOf(now+366*DAY)||!integer(p.expectedRevision,0,1e9))return json({error:'Invalid month/revision'},400);
  if(p.action==='backfillDecember2026'&&(a.role!=='leader'||a.id!==3765043||f!==54168||m!=='2026-12'))return json({error:'Forbidden'},403);
  const old=await latest(db,f,m);
  if(p.expectedRevision!==old.revision)return json({error:'Revision changed; reload',revision:old.revision},409);
  const state=old.state,events=state.events,results=state.results;
  if(p.action==='publishLeague'){
   if(a.role!=='leader')return json({error:'Forbidden'},403);
   if(!rulesOk(p.rules)||!Array.isArray(p.events)||p.events.length>LIMIT||!p.events.every(e=>eventOk(e,m,now)))return json({error:'Invalid league schedule'},400);
   // Preserve all past races and independent one-offs, including their scoring snapshots.
   state.rules={...p.rules};state.events=[...events.filter(e=>e.start<=now||e.kind==='oneOff'),...p.events.map(e=>({...e,kind:'league',hostId:a.id,rules:{...p.rules},rulesRevision:old.revision+1}))];
  }else if(p.action==='publishOneOff'){
   if(!eventOk(p.event,m,now)||/^r3 league(?: |$)/i.test(p.event.name))return json({error:'Invalid one-off'},400);
   const prior=events.find(e=>eventKey(e)===p.replaceKey);
   if(p.replaceKey&&(!prior||prior.kind!=='oneOff'||prior.start<=now||(prior.hostId!==a.id&&a.role!=='leader')))return json({error:'Cannot edit this race'},403);
   state.events=[...events.filter(e=>e!==prior),{...p.event,kind:'oneOff',hostId:prior?.hostId??a.id}];
  }else if(p.action==='cancelOneOff'){
   const prior=events.find(e=>eventKey(e)===p.eventKey);
   if(!prior||prior.kind!=='oneOff'||prior.start<=now||(prior.hostId!==a.id&&a.role!=='leader'))return json({error:'Cannot cancel this race'},403);
   state.events=events.filter(e=>e!==prior);
  }else if(p.action==='backfillDecember2026'){
   // One-time owner-reviewed historical migration. No schedule mutation or passcodes.
   if(a.role!=='leader'||a.id!==3765043||f!==54168||m!=='2026-12')return json({error:'Forbidden'},403);
   const expectedIds={"1":[21809066],"2":[21825951],"3":[21839434],"7":[21893248],"8":[21908376],"9":[21917275],"10":[21929509],"14":[21987486],"15":[21996108],"16":[22015745,22017207],"17":[22027822],"18":[22039349]},expectedCounts={"1":29,"2":23,"3":24,"7":16,"8":21,"9":22,"10":16,"14":17,"15":19,"16":18,"17":13,"18":15};
   const dates=Object.keys(expectedIds).map(Number),days=new Set(),sourceIds=new Set(),newRecords=[];
   if(!rulesOk(p.rules)||!Array.isArray(p.records)||p.records.length!==dates.length)return json({error:'Complete reviewed December batch required'},400);
   for(const r of p.records){
    if(!exact(r,['sourceRaceIds','start','title','rows'])||!integer(r.start,1,now)||monthOf(r.start)!==m)return json({error:'Invalid historical date'},400);
    const day=new Date(r.start*1000).getUTCDate(),title='R3 league 26-12-'+String(day).padStart(2,'0');
    if(!dates.includes(day)||days.has(day)||r.title!==title||!Array.isArray(r.sourceRaceIds)||r.sourceRaceIds.length!==(day===16?2:1))return json({error:'Unexpected or repeated race date'},400);
    if(JSON.stringify(r.sourceRaceIds)!==JSON.stringify(expectedIds[day])||r.rows?.length!==expectedCounts[day])return json({error:'Historical source or driver count differs from reconciliation'},400);
    days.add(day);
    for(const id of r.sourceRaceIds){if(!integer(id,1,999999999999)||sourceIds.has(id))return json({error:'Repeated source race ID'},409);sourceIds.add(id);}
    const event={kind:'league',name:title,start:r.start,maxDrivers:100,rules:p.rules};
    const record=buildResult({raceId:r.sourceRaceIds[0],start:r.start,title,rows:r.rows},event,now,a);
    if(!record||record.rows.filter(x=>!x.crash).map(x=>x.place).sort((a,b)=>a-b).some((p,i)=>p!==i+1))return json({error:'Invalid result rows'},400);
    newRecords.push({...record,sourceRaceIds:[...r.sourceRaceIds],historicalBackfill:true,names:resultNames(p.names,record.rows)});
   }
   const totals=new Map();
   for(const record of newRecords)for(const row of record.rows){
    const total=totals.get(row.id)||[row.id,0,0,0];total[1]++;total[2]+=Number(row.place===1);total[3]+=row.points;totals.set(row.id,total);
   }
   const canonical=JSON.stringify([...totals.values()].sort((a,b)=>a[0]-b[0]));
   const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical))),b=>b.toString(16).padStart(2,'0')).join('');
   if(digest!=='f89283d528b6289782553d34390317d13dc27e76e01597922250b078e285e16e')return json({error:'Historical driver totals differ from verified reconciliation'},400);
   // Do not overwrite a prior result even if an apparently equivalent batch is supplied.
   const duplicate=results.some(r=>sourceIds.has(r.id)||(r.sourceRaceIds||[]).some(id=>sourceIds.has(id))||newRecords.some(x=>x.title===r.title||x.eventKey===r.eventKey));
   if(duplicate||results.length+newRecords.length>LIMIT)return json({error:'Historical result conflict; reload and reconcile'},409);
   state.results=[...results,...newRecords].sort((a,b)=>a.start-b.start);
  }else if(p.action==='publishResult'){
   if(a.role!=='leader')return json({error:'Forbidden'},403);
   const e=events.find(x=>eventKey(x)===p.eventKey),record=buildResult(p,e,now,a);
   if(!record)return json({error:'Invalid or unmatched reviewed result'},400);
   const previous=results.find(x=>x.id===record.id||(x.sourceRaceIds||[]).includes(record.id)||x.eventKey===record.eventKey||(x.historicalBackfill&&x.title===record.title));
   if(previous){
    if(previous.id===record.id&&previous.eventKey===record.eventKey&&JSON.stringify(previous.rows)===JSON.stringify(record.rows))return json({accepted:true,...view(old,m,a,now)});
    return json({error:'Conflicting result; manual reconciliation required'},409);
   }
   if(results.length>=LIMIT)return json({error:'Monthly result limit'},409);
   state.results=[...results,{...record,names:resultNames(p.names,record.rows)}];
  }else return json({error:'Unknown action'},400);
  if(state.events.length>LIMIT||new Set(state.events.map(e=>e.start)).size!==state.events.length||new Set(state.events.map(e=>e.name.toLowerCase())).size!==state.events.length)return json({error:'Schedule conflict or monthly limit'},409);
  state.events.sort((x,y)=>x.start-y.start);
  if(!await save(db,f,m,old,state,a,now))return json({error:'Revision changed; reload'},409);
  return json({accepted:true,...view({revision:old.revision+1,updatedAt:now,state},m,a,now)});
 }catch{return json({error:'Racing service unavailable'},503);}
}


return {racingGuestActor,racingSharedV2};
})();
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
const optional=['energyPoints','nervePoints','ocPoints','eventPoints','playFrom','playTo','livePlaySeconds','livePlayTo'];
const LIVE_WEEK=604800;
function validLiveSample(p,now=Infinity){
 return p&&Number.isSafeInteger(p.weekStart)&&Number.isSafeInteger(p.livePlayTo)&&p.livePlayTo>p.weekStart&&p.livePlayTo<=Math.min(p.weekStart+LIVE_WEEK,now+60)&&Number.isSafeInteger(p.livePlaySeconds)&&p.livePlaySeconds>=0&&p.livePlaySeconds<=p.livePlayTo-p.weekStart;
}
function validDailyPlay(p){
 return p&&Number.isSafeInteger(p.weekStart)&&p.playFrom===p.weekStart&&Number.isSafeInteger(p.playTo)&&p.playTo>p.weekStart&&p.playTo<=p.weekStart+LIVE_WEEK&&Number.isSafeInteger(p.playSeconds)&&p.playSeconds>=0&&p.playSeconds<=p.playTo-p.weekStart;
}
function mergeLivePlay(old,fresh,merged){
 const oldValid=old?.id===fresh.id&&old.weekStart===fresh.weekStart&&validLiveSample(old);
 const newValid=validLiveSample(fresh);
 const p=newValid&&(!oldValid||fresh.livePlayTo>=old.livePlayTo)?fresh:oldValid?old:null;
 if(!p)return {livePlaySeconds:null,livePlayTo:null};
 if(validDailyPlay(merged)){
  if(merged.playTo>=p.livePlayTo||p.livePlaySeconds<merged.playSeconds||p.livePlaySeconds-merged.playSeconds>p.livePlayTo-merged.playTo)return {livePlaySeconds:null,livePlayTo:null};
 }
 return {livePlaySeconds:p.livePlaySeconds,livePlayTo:p.livePlayTo};
}
function livePlayBundle(rows,week,now,actor,all,eligible){
 const totals=new Map(),allowed=new Set(eligible);
 for(const p of rows){
  if(p.weekStart!==week||!allowed.has(p.id))continue;
  const live=validLiveSample(p,now)&&(!validDailyPlay(p)||p.livePlayTo>p.playTo&&p.livePlaySeconds>=p.playSeconds&&p.livePlaySeconds-p.playSeconds<=p.livePlayTo-p.playTo);
  const daily=validDailyPlay(p)&&p.playTo<=now+60;
  const to=live?p.livePlayTo:daily?p.playTo:null,seconds=live?p.livePlaySeconds:daily?p.playSeconds:null;
  if(to===null)continue;
  if(!totals.has(p.id)||totals.get(p.id).to<=to)totals.set(p.id,{to,seconds,live});
 }
 const values=[...totals.values()],count=values.length,mean=count?values.reduce((n,v)=>n+v.seconds,0)/count:0,scores={};
 if(count>=2&&mean>0)for(const [id,v] of totals)if(all||id===actor)scores[id]=20*v.seconds/mean;
 return {weekStart:week,asOf:now,count,scores};
}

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
 Object.assign(out,mergeLivePlay(old,fresh,out));
 // Legacy subtotal uses unadjusted energy; modern clients use the actual component scores.
 const parts=[out.energy==null?null:40*out.energy/4200,out.nervePoints,out.ocPoints,out.eventPoints,out.donator==='active'?5:out.donator==='inactive'?0:null].filter(Number.isFinite);
 if(['nervePoints','ocPoints','eventPoints'].some(k=>Number.isFinite(out[k])))out.subtotal=parts.length?parts.reduce((a,b)=>a+b,0):null;
 else if(out.subtotal==null&&old?.subtotal!=null)out.subtotal=old.subtotal;
 out.fieldAsOf=stamps;return out;
}
// Calendar v1. One append-only revision and its old-client projection commit together.
const calendarService=(()=>{
 const day=86400, int=Number.isSafeInteger, ready=new WeakSet();
 async function init(db){
  if(ready.has(db))return;
  for(const q of [
   'CREATE TABLE IF NOT EXISTS hq_events (start INTEGER PRIMARY KEY, kind TEXT NOT NULL, hours INTEGER NOT NULL, cancelled INTEGER NOT NULL DEFAULT 0)',
   'CREATE TABLE IF NOT EXISTS hq_calendar (rev INTEGER PRIMARY KEY, at INTEGER, actor INTEGER, items TEXT NOT NULL, delta TEXT NOT NULL)',
   'CREATE TABLE IF NOT EXISTS hq_match_poll (id INTEGER PRIMARY KEY, checked INTEGER, due INTEGER, status TEXT)',
   `CREATE TRIGGER IF NOT EXISTS hq_calendar_sync AFTER INSERT ON hq_calendar BEGIN
    INSERT INTO hq_events(start,kind,hours,cancelled)
    SELECT json_extract(value,'$.start'),json_extract(value,'$.kind'),json_extract(value,'$.hours'),json_extract(value,'$.cancelled')
    FROM json_each(NEW.delta) WHERE true ON CONFLICT(start) DO UPDATE SET kind=excluded.kind,hours=excluded.hours,cancelled=excluded.cancelled;
   END`
  ])await db.prepare(q).run();
  ready.add(db);
 }
 async function current(db){
  const row=await db.prepare('SELECT rev,items FROM hq_calendar ORDER BY rev DESC LIMIT 1').first();
  if(row)return {revision:row.rev,events:JSON.parse(row.items)};
  const {results}=await db.prepare('SELECT * FROM hq_events ORDER BY start').all();
  return {revision:0,events:results.map(e=>({eventId:'legacy-'+e.start,kind:e.kind,title:e.kind==='war'?'Scheduled war':'Scheduled chain',start:e.start,hours:e.hours,state:e.cancelled?'cancelled':'confirmed',source:'legacy',revision:0}))};
 }
 const stack=e=>e&&e.state==='confirmed'&&e.hours>0;
 const locked=(e,t)=>e.start-(stack(e)?e.hours*3600:0)<=t;
 async function save(db,s,updates,actor,t){
  const rev=s.revision+1,map=new Map(s.events.map(e=>[e.eventId,e])),delta=new Map();
  for(const x of updates){
   const prev=map.get(x.eventId);
   if(stack(prev))delta.set(prev.start,{...pick(prev),cancelled:1});
   map.set(x.eventId,{...x,revision:rev,updatedAt:t,createdAt:prev?.createdAt??t,actor});
  }
  const events=[...map.values()].sort((a,b)=>a.start-b.start);
  let last=null;
  for(const e of events.filter(stack)){
   if(last&&e.start-e.hours*3600<last.start&&[e,last].some(x=>x.revision===rev))return false;
   last=e;
   if(e.revision===rev)delta.set(e.start,{...pick(e),cancelled:0});
  }
  const res=await db.prepare('INSERT OR IGNORE INTO hq_calendar(rev,at,actor,items,delta) SELECT ?,?,?,?,? WHERE (SELECT COALESCE(MAX(rev),0) FROM hq_calendar)=?').bind(rev,t,actor,JSON.stringify(events),JSON.stringify([...delta.values()]),s.revision).run();
  return res.meta.changes===1;
 }
 function pick({start,kind,hours}){return {start,kind,hours}}
 const clean=(v,n)=>typeof v==='string'&&v.length<=n&&!/[\x00-\x1f]/.test(v);
 function edits(s,p,t){
  const prev=s.events.find(e=>e.eventId===p.eventId);
  if(p.eventId&&(!prev||locked(prev,t)||prev.source==='Torn'))return;
  if(p.action==='cancel'||p.action==='restore'){
   if(!prev||(p.action==='restore')!==(prev.state==='cancelled'))return;
   const x={...prev,state:p.action==='cancel'?'cancelled':(prev.was||'confirmed'),was:prev.state};
   return locked(x,t)?null:[x];
  }
  if(p.action!=='save'||prev?.state==='cancelled')return;
  const {kind,title,start,end,state,target,hours,notes,repeat,interval}=p;
  if(!['custom','chain','war'].includes(kind)||!clean(title,64)||!title.trim()||!clean(notes,240)||
    !int(start)||start<=t||!int(repeat)||repeat<1||repeat>52||!([1,7,14,28].includes(interval))||
    (prev&&(repeat!==1||prev.kind!==kind))||(end!==null&&(!int(end)||end<=start||end-start>31*day))||
    !(kind==='war'?['optional','planned']:['confirmed','optional']).includes(state)||
    !int(hours)||(kind==='custom'?hours!==0:hours<1||hours>40)||
    (kind==='chain'&&(!int(target)||target<1||target>1000000)))return;
  const entries=[];
  for(let i=0;i<repeat;i++){
   const offset=i*interval*day,e={kind,title:title.trim(),start:start+offset,end:end===null?null:end+offset,state,hours,notes,
    target:kind==='chain'?target:null,source:'HQ',eventId:prev?.eventId||crypto.randomUUID()};
   if(locked(e,t)||e.start>t+366*day||s.events.some(x=>x.eventId!==e.eventId&&x.state!=='cancelled'&&x.start===e.start&&x.kind===kind&&x.title===e.title))return;
   entries.push(e);
  }
  return entries;
 }
 async function route(req,db,id,leader,t,legacy){
  await init(db);
  const url=new URL(req.url);
  if(req.method==='GET'){
   const poll=await db.prepare('SELECT checked,due,status FROM hq_match_poll WHERE id=1').first();
   const head=await db.prepare('SELECT MAX(rev) AS r FROM hq_calendar').first();
   const meta={version:1,actorId:id,faction:FACTION,leader,poll,at:t};
   if(head.r&&String(head.r)===url.searchParams.get('since'))return json({...meta,revision:head.r});
   return json({...meta,...await current(db)});
  }
  if(!leader)return json({error:'Forbidden'},403);
  if(req.method!=='POST')return json({error:'Method not allowed'},405);
  const p=await readJson(req,2048),s=await current(db);
  if(!p)return json({error:'Invalid request'},400);
  let list;
  if(legacy){
   const prior=s.events.find(e=>e.start===p.start&&stack(e));
   if(prior&&(prior.source!=='legacy'||locked(prior,t)))return json({error:'Managed or locked event'},409);
   if(p.cancel===true&&Object.keys(p).length===2){
    if(!prior)return json({accepted:false});
    list=[{...prior,state:'cancelled',was:'confirmed'}];
   }else{
    if(Object.keys(p).length!==3||!int(p.start)||!int(p.hours)||p.hours<1||p.hours>40||!['war','chain'].includes(p.kind)||p.start-p.hours*3600<=t||p.start>t+366*day)return json({error:'Invalid event'},400);
    list=[{...pick(p),eventId:prior?.eventId||crypto.randomUUID(),state:'confirmed',source:'legacy',title:'Scheduled '+p.kind}];
   }
  }else{
   if(p.expectedRevision!==s.revision)return json({error:'Reload calendar'},409);
   list=edits(s,p,t);
  }
  if(!list)return json({error:'Invalid or locked event'},400);
  if(!await save(db,s,list,id,t))return json({error:'Revision or stacking conflict'},409);
  return json(legacy?{accepted:true}:{accepted:true,revision:s.revision+1});
 }
 // Tuesdays measured in UTC from 1970-01-06 12:00.
 function delay(t,matched){
  const elapsed=(t-475200)%(7*day);
  return Math.min(7*day-elapsed,matched?900:elapsed<600?60:elapsed<3600?300:elapsed<day?900:3600);
 }
 async function reconcile(db,w,t){
  if(w===null)return 'Awaiting evidence';
  if(!w||!int(w.war_id)||w.war_id<1||!int(w.start)||w.start<t-31*day||w.start>t+14*day||
    !(w.end===null||w.end===0||int(w.end)&&w.end>w.start&&w.end<=t)||
    !Array.isArray(w.factions)||w.factions.length!==2||!w.factions.some(f=>f.id===FACTION))throw Error();
  const o=w.factions.find(f=>f.id!==FACTION);
  if(!o||!int(o.id)||o.id<1||!clean(o.name,100)||!o.name.trim())throw Error();
  const s=await current(db),war=s.events.find(e=>e.warId===w.war_id);
  if(war){
   if(war.opponent!==o.id||war.end&&!w.end)return 'Review source';
   if(war.start===w.start&&war.end===(w.end||null)&&war.opponentName===o.name)return war.hours?'Verified':'Review late match';
   if(war.start!==w.start&&locked(war,t))return 'Review locked timing';
  }
  const plans=s.events.filter(e=>e.kind==='war'&&e.state!=='cancelled'&&!e.warId&&
    (e.source==='legacy'?e.start===w.start:e.start>=w.start-2*day&&e.start<=w.start+2*day));
  if(!war&&(plans.length>1||s.events.some(e=>e.kind==='war'&&stack(e)&&!plans.includes(e)&&Math.abs(e.start-w.start)<2*day)))return 'Review overlap';
  const plan=war||plans[0],hours=plan?.hours??40;
  const late=w.start-hours*3600<=t&&!(plan&&stack(plan)&&plan.start===w.start);
  const e={...plan,eventId:plan?.eventId||'war-'+w.war_id,kind:'war',source:'Torn',title:'War vs '+o.name,
   plannedStart:plan?.plannedStart??plan?.start??null,warId:w.war_id,opponent:o.id,opponentName:o.name,
   start:w.start,end:w.end||null,state:'confirmed',hours:late?0:hours};
  if(war?.hours===0)e.hours=0;
  if(!await save(db,s,[e],0,t))return 'Review conflict';
  return e.hours?'Verified':'Review late match';
 }
 async function poll(env,t=Math.floor(Date.now()/1000)){
  const db=env.DB,key=env.CALENDAR_PUBLIC_KEY;
  if(!key)return;
  await init(db);
  const claim=await db.prepare("INSERT INTO hq_match_poll(id,checked,due,status) VALUES(1,?,?,'Checking') ON CONFLICT(id) DO UPDATE SET checked=excluded.checked,due=excluded.due,status='Checking' WHERE due<=? OR status='Source unavailable'").bind(t,t+60,t).run();
  if(!claim.meta.changes)return;
  let status='Network failure';
  try{
   const r=await fetch('https://api.torn.com/v2/faction/'+FACTION+'/wars?comment=RenegadeHQ',{headers:{Authorization:'ApiKey '+key.trim()},redirect:'manual',signal:AbortSignal.timeout(12000)});
   const stamp=Date.parse(r.headers.get('Date'))/1000,age=Number(r.headers.get('Age')||0);
   status='Invalid JSON';
   const data=await r.json().catch(()=>null),code=data?.error?.code;
   if(int(code)&&code>=0&&code<10000)status='Torn error '+code;
   else if(!r.ok)status='HTTP '+r.status;
   else if(!Number.isFinite(stamp))status='Missing server date';
   else if(Math.abs(t-stamp)>90)status='Stale server date';
   else if(!Number.isFinite(age)||age<0||age>60)status='Invalid cache age';
   else if(data){
    status='Missing ranked field';
    if(data.wars?.ranked!==undefined){
     status='Invalid ranked data';
     try{status=await reconcile(db,data.wars.ranked,t)}
     catch(err){if(String(err?.message).includes('D1_'))status='Calendar database error'}
    }
   }
  }catch(err){if(status==='Network failure'&&err?.name==='TimeoutError')status='Request timeout'}
  await db.prepare('UPDATE hq_match_poll SET status=?,due=? WHERE id=1 AND checked=?').bind(status,t+delay(t,status==='Verified'),t).run();
 }
 return {route,poll};
})();

export default {async scheduled(controller,env,ctx){ctx.waitUntil(calendarService.poll(env));},async fetch(request,env,ctx){
 const url=new URL(request.url),now=Math.floor(Date.now()/1000),secret=env.ALPHA_TOKEN,enabled=typeof secret==='string'&&secret.length>=32;
 try{
 if(request.method==='GET'&&url.pathname==='/health'){const r=await env.DB.prepare('SELECT 1 AS ready').first();return json({service:'renegade-hq',status:'closed-beta',databaseReady:r?.ready===1,reportsEnabled:enabled});}
 const events=url.pathname==='/v1/beta/events', racing=url.pathname==='/v1/beta/racing', racingV2=url.pathname==='/v1/beta/racing-v2';
 const alpha=url.pathname==='/v1/alpha/report',register=url.pathname==='/v1/beta/register',roles=url.pathname==='/v1/beta/roles',invite=url.pathname==='/v1/beta/invites';
 const calendar=url.pathname==='/v1/beta/calendar';
 const memberArm=url.pathname==='/v1/beta/armory';
 const arm=['/v1/owner/armory','/v1/beta/armory-111'].includes(url.pathname);
 const cw=url.pathname==='/v1/owner/chain';if(!memberArm&&!arm&&!cw&&!calendar&&!racingV2&&!racing&&!events&&!alpha&&!register&&!roles&&!invite&&url.pathname!=='/v1/beta/report')return json({error:'Not found'},404);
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
 if(memberArm)return await armoryMember103(request,env,now,id);
 if(arm)return await armoryRoute102(request,env,now,id);
 if(cw){const accessRow=await access(env.DB,id,now);return (id!==OWNER||accessRow?.role==='leader')&&accessRow&&accessRow.verified_at<=now&&request.headers.get('Authorization')==='Bearer '+id+'.'+await token(env.ALPHA_TOKEN,id)?await pilot94(request,env,now,id):json({},403)}
 await schema(env.DB,now);
 const entry=await access(env.DB,id,now);
 if(racingV2){
   const guestRequested=url.searchParams.get('guest')==='1';
   const actor=guestRequested||!entry?await hqRacingV2.racingGuestActor(env.DB,id,FACTION,now):['member','leader'].includes(entry.role)?{id,faction:FACTION,role:entry.role}:null;
   if(!actor)return json({error:'Racing membership or guest grant required'},401);
   return hqRacingV2.racingSharedV2(request,env.DB,actor,now,{verifiedFormerMember:async(target,f)=>f===FACTION&&Boolean(await env.DB.prepare('SELECT player_id FROM hq_access WHERE player_id=? AND verified_at>0').bind(target).first())});
 }
 if(!entry)return json({error:'Membership verification expired'},401);
 const leader=entry.role==='leader';
 if(calendar||events&&request.method==='POST'){
  if(!['leader','member'].includes(entry.role))return json({error:'Forbidden'},403);
  if(calendar&&request.method==='GET'&&env.CALENDAR_PUBLIC_KEY&&ctx?.waitUntil)ctx.waitUntil(calendarService.poll(env).catch(()=>{}));
  return await calendarService.route(request,env.DB,id,leader,now,events);
 }
 if(racing)return racingSchedule(request,env.DB,{id,faction:FACTION,role:entry.role},now);
 if(events){
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS hq_events (start INTEGER PRIMARY KEY, kind TEXT NOT NULL, hours INTEGER NOT NULL, cancelled INTEGER NOT NULL DEFAULT 0)").run();
 if(request.method==='GET'){
 const rows=await env.DB.prepare("SELECT start,kind,hours FROM hq_events WHERE cancelled=0 AND start>=? ORDER BY start LIMIT 250").bind(now-366*86400).all();
 return json({events:rows.results});
 }
 return json({error:'Method not allowed'},405);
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
 const knownMembers=(await env.DB.prepare('SELECT player_id AS id,verified_at+86400 AS expiresAt FROM hq_access WHERE verified_at>0 ORDER BY player_id').all()).results;
 const members=all?knownMembers.filter(x=>x.expiresAt>=now):undefined;
 const livePlaytime=livePlayBundle(cohortRows.map(x=>x.report),current,now,id,all,knownMembers.map(x=>x.id));
 return json({id,role:leader?'leader':'member',reports,cohorts,expiresAt:entry.verified_at+TTL,capabilities:{energyPoints:true,reportRetention:true,livePlaytimeV1:true},livePlaytime,...(all?{members}:{})});
 }
 if(request.method!=='POST')return json({error:'Method not allowed'},405);
 const p=await readJson(request);
 if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).some(k=>!fields.includes(k)&&!optional.includes(k))||fields.some(k=>!Object.hasOwn(p,k))||optional.some(k=>Object.hasOwn(p,k)&&p[k]!==null&&(!Number.isFinite(p[k])||p[k]<0||p[k]>(k==='playFrom'||k==='playTo'||k==='livePlayTo'?4102444800:10000000))))return json({error:'Invalid fields'},400);
 const current=now-((now+345600)%WEEK);
 if(p.id!==id||p.faction!==FACTION||!Number.isInteger(p.weekStart)||![current,current-WEEK].includes(p.weekStart)||!Number.isInteger(p.asOf)||p.asOf<p.weekStart||p.asOf>Math.min(now+60,p.weekStart+WEEK)||!['active','inactive','pending'].includes(p.donator)||fields.slice(4).filter(k=>k!=='donator').some(k=>!num(p[k])))return json({error:'Invalid report'},400);
 if((p.livePlaySeconds!=null||p.livePlayTo!=null)&&!validLiveSample(p,now))return json({error:'Invalid live playtime'},400);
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
async function watch(req,env,t){
 if(req.method!=='POST')return json({},405);
 const p=await req.json().catch(()=>null);
 if(p?.mode==='shifts'){
  const db=env.DB,sql=(q,...args)=>db.prepare(q).bind(...args);
  const head=await db.prepare('SELECT rev,items FROM hq_calendar ORDER BY rev DESC LIMIT 1').first();
  const e=head&&JSON.parse(head.items).find(x=>x.eventId===p.eventId&&x.kind==='chain'&&x.state==='confirmed');
  if(!e||e.start!==p.start||e.end!==p.end||e.end<=t||e.end<=e.start||e.end-e.start>2678400||p.revision!==(e.revision||0))return json({},409);
  const drill=p.practice===true,actor=drill?p.rabbit:OWNER;
  if(drill&&![1,2,3].includes(actor))return json({},400);
  const k=JSON.stringify([e.eventId,e.start,e.end,e.revision||0,drill]);
  await db.prepare('CREATE TABLE IF NOT EXISTS hq_shifts93(k TEXT PRIMARY KEY,v INTEGER,body TEXT)').run();
  const old=await sql('SELECT v,body FROM hq_shifts93 WHERE k=?',k).first();
  let v=old?.v||0,seats=old?JSON.parse(old.body):{};
  const {action,at,role}=p;
  if(action!=='read'){
   if(p.version!==v)return json({},409);
   if(action==='reset'&&drill)seats={};
   else{
    if(!['primary','backup'].includes(role)||!Number.isSafeInteger(at)||at<e.start||at>=e.end||(at-e.start)%3600||at+3600<=t)return json({},400);
    const row=seats[at]??={},seat=row[role],busy=Object.values(row).some(x=>x.id===actor);
    if(action==='join'&&!seat&&!busy)row[role]={id:actor};
    else if(action==='offer'&&seat?.id===actor&&!seat.open)seat.open=true;
    else if(action==='cancel'&&seat?.id===actor&&seat.open)delete seat.open;
    else if(action==='accept'&&seat?.open&&!busy)row[role]={id:actor,from:seat.id};
    else if(action==='leave'&&seat?.id===actor)delete row[role];
    else if(action==='check'&&seat?.id===actor&&t>=at-300)seat.checked=t;
    else return json({},409);
   }
   const write=await sql('INSERT INTO hq_shifts93(k,v,body) SELECT ?,?,? WHERE (SELECT MAX(rev) FROM hq_calendar)=? AND COALESCE((SELECT v FROM hq_shifts93 WHERE k=?),0)=? ON CONFLICT(k) DO UPDATE SET v=excluded.v,body=excluded.body',k,v+1,JSON.stringify(seats),head.rev,k,v).run();
   if(!write.meta.changes)return json({},409);
   v++;
  }
  return json({actor,practice:drill,version:v,seats,server:t});
 }
 if(!p||typeof p.device!=='string'||!/^[a-f0-9]{24}$/.test(p.device)||!['shadow','drill'].includes(p.mode))return json({},400);
 const db=env.DB,d=p.device,m=p.mode,a=p.action;
 const q=(s,...x)=>db.prepare(s).bind(...x);
 await db.prepare('CREATE TABLE IF NOT EXISTS hq_watch1(mode TEXT PRIMARY KEY,v INTEGER,body TEXT)').run();
 await q("INSERT OR IGNORE INTO hq_watch1 VALUES(?,0,'{}')",m).run();
 const read=()=>q('SELECT * FROM hq_watch1 WHERE mode=?',m).first();
 const put=async(r,s)=>(await q('UPDATE hq_watch1 SET v=v+1,body=? WHERE mode=? AND v=?',JSON.stringify(s),m,r.v).run()).meta.changes;
 if(m==='shadow'){
  const r=await read(),s=JSON.parse(r.body);
  if(!(s.due>t)&&await put(r,{...s,due:t+10})){
   let x=null;
   try{
    const res=await fetch('https://api.torn.com/v2/faction/54168/chain?comment=RenegadeHQ&timestamp='+t,{headers:{Authorization:'ApiKey '+env.CALENDAR_PUBLIC_KEY.trim()},redirect:'error',signal:AbortSignal.timeout(5500)});
    const c=(await res.json()).chain,at=Date.parse(res.headers.get('date'))/1000,age=Number(res.headers.get('age')||0);
    if(res.ok&&[at,age,c.id,c.start,c.current,c.max,c.timeout,c.cooldown].every(n=>Number.isSafeInteger(n)&&n>=0)&&age<=5&&Math.abs(t-at)<=6&&at-age>(s.at||0)&&c.timeout<=300&&(!c.current||c.cooldown||c.start&&c.start<=at&&c.timeout)){
     const id=c.id,start=c.start,n=c.current,phase=c.cooldown?'Cooldown':!n?'Idle':n<10?'Warm-up':'Active';
     let end=Math.min(t,at)-age+c.timeout;
     if(phase==='Warm-up')end=Math.min(end,start+300);
     if(start&&start===s.start&&n===s.n)end=Math.min(end,s.end);
     if(!n||c.cooldown||start>(s.start||0)||start===s.start&&n>=s.n&&(!id||!s.id||id===s.id))x={id,start,n,phase,end,at:at-age,max:c.max,ms:Date.now()-t*1000,incident:start+'-'+n};
    }
   }catch{}
   for(let i=0;i<4;i++){
    const row=await read(),old=JSON.parse(row.body);
    if(old.due!==t+10||await put(row,x?{...old,...x,bad:false,due:t+(x.phase==='Idle'?30:10)}:{...old,bad:true,due:t+30}))break;
   }
  }
 }
 if(m==='shadow'){const r=await read();return json({...JSON.parse(r.body),server:t,version:r.v,mode:m})}
 for(let i=0;i<5;i++){
  const r=await read();let s=JSON.parse(r.body);
  if(m==='drill'){
   if(a==='start'&&!(s.end>t))s={start:t,n:4998,phase:'Active',end:t+130,incident:t+'-4998'};
   if(a==='stop'&&s.primary?.d===d&&p.incident===s.incident)s.end=t;
   if(s.end<=t)s.phase='Drill over';
   s.at=t;
   if(a==='advance'&&p.incident===s.incident&&s.phase==='Active'){s.n++;s.end=t+300;s.incident=s.start+'-'+s.n}
  }
  if(s.round!==s.incident){s.round=s.incident;s.claim=null;s.pass=false;s.failed=null}
  const left=s.end-t,ok=!s.bad&&t-s.at<=18&&s.phase==='Active'&&left>0;
  const role=['primary','backup'].find(k=>s[k]?.d===d);
  if(role&&s[role].until>t&&a!=='leave')s[role].until=t+16;
  for(const k of ['primary','backup'])if(s[k]&&(s[k].until<=t||a==='leave'&&k===role)){
   delete s[k];if(k==='primary'&&left<=120)s.pass=true;
  }
  if(['primary','backup'].includes(a)&&!s[a]&&s.primary?.d!==d&&s.backup?.d!==d)s[a]={d,until:t+16};
  const who=s.primary?.d===d?'primary':s.backup?.d===d?'backup':null;
  if(s.claim&&(s.claim.until<=t||s[s.claim.role]?.d!==s.claim.d||a==='pass'&&s.claim.d===d&&p.incident===s.incident)){s.failed=s.claim.role;s.claim=null;s.pass=true}
  if(a==='pass'&&who==='primary'&&p.incident===s.incident)s.pass=true;
  if(m==='drill'&&a==='claim'&&ok&&left<=120&&who&&(left<=60||who==='primary'&&(!s.pass||s.failed==='backup')||who==='backup'&&(s.pass||left<=90))&&!s.claim&&p.incident===s.incident)s.claim={role:who,d,until:Math.min(t+20,s.end)};
  if(await put(r,s))return json({...s,primary:s.primary?.until||0,backup:s.backup?.until||0,who,claim:s.claim?{role:s.claim.role,until:s.claim.until}:null,server:t,version:r.v+1,mode:m});
 }
 return json({},409);
}
async function pilot94(req,env,t,id){
 const p=await req.clone().json().catch(()=>null),leader=id===OWNER;
 const allowed=x=>x===OWNER||String(env.CHAIN_PILOT_IDS||'').split(',').includes(String(x));
 if(!allowed(id))return json({},403);
 if(!p)return json({},400);
 if(!['live','team','shifts'].includes(p.mode))return leader?watch(req,env,t):json({},403);
 const db=env.DB,q=(s,...a)=>db.prepare(s).bind(...a);
 const head=await db.prepare('SELECT rev,items FROM hq_calendar ORDER BY rev DESC LIMIT 1').first();
 const plans=(head?JSON.parse(head.items):[]).filter(e=>e.kind==='chain'&&e.state==='confirmed'&&e.end>t&&e.end>e.start&&e.end-e.start<=2678400);
 const key=e=>JSON.stringify([e.eventId,e.start,e.end,e.revision||0,false]);
 const board=async e=>await q('SELECT v,body FROM hq_shifts93 WHERE k=?',key(e)).first()||{v:0,body:'{}'};
 await db.prepare('CREATE TABLE IF NOT EXISTS hq_shifts93(k TEXT PRIMARY KEY,v INTEGER,body TEXT)').run();
 const roles=['primary','backup'],a=p.action;
 if(p.mode==='shifts'){
  if(p.practice===true)return leader?watch(req,env,t):json({},403);
  const e=plans.find(x=>x.eventId===p.eventId&&x.start===p.start&&x.end===p.end&&(x.revision||0)===p.revision);
  if(!e)return json({},409);
  const b=await board(e),seats=JSON.parse(b.body),{at,role,target}=p;
  if(a!=='read'){
   if(b.v!==p.version||!roles.includes(role)||!Number.isSafeInteger(at)||at<e.start||at>=e.end||(at-e.start)%3600||at+3600<=t)return json({},409);
   const row=seats[at]??={},seat=row[role],busy=x=>roles.some(r=>row[r]?.id===x);
   if(a==='invite'&&leader&&!seat&&Number.isSafeInteger(target)&&target>0&&allowed(target)&&!busy(target)&&await access(db,target,t))row[role]={invite:target};
   else if(a==='remove'&&leader&&seat||a==='decline'&&seat?.invite===id||a==='leave'&&seat?.id===id)delete row[role];
   else if(a==='join'&&(!seat||seat.invite===id)&&!busy(id))row[role]={id};
   else if(a==='offer'&&seat?.id===id&&!seat.open)seat.open=true;
   else if(a==='cancel'&&seat?.id===id&&seat.open)delete seat.open;
   else if(a==='accept'&&seat?.open&&!busy(id))row[role]={id,from:seat.id};
   else if(a==='check'&&seat?.id===id&&t>=at-300)seat.checked=t;
   else return json({},409);
   if(['join','accept'].includes(a)&&plans.some(x=>x!==e&&x.start<Math.min(e.end,at+3600)&&x.end>at))return json({},409);
   const write=await q('INSERT INTO hq_shifts93(k,v,body) SELECT ?,?,? WHERE (SELECT MAX(rev) FROM hq_calendar)=? AND COALESCE((SELECT v FROM hq_shifts93 WHERE k=?),0)=? ON CONFLICT(k) DO UPDATE SET v=excluded.v,body=excluded.body',key(e),b.v+1,JSON.stringify(seats),head.rev,key(e),b.v).run();
   if(!write.meta.changes)return json({},409);
   b.v++;
  }
  return json({actor:id,practice:false,version:b.v,seats,server:t});
 }
 const team=p.mode==='team',d=p.device;
 if(typeof d!=='string'||!/^[a-f0-9]{24}$/.test(d))return json({},400);
 const sample=team?null:await (await watch(new Request('https://internal/',{method:'POST',body:JSON.stringify({mode:'shadow',device:d})}),env,t)).json();
 const e=plans.sort((a,b)=>a.start-b.start)[0];
 const seats=e&&!team?JSON.parse((await board(e)).body):{};
 const at=e?e.start+Math.floor((t-e.start)/3600)*3600:0;
 const row=seats[at]||{},soon=at+3600;
 const reminder=soon-t<=300&&roles.find(r=>seats[soon]?.[r]?.id===id&&!seats[soon][r].checked);
 const m=team?'team94':'live94';
 await db.prepare('CREATE TABLE IF NOT EXISTS hq_watch1(mode TEXT PRIMARY KEY,v INTEGER,body TEXT)').run();
 await q("INSERT OR IGNORE INTO hq_watch1 VALUES(?,0,'{}')",m).run();
 for(let i=0;i<4;i++){
  const b=await q('SELECT * FROM hq_watch1 WHERE mode=?',m).first();
  let z=JSON.parse(b.body);
  if(team&&leader&&a==='start'&&!(z.end>t))z={start:t,end:t+130,n:10};
  if(team&&leader&&a==='advance'&&z.end>t&&p.incident===z.start+'-'+z.n){z.n++;z.end=t+300}
  if(team&&leader&&a==='stop')z.end=t;
  const s=team?{phase:z.end>t?'Active':'Drill over',start:z.start,n:z.n,end:z.end,incident:z.start+'-'+z.n,at:t}:sample;
  if(!team&&s.version<z.source)return json({},409);
  z.source=s.version;
  const left=s.end-t,ok=s.phase==='Active'&&!s.bad&&t-s.at<=18&&left>0;
  if(ok&&s.incident!==z.round){z.round=s.incident;z.claim=null;z.failed={}}
  const linked=team||!!(e&&e.start<=t&&s.start>=e.start&&s.start<e.end&&plans.filter(x=>x.start<=t).length===1);
  const ready=p.ready===true&&a!=='leave';
  const mine=roles.find(r=>row[r]?.id===id);
  for(const r of roles){
   const x=z[r];
   if(x&&(x.until<=t||!team&&(!row[r]?.checked||row[r].id!==x.id||x.slot!==at)||x.id===id&&x.d===d&&!ready))delete z[r];
  }
  if(ready)for(const r of roles){
   const x=z[r];
   if(x?x.id===id&&x.d===d:team?a===r&&!roles.some(k=>z[k]?.id===id):r===mine&&row[r].checked)z[r]={id,d,until:t+13,slot:at};
  }
  const who=roles.find(r=>z[r]?.id===id&&z[r].d===d);
  if(ok){
   const c=z.claim;
   if(c&&(c.until<=t||c.role&&z[c.role]?.d!==c.d||c.id===id&&c.d===d&&(!ready||a==='pass'&&p.incident===s.incident))){z.failed[c.id]=true;z.claim=null}
   if(who&&a==='pass'&&p.incident===s.incident)z.failed[id]=true;
  }
  const viable=r=>linked&&z[r]&&!z.failed?.[z[r].id];
  const tier=!ok||left>120?0:left<=60||!viable('primary')&&!viable('backup')?3:left<=90||!viable('primary')?2:1;
  const called=ready&&!!tier&&(tier===3||!!who&&!!viable(who)&&(who==='primary'||tier>=2));
  if(called&&!z.claim&&a==='claim'&&p.incident===s.incident)z.claim={id,d,role:who,until:Math.min(t+15,s.end)};
  if(!(await q('UPDATE hq_watch1 SET v=v+1,body=? WHERE mode=? AND v=?',JSON.stringify(z),m,b.v).run()).meta.changes)continue;
  return json({...s,mode:p.mode,server:t,version:b.v+1,tier,called,linked,who,mine,checked:!!row[mine]?.checked,reminder,soon,primary:z.primary?.until||0,backup:z.backup?.until||0,claim:ok&&z.claim?{id:z.claim.id,until:z.claim.until,mine:z.claim.d===d&&z.claim.id===id}:null});
 }
 return json({},409);
}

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
async function armoryRoute102(req,env,now,id){
 const db=env.DB,actor=await access(db,id,now);
 const pilot=new URL(req.url).pathname==='/v1/beta/armory-111';
 if(pilot&&env.ARMORY_111_PILOT!=='enabled')return json({},404);
 const leader=actor?.role==='leader';
 if(!actor||!Number.isSafeInteger(actor.verified_at)||actor.verified_at<=now-TTL||actor.verified_at>now||
    (pilot?!['member','leader'].includes(actor.role):id!==OWNER||!leader)||
    !await equal(req.headers.get('Authorization')||'','Bearer '+id+'.'+await token(env.ALPHA_TOKEN,id)))return json({},403);
 await db.prepare('CREATE TABLE IF NOT EXISTS armory102 (f INTEGER PRIMARY KEY,rev INTEGER,body TEXT)').run();
 const saved=await db.prepare('SELECT rev,body FROM armory102 WHERE f=?').bind(FACTION).first();
 const state=saved?JSON.parse(saved.body):{stock:null,log:[]},rev=saved?.rev||0;
 init111(state);
 const respond=revision=>{
  const stock=state.until>now?state.stock:null;
  if(!pilot)return json({...state,rev:revision,stock,schema:111});
  const current=stock&&state.at>(now-300)*1000?stock:null;
  const claims=Object.values(state.claims).filter(c=>leader||c.by===id);
  return json({rev:revision,at:state.at,leader,claims,...view111(current,state.marks,id,new URL(req.url).searchParams.get('mission')==='1',now*1000,leader)});
 };
 if(req.method==='GET')return respond(rev);
 if(req.method!=='POST')return json({},405);
 const body=await req.text();if(body.length>1200000)return json({},413);
 try{
  const p=JSON.parse(body);
  if(p.rev!==rev)return json({},409);
  if(p.op==='marks'){
   const error=edit111(state,p,id,leader,rev+1,now*1000);
   if(error)return json({},error);
  }else if(pilot)return json({},403);
  else if(p.op==='stock'){
   const stock=stock102(p.stock,now*1000),rows=stock.weapons.concat(stock.armor);
   const at=Math.min(...rows.map(r=>r.at));
   if(at<=now*1000-300000||at<(state.at||0))return json({},409);
   Object.assign(state,{stock,at,until:Math.floor(at/1000)+3600});returns111(state,rev+1,now*1000);
  }else if(p.op==='review'){
   const {uid,base,policy,owner}=p;
   const x=state.stock?.weapons.concat(state.stock.armor).find(r=>r.uid===uid&&r.base===base);
   const old=state.log.filter(e=>e.uid===uid).at(-1);
   if(!x||state.at<=now*1000-300000||!Number.isSafeInteger(owner)||owner<0||!Number.isInteger(policy)||policy<0||policy>2||
      (owner!==OWNER&&owner!==0)||(!owner&&policy!==0)||p.confirm!==true||old&&old.base!==base)return json({},400);
   if(state.marks[uid]&&!state.marks[uid].legacy||state.claims[uid])return json({},409);
   state.log.push({uid,base,owner,policy,by:id,at:now*1000});init111(state);
  }else return json({},400);
 }catch{return json({},400)}
 const encoded=JSON.stringify(state);if(new TextEncoder().encode(encoded).length>1500000)return json({},413);
 const q=await db.prepare('INSERT INTO armory102(f,rev,body) VALUES(?,?,?) ON CONFLICT(f) DO UPDATE SET rev=excluded.rev,body=excluded.body WHERE armory102.rev=?').bind(FACTION,rev+1,encoded,rev).run();
 return q.meta.changes===1?respond(rev+1):json({},409);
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
async function armoryMember103(req,env,now,id){
 if(env.ARMORY_MEMBER_READ!=='enabled')return json({},404);
 if(req.method!=='GET')return json({},405);
 const actor=await access(env.DB,id,now);
 if(!actor||!['member','leader'].includes(actor.role)||!Number.isSafeInteger(actor.verified_at)||
    actor.verified_at>now||actor.verified_at<=now-TTL||
    !await equal(req.headers.get('Authorization')||'','Bearer '+id+'.'+await token(env.ALPHA_TOKEN,id)))return json({},403);
 const saved=await env.DB.prepare('SELECT rev,body FROM armory102 WHERE f=?').bind(FACTION).first();
 if(!saved)return json({},503);
 const state=JSON.parse(saved.body);
 if(!state.stock||!Number.isSafeInteger(state.at)||state.at>now*1000||state.at<=(now-300)*1000||state.until<=now)return json({},503);
 const clean=stock102(state.stock,now*1000);
 const mission=new URL(req.url).searchParams.get('mission')==='1';
 return json({rev:saved.rev,at:state.at,stock:memberStock103(clean,state.log.filter(r=>!state.marks?.[r.uid]||state.marks[r.uid].legacy),now*1000,mission,OWNER)});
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
  if(r.owner===actor)mine.push({...row,holder});
  if(holder.endsWith(' ['+actor+']'))borrowed.push(row);
  if(holder==='In armory'&&!r.request&&(r.policy===2||mission&&r.policy===1))available.push({...row,detail});
 }
 return {available,mine,borrowed,all};
}
function init111(state){
 state.marks??={};state.claims??={};
 for(const r of state.log)if(!state.marks[r.uid]||state.marks[r.uid].legacy)
  state.marks[r.uid]={...r,version:r.at,legacy:true,request:false,donated:false};
}
function returns111(state,rev,now){
 for(const x of [...state.stock.weapons,...state.stock.armor]){
  const r=state.marks[x.uid];
  if(r?.request&&r.base===x.base&&x.holder==='In armory'&&x.at>r.at&&x.at<=now){
   Object.assign(r,{request:false,policy:0,returnedAt:x.at,version:rev,at:now});
  }
 }
}
function edit111(state,p,actor,leader,rev,now){
 if(!Array.isArray(p.items)||!p.items.length||p.items.length>1000)return 400;
 const rows=new Map([...(state.stock?.weapons||[]),...(state.stock?.armor||[])].map(x=>[x.uid,x]));
 const seen=new Set();
 for(const change of p.items){
  const {uid,base,owner,policy,request=false,donated=false,version,action}=change;
  if(!positiveId(uid)||!positiveId(base)||seen.has(uid)||!(owner==='Faction'||positiveId(owner))||
    ![0,1,2].includes(policy)||typeof request!=='boolean'||typeof donated!=='boolean'||request&&policy!==0||donated&&owner!=='Faction')return 400;
  seen.add(uid);
  const old=state.marks[uid],x=rows.get(uid);
  if(x&&x.base!==base||old&&old.base!==base)return 409;
  const live=x&&x.at<=now&&x.at>now-300000;
  if(action==='deposit'){
   if(owner!==actor&&owner!=='Faction'||request||donated)return 403;
   if(old&&old.owner!==actor||old?.request||state.claims[uid])return 409;
   if(Object.keys(state.claims).length>=1000)return 413;
   state.claims[uid]={uid,base,owner,policy,by:actor,at:now};
   continue;
  }
  if(!leader&&(!old||old.owner!==actor||owner!==actor||donated||action!=='edit'))return 403;
  if(action==='reject'&&leader){delete state.claims[uid];continue}
  if(action==='approve'&&leader){
   const c=state.claims[uid];
   if(!live||!c||c.base!==base||c.owner!==owner||c.policy!==policy||x.at<=c.at||old&&old.owner!==c.by||request||donated)return 409;
   delete state.claims[uid];
  }else if(action!=='edit'||state.claims[uid])return 409;
  if((old?.version||0)!==version||old?.donated&&!donated||old?.request&&(owner!==old.owner||policy!==0))return 409;
  if(request&&!old?.request&&!leader&&(!live||x.holder==='In armory'))return 409;
  state.marks[uid]={uid,base,owner,policy,request,donated,by:actor,version:rev,at:now};
 }
 return 0;
}
