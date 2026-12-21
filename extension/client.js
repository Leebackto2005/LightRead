// One connection per read. Used by both the popup and the page card.
const createLightReadText=()=>{
  const textPorts=new Map();
  function read(value,analysis,auto,onPartial){
    return new Promise(resolve=>{
      let port,watchdog,sent=false,ended=false;
      const connectionError={error:'Lread后台没有响应，请重新加载扩展并刷新本页。'};
      function release(){
        clearTimeout(watchdog);
        if(port)textPorts.delete(port);
        try{port?.disconnect()}catch{}
        port=null;
      }
      function done(res){
        if(ended)return;
        ended=true;release();resolve(res);
      }
      // A connection can disappear as an idle worker starts. Retry the
      // handshake once, but never automatically submit a paid request twice.
      function connect(retry=true){
        if(ended)return;
        try{
          const p=port=chrome.runtime.connect({name:'lightread-text-v2'});
          textPorts.set(p,done);
          const lost=()=>{
            if(ended||port!==p)return;
            if(!sent&&retry){release();connect(false);return}
            done(sent?{error:'Lread连接中断，请重试。'}:connectionError);
          };
          p.onDisconnect.addListener(()=>{void chrome.runtime.lastError;lost()});
          watchdog=setTimeout(lost,1200);
          p.onMessage.addListener(msg=>{
            if(ended||port!==p)return;
            if(msg?.ready){
              if(sent)return;
              sent=true;clearTimeout(watchdog);
              watchdog=setTimeout(()=>done({error:'等待翻译结果超时，请重试。'}),22000);
              try{p.postMessage({op:'read',value,analysis,auto})}catch{lost()}
              return;
            }
            if(!sent)return;
            if(typeof msg?.partial==='string'||(analysis&&Array.isArray(msg?.partial?.parts)))onPartial(msg.partial);
            else done(msg?.data);
          });
        }catch{done({error:'Lread已更新，请刷新网页。'})}
      }
      connect();
    });
  }
  function close(){
    for(const done of textPorts.values())done({hide:true});
  }
  return {read,close};
};
