const vm=require('vm'),a=require('assert/strict'),fs=require('fs'),ctx={};vm.runInNewContext(fs.readFileSync('auto134.js','utf8'),ctx);
const now=90000, uid=123, base=6, by=3781007, at=50000;
const c={uid,base,by,owner:by,policy:0,at},x={uid,base,name:'AK-47',at:80000,holder:'In armory'};
const e={timestamp:50,text:'<a href="/profiles.php?XID=3781007">Kuk97</a> deposited 1x AK-47'};
const make=()=>({stock:{weapons:[{...x}],armor:[]},claims:{123:{...c}},marks:{}});
function run(s,n=[e]){ctx.settleDeposits134(s,n,8,now);return s}
let s=run(make());a.equal(s.marks[uid].owner,by);a.equal(s.marks[uid].policy,0);a.equal(s.claims[uid],undefined);run(s);a.equal(s.marks[uid].version,8);
s=make();s.claims[uid].owner='Faction';s.claims[uid].policy=2;a.equal(run(s).marks[uid].owner,'Faction');
for(const modify of [s=>s.stock.weapons[0].at=40000,s=>s.stock.weapons[0].base=5,s=>s.marks[uid]={owner:2,base},s=>s.stock.weapons.push({...x,uid:222})]){s=make();modify(s);a.ok(run(s).claims[uid])}
a.ok(run(make(),[{...e,text:e.text.replace('3781007','23')}]).claims[uid]);
s=make();s.claims[uid].absentBefore=true;s.stock.weapons.push({...x,uid:222});a.equal(run(s).marks[uid].owner,by);
console.log('Confirmed member and faction deposits, legacy pending, duplicate calls, other depositor, conflicts, model ambiguity and stale observations.');
