const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(process.argv[2]||__dirname+'/Renegade-HQ.user.js','utf8');
const body=source.slice(source.indexOf('const racing=(()=>{'),source.indexOf('\nfunction autoRefresh()')).replace('return {renderSettings,renderPlanner,tick,clear,planMonth,scoreRace,defaultRules,defaultPlan};','return {locateNativeRace,nativeRaceRows};');
const x=vm.runInNewContext(body+';racing',{positiveId:v=>Number.isSafeInteger(v)&&v>0});
let n=0;const eq=(a,b)=>{assert.equal(a,b);n++};
const e={name:'R3 league 26-12-18',track:'Withdrawal',car:'Stock Trident',laps:15,password:'test',fee:0},r={id:22039349,max:100};
const row=({name=e.name,ids=[],track='Withdrawal (15 laps)',car='Stock Trident',drivers='Drivers: 3 / 100',fee='Fee: $0',protectedRace=true,connected=true,visible=true,disabled=false,join=true}={})=>{
 const fields={'.event-info > .drivers':{textContent:drivers},'.track':{textContent:track},'.car':{textContent:car},'.event-info > .fee':fee===null?null:{textContent:fee},'.event-info > .join a':join?{getAttribute:()=>disabled?'true':null,click(){throw Error('Native join must remain manual')}}:null};
 return {isConnected:connected,getClientRects:()=>visible?[1]:[],classList:{contains:k=>k==='protected'&&protectedRace},querySelector:s=>fields[s],querySelectorAll:s=>s==='.event-info > .name'?[{textContent:name}]:s==='form.join-password-form[id]'?ids.map(id=>({id:'joinPasswordForm'+id})):[]};
};
const root=(...rows)=>({querySelectorAll:s=>s==='.events-list > li'?rows:[]});
const a=row(),b=row({name:'Not league'});let got=x.locateNativeRace(root(a,b),e,r);eq(got.row,a);eq(got.idVerified,false);eq(x.locateNativeRace(root(),e,r).needsList,true);eq(x.locateNativeRace(null,e,r).needsList,true);
const verified=row({ids:[r.id]});got=x.locateNativeRace(root(verified,b),e,r);eq(got.row,verified);eq(got.idVerified,true);
for(const patch of [{ids:[123]},{ids:[r.id,123]},{track:'Vector (15 laps)'},{car:'Trident'},{car:'Stock TridentX'},{drivers:'Drivers: 100 / 100'},{drivers:'3 / 15'},{fee:'Fee: $1'},{fee:null},{protectedRace:false},{name:'Other'},{visible:false},{connected:false},{disabled:true},{join:false}])eq(x.locateNativeRace(root(row(patch)),e,r).row,undefined);
eq(x.locateNativeRace(root(a,row()),e,r).row,undefined);eq(x.locateNativeRace(root(a,row({name:'Other',ids:[r.id]})),e,r).row,undefined);
eq(x.locateNativeRace(root(row({fee:'Fee: $10k'})),{...e,fee:10000},r).idVerified,false);eq(x.locateNativeRace(root(row({protectedRace:false})),{...e,password:''},r).idVerified,false);
console.log(n+' mobile native-row matching fallback assertions passed.');
