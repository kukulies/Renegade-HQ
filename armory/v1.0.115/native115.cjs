// Run from repo root with node armory/v1.0.115/native115.cjs > fixture.html and open locally.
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
const setTimeoutNative=window.setTimeout.bind(window);window.setTimeout=(f,ms,...args)=>setTimeoutNative(f,ms===2500?0:ms===350||ms===300?12:ms,...args);

${s.slice(s.indexOf('function armory95()'),s.indexOf('function api(path,key)')).replace('memberRelease103=false','memberRelease103=!!window.pilot111').replace('return {sync,reset,inventory','return {seed114:(armor=false)=>{loaded={};info[32]={uid:32,base:6,perks:armor?[{name:"Fortify",value:15}]:[{name:"Revitalize",value:10},{name:"Warlord",value:24}]};loaded[armor?"armor":"weapons"]={at:stamp(),rows:[{uid:32,base:6,name:"Demo",at:stamp(),holder:"Peer [3]"}]};msg="Owner records synced.";summary="Faction scan finished";draw()},board111,plan111,view111,sync,reset,inventory')}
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
const ownerStyle=getComputedStyle(badge),statusStyle=getComputedStyle(badge.parentElement);
check(+ownerStyle.fontWeight<+statusStyle.fontWeight&&parseFloat(ownerStyle.fontSize)<parseFloat(statusStyle.fontSize),'lending leads');
check(ownerStyle.borderTopWidth==='0px'&&ownerStyle.backgroundColor==='rgba(0, 0, 0, 0)','quiet owner');
check(badge.parentElement.getAttribute('aria-label').includes('Free to use · Player owned · Other'),'accessible ownership');
tap('Free to use · Other',rows[1]);tap('Request return');check(marks()[12].request,'return');tap('Return requested · Other');tap('Clear return flag');
tap('Missions only · Captain');tap('Donate permanently');check(marks()[11].owner==='Faction','donate');
tap('Manage gear');tap('Select all');tap('Uncheck locked (1)');
check(selected()===2&&!!buttons(document,'Assign owner'),'exclude permanent donation');
tap('Done (2)');
tap('Not for loan · Other',rows[2]);rows[2].firstElementChild.dataset.armoryid='50';tap('Free to use',rows[2]);check(marks()[13].policy===0&&!marks()[50],'rebound');
check(!document.querySelector('input:checked'),'native controls');
document.querySelector('.armoury-tabs').className='armoury-tabs armoury-armour-wrap';location.hash='#/tab=armoury&sub=armour';hqArmory.sync();check(!!buttons(rows[0],'Free to use · Faction owned'),'armor');
const weapons=document.querySelector('.armoury-tabs');
weapons.style.display='none';
location.hash='#/tab=armoury&sub=donate';
const wrap=el('div');wrap.className='armoury-donate-wrap';document.querySelector('#faction-armoury').append(wrap);
const pickerTest=el('div');pickerTest.id='inventory-container';wrap.append(pickerTest);
function prepare(){
 pickerTest.innerHTML=[31,32,33,11].map(uid=>'<li data-group="child" data-reactid="root.$Secondary.$'+uid+'"><div class="title-wrap"><img width="20" height="20" alt="Demo" src="/images/items/6/large.png"></div><input name="amount" type="checkbox" id="undefined-'+uid+'"></li>').join('')+'<input type=submit value=DEPOSIT>';
 hqArmory.sync();
 pickerTest.querySelectorAll('input').forEach(i=>i.click());
 pickerTest.innerHTML=[32,31,33,11].map(uid=>'<li data-reactid="preview.$'+uid+'"><img width="20" height="20" alt="Demo" src="/images/items/6/large.png"></li>').join('')+'<div class="items-footer"><input type=submit value=CONFIRM><a>Cancel</a></div>';
 hqArmory.sync();hqArmory.sync();
 return pickerTest.querySelectorAll('section');
}
let cards=prepare();
check(cards.length===4,'cards '+cards.length);
const note109=()=>pickerTest.querySelector('.rhq-note'),use109=()=>cards[0].querySelector('[data-use]').parentNode;
check(note109().hidden&&use109().hidden,'compact start');
tap('Give to faction',cards[0]);check(!note109().hidden&&!use109().hidden,'show lending');
tap('Give to faction',cards[0]);check(note109().hidden&&use109().hidden,'clear selection');
tap('Give to faction',cards[0]);pickerTest.querySelector('a').click();
check(!store.armoryDeposit108&&!marks()[31],'cancel');
cards=prepare();
tap('Give to faction',cards[0]);tap('Keep mine',cards[1]);
const active=(p,t)=>buttons(p,t).getAttribute('aria-pressed')==='true';
check(active(cards[0],'Free to use')&&active(cards[1],'Not for loan'),'defaults');
tap('Missions only',cards[0]);tap('Free to use',cards[1]);
for(const width of [320,375,393,430]){
 pickerTest.style.width=(width-28)+'px';
 const card=cards[0],controls=[...card.querySelectorAll('button')];
 check(controls.every(b=>b.offsetHeight>=44&&b.scrollWidth<=b.clientWidth+1)&&card.scrollWidth<=card.clientWidth+1,'phone width '+width);
 check(controls[0].offsetTop===controls[1].offsetTop&&controls[2].offsetTop===controls[4].offsetTop,'aligned rows '+width);
}
check(!buttons(cards[3],'Keep mine'),'donation');
pickerTest.querySelector('input').click();
check(!marks()[31]&&store.armoryDeposit108.items.length===2,'pending');
wrap.remove();weapons.style.display='';
weapons.querySelector('ul').insertAdjacentHTML('beforeend','${row(31).replace('data-itemid="6"','data-itemid="7"')}');
hqArmory.sync();check(!marks()[31],'wrong model');weapons.querySelector('ul').lastElementChild.remove();
location.hash='#/tab=armoury&sub=armour';
weapons.querySelector('ul').insertAdjacentHTML('beforeend','${row(32)+row(31)+row(33)}');
hqArmory.sync();
check(marks()[32].owner===1&&marks()[32].policy===2&&marks()[31].owner==='Faction'&&marks()[31].policy===1&&!marks()[33],'exact UID settlement');
check(store.armoryDeposit108.items.length===0,'pending cleared');
const rec={uid:1,base:3,owner:2,policy:2},remote={1:{...rec,version:2}};
check(hqArmory.plan111({1:rec},{}).send.length===1,'new local');
check(hqArmory.plan111({1:rec},remote).next[1].synced,'sync ack');
check(hqArmory.plan111({1:{...rec,policy:0}},remote).conflicts.length===1,'stale conflict');
const shot={weapons:[{...rec,at:Date.now(),holder:'Other [3]'}]};
const scoped=hqArmory.view111(shot,remote,3,false,Date.now());
check(!scoped.available.length&&scoped.borrowed.length===1&&!scoped.mine.length,'borrower view');
check(!hqArmory.view111(shot,remote,2,false,Date.now()+301000).mine.length,'expired');
const clean=el('div'),copies=Array.from({length:653},(_,i)=>({...rec,uid:i+1,name:'AK-47',at:Date.now(),cat:'weapons'}));
hqArmory.board111(clean,{available:copies,mine:[],borrowed:[{...copies[0],request:true},copies[1]]},1,true);
check(!clean.querySelector('article,input[type=search]'),'no inventory cards or search');
check(!buttons(clean,'Borrowed')&&!buttons(clean,'Available')&&!buttons(clean,'Find in armory'),'no duplicate browsers');
check(clean.textContent.includes('Return requested')&&!clean.textContent.includes('AK-47 #2'),'only actionable returns');
const ownerPanel=panel.querySelector('.hq-armory');
ownerPanel.open=true;ownerPanel.ontoggle();hqArmory.seed114();
tap('My Gear',ownerPanel);
const compact=ownerPanel.cloneNode(true),tools=compact.querySelector('.rhq-settings');
check(tools&&!tools.open&&buttons(tools,'Scan faction gear')&&buttons(tools,'Practice')&&buttons(tools,'Member preview'),'owner tools tucked away');
tools.remove();
check(!/UID watchlist|Owner sync|Scan details|Owner records synced|Faction scan finished|Local sightings|Your equipment/.test(compact.textContent),'quiet panel');
check(compact.querySelector('article')?.textContent.includes('Peer [3] · Free to use')&&buttons(compact,'Request return'),'direct contribution and return');
check(!compact.querySelector('details')&&buttons(compact,'Upgrades')&&buttons(compact,'Manage'),'flat owner tabs');
const jump=ownerPanel.querySelector('article button');
check(jump.textContent.includes('Revitalize 10% · Warlord 24%')&&!jump.textContent.includes('#32'),'bonus heading');
const list114=weapons.querySelector('ul'),oldList=list114.innerHTML;
const pager=el('a');pager.href='#/tab=armoury&start=50&sub=weapons';weapons.append(pager);
location.hash='#/tab=armoury&sub=donate';
const menu=el('select');menu.innerHTML='<option>Deposit</option><option>Weapons</option><option>Armor</option>';
weapons.before(menu);weapons.style.display='none';let switches=0;
menu.onchange=()=>{
 switches++;const armor=menu.selectedIndex===2;
 setTimeoutNative(()=>{
  location.hash='#/tab=armoury&sub='+(armor?'armor':'weapons')+'&start=0';
  weapons.className='armoury-tabs '+(armor?'armoury-armour-wrap':'armoury-weapons-wrap');
  weapons.style.display='';list114.innerHTML=armor?'${row(32)}':'${row(33)}';
 },4);
};
let pageClicks=0;pager.onclick=e=>{e.preventDefault();pageClicks++};
jump.click();check(jump.textContent.includes('Finding'),'tap feedback');check(menu.selectedIndex===1&&switches===1,'Deposit to Weapons via native menu');
const wait114=()=>new Promise(r=>setTimeoutNative(r,40));
await wait114();
check(pageClicks===1&&location.hash.includes('start=50'),'native pagination');
list114.innerHTML='${row(33)+row(32,true)}';
let centered=false;list114.lastElementChild.scrollIntoView=o=>centered=o.block==='center';
await wait114();
check(!jump.hasAttribute('aria-busy'),'feedback cleared');check(centered&&list114.lastElementChild.style.outline&&!list114.firstElementChild.style.outline,'exact loaned UID only');
location.hash='#/tab=main';await wait114();check(!list114.lastElementChild.style.outline,'navigation cancels marker');
location.hash='#/tab=armoury&start=50&sub=weapons';
list114.innerHTML='${row(32)+row(32)}';jump.click();
check(!list114.querySelector('li[style*="outline"]'),'duplicate refusal');
location.hash='#/tab=armoury&sub=weapons';await wait114();
hqArmory.seed114(true);
ownerPanel.querySelector('article button').click();
check(menu.selectedIndex===2&&switches===2,'Weapons to Armor native change');
await wait114();menu.remove();
check(!!list114.firstElementChild.style.outline,'armor match');
const tab=el('button','Weapons');tab.type='button';tab.setAttribute('role','tab');weapons.before(tab);
tab.onclick=()=>{switches++;weapons.className='armoury-tabs armoury-weapons-wrap';location.hash='#/tab=armoury&sub=weapons'};
hqArmory.seed114();ownerPanel.querySelector('article button').click();await wait114();
check(switches===3&&!!list114.firstElementChild.style.outline,'Armor to Weapons tab');tab.remove();
location.hash='#/tab=armoury&sub=armour';pager.remove();weapons.className='armoury-tabs armoury-armour-wrap';list114.innerHTML=oldList;list114.querySelectorAll("[data-rhq104]").forEach(n=>n.remove());hqArmory.sync();
tap('Member preview',ownerPanel);check(buttons(ownerPanel,'Exit preview')&&!ownerPanel.querySelector('.rhq-settings'),'preview isolation');
tap('Exit preview',ownerPanel);check(buttons(ownerPanel,'Compare my gear'),'exit preview');
report.id=2;hqArmory.sync();check(!document.querySelector('[data-rhq104]'),'owner lock');window.pilot111=true;store.hqToken='fixture';
const HQ_URL='/v1/beta/report',sent=[];
const hqRequest=async(method,token,payload,url)=>{
 if(payload)sent.push(payload);
 return {rev:1,available:[],borrowed:[],mine:[],at:Date.now(),claims:[]};
};
const pilot=armory95();
document.querySelector('#faction-armoury').append(wrap);weapons.style.display='none';
location.hash='#/tab=armoury&sub=donate';
function memberPrepare(){
 pickerTest.innerHTML=[31,32,33,11].map(uid=>'<li data-group="child" data-reactid="root.$Secondary.$'+uid+'"><div class="title-wrap"><img width="20" height="20" alt="Demo" src="/images/items/6/large.png"></div><input name="amount" type="checkbox" id="undefined-'+uid+'"></li>').join('')+'<input type=submit value=DEPOSIT>';
 pilot.sync();
 pickerTest.querySelectorAll('input').forEach(i=>i.click());
 pickerTest.innerHTML=[32,31,33,11].map(uid=>'<li data-reactid="preview.$'+uid+'"><img width="20" height="20" alt="Demo" src="/images/items/6/large.png"></li>').join('')+'<div class="items-footer"><input type=submit value=CONFIRM><a>Cancel</a></div>';
 pilot.sync();pilot.sync();
 return pickerTest.querySelectorAll('section');
}

cards=memberPrepare();await Promise.resolve();
tap('Keep mine',cards[0]);tap('Free to use',cards[0]);tap('Give to faction',cards[1]);tap('Missions only',cards[1]);
pickerTest.querySelector('input').click();await Promise.resolve();
check(sent.length===1&&sent[0].items.length===2,'only selected deposits');
check(sent[0].items[0].owner===2&&sent[0].items[0].policy===2,'member personal');
check(sent[0].items[1].owner==='Faction'&&sent[0].items[1].policy===1,'member faction');
pilot.reset();document.title='PASS '+count;
})().catch(err=>document.title='FAIL '+err.message);</script>`);
