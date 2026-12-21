// Only a deliberate press of the save button creates a persistent vocabulary entry.
const entryId=w=>'word:'+w.toLowerCase();
async function bookmark(w,add){
  if(!/^[a-zA-Z'-]{1,65}$/.test(w))return false;
  const id=entryId(w);
  if(add){
    const item=await dictionary(w);
    if(item.error)return false;
    await chrome.storage.local.set({[id]:{word:w,meaning:item.answer,at:Date.now()}});
  }else await chrome.storage.local.remove(id);
  return add;
}
// A successful query needs only one local bucket for both accents.
const ipaBuckets=new Map(),recentIPA=new Map();
function ipaId(word){
  let bucket=0;
  for(let i=0;i<word.length;i++)bucket=(bucket*31+word.charCodeAt(i))&63;
  return bucket.toString(16).padStart(2,'0');
}
async function pronunciation(word){
  if(!/^[a-z'-]{1,65}$/.test(word))return ['',''];
  if(recentIPA.has(word))return recentIPA.get(word);
  const id=ipaId(word);
  const table=await localTable(ipaBuckets,'ipa/'+id+'.tsv',16);
  if(!table)return ['',''];
  const token=word+'\t';
  const offset=table.startsWith(token)?0:table.indexOf('\n'+token)+1;
  const pair=offset||table.startsWith(token)
    ?table.slice(offset+token.length,table.indexOf('\n',offset)).split('\t'):['',''];
  if(recentIPA.size>=256)recentIPA.delete(recentIPA.keys().next().value);
  recentIPA.set(word,pair);
  return pair;
}
async function wordCard(word,quick=false,pref){
  const id=entryId(word),key=word.toLowerCase();
  const [item,saved,ipa]=await Promise.all([
    dictionary(word),pref||chrome.storage.local.get(id),quick?recentIPA.get(key):pronunciation(key)
  ]);
  if(item.error)return item;
  item.saved=!!saved[id];
  if(ipa)[item.uk,item.us]=ipa;
  return item;
}
