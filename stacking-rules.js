'use strict';
function energyTarget(start,end,events){
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return null;
 const spans=(Array.isArray(events)?events:[]).filter(e=>Number.isSafeInteger(e.start)&&Number.isInteger(e.hours)&&e.hours>=1&&e.hours<=40).map(e=>[Math.max(start,(e.start-e.hours*3600)*1000),Math.min(end,e.start*1000)]).filter(([a,b])=>b>a).sort((a,b)=>a[0]-b[0]);
 let total=0,stop=start;for(const [a,b] of spans){total+=Math.max(0,b-Math.max(a,stop));stop=Math.max(stop,b);}
 return Math.max(0,600*(end-start-total)/86400000);
}
function reminder(event,now,energy,drugReady,seen={}){
 if(!event||now<event.start-event.hours*3600||now>=event.start)return null;
 if(!Number.isFinite(energy)||energy<0)return null;
 if(energy>=1000)return seen.full?null:'full';
 if(drugReady===true&&!seen.ready)return 'ready';
 return seen.start?null:'start';
}
module.exports={energyTarget,reminder};
