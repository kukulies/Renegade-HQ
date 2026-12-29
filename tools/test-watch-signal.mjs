import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const source=fs.readFileSync(new URL('../Renegade-HQ.user.js',import.meta.url),'utf8');
const slice=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
const ctx=vm.createContext({});
vm.runInContext(slice('function watchView','// Owner-only. All measurements')+
 slice('function watchSignal','const chainWatch='),ctx);
const t=1000;
function tone(role,left,extra={}){
 const s={end:t+left,at:t,server:t,who:role,phase:'Active',primary:t+12,backup:t+12,...extra};
 const v=ctx.watchView(s,t);
 return ctx.watchSignal(role,v,v.tier,left,v.claim?.role===role)?.[0];
}
for(const [left,p,b] of [[300,'safe','safe'],[151,'safe','safe'],[150,'warning','safe'],[121,'warning','safe'],[120,'urgent','warning'],[91,'urgent','warning'],[90,'warning','urgent'],[60,'urgent','urgent'],[300,'safe','safe']]){
 assert.equal(tone('primary',left),p);assert.equal(tone('backup',left),b);
}
assert.equal(tone('backup',111,{pass:true}),'urgent');
assert.equal(tone('backup',200,{bad:true}),'unknown');
assert.equal(tone('reserve',200),undefined);
console.log('Passed role colors, 30-second warning, pass, emergency, timer reset and stale readings.');
