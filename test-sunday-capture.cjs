const fs=require('node:fs'),assert=require('node:assert/strict'),vm=require('node:vm');
const src=fs.readFileSync('Renegade-HQ.user.js','utf8'),core=require('./Renegade-HQ.user.js');
const week=Date.UTC(2026,11,27)/1000,id=123,store={key:'fixture'};
let now=week-61,calls=0,value=10000,n=0;
const eq=(x,y)=>{assert.equal(x,y);n++};
const ctx={...core,Date:class extends Date{static now(){return now*1000}},reportKey:store.key,FACTION:54168,
 report:{id,faction:54168,start:new Date((week-604800)*1000).toISOString()},generation:1,document:{hidden:false},
 get:k=>store[k],set:(k,v)=>store[k]=structuredClone(v),leaderDate:String,
 api:async path=>{calls++;eq(path,'/v2/user/personalstats?cat=other');return {personalstats:{other:{activity:{time:value}}}}}};
vm.createContext(ctx);
vm.runInContext(src.slice(src.indexOf('function validCounter'),src.indexOf('function savedPlay(')),ctx);
const run=()=>ctx.captureSunday();
(async()=>{
 eq(src.includes("'playCache','playBoundary'"),true);
 eq(src.includes('void captureSunday().catch('),true);
 await run();eq(calls,0);
 now++;ctx.document.hidden=true;await run();eq(calls,0);
 ctx.document.hidden=false;await Promise.all([run(),run(),ctx.categoryReading(id,store.key)]);eq(calls,1);
 eq(store.playBoundary.before.at,week-60);
 now=week-1;await run();eq(calls,1);
 now=week+3;value+=90;await run();eq(store.playBoundary.after,undefined);
 now+=91;value=10050;await run();eq(store.playBoundary.after.value,10050);
 now+=120;await run();eq(calls,3);
 now=week+3600;
 const p={liveRaw:{at:now,value:11200}};
 const display=()=>ctx.partialPlayLabel(p,week,id);
 eq(display().includes('Local Sunday estimate · 0h 19m to 0h 20m'),true);
 eq(ctx.partialPlayLabel(p,week,id+1).includes('Local Sunday'),false);
 eq(core.currentPlaytime(p,week),null);eq(core.livePlayFields({playtime:p},week).livePlaySeconds,null);
 Date.now=()=>now*1000;const official=core.mergePlayWindows({diagnostic:[{at:week,requested:week,value:10037}]},{id,playtime:p},id,week*1000);
 eq(official.live.seconds,1163);eq(ctx.partialPlayLabel(official,week,id),'');
 eq(core.livePlayFields({playtime:official},week).livePlaySeconds,1163);
 now=week+604800-50;ctx.report.start=new Date(week*1000).toISOString();
 const task=run();ctx.generation++;await task;eq(store.playBoundary.week,week);
 now+=55;await run();eq(store.playBoundary.week,week+604800);eq(store.playBoundary.before,undefined);
 now+=301;await run();eq(calls,5);
 console.log(n+' Sunday capture checks passed');
})()
