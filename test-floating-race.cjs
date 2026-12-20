// Exercise the shipped racing module using the compact panel DOM fixture.
const fs=require('node:fs'),vm=require('node:vm');
const setup=fs.readFileSync(__dirname+'/test-racing-compact.cjs','utf8')
 .split('R.seed(found);render();ok(')[0]
 .replace('return {renderRacePage,clear,defaultRules','return {watchFloat,endFloat,renderRacePage,clear,defaultRules');
vm.runInNewContext(setup+'\n('+exercise.toString()+')()', {require,console,process,__dirname,structuredClone,URLSearchParams,setTimeout,clearTimeout,Event});
function exercise(){
 const storage=new Map();
 ctx.document.body=root;
 ctx.sessionStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
 let retry,submits=0;
 ctx.Event=Event;ctx.setTimeout=f=>{retry=f;return 1};ctx.clearTimeout=()=>{retry=null};
 const floats=()=>root.children.filter(n=>n.tagName==='ASIDE'&&n.textContent.includes('Fill race details'));
 const box=()=>floats()[0];
 function form(){
  const f=new Node('form'),fields={};f.id='createCustomRace';root.append(f);
  f.submit=f.requestSubmit=()=>submits++;f.getClientRects=()=>[{}];
  function field(selector,key,choice){
   const n=new Node(choice?'select':'input');f.append(n);fields[selector]=n;f[key]=n;
   n.type='text';n.maxLength=-1;n.getClientRects=()=>[{}];n.dispatchEvent=()=>{};
   if(choice){n.id=selector.split('#')[1];n.options=[{textContent:choice,value:key==='time'?String(start):choice}];}
  }
  for(const name of ['title','minDrivers','maxDrivers','laps','passcode_temp'])field('input[name="'+name+'"]'+(name==='title'?'[type="text"]':''),name);
  field('select#select-racing-track','track','Docks');field('select#select-racing-cars','car','Trident');
  field('select#select-allow-upgrades','stock','Stock cars only');field('select#wait-time','time','01:00');
  field('input.input-money[type="text"]','fee');field('input[type="hidden"][name="betAmount"]','mirror');f.fee.value=f.mirror.value='0';
  f.querySelectorAll=s=>fields[s]?[fields[s]]:[];return f;
 }
 function arm(event=e){
  R.seed({...found,key:account+':'+start+':'+event.name,at:clock,state:'unknown',notFound:true,race:undefined});render(event);
  link('Prepare race').onclick({preventDefault(){throw Error('unexpected cancellation')}});
 }
 R.seed(found);render();ok(!link('Prepare race'),'matched');
 R.seed({...found,state:'partial'});render();ok(!link('Prepare race'),'partial');
 arm({...e,kind:'oneOff'});ok(!storage.size,'one-off excluded');
 account=MEMBER;leader=false;bag.racingPrefs.id=bag.racingDraft.id=MEMBER;
 arm();ok(!box()&&retry,'wait for native form');ok(!JSON.stringify([...storage]).includes(e.password),'no passcode in intent');
 ctx.location.search+='&section=createCustomRace';let f=form();retry();R.watchFloat();
 ok(floats().length===1&&box().style.cssText.includes('fixed'),'single floating control');
 ok(!f.title.value,'no automatic filling');
 const old=box();f.remove();f=form();old.children[1].onclick();ok(!f.title.value,'stale form blocked');
 R.watchFloat();ok(box()!==old&&floats().length===1,'rebind replaced form');
 box().children[1].onclick();
 ok(f.title.value===e.name&&f.laps.value==='15'&&f.minDrivers.value==='2'&&f.maxDrivers.value==='100'&&f.passcode_temp.value===e.password,'basic settings');
 ok(f.track.value==='Docks'&&f.car.value==='Trident'&&f.stock.value==='Stock cars only'&&f.time.value===String(start),'native choices');
 ok(!box()&&!storage.size,'success clears intent');f.remove();
 function fresh(){R.endFloat();f.remove();arm();f=form();retry();return box().children[1];}
 let fill=fresh();box().children[2].onclick();fill.onclick();R.watchFloat();ok(!box()&&!storage.size&&!f.title.value,'dismiss');
 fill=fresh();ctx.document.hidden=true;fill.onclick();ok(!f.title.value,'hidden');ctx.document.hidden=false;
 R.busy(true);fill.onclick();ok(!f.title.value,'busy');R.busy(false);
 account=OWNER;fill.onclick();ok(!f.title.value,'changed identity');account=MEMBER;
 bag.racingDraft.events=[{...e,laps:20}];fill.onclick();ok(!f.title.value,'changed schedule');bag.racingDraft.events=[e];
 R.seed({...found,key:MEMBER+':'+start+':'+e.name});fill.onclick();R.watchFloat();ok(!box()&&!f.title.value,'new match');
 fill=fresh();clock+=300000;fill.onclick();retry();ok(!box()&&!f.title.value&&!storage.size,'expiry');
 fill=fresh();f.laps.disabled=true;fill.onclick();ok(!f.title.value&&box().textContent.includes('No fields changed'),'disabled field');
 f.laps.disabled=false;f.time.options=[];fill.onclick();ok(box().textContent.includes('start time')&&box().textContent.includes('Do not start'),'partial fill advice');
 fill=fresh();const original=ctx.location.search;ctx.location.search='?sid=racing&tab=official';fill.onclick();R.watchFloat();
 ok(!box()&&!storage.size&&!f.title.value,'other tab cancels');ctx.location.search=original;
 fill=fresh();f.remove();retry();f=form();R.watchFloat();ok(!box()&&!storage.size,'cancelled form stays closed on return');
 panel().open=false;fill=fresh();ok(!panel().open&&box(),'works while collapsed');
 ok(!submits&&!apiCalls&&!writes,'manual submit, no network or preference writes');
 console.log(count+' floating race checks passed');
}
