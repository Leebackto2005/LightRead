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
const ipas={};
async function pronunciation(word){
  async function accent(name){
    if(!ipas[name])ipas[name]=fetch(chrome.runtime.getURL('licenses/ipa-en_'+name+'.txt'))
      .then(r=>r.text()).then(t=>new Map(t.split(/\r?\n/).map(line=>line.split('\t')))).catch(()=>new Map());
    return (await ipas[name]).get(word)?.split(',')[0]?.replace(/\//g,'')||'';
  }
  return Promise.all([accent('UK'),accent('US')]);
}
async function wordCard(word){
  const item=await dictionary(word);
  if(item.error)return item;
  const id=entryId(word);
  item.saved=!!(await chrome.storage.local.get(id))[id];
  [item.uk,item.us]=await pronunciation(word.toLowerCase());
  return item;
}