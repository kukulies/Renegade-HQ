import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync(new URL('../Renegade-HQ.user.js',import.meta.url),'utf8');
const helpers=source.slice(source.indexOf(' const canEnergy='),source.indexOf(' function openSupply('));
async function check(drug,booster,stock,perks=[],wallet={}){
 const paths=[];
 const context=vm.createContext({URL,draw(){},api:async path=>path.includes('refills')?wallet:{faction_perks:perks},apiAt:async path=>{
  paths.push(path);
  const personal=path.includes('/user/'),category=new URL(path,'https://example.test').searchParams.get('cat');
  const rows=stock[category]||[];
  return personal?{inventory:{items:rows,timestamp:1}}:{inventory:rows,inventory_timestamp:1};
 }});
 vm.runInContext(helpers+';this.run=recovery;this.result=()=>supply;',context);
 await context.run({energy:{current:10,maximum:150},cooldowns:{drug,booster}},'fixture',()=>true);
 return {s:context.result(),paths};
}
const item=name=>({name,amount:1});
const stock={drugs:[item('Xanax')],boosters:[item('Feathery Hotel Coupon')],consumables:[item('Can of Munster')]};
let {s,paths}=await check(0,0,stock);
assert.equal(s.drugReady,true);assert.equal(s.name,'Feathery Hotel Coupon');assert.equal(paths.length,3);
({s,paths}=await check(60,90000,{consumables:[item('Can of Munster'),item('Can of Taurine Elite')]},['Adds 2 hours of maximum booster cooldown']));
assert.equal(s.name,'Can of Taurine Elite');assert.match(s.line,/10E · 0 attacks · Drug cooldown 1m/);
({s,paths}=await check(60,86400,stock));assert.match(s.line,/full/);assert.equal(paths.length,0);
({s,paths}=await check(60,0,{'Energy Drink':[item('Can of Red Cow')]}));assert.equal(s.personal,true);assert.equal(paths.length,4);
({s}=await check(60,0,{}));assert.match(s.line,/No FHC/);
console.log('Passed low energy, drug-ready, extended and full cooldowns, faction ranking, personal fallback and empty inventory.');

const balance={points:30,refills:{energy_refill_used:false,special_refills_available:0}};
const personalStock={'Energy Drink':[item('Can of Red Cow')]};
for(const cooldown of [0,172800]){
 ({s}=await check(60,cooldown,personalStock,[],balance));assert.equal(s.refill,true);
}
for(const wallet of [{...balance,points:29},{...balance,refills:{...balance.refills,energy_refill_used:true}},{}, {...balance,refills:{...balance.refills,special_refills_available:1}}]){
 ({s}=await check(60,0,personalStock,[],wallet));assert.equal(s.personal,true);
}
({s}=await check(60,0,stock,[],balance));assert.equal(s.name,'Feathery Hotel Coupon');
({s}=await check(0,0,personalStock,[],balance));assert.equal(s.refill,true);
({s}=await check(0,0,{drugs:[item('Xanax')]},[],balance));assert.equal(s.drugReady,true);assert.equal(s.refill,undefined);
console.log('Passed faction-first, points refill and personal fallback ordering.');
