// Shared by the isolated content script and the extension popup.
// Only trusted button clicks make a speech request. Disconnecting the port stops it.
const createLightReadPlayer=()=>{
  let current=null;
  function stop(silent=false){
    const old=current;
    if(!old)return;
    current=null;
    try{old.port.postMessage({op:'stop'})}catch{}
    try{old.port.disconnect()}catch{}
    if(!silent)old.render('idle');
  }
  function toggle(key,text,lang,render,profile){
    const same=current?.key===key;
    stop();
    if(same)return;
    let port;
    try{port=chrome.runtime.connect({name:'lightread-speech-v1'})}
    catch{return render('error','Lread已更新，请刷新当前网页。')}
    const job={port,key,render,state:'loading'};
    current=job;
    render('loading');
    const handle=m=>{
      if(current!==job)return;
      job.state=m.state;
      if(m.state==='error'||m.state==='idle'){
        current=null;
        try{port.disconnect()}catch{}
      }
      render(m.state,m.error);
    };
    port.onMessage.addListener(handle);
    port.onDisconnect.addListener(()=>{
      void chrome.runtime.lastError;
      if(current===job)handle({state:'error',error:'朗读连接已断开，请重试。'});
    });
    try{port.postMessage({op:'play',text,lang,profile,lookup:key==='lookup'})}
    catch{handle({state:'error',error:'朗读启动失败，请重试。'})}
  }
  return {toggle,stop,state:key=>current?.key===key?current.state:'idle'};
};