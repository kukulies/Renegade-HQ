import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const src=fs.readFileSync(new URL('../Renegade-HQ.user.js',import.meta.url),'utf8');
const slice=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
const noop=()=>{}, memory=new Map();
function node(){const classes=new Set();return {classes,style:{},dataset:{},children:[],classList:{add:x=>classes.add(x),remove:(...xs)=>xs.forEach(x=>classes.delete(x)),toggle:(x,on)=>on?classes.add(x):classes.delete(x)},append(x){x.parentElement=this;this.children.push(x)},before(x){x.nextElementSibling=this},remove:noop,replaceChildren(){this.children=[]},setAttribute:noop,addEventListener:noop}}
const c={root:{},allowed:()=>true,demo:false,location:{},document:{},isHQFactionPage:()=>true,report:{id:1},get:(k,d)=>memory.get(k)??d,set:(k,v)=>memory.set(k,v),fresh:()=>true,el:node,nativeRows:()=>page,remember114:noop,custodyIndex:noop,shared:null,settle108:()=>false,MutationObserver:class{disconnect(){}observe(){}},schedule104:noop,roster104:()=>new Map(),missionUse:false,syncText111:'',newsStatus:'',pending:false,loading:false,autoOn:()=>true,style118:node,compare104:noop,policyFor:()=>({owner:'Faction',policy:2}),upgrade104:()=>false,openPolicy:()=>true,policies:['','','Free'],custodyLabel:noop,label:()=>'',news104:new Map(),nativePerks137:noop,appendNativePerks137:noop,info:{},id:()=>false,appendCustody:noop,playerOwned107:()=>false,locked107:()=>false,locatedPilotItem:null};
c.control104=(host,title,click,pressed)=>{const n=node();Object.assign(n,{title,click,pressed});host.append(n);return n};
vm.createContext(c);vm.runInContext(slice(' function availableOnlyFor',' function paint118')+slice(" let barKey104=",' function schedule104')+slice(' function render104',' let autoBusy=')+';function paint104(){render104(true)};globalThis.controls=()=>bar104.children;',c);
let page;
function pageTurn(cat='weapons'){page={cat,list:node(),items:[{row:node(),uid:11,base:8,name:'USP',state:'out'},{row:node(),uid:12,base:8,name:'USP',state:'in'}]};c.render104()}
const button=t=>c.controls().find(n=>n.title?.startsWith(t));
const filtered=()=>page.items[0].row.classes.has('rhq104-hide');
pageTurn();button('Available only').click();assert.equal(button('Show all').pressed,true);assert.ok(filtered());
for(const cat of ['weapons','armor','weapons']){pageTurn(cat);assert.ok(filtered());assert.equal(button('Show all').pressed,true);assert.ok(!page.items[1].row.classes.has('rhq104-hide'))}
button('Manage gear').click();assert.ok(!filtered());button('Done').click();assert.ok(filtered());
c.locatedPilotItem={uid:11,base:8};c.render104();assert.ok(!filtered());c.locatedPilotItem=null;c.render104();assert.ok(filtered());
page=null;c.render104();pageTurn();assert.ok(filtered());c.report.id=2;pageTurn();assert.ok(!filtered());c.report.id=1;pageTurn();assert.ok(filtered());button('Show all').click();pageTurn();assert.ok(!filtered());
console.log('PASS owner filter toggle, page replacement, category switches, missing list, management, Find, account isolation and explicit off.');
