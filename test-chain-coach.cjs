const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const src=fs.readFileSync(__dirname+'/Renegade-HQ.user.js','utf8');
const {watchView,watchPlan,watchCoach}=vm.runInNewContext(src.slice(src.indexOf('function watchView('),src.indexOf('const chainWatch='))+';({watchView,watchPlan,watchCoach})');
let n=0;function ok(x){assert.ok(x);n++}
const event={id:7,state:'confirmed',kind:'chain',start:900,end:5000,title:'5k',target:5000};
const c={actorId:1,faction:2,until:3000,events:[event]};
ok(watchPlan(c,1000,1,2)===event);
for(const input of [{...c,actorId:2},{...c,faction:3},{...c,until:1000},{...c,events:[event,event]},{...c,events:[{...event,state:'cancelled'}]}])ok(!watchPlan(input,1000,1,2));
const sample=(at,hits=100)=>({mode:'shadow',server:at,at,phase:'Active',start:950,n:hits,id:9,incident:'950-'+hits,end:at+180});
const w=watchCoach(),add=(s,t=s.at)=>w.sample(s,t,watchView(s,t),s.mode==='drill');
let s=sample(1000);add(s);ok(w.pace(s,1000,event).offer);ok(w.pace(s,1000,event,true).line.includes('Measuring'));
for(let i=0;i<=30;i++){s=sample(1000+10*i,100+i);add(s);add(s,s.at+2)}
let line=w.pace(s,1302,event).line;ok(line.includes('360.0/h'));ok(line.includes('Behind pace'));ok(line.includes('finish around'));
ok(w.pace(s,1302,{...event,target:4999}).offer);
ok(w.pace(s,1302,{...event,target:129},true).line.includes('still active'));
add({...s,bad:true});ok(!w.pace(s,1303,event).line);ok(w.summary().includes('gap'));
s=sample(1310,132);add(s);ok(w.pace(s,1310,event,true).line.includes('Measuring'));
s={...sample(1320),id:10,start:1315};add(s);ok(w.pace(s,1320,event).offer);
ok(!w.pace(s,1320,{...event,start:1316}).offer);
ok(!w.pace(s,1320,{...event,end:null}).offer);
ok(!watchView(s,1319).tier);
s={...sample(1500),mode:'drill',primary:1516,backup:1501,end:1619};
ok(add(s).includes('Both roles'));ok(add(s,1502).includes('Open role: backup'));
ok(w.summary().includes('119s'));ok(w.summary().split('Drill tier Primary').length===2);
s={...s,at:1504,server:1504,pass:true,claim:{role:'primary',until:1510}};add(s);ok(w.summary().includes('Backup requested'));ok(w.summary().includes('primary acknowledged'));
add(s,1515);ok(w.summary().endsWith('Check Torn.'));
for(let i=0;i<30;i++)add({...sample(2000+i),id:i+50});
ok(w.summary().split('\n').length<=17);
console.log(n+' coverage and pace checks passed');
