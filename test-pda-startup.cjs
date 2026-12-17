const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(process.argv[2]||__dirname+'/Renegade-HQ.user.js','utf8');
class Element {
 constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.style={removeProperty(){},setProperty(){}};this.attributes={};this.textContent='';this.parentElement=null;}
 append(...nodes){for(const n of nodes){if(typeof n==='object'){n.parentElement=this;this.children.push(n);}}}
 prepend(n){n.parentElement=this;this.children.unshift(n);}
 replaceChildren(...nodes){this.children=[];this.append(...nodes);}
 querySelectorAll(){return [];}
 querySelector(){return null;}
 setAttribute(k,v){this.attributes[k]=v;}
 remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(x=>x!==this);}
}
async function run(pda,normalized){
 const body=new Element('body'),head=new Element('head'),map=new Map(),timers=[],listeners=[];
 const doc={body,head,hidden:false,readyState:'complete',createElement:t=>new Element(t),querySelector:()=>null,getElementById:()=>null,addEventListener:(n,f)=>listeners.push([n,f])};
 const win={innerWidth:390,innerHeight:844,addEventListener:(n,f)=>listeners.push([n,f])};win.top=win.self=win;
 const c={window:win,document:doc,location:{pathname:'/factions.php',search:'?step=your',hash:''},URLSearchParams,URL,console,GM_getValue:(k,d)=>map.has(k)?map.get(k):d,GM_setValue:(k,v)=>map.set(k,v),GM_deleteValue:k=>map.delete(k),GM_xmlhttpRequest(){throw Error('Unexpected network');},setInterval:f=>timers.push(f),setTimeout(){},clearTimeout(){}};
 if(pda)c.PDA_storage=win.PDA_storage={get:async(k,d)=>map.has(k)?map.get(k):d,set:async(k,v)=>map.set(k,v),delete:async k=>map.delete(k)};
 const code=normalized?source.replace(/[\u2018\u2019]/g,"'").replace(/[\u201c\u201d]/g,'"'):source;
 vm.runInNewContext(code,c);
 await new Promise(resolve=>setImmediate(resolve));
 const descend=x=>[x,...x.children.flatMap(descend)];
 const panel=descend(body).find(x=>x.className==='rrr-panel');
 assert.ok(panel,'HQ panel must mount');assert.ok(descend(panel).some(x=>x.textContent.includes('RENEGADE HQ')),'heading must exist');assert.ok(head.children.some(x=>x.tagName==='STYLE'));assert.equal(timers.length,1);assert.ok(![...map.keys()].some(k=>k.includes('storageProbe')));timers[0]();
 assert.ok(descend(body).some(x=>x.className==='rrr-panel'));
}
(async()=>{for(const pda of [false,true])for(const normalized of [false,true])await run(pda,normalized);console.log('Four whole-script GM/PDA mocked startup cases passed (raw and normalized).')})().catch(e=>{console.error(e);process.exitCode=1;});
