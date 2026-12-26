// Reconcile member selections with Torn's armory deposit news and exact stock IDs.
function settleDeposits134(state, news, revision, now) {
 if (!Array.isArray(news) || !news.length) return;
 const entries = news.map(event => {
  const raw = String(event.text || '');
  const text = raw.replace(/<[^>]*>/g, '').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/\s+/g, ' ').trim();
  const match = text.match(/^.+? deposited ([1-9][\d,]*)x (.+?)(?: to (?:the )?faction armory)?\.?$/i);
  const actor = raw.split(/ deposited /i)[0].match(/profiles\.php\?XID=(\d+)\b/i);
  return match && {by:Number(actor?.[1]), at:event.timestamp*1000, qty:Number(match[1].replace(/,/g,'')), name:match[2].toLowerCase()};
 }).filter(Boolean);
 const stock = [...state.stock.weapons, ...state.stock.armor];
 const claims = Object.values(state.claims);
 for (const claim of claims) {
  const {uid,base,by,owner,policy,at} = claim;
  const item = stock.find(x => x.uid === uid && x.base === base);
  if (!item || item.at <= at || item.at > now || now-item.at >= 300000) continue;
  const old = state.marks[uid];
  if (old && (old.owner !== by || old.base !== base || old.request || old.donated || old.at > at)) continue;
  if (owner !== by && owner !== 'Faction') continue;
  const events = entries.filter(e => e.name === item.name.toLowerCase() && Math.abs(e.at-at) <= 90000);
  if (!events.length || events.some(e => e.by !== by)) continue;
  const competing = claims.filter(c => c.base === base && events.some(e => Math.abs(e.at-c.at) <= 90000));
  if (competing.some(c => c.by !== by) || competing.length > events.reduce((n,e) => n+e.qty,0)) continue;
  // For old pending records without a baseline, a sole matching copy is unambiguous.
  if (!claim.absentBefore && !old && stock.filter(x => x.base === base).length !== 1) continue;
  state.marks[uid] = {uid,base,by,owner,policy,request:false,donated:false,version:revision,at:now};
  delete state.claims[uid];
 }
}

async function syncDeposits134(state, env, revision, now) {
 if (!Object.keys(state.claims).length || env.ARMORY_111_PILOT !== 'enabled' || !env.ARMORY_118_KEY) return;
 const permitted = new Set(String(env.ARMORY_PILOT_IDS || '').split(',').map(id => id.trim()));
 const claims = Object.fromEntries(Object.entries(state.claims).filter(([,c]) => permitted.has(String(c.by))));
 if (!Object.keys(claims).length) return;
 try {
  const response = await fetch('https://api.torn.com/v2/faction/news?cat=armoryDeposit&limit=100&sort=DESC', {
   headers:{Authorization:'ApiKey '+env.ARMORY_118_KEY.trim()},redirect:'error',signal:AbortSignal.timeout(10000)
  });
  if (!response.ok) return;
  const data = await response.json();
  if (!Array.isArray(data.news)) return;
  const subset = {...state,claims};
  settleDeposits134(subset, data.news, revision, now);
  for (const [key,claim] of Object.entries(state.claims))
   if (permitted.has(String(claim.by)) && !claims[key]) delete state.claims[key];
 } catch { /* Keep the selection pending for the next inventory refresh. */ }
}
