// Runs in the extension's offscreen document. Never expose audio to a page.
(()=>{
  let current,last,expiry;
  // Keep one compressed MP3 blob in the offscreen document. Its token is random, never
  // the source text. The worker checks permissions and the full profile first.
  function drop(){
    last=null;clearTimeout(expiry);
  }
  function keep(token,blob,until){
    const ttl=Math.min(180000,until-Date.now());
    if(!token||!Number.isFinite(ttl)||ttl<=0||blob.size>6*1024*1024)return;
    drop();last={token,blob,until};
    expiry=setTimeout(drop,ttl);
  }
  function start(id,source,reply){
    current?.stop(false);
    const audio=new Audio(),url=URL.createObjectURL(source);
    let ended=false,pulse,started=false;
    const report=state=>chrome.runtime.sendMessage({to:'speech-event',id,state}).catch(()=>{});
    const item={id,stop,reply};
    function stop(ok){
      if(ended)return;
      ended=true;
      clearInterval(pulse);
      item.dispose?.();
      audio.onended=audio.onerror=audio.onplaying=null;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      URL.revokeObjectURL(url);
      if(current===item)current=null;
      if(!ok&&item.token===last?.token)drop();
      item.reply?.({ok,started});
    }
    current=item;
    audio.onplaying=()=>{
      started=true;
      report('playing');
      if(!pulse)pulse=setInterval(()=>report('progress'),15000);
    };
    audio.onended=()=>stop(true);
    audio.onerror=()=>stop(false);
    audio.src=url;
    audio.play().catch(()=>stop(false));
    return item;
  }
  function openStream(id){
    if(!globalThis.MediaSource?.isTypeSupported('audio/mpeg'))return null;
    const source=new MediaSource();
    const pending=[],chunks=[];
    let buffer,sealed=false;
    const item=start(id,source);
    function pump(){
      if(current!==item||!buffer||buffer.updating||source.readyState!=='open')return;
      try{
        if(pending.length)buffer.appendBuffer(pending.shift());
        else if(sealed)source.endOfStream();
      }catch{item.stop(false)}
    }
    function setup(){
      if(current!==item||buffer)return;
      try{
        buffer=source.addSourceBuffer('audio/mpeg');
        buffer.onupdateend=pump;
        buffer.onerror=()=>item.stop(false);
        pump();
      }catch{item.stop(false)}
    }
    source.addEventListener('sourceopen',setup,{once:true});
    item.dispose=()=>{
      source.removeEventListener('sourceopen',setup);
      if(buffer)buffer.onupdateend=buffer.onerror=null;
      pending.length=chunks.length=0;
    };
    item.push=bytes=>{
      if(sealed)return false;
      chunks.push(bytes);pending.push(bytes);pump();
      return current===item;
    };
    item.seal=(send,until)=>{
      item.reply=send;sealed=true;item.token=id;
      if(until)keep(id,new Blob(chunks,{type:'audio/mpeg'}),until);
      chunks.length=0;
      pump();
    };
    return item;
  }
  chrome.runtime.onMessage.addListener((m,s,reply)=>{
    if(s.id!==chrome.runtime.id||s.tab||m?.to!=='player')return;
    if(m.op==='forget'){
      if(m.token===last?.token)drop();
      reply({ok:true});return;
    }
    if(m.op==='replay'){
      if(!last||m.token!==last.token||last.until<=Date.now()){reply({miss:true});return}
      try{
        const item=start(m.id,last.blob,reply);
        item.token=m.token;
        return true;
      }catch{drop();reply({miss:true});return}
    }
    if(m.op==='stop'){
      if(current?.id===m.id)current.stop(true);
      reply({ok:true});return;
    }
    if(m.op==='seal'){
      if(current?.id!==m.id||!current.seal){reply({ok:false});return}
      current.seal(reply,m.until);return true;
    }
    if(m.op!=='feed'&&m.op!=='play')return;
    try{
      if(typeof m.audio!=='string'||m.audio.length>9*1024*1024)throw Error('Invalid audio');
      const bytes=decodeBytes(m.audio);
      if(m.op==='feed'){
        const item=m.first?openStream(m.id):current;
        reply({ok:item?.id===m.id&&!!item.push?.(bytes)});
        return;
      }
      const blob=new Blob([bytes],{type:'audio/mpeg'});
      const item=start(m.id,blob,reply);
      item.token=m.token;
      if(m.token)keep(m.token,blob,m.until);
      return true;
    }catch{
      if(current?.id===m.id)current.stop(false);
      reply({ok:false});
    }
  });
})();
