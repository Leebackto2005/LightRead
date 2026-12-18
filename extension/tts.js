// Trusted extension worker only. Public page scripts never receive audio, keys or the provider reply.
const LightReadTTS = (() => {
  const endpoint='https://api.minimaxi.com/v1/t2a_v2';
  const model='speech-2.8-turbo', voice='Chinese_patitent_teacher';
  const sample='阅读打开了一扇通往世界的窗。';
  const fail=error=>({ok:false,error});
  const sounds=new Map();
  const maxAudio=6*1024*1024;
  let held=0,active=null,resetTimer;
  const messages={
    1002:'MiniMax 请求过于频繁，稍后再试。',
    1004:'MiniMax 密钥未通过验证，请检查语音设置。',
    1008:'MiniMax 余额不足，请检查语音账户。',
    1026:'语音服务未接受这段文字，请换一段试试。',
    1027:'语音服务未返回这段文字的音频。',
    2013:'MiniMax 不接受当前语音参数，请检查模型和音色。',
    20132:'指定的温柔女教师音色当前不可用。',
    2042:'此密钥没有指定音色的使用权限。',
    2049:'MiniMax 密钥无效，请在轻译中更换。',
    2053:'MiniMax 可用额度不足。',
    2056:'MiniMax 已达到当前使用限额。'
  };
  function input(text,lang){
    if(typeof text!=='string'||!['en','zh'].includes(lang))return null;
    const s=text.replace(/\s+/g,' ').trim();
    if(!s||s.length>(lang==='zh'?2400:1200))return null;
    if(/(?:https?:|www\.|@|(?:^|[^a-z])sk[-_]|bearer\s|password\s*[:=]|api[-_ ]?key\s*[:=]|secret\s*[:=]|\b\d[\d -]{7,}\d\b|[a-zA-Z0-9_-]{28,}|[{}<>]|:\/\/)/i.test(s))return null;
    if(lang==='en'&&(!/[a-z]/i.test(s)||/[\u3400-\u9fff]/.test(s)))return null;
    if(lang==='zh'&&!/[\u3400-\u9fff]/.test(s))return null;
    return s;
  }
  function payload(text,lang){
    return {
      model,text,stream:false,output_format:'hex',language_boost:lang==='zh'?'Chinese':'English',
      voice_setting:{voice_id:voice,speed:1,vol:1,pitch:0},
      audio_setting:{sample_rate:32000,bitrate:128000,format:'mp3',channel:1}
    };
  }
  function extract(body,status){
    const code=body?.base_resp?.status_code;
    if(code!==0||status<200||status>=300){
      const reason=messages[code]||({401:messages[1004],402:messages[1008],403:'当前密钥没有 MiniMax 语音权限。',429:messages[1002]})[status];
      return fail(reason||'MiniMax 语音暂时不可用，请稍后再试。');
    }
    const hex=body?.data?.audio;
    if(body.data?.status!==2||typeof hex!=='string'||hex.length<128||hex.length%2||hex.length>2*maxAudio||
       !/^(494433|ff[e-f][0-9a-f])/i.test(hex)||/[^0-9a-f]/i.test(hex))
      return fail('没有收到完整的 MP3，请重试或缩短选区。');
    let binary='';
    for(let i=0;i<hex.length;i+=32768){
      const stop=Math.min(hex.length,i+32768),bytes=new Uint8Array((stop-i)/2);
      for(let j=i;j<stop;j+=2)bytes[(j-i)>>1]=parseInt(hex.slice(j,j+2),16);
      binary+=String.fromCharCode(...bytes);
    }
    return {ok:true,audio:btoa(binary)};
  }
  async function synthesize(text,lang,key,signal){
    const res=await fetch(endpoint,{
      method:'POST',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store',
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
      body:JSON.stringify(payload(text,lang)),signal
    });
    if(Number(res.headers?.get('content-length'))>2*maxAudio+100000)return fail('音频过长，请选取较短的一段。');
    const body=await res.json().catch(()=>null);
    return extract(body,res.status);
  }
  function forget(id){
    const hit=sounds.get(id);
    if(hit){held-=hit.audio.length;sounds.delete(id)}
  }
  function prune(){
    const now=Date.now();
    for(const [id,item] of sounds)if(item.expires<=now)forget(id);
    clearTimeout(resetTimer);
    if(sounds.size)resetTimer=setTimeout(prune,Math.max(1,sounds.values().next().value.expires-now));
  }
  function remember(id,audio){
    if(audio.length>maxAudio)return;
    forget(id);
    while(sounds.size>=10||held+audio.length>maxAudio)forget(sounds.keys().next().value);
    sounds.set(id,{audio,expires:Date.now()+180000});held+=audio.length;prune();
  }
  function message(job,value){
    try{job.port.postMessage(value)}catch{}
  }
  function finish(job,error){
    if(active!==job)return;
    active=null;job.controller.abort();clearTimeout(job.timer);
    message(job,error?{state:'error',error}:{state:'idle'});
  }
  function stop(job=active,error){
    if(!job||job!==active)return;
    finish(job,error);
    if(job.sent)chrome.runtime.sendMessage({to:'player',op:'stop',id:job.id}).catch(()=>{});
  }
  function reset(){
    stop();sounds.clear();held=0;clearTimeout(resetTimer);
  }
  async function enabled(){
    const {enabled,speech}=await settings();
    return !!(enabled&&speech&&await vault.speech.has());
  }
  async function speak(job,request,preview){
    const lang=preview?'zh':request.lang;
    const text=preview?sample:input(request.text,lang);
    if(!text)return finish(job,'这段文字不适合在线朗读，请选择简短的单词或句子。');
    if(!await enabled())return finish(job,'请在轻译语音设置中开启朗读并保存 MiniMax 密钥。');
    if(active!==job)return;
    const tag=lang+'\n'+text;prune();
    const cached=sounds.get(tag);
    let audio=cached?.audio;
    if(!audio){
      const key=await vault.speech.get();
      if(!key)return finish(job,'请先设置 MiniMax 语音密钥。');
      if(active!==job)return;
      job.timer=setTimeout(()=>{
        if(active===job)finish(job,'等待语音超时，请稍后再试。');
      },26000);
      const reply=await synthesize(text,lang,key,job.controller.signal);
      clearTimeout(job.timer);
      if(active!==job)return;
      if(!reply.ok)return finish(job,reply.error);
      audio=reply.audio;
      remember(tag,audio);
    }
    if(active!==job)return;
    await ensureOffscreen();
    if(active!==job)return;
    job.sent=true;
    job.timer=setTimeout(()=>{
      if(active===job)stop(job,'播放没有响应，请重新点击朗读。');
    },11000);
    const played=await chrome.runtime.sendMessage({to:'player',op:'play',id:job.id,audio});
    if(active!==job)return;
    if(!played?.ok){forget(tag);return finish(job,'音频播放失败，请检查浏览器声音设置。')}
    finish(job);
  }
  function connect(port){
    if(port.name!=='lightread-speech-v1')return;
    const s=port.sender;
    const preview=s?.url===chrome.runtime.getURL('popup.html');
    const web=s?.tab&&s.frameId===0&&/^https?:\/\//.test(s.url);
    if(s?.id!==chrome.runtime.id||(!preview&&!web)){port.disconnect();return}
    let used=false;
    port.onDisconnect.addListener(()=>{if(active?.port===port)stop()});
    port.onMessage.addListener(request=>{
      if(request?.op==='stop'){if(active?.port===port)stop();return}
      if(used||request?.op!=='play')return;
      used=true;stop();
      const job={port,id:crypto.randomUUID(),controller:new AbortController(),timer:0,sent:false};
      active=job;
      message(job,{state:'loading'});
      speak(job,request,preview).catch(()=>finish(job,'连接 MiniMax 语音失败，请检查网络。'));
    });
  }
  function onEvent(m,s){
    if(s.id!==chrome.runtime.id||s.url!==chrome.runtime.getURL('offscreen.html')||m?.to!=='speech-event')return;
    if(!active||m.id!==active.id)return;
    if(m.state==='playing'){
      clearTimeout(active.timer);
      message(active,{state:'playing'});
    }
  }
  return Object.freeze({enabled,connect,reset,onEvent});
})();