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
const pilot=(id,p,q='')=>call(next,a,'/v1/beta/armory-111'+q,id,p);
eq((await pilot(member)).status,404);
eq((await ask()).body.schema,111);
a.env.ARMORY_111_PILOT='enabled';
eq((await pilot(expired)).status,403);
const change={action:'deposit',uid:123,base:3,owner:member,policy:1};
const marks=(rev,c)=>({rev,op:'marks',items:[{...change,...c}]});
eq((await pilot(member,marks(1,{owner:other}))).status,403);
eq((await pilot(member,marks(1,{}))).body.claims.length,1);
eq((await pilot(other)).body.claims.length,0);
eq((await ask(marks(2,{action:'approve',version:0}))).status,409);
const before=Date.now;
Date.now=()=>now*1000+5000;
const stock=(rev,holder='In armory',uid=123)=>ask({...write,rev,stock:{armor:[],weapons:[{...item,uid,holder,at:Date.now()}]}});
eq((await stock(2)).body.rev,3);
eq((await ask(marks(3,{action:'approve',version:0}))).body.rev,4);
eq((await pilot(member)).body.mine.length,1);
eq((await pilot(other)).body.available.length,0);
eq((await pilot(other,undefined,'?mission=1')).body.available.length,1);
const edit={action:'edit',version:4,policy:2};
eq((await pilot(other,marks(4,edit))).status,403);
eq((await pilot(member,marks(4,{...edit,owner:'Faction'}))).status,403);
eq((await pilot(member,marks(4,edit))).body.rev,5);
eq((await ask(marks(4,edit))).status,409);
eq((await ask(marks(5,edit))).status,409);
eq((await stock(5,'Other [1235]')).body.rev,6);
eq((await pilot(member,marks(6,{...edit,version:5,policy:0,request:true}))).body.rev,7);
eq((await pilot(other)).body.borrowed[0].request,true);
Date.now=()=>now*1000+10000;
eq((await stock(7,'In armory',456)).body.marks[123].request,true);
eq((await stock(8)).body.marks[123].request,false);
eq((await pilot(member)).body.mine[0].policy,0);
eq((await pilot(other,marks(9,{uid:456,owner:'Faction',policy:2}))).body.rev,10);
eq((await pilot(member,write)).status,409);
eq((await pilot(member,{...write,rev:10})).status,403);
Date.now=before;
console.log(count,'Armory 111 checks passed');
