// Run from repo root with node armory/v1.0.107/native107.cjs > fixture.html and open locally.
const s=require('fs').readFileSync('Renegade-HQ.user.js','utf8');
const row=(uid,out=false)=>`<li><div class="img-wrap" data-armoryid="${uid}" data-itemid="6"></div><div class="name">Demo</div><input type="checkbox" id="Demo-${uid}"><div class="loaned">${out?'<a>Peer</a>':''}</div><div class="item-action"><a aria-label="Demo. Action: ${out?'Retrieve':'Loan'}"></a></div></li>`;
console.log(`<!doctype html><meta charset=utf-8><div id="panel"></div>
<div id="faction-main"><div role="button"><p><a href="/profiles.php?XID=2">Other</a> deposited 1x Demo</p><time>19:14:50<br>24/12/26</time></div></div>
<div id="faction-armoury"><div class="armoury-tabs armoury-weapons-wrap" aria-hidden="false"><ul class="item-list">${row(11)+row(12,true)+row(13)+row(14)+row(14)+row('')}</ul></div></div>
<script>window.onerror=(m,s,l)=>document.title='FAIL '+m+' '+l</script>
<script>(async function(){
if(!Element.prototype.replaceChildren)Element.prototype.replaceChildren=function(...args){this.textContent="";this.append(...args)};
if(!Array.prototype.at)Array.prototype.at=function(i){return this[i<0?this.length+i:i]};
const panel=document.querySelector('#panel'),report={id:1,faction:2,name:'Captain'},HQ_OWNER=1,FACTION=2,generation=0,reportKey='x',nativeFailed=false,isHQLeader=()=>true,isHQFactionPage=()=>true,ocCombatPage=()=>false,el=(t,v='')=>Object.assign(document.createElement(t),{textContent:v}),store={key:'x',sharedHQ:{owner:1,roster:[{id:2,name:'Other'}]}},get=(k,d)=>store[k]??d,set=(k,v)=>store[k]=v,location={pathname:'/factions.php',hash:'#/tab=main'};
let promptText;window.confirm=t=>{promptText=t;return true};
Object.defineProperty(document,'hidden',{value:false});
let calls=0;
const api=async path=>{
 checkedURL(path);
 if(++calls===1)return {news:[{timestamp:123,text:'<a href="/profiles.php?XID=2">Other</a> deposited 1x Demo'},{timestamp:122,text:'Other returned 1x Demo'}],_metadata:{nanostamp:'123000000000'}};
 if(!path.endsWith('&nanostamp=123000000000'))throw Error('cursor');
 return {news:[{timestamp:111,text:'Captain deposited 2x Demo'}],_metadata:{links:{prev:null}}};
};
const setTimeoutNative=window.setTimeout.bind(window);window.setTimeout=(f,ms,...args)=>setTimeoutNative(f,ms===2500?0:ms,...args);

${s.slice(s.indexOf('function armory95()'),s.indexOf('function api(path,key)'))}
let count=0;
const check=(ok,t)=>{if(!ok)throw Error(t);count++},rows=document.querySelector('.item-list').children,buttons=(p,t)=>[...p.querySelectorAll('button')].find(b=>b.textContent.replace("Player owned · "," · ")===t),tap=(t,p=document)=>{const b=buttons(p,t);if(!b)throw Error('missing '+t);b.click()},marks=()=>store.armoryMarks104.items;
hqArmory.sync();location.hash='#/tab=armoury&sub=weapons';hqArmory.sync();
check(document.querySelectorAll('[data-rhq104=row]').length===3,'UID ambiguity');
await new Promise(r=>setTimeout(r,100));
check(calls===2&&store.armoryNews105?.entries.length===2,'pagination');
tap('HQ · Deposits',rows[0]);check(rows[0].textContent.includes('Multiple depositors')&&!store.armoryMarks104,'hint');
check(rows[0].querySelector('select').value==='Faction','default');tap('Assign owner',rows[0]);
check(marks()[11].owner==='Faction'&&!marks()[11].donated,'faction');check(marks()[11].policy===2&&promptText.includes('Free to use'),'faction default');
tap('Free to use · Faction owned');tap('Missions only');
tap('Missions only · Faction owned');tap('Assign owner');
check(marks()[11].policy===1,'keep mission restriction');tap('Missions only · Faction owned');
rows[0].querySelector('select').value='1';
tap('Assign owner',rows[0]);check(marks()[11].owner===1&&!marks()[12],'single');
tap('Not for loan · Captain');tap('Missions only');tap('Available only');check(!rows[0].getClientRects().length,'mission hidden');tap('Missions off');check(rows[0].getClientRects().length,'missions');tap('Show all');
tap('HQ · Deposits',rows[1]);rows[1].querySelectorAll('[data-rhq104] button')[1].click();
check(marks()[12].owner===2&&!marks()[13],'specific confirmation');
tap('Manage gear');tap('Select all');
const selected=()=>document.querySelectorAll('[role=checkbox][aria-checked=true]').length;
check(selected()===3,'unique matches only');
tap('Uncheck player-owned (2)');check(selected()===1&&rows[2].querySelector('[aria-checked=true]'),'exclude players');
tap('Clear selection');check(!selected(),'clear');
rows[2].hidden=true;tap('Select all');check(selected()===2,'hidden skipped');rows[2].hidden=false;
tap('Select all');rows[0].querySelector('[role=checkbox]').click();check(selected()===2,'uncheck one');
check(document.querySelector('[data-rhq104=bar] select').value==='Faction','bulk default');tap('Assign owner');
check(promptText.includes('Reassign 1 player-owned')&&marks()[11].owner===1,'warn and preserve exception');
check(!rows[2].querySelector('.rhq107-personal'),'no badge for faction');
check(marks()[12].owner==='Faction'&&marks()[13].owner==='Faction','bulk faction');
check(marks()[12].policy===2&&marks()[13].policy===2,'bulk default free');
tap('Free to use · Faction owned',rows[2]);tap('Not for loan');
tap('Manage gear');for(const i of [1,2])rows[i].querySelector('[role=checkbox]').click();
tap('Assign owner');check(marks()[12].policy===2&&marks()[13].policy===0,'bulk preserves block');
tap('Manage gear');for(const i of [1,2])rows[i].querySelector('[role=checkbox]').click();
document.querySelector('[data-rhq104=bar] select').value='2';tap('Assign owner');check(marks()[12].owner===2&&marks()[13].owner===2,'bulk');
tap('Not for loan · Other',rows[1]);tap('Free to use',rows[1]);
const badge=rows[1].querySelector('span.rhq107-personal');
check(badge?.textContent==='Player owned · Other'&&getComputedStyle(badge).color!==getComputedStyle(badge.parentElement).color,'player badge');
check(badge.parentElement.style.color==='rgb(123, 228, 172)','free stays green');
tap('Free to use · Other',rows[1]);tap('Request return');check(marks()[12].request,'return');tap('Return requested · Other');tap('Clear return flag');
tap('Missions only · Captain');tap('Donate permanently');check(marks()[11].owner==='Faction','donate');
tap('Manage gear');tap('Select all');tap('Uncheck locked (1)');
check(selected()===2&&!!buttons(document,'Assign owner'),'exclude permanent donation');
tap('Done (2)');
tap('Not for loan · Other',rows[2]);rows[2].firstElementChild.dataset.armoryid='50';tap('Free to use',rows[2]);check(marks()[13].policy===0&&!marks()[50],'rebound');
check(!document.querySelector('input:checked'),'native controls');
document.querySelector('.armoury-tabs').className='armoury-tabs armoury-armour-wrap';location.hash='#/tab=armoury&sub=armour';hqArmory.sync();check(!!buttons(rows[0],'Free to use · Faction owned'),'armor');
report.id=2;hqArmory.sync();check(!document.querySelector('[data-rhq104]'),'owner lock');document.title='PASS '+count;
})().catch(err=>document.title='FAIL '+err.message);</script>`);
