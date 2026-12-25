import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import next from './worker.mjs';
import {createHmac} from 'node:crypto';
let count=0;const eq=(a,b)=>{assert.deepEqual(a,b);count++};
const now=Math.floor(Date.now()/1000),week=now-((now+345600)%604800),owner=3765043,member=1234,other=1235,expired=1236,unknown=1237,secret='synthetic-test-secret-never-used-in-production';
const faction=54168;
const auth=id=>'Bearer '+id+'.'+createHmac('sha256',secret).update('rrr-beta-v1:'+id).digest('hex');
function setup(){
 const s=new DatabaseSync(':memory:');
 s.exec('CREATE TABLE hq_access(player_id INTEGER PRIMARY KEY,role TEXT NOT NULL,verified_at INTEGER NOT NULL);CREATE TABLE reports(faction_id INTEGER,player_id INTEGER,week_start INTEGER,submitted_at INTEGER,schema_version INTEGER,report_json TEXT,PRIMARY KEY(faction_id,player_id,week_start));');
 for(const [id,role,ts] of [[owner,'leader',now],[member,'member',now],[other,'member',now],[expired,'member',now-172800]])s.prepare('INSERT INTO hq_access VALUES(?,?,?)').run(id,role,ts);
 const db={prepare:q=>{const fn=(args)=>({run:async()=>({meta:{changes:s.prepare(q).run(...args).changes}}),first:async()=>s.prepare(q).get(...args),all:async()=>({results:s.prepare(q).all(...args)})});return {...fn([]),bind:(...args)=>fn(args)}}};
 return {s,env:{DB:db,ALPHA_TOKEN:secret}};
}
const a=setup(),b=setup(),month=new Date(now*1000).toISOString().slice(0,7),route='/v1/beta/racing-v2';
function request(path,id,p,method,raw){
 const h={};if(id!=null)h.Authorization=raw??auth(id);if(p!==undefined)h['Content-Type']='application/json';return new Request('https://fixture.invalid'+path,{method:method??(p===undefined?'GET':'POST'),headers:h,...(p===undefined?{}:{body:JSON.stringify(p)})});
}
async function call(worker,store,path,id,p,method,raw){
 const r=await worker.fetch(request(path,id,p,method,raw),store.env);return {status:r.status,body:await r.json(),cache:r.headers.get('Cache-Control')};
}
const ask=(p,id=owner,raw)=>call(next,a,'/v1/owner/armory',id,p,undefined,raw);
eq((await ask(undefined,member)).status,403);
eq((await ask(undefined,owner,'Bearer '+secret)).status,403);
eq((await ask(undefined,expired)).status,403);
eq((await ask()).body.rev,0);
const item={uid:123,base:3,slot:'Primary',holder:'In armory',at:now*1000,name:'AK-47',personal:'hidden'};
const write={rev:0,op:'stock',stock:{weapons:[item],armor:[],private:'hidden'}};
eq((await ask({...write,stock:{weapons:[item,item],armor:[]}})).status,400);
eq((await ask({...write,stock:{weapons:[{...item,holder:'Personal inventory'}],armor:[]}})).status,400);
eq((await ask(write)).body.rev,1);
eq((await ask(write)).status,409);
eq(JSON.stringify((await ask()).body).includes('hidden'),false);
const edit={rev:1,op:'review',owner,uid:123,base:3,policy:2,confirm:true};
for(const change of [{owner:member},{uid:444},{policy:3},{confirm:false}])eq((await ask({...edit,...change})).status,400);
eq((await ask(edit)).body.log.length,1);
eq((await ask({...edit,rev:2,owner:0,policy:0})).body.log.length,2);
const read=(who=member,arg='',p,raw)=>call(next,a,'/v1/beta/armory'+arg,who,p,undefined,raw);
eq((await read()).status,404);
a.env.ARMORY_MEMBER_READ='enabled';
eq((await read()).body.stock.weapons.length,0);
eq((await read(expired)).status,403);
eq((await read(unknown)).status,403);
eq((await read(null)).status,401);
eq((await read(owner,'',undefined,'Bearer '+secret)).status,403);
eq((await read(member,'',write)).status,405);
eq((await ask({...edit,rev:3,policy:1})).status,200);
eq((await read()).body.stock.weapons.length,0);
eq((await read(member,'?mission=1')).body.stock.weapons.length,1);
eq((await ask({...edit,rev:4})).status,200);
const visible=await read();
eq(visible.body.stock.weapons[0].uid,item.uid);
for(const field of ['personal','holder','log','owner','by'])eq(JSON.stringify(visible.body).includes('"'+field+'"'),false);
eq(visible.cache,'no-store');
eq((await ask({...write,rev:5,stock:{weapons:[{...item,holder:'Kuk97 [3781007]'}],armor:[]}})).status,200);
eq((await read()).body.stock.weapons.length,0);
a.s.exec('UPDATE armory102 SET body=json_set(body, "$.at", 1)'.replace('"$.at"',"'$.at'"));
eq((await read()).status,503);
a.s.exec('UPDATE hq_access SET verified_at=0');
eq((await read()).status,403);
console.log(count,'service checks passed');
