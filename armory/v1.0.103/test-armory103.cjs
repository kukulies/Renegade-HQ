const fs=require('fs'),assert=require('assert/strict'),vm=require('vm'),src=fs.readFileSync('Renegade-HQ.user.js','utf8');
let n=0;function check(x){assert.ok(x);n++}
class Node{
 constructor(tag,t){this.tag=tag;this.text=t;this.children=[]}
 append(...a){for(const v of a){v.parentElement=this;this.children.push(v)}}
 insertBefore(x){this.append(x)}
 replaceChildren(){this.children=[]}
 setAttribute(){}
 remove(){this.parentElement.children=[]}
 querySelector(){return null}
 get lastElementChild(){return this.children.at(-1)}
 all(){return [this,...this.children.flatMap(x=>x.all())]}
}
const panel=new Node(),store={key:'sample'},calls=[],t=Math.floor(Date.now()/1000),row={id:2,name:'gun',type:'Primary',amount:1,uids:[11],loaned:null},page={inventory:[row],inventory_timestamp:t},gun={id:2,uid:11,name:'gun',type:'Weapon',stats:{damage:76,accuracy:68},bonuses:[]};
const s={URL,report:{id:1,faction:2},HQ_OWNER:1,FACTION:2,generation:0,reportKey:store.key,panel,nativeFailed:false,isHQLeader:()=>true,isHQFactionPage:()=>true,ocCombatPage:()=>false,get:(k,d)=>store[k]??d,set:(k,v)=>store[k]=v,document:{hidden:false},location:{pathname:'/factions.php',hash:'#/tab=armoury'},el:(...args)=>new Node(...args),api:async p=>{calls.push(p);s.url(p);return p.includes('itemdetails')?{itemdetails:[gun]}:p.includes('armor')?{...page,inventory:[]}:page}};
let fake=Date.now();const waits=[];s.Date=class extends Date{static now(){return fake}};s.setTimeout=(fn,ms)=>{waits.push(ms);fake+=ms;queueMicrotask(fn)};
const db={rev:0,log:[]};
let reads=0;
Object.assign(s,{window:{confirm:()=>true},HQ_URL:'/v1/beta/report',hqRequest:async(method,token,data,url)=>{
 assert.equal(url,'/v1/owner/armory');
 if(!data)reads++;
 else{
  assert.equal(data.rev,db.rev);db.rev++;
  if(data.stock){db.stock=data.stock;db.at=data.stock.weapons[0].at}
  else db.log.push({...data,by:1,at:fake});
 }
 return structuredClone(db)
}});
store.hqToken='owner';store.armoryAuto103=true;
Node.prototype.contains=()=>false;
const code=src.slice(src.indexOf('function armory95()'),src.indexOf('function api(path,key)'))+';this.a=hqArmory;this.url=readURL';
vm.runInNewContext(code,s);
const click=text=>{const b=panel.all().find(v=>v.tag==='button'&&v.text===text);check(b&&!b.disabled);return b.onclick()};
const shown=text=>panel.all().some(v=>v.text?.includes(text));
const settle=()=>new Promise(setImmediate);
(async()=>{
 const a=s.a;
 a.sync();check(reads===0);
 const root=panel.children[0];root.open=true;root.ontoggle();a.sync();await settle();
 check(db.rev===1&&reads===1&&calls.length===3);
 check(db.stock.weapons[0].uid===11&&!JSON.stringify(db).includes('Personal inventory'));
 a.sync();await settle();check(reads===1);
 click('Leadership');
 const enter=v=>panel.all().find(x=>x.placeholder==='Enter deposit UID from Torn').value=v;
 enter('12');click('Confirm my contribution');check(db.rev===1);
 enter('11');click('Confirm my contribution');await settle();check(db.log[0].policy===0);
 click('Missions only');await settle();click('Member preview');check(shown('0 available'));
 click('Mission use off');check(shown('1 available'));
 click('Leadership');click('Free to use');await settle();
 click('Member preview');click('Mission use on');check(shown('1 available'));
 const row=uid=>({textContent:'gun',style:{},getClientRects:()=>[1],getAttribute:k=>k==='data-uid'?uid:null,closest(){return this},querySelectorAll:()=>[],querySelector:()=>null,append(){},scrollIntoView(){this.seen=true}});
 const first=row('10'),second=row('11');
 s.document.querySelectorAll=()=>[first,second];s.setInterval=()=>1;s.clearInterval=()=>{};
 Node.prototype.style={};Node.prototype.remove=function(){};
 click('Find in armory');check(!first.seen&&second.seen);
 s.document.querySelectorAll=()=>[first,second,row('11')];
 click('Find in armory');await settle();check(shown('No unique visible UID')&&!second.style.outline);
 click('Leadership');click('Dispute ownership');await settle();click('Member preview');check(shown('0 available'));
 fake+=310000;s.document.hidden=true;a.sync();await settle();check(reads===1);
 s.document.hidden=false;root.open=false;a.sync();await settle();check(reads===1);
 root.open=true;root.ontoggle();await settle();check(reads===2);
 const vest={uid:2,slot:'Defensive',name:'Vest',perks:[],armor:50};
 check(a.compare(vest,[{...vest,uid:3,armor:42}],'')==='Stat upgrade');
 check(a.compare(vest,[{...vest,uid:3,name:'Helmet',armor:42}],'').includes('coverage'));
 check(a.compare(vest,[{...vest,uid:3,perks:[{name:'Set',value:2}]}],'').includes('lost'));
 const memberPanel=new Node();
 const m={...s,panel:memberPanel,report:{id:55,faction:2},hqRequest:async(method,token,data,url)=>{
  check(method==='GET'&&url==='/v1/beta/armory');return {at:fake,stock:{weapons:[{...db.stock.weapons[0],at:fake,policy:2}],armor:[]}}
 }};
 vm.runInNewContext(code,m);m.a.sync();check(!memberPanel.children.length);
 m.setTimeout=()=>{};
 const live={...m};vm.runInNewContext(code.replace('memberRelease103=false','memberRelease103=true'),live);
 live.a.sync();const reader=memberPanel.children[0];reader.open=true;reader.ontoggle();await settle();
 check(reader.all().some(x=>x.text?.includes('1 available')));
 console.log(n,'Armory 103 integration checks passed');
})().catch(e=>{console.error(e);process.exitCode=1});
