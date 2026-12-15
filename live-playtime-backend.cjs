// Draft only. Incorporate in the deployed worker only after reviewing the exact active source.
// Same API payload as existing reports, with optional livePlaySeconds/livePlayTo pair.
const LIVE_WEEK=604800, LIVE_DAY=86400, LIVE_MIN=3600;
function validLiveSample(p,now=Infinity){
 return p&&Number.isSafeInteger(p.weekStart)&&Number.isSafeInteger(p.livePlayTo)&&p.livePlayTo>p.weekStart&&p.livePlayTo<=Math.min(p.weekStart+LIVE_WEEK,now+60)&&Number.isSafeInteger(p.livePlaySeconds)&&p.livePlaySeconds>=0&&p.livePlaySeconds<=p.livePlayTo-p.weekStart;
}
function validDailyPlay(p){
 return p&&Number.isSafeInteger(p.weekStart)&&p.playFrom===p.weekStart&&Number.isSafeInteger(p.playTo)&&p.playTo>p.weekStart&&p.playTo<=p.weekStart+LIVE_WEEK&&Number.isSafeInteger(p.playSeconds)&&p.playSeconds>=0&&p.playSeconds<=p.playTo-p.weekStart;
}
function mergeLivePlay(old,fresh,merged){
 const oldValid=old?.id===fresh.id&&old.weekStart===fresh.weekStart&&validLiveSample(old);
 const newValid=validLiveSample(fresh);
 const p=newValid&&(!oldValid||fresh.livePlayTo>=old.livePlayTo)?fresh:oldValid?old:null;
 if(!p)return {livePlaySeconds:null,livePlayTo:null};
 if(validDailyPlay(merged)){
  // Daily wins at the same timestamp or later, never retain an incompatible estimate.
  if(merged.playTo>=p.livePlayTo||p.livePlaySeconds<merged.playSeconds||p.livePlaySeconds-merged.playSeconds>p.livePlayTo-merged.playTo)return {livePlaySeconds:null,livePlayTo:null};
 }
 return {livePlaySeconds:p.livePlaySeconds,livePlayTo:p.livePlayTo};
}
function livePlayBundle(rows,week,now,actor,all,eligible){
 // Compare observed seconds per elapsed second since the same weekly start.
 // This avoids pretending different observation times are identical, or extrapolating actual hours.
 // Only currently verified faction accounts with fresh, plausible observations are compared.
 const rates=new Map(),allowed=new Set(eligible);
 for(const p of rows){
  if(p.weekStart!==week||!allowed.has(p.id))continue;
  const live=validLiveSample(p,now)&&(!validDailyPlay(p)||p.livePlayTo>p.playTo&&p.livePlaySeconds>=p.playSeconds&&p.livePlaySeconds-p.playSeconds<=p.livePlayTo-p.playTo);
  const daily=validDailyPlay(p)&&p.playTo<=now+60;
  const to=live?p.livePlayTo:daily?p.playTo:null,seconds=live?p.livePlaySeconds:daily?p.playSeconds:null;
  if(to===null||to-week<LIVE_MIN||now-to>LIVE_DAY)continue;
  if(!rates.has(p.id)||rates.get(p.id).to<to)rates.set(p.id,{to,rate:seconds/(to-week),live});
 }
 const values=[...rates.values()],count=values.length,mean=count?values.reduce((n,v)=>n+v.rate,0)/count:0,scores={};
 if(count>=2&&mean>0&&values.some(x=>x.live))for(const [id,v] of rates)if(all||id===actor)scores[id]=20*v.rate/mean;
 return {weekStart:week,asOf:now,count,scores};
}
if(typeof module!=='undefined')module.exports={validLiveSample,validDailyPlay,mergeLivePlay,livePlayBundle};
