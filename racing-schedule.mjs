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
export async function racingSchedule(request,db,actor,now=Math.floor(Date.now()/1000)){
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
