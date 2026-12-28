import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync(new URL('../Renegade-HQ.user.js',import.meta.url),'utf8');
const section=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
const sunday=Date.UTC(2026,11,27)/1000, monday=sunday+86400, tuesday=monday+86400;
const start=new Date(sunday*1000).toISOString();
const memory=new Map([['hqToken','fixture']]);
const ctx={Date:class extends Date {static now(){return tuesday*1000;}},
 HQ_OWNER:1,report:{id:1},isHQLeader:id=>id===1,windowFor:()=>({start:sunday*1000}),
 number:x=>Number.isFinite(x)&&x>=0?x:null,stackEnergyPoints:()=>null,
 set:(k,v)=>memory.set(k,v),get:(k,d)=>memory.get(k)??d};
vm.createContext(ctx);
vm.runInContext(section('function dailyPlaySamples','function recoverLive')+
 section('function verifiedPlayWindow','let sharedBusy')+
 section('function memberPoints','function scorePace'),ctx);
const sample=(at,value)=>({at,requested:at,value});
const roster=[1,2,3,4].map(id=>({id}));
const history=roster.map(({id})=>({id,weekStart:sunday,donator:'active'}));
const values={
 1:{diagnostic:[sample(monday,400),sample(tuesday,600)]},
 2:{diagnostic:[sample(sunday,500),sample(monday,600),sample(tuesday,700)]},
 3:{diagnostic:[sample(sunday,950),sample(monday,1000),sample(tuesday,1000)]},
 4:{diagnostic:[sample(tuesday,400)]}};
const cache={owner:1,roster,history,playSamples:{values}};
ctx.saveSharedPlayCache(cache);
assert.equal(cache.verifiedWindow.from,monday);
assert.equal(cache.verifiedWindow.to,tuesday);
assert.equal(cache.verifiedWindow.count,3);
assert.deepEqual(roster.map(m=>ctx.sharedPlayPoints(m.id,start)),[40,20,0,null]);
assert.equal(ctx.leaderTotal(history[1]),25);
assert.equal(ctx.leaderTotal(history[2]),5);
values[1].diagnostic.unshift(sample(sunday,100));
ctx.saveSharedPlayCache(cache);
assert.equal(cache.verifiedWindow.from,sunday);
assert.equal(cache.verifiedWindow.to,tuesday);
assert.equal(ctx.sharedPlayPoints(2,start),20*200*3/750);
values[1].diagnostic=[sample(monday,900),sample(tuesday,600)];
values[2].diagnostic=[];values[3].diagnostic=[];
ctx.saveSharedPlayCache(cache);
assert.equal(cache.verifiedWindow.retained,true);
assert.equal(ctx.sharedPlayPoints(2,start),20*200*3/750);
// Sunday 00:16 owner counter and asynchronous peer totals; no common sample timestamps.
memory.delete('sharedHQ');
ctx.report.playtime={trail:[sample(sunday+960,50000),sample(monday+200,70400)]};
const peers=[{id:2,weekStart:sunday,livePlayTo:monday+300,livePlaySeconds:6000},
 {id:3,weekStart:sunday,livePlayTo:monday+400,livePlaySeconds:7000}];
const staggered={owner:1,history:peers,roster:roster.slice(0,3)};
ctx.saveSharedPlayCache(staggered);
assert.equal(staggered.verifiedWindow.from,sunday+960);
assert.equal(staggered.verifiedWindow.to,monday+200);
assert.equal(staggered.verifiedWindow.seconds[1],20400);
assert.equal(staggered.verifiedWindow.seconds[2],4940);
assert.equal(staggered.verifiedWindow.bounded,2);
assert.equal(ctx.sharedPlayPoints(1,start),20*20400*3/(20400+4940+5840));
assert.equal(ctx.leaderTotal(peers[0]),ctx.sharedPlayPoints(2,start));
console.log('Passed missing Sunday, asynchronous boundaries, faction totals, zero, reconciliation and refresh retention.');
ctx.report={id:2};
ctx.isHQLeader=()=>false;
memory.set('hqVerifiedWindow',{actor:2,group:{week:sunday,from:monday,to:tuesday,count:3,scores:{2:14.5}}});
assert.equal(ctx.sharedPlayPoints(2,start),14.5);
assert.equal(ctx.sharedPlayPoints(3,start),null);
ctx.report={id:3};
assert.equal(ctx.receivedPlayWindow(sunday),null);
console.log('Member score and account-isolated cache passed.');
