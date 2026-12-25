// Run from repo root with node armory/v1.0.104/native104.cjs > fixture.html and open locally.
const s=require('fs').readFileSync('Renegade-HQ.user.js','utf8');
const row=(uid,out=false)=>`<li><div class="img-wrap" data-armoryid="${uid}" data-itemid="6"></div><div class="name">Demo</div><input type="checkbox" id="Demo-${uid}"><div class="loaned">${out?'<a>Peer</a>':''}</div><div class="item-action"><a aria-label="Demo. Action: ${out?'Retrieve':'Loan'}"></a></div></li>`;
console.log(`<!doctype html><meta charset=utf-8><div id="panel"></div>
<div id="faction-main"><div role="button"><p><a href="/profiles.php?XID=2">Other</a> deposited 1x Demo</p><time>19:14:50<br>24/12/26</time></div></div>
<div id="faction-armoury"><div class="armoury-tabs armoury-weapons-wrap" aria-hidden="false"><ul class="item-list">${row(11)+row(12,true)+row(13)+row(14)+row(14)+row('')}</ul></div></div>
<script>window.onerror=(m,s,l)=>document.title='FAIL '+m+' '+l</script>
<script>(function(){
if(!Element.prototype.replaceChildren)Element.prototype.replaceChildren=function(...args){this.textContent="";this.append(...args)};
if(!Array.prototype.at)Array.prototype.at=function(i){return this[i<0?this.length+i:i]};
const panel=document.querySelector('#panel'),report={id:1,faction:2,name:'Captain'},HQ_OWNER=1,FACTION=2,generation=0,reportKey='x',nativeFailed=false,isHQLeader=()=>true,isHQFactionPage=()=>true,ocCombatPage=()=>false,el=(t,v='')=>Object.assign(document.createElement(t),{textContent:v}),store={key:'x',sharedHQ:{owner:1,roster:[{id:2,name:'Other'}]}},get=(k,d)=>store[k]??d,set=(k,v)=>store[k]=v,location={pathname:'/factions.php',hash:'#/tab=main'};
window.confirm=()=>true;
${s.slice(s.indexOf('function armory95()'),s.indexOf('function readURL(path)'))}
let count=0;
const check=(ok,t)=>{if(!ok)throw Error(t);count++},rows=document.querySelector('.item-list').children,buttons=(p,t)=>[...p.querySelectorAll('button')].find(b=>b.textContent===t),tap=(t,p=document)=>{const b=buttons(p,t);if(!b)throw Error('missing '+t);b.click()},marks=()=>store.armoryMarks104.items;
hqArmory.sync();location.hash='#/tab=armoury&sub=weapons';hqArmory.sync();
check(document.querySelectorAll('[data-rhq104=row]').length===3,'UID ambiguity');
tap('HQ',rows[0]);check(rows[0].textContent.includes('Possible deposits')&&!store.armoryMarks104,'hint');
tap('Assign owner',rows[0]);check(marks()[11].owner===1&&!marks()[12],'single');
tap('Not for loan · Captain');tap('Missions only');tap('Available only');check(!rows[0].getClientRects().length,'mission hidden');tap('Missions off');check(rows[0].getClientRects().length,'missions');tap('Show all');
tap('Manage gear');for(const i of [1,2])rows[i].querySelector('[role=checkbox]').click();
document.querySelector('[data-rhq104=bar] select').value='2';tap('Assign owner');check(marks()[12].owner===2&&marks()[13].owner===2,'bulk');
tap('Not for loan · Other',rows[1]);tap('Request return');check(marks()[12].request,'return');tap('Return requested · Other');tap('Clear return flag');
tap('Missions only · Captain');tap('Donate permanently');check(marks()[11].owner==='Faction','donate');
tap('Not for loan · Other',rows[2]);rows[2].firstElementChild.dataset.armoryid='50';tap('Free to use',rows[2]);check(marks()[13].policy===0&&!marks()[50],'rebound');
check(!document.querySelector('input:checked'),'native controls');
document.querySelector('.armoury-tabs').className='armoury-tabs armoury-armour-wrap';location.hash='#/tab=armoury&sub=armour';hqArmory.sync();check(!!buttons(rows[0],'Free to use · Faction'),'armor');
report.id=2;hqArmory.sync();check(!document.querySelector('[data-rhq104]'),'owner lock');document.title='PASS '+count;
})();</script>`);
