const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const code=fs.readFileSync(process.argv[2]||__dirname+'/Renegade-HQ.user.js','utf8');
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++},ok=a=>{assert.ok(a);checks++};
function fixture({search='?step=your',bridge=true,mod=false,initialBody=true,failRender=false}={}){
  const events={},winEvents={},intervals=new Map(),observers=[],data=new Map([['rrr.history',[{keep:true}]],['rrr.racingDraft',{keep:true}]]),operations=[],errors=[];
  let timer=0,api=0,doc;
  function matches(n,s){return s==='*'||s.startsWith('#')&&n.id===s.slice(1)||s.startsWith('.')&&n.className.split(' ').includes(s.slice(1))||s.toUpperCase()===n.tagName;}
  class E{
    constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.parentElement=null;this.className='';this.id='';this._text='';this.dataset={};this.style={removeProperty(){},setProperty(){}};this.hidden=false;}
    get isConnected(){return this===doc.documentElement||!!this.parentElement?.isConnected;}
    get textContent(){return this._text+this.children.map(c=>c.textContent).join(' ')}set textContent(t){this._text=''+t;this.replaceChildren();}
    get innerText(){return this.textContent;}
    get nextElementSibling(){let a=this.parentElement?.children||[];return a[a.indexOf(this)+1]||null}
    get previousElementSibling(){let a=this.parentElement?.children||[];return a[a.indexOf(this)-1]||null}
    get lastElementChild(){return this.children.at(-1)||null;}
    append(...xs){for(let x of xs){if(typeof x==='string'){let z=new E('span');z._text=x;x=z;}x.remove();this.children.push(x);x.parentElement=this;}}
    prepend(...xs){for(let x of xs.reverse()){x.remove();this.children.unshift(x);x.parentElement=this;}}
    remove(){if(this.parentElement){let a=this.parentElement.children,i=a.indexOf(this);if(i>=0)a.splice(i,1);this.parentElement=null;}}
    after(x){const p=this.parentElement;if(!p)throw Error('no parent');x.remove();p.children.splice(p.children.indexOf(this)+1,0,x);x.parentElement=p;}
    before(x){const p=this.parentElement;if(!p)throw Error('no parent');x.remove();p.children.splice(p.children.indexOf(this),0,x);x.parentElement=p;}
    replaceChildren(...xs){for(let x of this.children)x.parentElement=null;this.children=[];this.append(...xs);}
    getClientRects(){return this.isConnected&&!this.hidden?[{}]:[]}
    setAttribute(k,v){this[k]=v}
    closest(s){for(let x=this;x;x=x.parentElement)if(matches(x,s))return x;return null}
    querySelectorAll(s){let a=[];for(let c of this.children){if(s.split(',').some(p=>matches(c,p)))a.push(c);a.push(...c.querySelectorAll(s));}return a;}
    querySelector(s){return this.querySelectorAll(s)[0]||null;}
    contains(x){for(let n=x;n;n=n.parentElement)if(n===this)return true;return false}
    addEventListener(){}
  }
  const html=new E('html'),head=new E('head');html.append(head);
  doc={documentElement:html,head,body:null,hidden:false,readyState:'complete',getElementById:id=>html.querySelector('#'+id),querySelector:s=>html.querySelector(s),querySelectorAll:s=>html.querySelectorAll(s),createElement:t=>{if(failRender&&t==='section')throw Error('fixture render error');return new E(t)},createTextNode:t=>{let e=new E('#text');e._text=t;return e;},addEventListener:(n,f)=>events[n]=f};
  const rebuild=()=>{doc.body?.remove();let body=new E('body'),main=new E('main'),title=new E('h2');main.id='mainContainer';title.textContent='Faction';html.append(body);body.append(main);main.append(title);doc.body=body;return main;};
  if(initialBody)rebuild();
  const window={innerWidth:390,innerHeight:844,addEventListener:(n,f)=>winEvents[n]=f};
  window.top=window.self=window;
  let pda={get:async(k,d)=>data.has(k)?data.get(k):d,set:async(k,v)=>{operations.push(['set',k]);data.set(k,v)},delete:async k=>{operations.push(['delete',k]);data.delete(k)}};
  class MO{constructor(cb){this.cb=cb;observers.push(this)}observe(){}}
  const context={document:doc,window,location:{pathname:'/factions.php',search,hash:'',reload:()=>{}},URLSearchParams,URL,MutationObserver:MO,Date,Math,Promise,console:{log(){},warn(){},error(...a){errors.push(a)}},setTimeout,clearTimeout,setInterval:(cb,ms)=>{const id=++timer;intervals.set(id,{cb,ms});return id;},clearInterval:id=>intervals.delete(id),PDA_httpGet:()=>{},PDA_storage:bridge?pda:undefined,GM_xmlhttpRequest:()=>{api++},GM_getValue:()=>{throw Error('no GM fallback')},GM_setValue:()=>{throw Error('no GM fallback')},GM_deleteValue:()=>{throw Error('no GM fallback')}};
  if(mod)context.module={exports:{}};
  vm.createContext(context);vm.runInContext(code,context);
  return {context,doc,data,operations,errors,intervals,observers,winEvents,rebuild,get api(){return api},panel:()=>doc.querySelector('.rrr-panel'),boot:()=>doc.getElementById('rrr-hq-boot'),fault:()=>doc.getElementById('rrr-hq-recovery'),trigger:ms=>[...intervals.values()].filter(v=>v.ms===ms).forEach(v=>v.cb())};
}
const settle=()=>new Promise(r=>setTimeout(r,60));
(async()=>{
 const a=fixture({mod:true});ok(a.boot());await settle();ok(a.panel());ok(a.panel().textContent.includes('RENEGADE HQ'));eq(a.boot(),null);eq(a.fault(),null);eq(a.api,0);ok(a.data.get('rrr.history')[0].keep);ok(a.data.get('rrr.racingDraft').keep);ok(a.operations.every(x=>x[1].startsWith('rrr.storageProbe.')));eq([...a.intervals.values()].filter(x=>x.ms===2000).length,0);
 const original=a.panel();a.rebuild();eq(a.panel(),null);a.observers.forEach(x=>x.cb());await new Promise(r=>setTimeout(r,300));eq(a.panel(),original);eq(a.boot(),null);eq(a.api,0);
 a.context.location.search='';a.trigger(15000);ok(!a.panel());ok(a.boot().textContent.includes('waiting to recognize'));a.context.location.search='?step=your';a.winEvents.hashchange();ok(a.panel());eq(a.boot(),null);a.context.location.search='?step=profile&ID=1234';a.trigger(15000);eq(a.boot(),null);eq(a.panel(),null);
 const b=fixture({bridge:false});await settle();ok(b.boot().textContent.includes('bridge unavailable'));ok(b.fault());eq(b.api,0);eq(b.operations.length,0);
 const c=fixture({initialBody:false});c.rebuild();await new Promise(r=>setTimeout(r,350));ok(c.panel());eq(c.boot(),null);
 const d=fixture({failRender:true});await settle();ok(d.boot().textContent.includes('Recovery'));eq(d.api,0);
 console.log(checks+' full userscript startup, page replacement, module shim, route, late body, failure and no-data-loss assertions passed (mock DOM/PDA).');
})().catch(e=>{console.error(e);process.exitCode=1});
