// Offline source transformer. Review output against active Worker (observed 7d22c6b4).
// Never deploy automatically. Fails closed if inspected source has drifted.
const fs=require('node:fs'),path=require('node:path');
const input=process.argv[2],output=process.argv[3];
if(!input||!output||path.resolve(input)===path.resolve(output))throw Error('Use distinct input and output paths');
let source=fs.readFileSync(input,'utf8');
const helper=fs.readFileSync(path.join(__dirname,'live-playtime-backend.cjs'),'utf8').replace(/if\(typeof module!=='undefined'\)module\.exports=.*;\s*$/,'');
const replace=(a,b)=>{if(source.split(a).length!==2)throw Error('Worker differs from reviewed source: '+a.slice(0,100));source=source.replace(a,b);};
replace("const optional=['energyPoints','nervePoints','ocPoints','eventPoints','playFrom','playTo'];","const optional=['energyPoints','nervePoints','ocPoints','eventPoints','playFrom','playTo','livePlaySeconds','livePlayTo'];\n"+helper);
replace(" // Legacy subtotal uses unadjusted energy; modern clients use the actual component scores."," Object.assign(out,mergeLivePlay(old,fresh,out));\n // Legacy subtotal uses unadjusted energy; modern clients use the actual component scores.");
replace(" const members=all?(await env.DB.prepare('SELECT player_id AS id,verified_at+86400 AS expiresAt FROM hq_access WHERE verified_at>=? ORDER BY player_id').bind(now-TTL).all()).results:undefined;"," const knownMembers=(await env.DB.prepare('SELECT player_id AS id,verified_at+86400 AS expiresAt FROM hq_access WHERE verified_at>0 ORDER BY player_id').all()).results;\n const members=all?knownMembers.filter(x=>x.expiresAt>=now):undefined;\n const livePlaytime=livePlayBundle(cohortRows.map(x=>x.report),current,now,id,all,knownMembers.map(x=>x.id));");
replace("capabilities:{energyPoints:true,reportRetention:true},...(all?{members}:{})","capabilities:{energyPoints:true,reportRetention:true,livePlaytimeV1:true},livePlaytime,...(all?{members}:{})");
replace("k==='playFrom'||k==='playTo'?4102444800:10000000","k==='playFrom'||k==='playTo'||k==='livePlayTo'?4102444800:10000000");
replace(" const clean=Object.fromEntries([...fields,...optional.filter(k=>Object.hasOwn(p,k))].map(k=>[k,p[k]]));"," if((p.livePlaySeconds!=null||p.livePlayTo!=null)&&!validLiveSample(p,now))return json({error:'Invalid live playtime'},400);\n const clean=Object.fromEntries([...fields,...optional.filter(k=>Object.hasOwn(p,k))].map(k=>[k,p[k]]));");
fs.writeFileSync(output,source,{flag:'wx'});
