// IndexedDB is private to the extension origin. The original DeepSeek slot stays intact.
const vault = (() => {
  const db=new Promise((resolve,reject)=>{
    const r=indexedDB.open('lightread-local',1);
    r.onupgradeneeded=()=>r.result.createObjectStore('settings');
    r.onsuccess=()=>resolve(r.result);
    r.onerror=()=>reject(r.error);
  });
  async function transaction(mode,action){
    const tx=(await db).transaction('settings',mode);
    const req=action(tx.objectStore('settings'));
    return new Promise((resolve,reject)=>{
      tx.oncomplete=()=>resolve(req.result);
      tx.onabort=()=>reject(tx.error);
    });
  }
  function slot(id,format){
    const read=()=>transaction('readonly',s=>s.get(id));
    const options=iv=>id==='api'?{name:'AES-GCM',iv}:{name:'AES-GCM',iv,additionalData:new TextEncoder().encode(id)};
    return Object.freeze({
      async set(value){
        if(typeof value!=='string'||!format.test(value))throw Error('invalid');
        const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
        const iv=crypto.getRandomValues(new Uint8Array(12));
        const cipher=await crypto.subtle.encrypt(options(iv),key,new TextEncoder().encode(value));
        await transaction('readwrite',s=>s.put({key,iv,cipher},id));
      },
      async has(){return !!(await read())},
      async get(){
        const v=await read();
        if(!v)return '';
        return new TextDecoder().decode(await crypto.subtle.decrypt(options(v.iv),v.key,v.cipher));
      },
      clear(){return transaction('readwrite',s=>s.delete(id))}
    });
  }
  const translation=slot('api',/^sk-(?!api-)[a-zA-Z0-9_-]{16,160}$/);
  const speech=slot('minimax-speech',/^sk-api-[a-zA-Z0-9_-]{35,300}$/);
  return Object.freeze({...translation,speech});
})();