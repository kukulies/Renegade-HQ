// Private client-side availability. Days use Sunday=0. Times are minutes since local midnight.
// A profile is never part of a claim or public board response.
export function plan(event,revision,profile={},exception=null){
 const {eventId,start,end,state}=event;
 if(!eventId||state!=='confirmed'||!Number.isSafeInteger(revision)||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||end<=start||end-start>31*86400)throw Error('Confirm the event and its dates first');
 const zone=profile.zone||'UTC';
 const fmt=new Intl.DateTimeFormat('en-US',{timeZone:zone,weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZoneName:'short'});
 const override=exception?.eventId===eventId&&exception.start===start&&exception.end===end?exception:null;
 const windows=override?.windows??profile.windows??[];
 if(!Array.isArray(windows)||windows.some(w=>![w.day,w.from,w.to].every(Number.isInteger)||w.day<0||w.day>6||w.from<0||w.from>1439||w.to<0||w.to>1440||w.from===w.to))throw Error('Invalid hours');
 function available(t){
  const p=Object.fromEntries(fmt.formatToParts(t*1000).map(x=>[x.type,x.value]));
  const d=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(p.weekday),m=Number(p.hour)*60+Number(p.minute);
  return windows.some(w=>w.from<w.to?w.day===d&&m>=w.from&&m<w.to:
   w.day===d&&m>=w.from||(w.day+1)%7===d&&m<w.to);
 }
 const rows=[];
 for(let at=start;at<end;at+=3600){
  const until=Math.min(at+3600,end);
  let hint=override?.unavailable?'unavailable':!windows.length?'unknown':'usual';
  // Walk actual instants, including both occurrences of a repeated local hour.
  if(hint==='usual')for(let s=at;s<until;s+=60-s%60)if(!available(s)){hint='outside';break}
  rows.push({at,until,local:fmt.format(at*1000),tct:new Date(at*1000).toISOString().slice(0,16),hint});
 }
 return {eventId,revision,start,end,rows};
}
export function aggregateHints(board,consent){
 return consent===true?board.rows.filter(r=>r.hint==='usual').map(r=>r.at):[];
}
// Server-side transition. Caller supplies verified identity, current event and server time.
// Persist with compare-and-swap on the prior version, then acknowledge.
export function apply(board,event,revision,actor,action,now,roles=['primary','backup']){
 const {at,role,type}=action;
 if(!Number.isSafeInteger(actor)||actor<=0||!Number.isSafeInteger(now)||!roles.includes(role)||!Number.isSafeInteger(at))throw Error('Invalid request');
 if(!event.eventId||event.state!=='confirmed'||event.eventId!==action.eventId||revision!==action.revision||
 !Number.isSafeInteger(revision)||!Number.isSafeInteger(event.start)||!Number.isSafeInteger(event.end)||
 at<event.start||at>=event.end||(at-event.start)%3600||now>=Math.min(event.end,at+3600))throw Error('Reload calendar');
 if(action.version!==board.version||board.eventId!==event.eventId||board.start!==event.start||board.end!==event.end)throw Error('Reconfirm shifts');
 const next=structuredClone(board),row=next.seats[at]??={};
 const seat=row[role];
 if(type==='accept'){
  if(seat||Object.values(row).some(x=>x.member===actor))throw Error('Seat or member busy');
  row[role]={member:actor};
 }else if(type==='checkIn'){
  if(seat?.member!==actor||now<at-300)throw Error('Check in near your shift');
  seat.checked=now;
 }else if(type==='offer'){
  if(seat?.member!==actor||!Number.isSafeInteger(action.relief)||action.relief<=0||action.relief===actor)throw Error('Invalid relief');
  seat.offered=action.relief;
 }else if(type==='takeOver'){
  if(seat?.offered!==actor||Object.values(row).some(x=>x.member===actor))throw Error('No open handoff');
  row[role]={member:actor};
 }else if(type==='decline'){
  if(seat?.offered===actor)delete seat.offered;
  else if(seat?.member===actor&&now<at)delete row[role];
  else throw Error('Confirm relief before leaving');
 }else throw Error('Unknown action');
 next.version++;
 return next;
}
