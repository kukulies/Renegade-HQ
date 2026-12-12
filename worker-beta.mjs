// Renegade HQ beta. Tokens derived from the existing owner secret; never accepts Torn keys.
const FACTION=54168, OWNER=3765043, CKUK=3776628, KUK=3781007, WEEK=604800;
const IDS=[OWNER,CKUK,KUK], leaders=[OWNER,CKUK];
const headers={'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const json=(x,status=200)=>new Response(JSON.stringify(x),{status,headers});
const enc=new TextEncoder();
const num=v=>v===null||(typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=10000000);
async function equal(a,b){const [x,y]=await Promise.all([a,b].map(v=>crypto.subtle.digest('SHA-256',enc.encode(v))));let d=0;for(let i=0;i<32;i++)d|=new Uint8Array(x)[i]^new Uint8Array(y)[i];return d===0;}
async function token(secret,id){const k=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',k,enc.encode('rrr-beta-v1:'+id))),x=>x.toString(16).padStart(2,'0')).join('');}
async function identity(req,secret,alpha){const h=req.headers.get('Authorization')||'';if(!h.startsWith('Bearer ')||h.length>256)return null;const v=h.slice(7);if(await equal(v,secret))return OWNER;if(alpha)return null;for(const id of [CKUK,KUK])if(await equal(v,await token(secret,id)))return id;return null;}
const fields=['weekStart','asOf','id','faction','gym','nerve','energy','warEnergy','chainEnergy','playSeconds','ocSeconds','donator','subtotal'];
export default {async fetch(request,env){
 const url=new URL(request.url),now=Math.floor(Date.now()/1000),secret=env.ALPHA_TOKEN,enabled=typeof secret==='string'&&secret.length>=32;
 try{
 if(request.method==='GET'&&url.pathname==='/health'){const r=await env.DB.prepare('SELECT 1 AS ready').first();return json({service:'renegade-hq',status:'closed-beta',databaseReady:r?.ready===1,reportsEnabled:enabled});}
 const alpha=url.pathname==='/v1/alpha/report',invite=url.pathname==='/v1/beta/invites';
 if(!alpha&&!invite&&url.pathname!=='/v1/beta/report')return json({error:'Not found'},404);
 if(!enabled)return json({error:'Report service not enabled'},503);
 const id=await identity(request,secret,alpha);if(!id)return json({error:'Unauthorized'},401);
 if(invite){if(id!==OWNER)return json({error:'Forbidden'},403);if(request.method!=='GET')return json({error:'Method not allowed'},405);return json({invites:await Promise.all([CKUK,KUK].map(async id=>({id,role:leaders.includes(id)?'leader':'member',token:await token(secret,id)})))});}
 if(request.method==='GET'){
 const all=!alpha&&leaders.includes(id);
 const q=all?'SELECT week_start,submitted_at,report_json FROM reports WHERE faction_id=? AND player_id IN (?,?,?) ORDER BY week_start DESC LIMIT 36':'SELECT week_start,submitted_at,report_json FROM reports WHERE faction_id=? AND player_id=? ORDER BY week_start DESC LIMIT 12';
 const rows=await env.DB.prepare(q).bind(FACTION,...(all?IDS:[id])).all();
 return json({id,role:leaders.includes(id)?'leader':'member',reports:rows.results.map(r=>({weekStart:r.week_start,submittedAt:r.submitted_at,report:JSON.parse(r.report_json)}))});}
 if(request.method!=='POST')return json({error:'Method not allowed'},405);
 if(!request.headers.get('Content-Type')?.startsWith('application/json'))return json({error:'JSON required'},415);
 const reader=request.body?.getReader();if(!reader)return json({error:'Body required'},400);
 let size=0,chunks=[];while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>4096){await reader.cancel();return json({error:'Payload too large'},413);}chunks.push(value);}
 const bytes=new Uint8Array(size);let pos=0;for(const x of chunks){bytes.set(x,pos);pos+=x.length;}
 let p;try{p=JSON.parse(new TextDecoder().decode(bytes));}catch{return json({error:'Invalid JSON'},400);}
 if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).some(k=>!fields.includes(k))||fields.some(k=>!Object.hasOwn(p,k)))return json({error:'Invalid fields'},400);
 const current=now-((now+345600)%WEEK);
 if(p.id!==id||p.faction!==FACTION||!Number.isInteger(p.weekStart)||![current,current-WEEK].includes(p.weekStart)||!Number.isInteger(p.asOf)||p.asOf<p.weekStart||p.asOf>Math.min(now+60,p.weekStart+WEEK)||!['active','inactive','pending'].includes(p.donator)||fields.slice(4).filter(k=>k!=='donator').some(k=>!num(p[k])))return json({error:'Invalid report'},400);
 const clean=Object.fromEntries(fields.map(k=>[k,p[k]]));clean.source='member-generated; provisional';
 const result=await env.DB.prepare("INSERT INTO reports(faction_id,player_id,week_start,submitted_at,schema_version,report_json) VALUES(?,?,?,?,1,?) ON CONFLICT(faction_id,player_id,week_start) DO UPDATE SET submitted_at=excluded.submitted_at,report_json=excluded.report_json WHERE excluded.submitted_at>=reports.submitted_at AND json_extract(excluded.report_json,'$.asOf')>=json_extract(reports.report_json,'$.asOf')").bind(FACTION,id,p.weekStart,now,JSON.stringify(clean)).run();
 return json({accepted:result.meta.changes>0,submittedAt:now});
 }catch{return json({error:'Service unavailable'},503);}
}};