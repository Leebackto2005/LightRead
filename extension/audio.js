// Playback is isolated from page audio and the offscreen OCR worker.
(() => {
  let current;
  function start(id,data,reply){
    current?.stop(true);
    if(typeof data!=='string'||data.length>9*1024*1024){reply({ok:false});return}
    let url;
    try{
      const decoded=atob(data);
      const bytes=Uint8Array.from(decoded,c=>c.charCodeAt(0));
      url=URL.createObjectURL(new Blob([bytes],{type:'audio/mpeg'}));
    }catch{reply({ok:false});return}
    const audio=new Audio();
    let ended=false,pulse;
    const report=state=>chrome.runtime.sendMessage({to:'speech-event',id,state}).catch(()=>{});
    const stop=ok=>{
      if(ended)return;
      ended=true;
      clearInterval(pulse);
      audio.onended=audio.onerror=audio.onplaying=null;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      URL.revokeObjectURL(url);
      if(current?.id===id)current=null;
      reply({ok});
    };
    current={id,stop};
    audio.onplaying=()=>{
      report('playing');
      if(!pulse)pulse=setInterval(()=>report('progress'),15000);
    };
    audio.onended=()=>stop(true);
    audio.onerror=()=>stop(false);
    audio.src=url;
    audio.play().catch(()=>stop(false));
  }
  chrome.runtime.onMessage.addListener((m,s,reply)=>{
    if(s.id!==chrome.runtime.id||s.tab||m?.to!=='player')return;
    if(m.op==='stop'){
      if(current?.id===m.id)current.stop(true);
      reply({ok:true});return;
    }
    if(m.op==='play'){start(m.id,m.audio,reply);return true}
  });
})();