const fs=require('node:fs');
const [source,output]=process.argv.slice(2);
if(!source||!output)throw Error('Provide the deployed Worker source and a new output path.');
let worker=fs.readFileSync(source,'utf8');
if(!worker.includes('ARMORY_111_PILOT')||worker.includes('function syncDeposits134'))throw Error('Unexpected Worker baseline.');
for(const [before,after] of [
 [
  "  if(!pilot)return json({...state,rev:revision,stock,schema:111});",
  "  if(!pilot)return json({...state,claims:{},rev:revision,stock,schema:111});"
 ],
 [
  "  const claims=Object.values(state.claims).filter(c=>leader||c.by===id);",
  "  const claims=Object.values(state.claims).filter(c=>c.by===id);"
 ],
 [
  "   Object.assign(state,{stock,at,until:Math.floor(at/1000)+3600});returns111(state,rev+1,now*1000);",
  "   Object.assign(state,{stock,at,until:Math.floor(at/1000)+3600});returns111(state,rev+1,now*1000);\n   await syncDeposits134(state,env,rev+1,now*1000);"
 ],
 [
  "function edit111(state,p,actor,leader,rev,now){",
  null
 ],
 [
  "   state.claims[uid]={uid,base,owner,policy,by:actor,at:now};",
  "   if(x&&!old)return 409;\n   state.claims[uid]={uid,base,owner,policy,by:actor,at:now,absentBefore:!x&&state.at<=now&&state.at>now-300000};"
 ],
 [
  " init111(state);returns111(state,saved.rev+1,end);",
  " init111(state);returns111(state,saved.rev+1,end);\n await syncDeposits134(state,env,saved.rev+1,end);"
 ]
]){
 if(worker.split(before).length!==2)throw Error('Unexpected source at '+before.slice(0,60));
 worker=worker.replace(before,()=>after??(fs.readFileSync(require("node:path").join(__dirname,"auto134.js"),"utf8")+"\n"+before));
}
fs.writeFileSync(output,worker,{flag:'wx'});
