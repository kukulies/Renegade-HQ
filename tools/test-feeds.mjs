import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const source=folder=>readFile(new URL('../dist/'+folder+'/Renegade-HQ.user.js',import.meta.url),'utf8');
const [owner,pilot,beta]=await Promise.all(['owner','pilot','beta'].map(source));
const normalized=script=>script.replace(/^\/\/ @(?:updateURL|downloadURL).*$/gm,'');
assert.equal(normalized(pilot),normalized(beta));
assert.equal(normalized(owner).replace(/\/\/ BEGIN OWNER CHAIN[\s\S]*?\/\/ END OWNER CHAIN/,'function watchAccess(){return false}'),normalized(beta));
for(const script of [owner,pilot,beta]){
 new vm.Script(script);
 assert.doesNotMatch(script,/[\u2018\u2019\u201c\u201d]/);
 const code=script.slice(script.indexOf('function checkedURL(path,cursor)'),script.indexOf('let panel,badge'));
 let network=0,slots=0;
 const values=new Map([['key','fixture'],['hqToken','fixture'],['hqExpiry',Date.now()/1000+3600]]);
 const ctx={URL,FACTION:54168,generation:1,nativeFailed:false,setTimeout,clearTimeout,get:k=>values.get(k),
  HQ_URL:'https://example.invalid/v1/beta/report',
  hqRequest:async()=>{slots++;return {wait:0}},
  GM_xmlhttpRequest:req=>{network++;queueMicrotask(()=>req.onload({status:200,responseText:'{}'}))}
 };
 vm.runInNewContext(code,ctx);
 await Promise.all(Array.from({length:31},()=>ctx.api('/v2/user/equipment','fixture')));
 assert.equal(network,1);assert.equal(slots,1);
 await assert.rejects(ctx.api('https://example.invalid/','fixture'));
 assert.equal(network,1);
}
console.log('Paired sources and beta candidate match; only feed URLs and owner Chain Watcher differ. Mocked 31 identical reads used one slot and one Torn call per build.');
