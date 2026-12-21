// Trusted extension worker only. Public page scripts never receive audio, keys or the provider reply.
const LightReadTTS = (() => {
  const endpoint='https://api.minimaxi.com/v1/t2a_v2';
  const catalog='https://api.minimaxi.com/v1/get_voice';
  const sample='阅读打开了一扇通往世界的窗。';
  const fail=error=>({ok:false,error});
  const sounds=new Map();
  const maxAudio=6*1024*1024;
  let held=0,active=null,resetTimer,playerToken;
  const messages={
    1002:'MiniMax 请求过于频繁，稍后再试。',
    1004:'MiniMax 密钥未通过验证，请检查语音设置。',
    1008:'MiniMax 余额不足，请检查语音账户。',
    1026:'语音服务未接受这段文字，请换一段试试。',
    1027:'语音服务未返回这段文字的音频。',
    2013:'MiniMax 不接受当前语音参数，请检查模型和音色。',
    20132:'所选音色当前不可用，请换一个音色或检查音色 ID。',
    2042:'此密钥没有指定音色的使用权限。',
    2049:'MiniMax 密钥无效，请在Lread中更换。',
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
  function payload(text,lang,profile,stream){
    const {model,voiceId,speed,vol,pitch}=profile;
    return {
      model,text,stream,...(stream?{stream_options:{exclude_aggregated_audio:true}}:{output_format:'hex'}),
      language_boost:lang==='zh'?'Chinese':'English',
      voice_setting:{voice_id:voiceId,speed,vol,pitch},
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
    return {ok:true,audio:encode(hex)};
  }
  function encode(hex){
    if(Uint8Array.fromHex&&Uint8Array.prototype.toBase64)return Uint8Array.fromHex(hex).toBase64();
    let binary='';
    for(let i=0;i<hex.length;i+=32768){
      const stop=Math.min(hex.length,i+32768),bytes=new Uint8Array((stop-i)/2);
      for(let j=i;j<stop;j+=2)bytes[(j-i)>>1]=parseInt(hex.slice(j,j+2),16);
      binary+=String.fromCharCode(...bytes);
    }
    return btoa(binary);
  }
  function post(url,key,payload,signal){
    return fetch(url,{
      method:'POST',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store',
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
      body:JSON.stringify(payload),signal
    });
  }
  // The final event carries billing metadata. Retain compressed bytes so unsupported
  // players can use the original request as a regular MP3 without another API call.
  async function receiveAudio(events,res,job,ready,report,timing){
    const parts=[];
    let size=0,live=true;
    for await(const event of events){
      if(active!==job)return fail('已取消合成。');
      if(event.extra_info)report(event.extra_info);
      if(event.base_resp?.status_code!==0)return extract(event,res.status);
      const {status,audio}=event.data||{};
      if(status===2){
        const full=parts.length?parts.join(''):audio;
        return extract({base_resp:event.base_resp,data:{status,audio:full}},res.status);
      }
      if(status!==1||typeof audio!=='string'||!audio.length)continue;
      size+=audio.length;
      if(size>2*maxAudio||audio.length%2||/[^0-9a-f]/i.test(audio))
        return fail('音频片段异常，请重试或缩短选区。');
      const first=!parts.length;
      if(first&&!/^(494433|ff[e-f][0-9a-f])/i.test(audio))return fail('没有收到有效的 MP3。');
      if(first)timing.mark();
      parts.push(audio);
      if(!live)continue;
      if(first)live=await ready;
      if(!live||active!==job)continue;
      job.sent=true;
      const ack=await chrome.runtime.sendMessage({to:'player',op:'feed',first,id:job.id,audio:encode(audio)}).catch(()=>null);
      live=!!ack?.ok;
      job.streaming=live;
      if(!live){
        await chrome.runtime.sendMessage({to:'player',op:'stop',id:job.id}).catch(()=>{});
        job.sent=false;
      }
    }
    return fail('语音传输中断，请重试。');
  }
  async function synthesize(text,lang,profile,key,job,ready){
    const start=Date.now(),stream=text.length>=(lang==='zh'?20:48);
    let usage,reply;
    const timing=LRUsage.timer();
    const chunks=(events,res)=>receiveAudio(events,res,job,ready,data=>{usage=data},timing);
    try{
      const res=await post(endpoint,key,payload(text,lang,profile,stream),job.controller.signal);
      if(stream&&res.ok&&eventStream(res)){
        reply=await chunks(streamEvents(res,2*maxAudio+1024*1024),res);
      }else{
        if(Number(res.headers?.get('content-length'))>2*maxAudio+100000)return fail('音频过长，请选取较短的一段。');
        const body=await res.json().catch(()=>null);
        if(stream&&res.ok&&Array.isArray(body))reply=await chunks(body,res);
        else{usage=body?.extra_info;reply=extract(body,res.status)}
      }
      return reply;
    }finally{
      LRUsage.record('tts',profile.model,start,!!reply?.ok&&!job.controller.signal.aborted,usage,timing.end());
    }
  }
  async function listVoices(){
    const key=await vault.speech.get();
    if(!key)return fail('请先在Lread弹窗保存 MiniMax 语音密钥。');
    const voices=[],seen=new Set(),controller=new AbortController();
    const stop=setTimeout(()=>controller.abort(),20000);
    let cursor;
    try{
      do{
        const start=Date.now();
        let ok=false;
        try{
          const res=await post(catalog,key,{voice_type:'system',page_size:500,cursor},controller.signal);
          const body=await res.json().catch(()=>null);
          const code=body?.base_resp?.status_code;
          if(!res.ok||code!==0||!Array.isArray(body.system_voice)){
            return fail(messages[code]||'无法读取系统音色，请检查 MiniMax 密钥和权限。');
          }
          voices.push(...VoiceConfig.voices(body.system_voice));
          cursor=body.has_more?body.next_cursor:null;
          if(body.has_more&&(typeof cursor!=='string'||!cursor||seen.has(cursor)||seen.size>=30))
            return fail('音色列表返回不完整，请稍后重新同步。');
          seen.add(cursor);
          ok=true;
        }finally{
          await LRUsage.record('voices','get_voice',start,ok);
        }
      }while(cursor);
      return voices.length?{ok:true,voices:VoiceConfig.voices(voices)}:fail('没有可用的系统音色，可尝试手动输入音色 ID。');
    }catch{
      return fail('同步音色失败，请检查网络后重试。');
    }finally{clearTimeout(stop)}
  }
  function releasePlayer(){
    if(!playerToken)return;
    const token=playerToken;playerToken=null;
    chrome.runtime.sendMessage({to:'player',op:'forget',token}).catch(()=>{});
  }
  function forget(id){
    const hit=sounds.get(id);
    if(hit&&hit.token===playerToken)releasePlayer();
    if(hit){held-=hit.audio.length;sounds.delete(id)}
  }
  function prune(){
    const now=Date.now();
    for(const [id,item] of sounds)if(item.expires<=now)forget(id);
    clearTimeout(resetTimer);
    if(sounds.size)resetTimer=setTimeout(prune,Math.max(1,sounds.values().next().value.expires-now));
  }
  function remember(id,audio,token){
    if(audio.length>maxAudio)return;
    forget(id);
    while(sounds.size>=10||held+audio.length>maxAudio)forget(sounds.keys().next().value);
    const entry={audio,token,expires:Date.now()+180000};
    sounds.set(id,entry);held+=audio.length;prune();
    return entry;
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
    stop();releasePlayer();sounds.clear();held=0;clearTimeout(resetTimer);
  }
  async function enabled(){
    const {enabled,speech}=await settings();
    return !!(enabled&&speech&&await vault.speech.has());
  }
  async function speak(job,request,preview,editor){
    const lang=editor&&request.lang==='en'?'en':preview?'zh':request.lang;
    const text=preview?(lang==='zh'?sample:'Reading opens a window to the world.'):input(request.text,lang);
    if(!text)return finish(job,'这段文字不适合在线朗读，请选择简短的单词或句子。');
    // Read switches and profile in one transaction. Decrypt only for a cache miss.
    const pref=await chrome.storage.local.get({enabled:true,speech:true,speechProfile:null});
    if(!pref.enabled||!pref.speech)return finish(job,'请在Lread语音设置中开启朗读。');
    const profile=editor?VoiceConfig.check(request.profile):VoiceConfig.check(pref.speechProfile)||VoiceConfig.defaults;
    if(!profile)return finish(job,'请检查语音模型、音色 ID 和调节范围。');
    if(active!==job)return;
    const {model,voiceId,speed,vol,pitch}=profile;
    const tag=JSON.stringify([model,voiceId,speed,vol,pitch,lang,text]);prune();
    let entry=sounds.get(tag),audio=entry?.audio;
    const reuse=!!entry&&entry.token===playerToken;
    const ready=reuse?null:ensureOffscreen().then(()=>true,()=>false);
    if(audio){
      if(!await vault.speech.has())return finish(job,'请先设置 MiniMax 语音密钥。');
      if(active!==job)return;
      LRUsage.hit('tts',model);
    }else{
      const key=await vault.speech.get();
      if(!key)return finish(job,'请先设置 MiniMax 语音密钥。');
      if(active!==job)return;
      job.timer=setTimeout(()=>stop(job,'等待语音超时，请稍后再试。'),26000);
      const reply=await synthesize(text,lang,profile,key,job,ready);
      clearTimeout(job.timer);
      if(active!==job)return;
      if(!reply.ok)return stop(job,reply.error);
      audio=reply.audio;
      entry=remember(tag,audio,job.id);
    }
    if(ready&&!await ready)await ensureOffscreen();
    if(active!==job)return;
    job.sent=true;
    job.complete=true;
    if(!job.playing)job.timer=setTimeout(()=>stop(job,'播放没有响应，请重新点击朗读。'),11000);
    const play=()=>{
      playerToken=entry?.token;
      return chrome.runtime.sendMessage({to:'player',op:'play',id:job.id,audio,token:playerToken,until:entry?.expires});
    };
    let played;
    if(reuse){
      // Chrome can retire the offscreen document while the worker still has the
      // compressed audio. A miss only retransmits that audio, never the API call.
      played=await chrome.runtime.sendMessage({to:'player',op:'replay',id:job.id,token:entry.token}).catch(()=>null);
      if(active!==job)return;
      if((!played||played.miss)&&!job.playing){
        await ensureOffscreen();
        if(active!==job)return;
        played=await play();
      }
    }else if(job.streaming){
      playerToken=entry?.token;
      played=await chrome.runtime.sendMessage({to:'player',op:'seal',id:job.id,until:entry?.expires}).catch(()=>null);
      if(active!==job)return;
      if(!played?.ok&&!played?.started&&!job.playing)played=await play();
    }else if(!job.playing){
      played=await play();
    }
    if(active!==job)return;
    if(!played?.ok){forget(tag);return stop(job,'音频播放失败，请检查浏览器声音设置。')}
    finish(job);
  }
  function connect(port){
    if(port.name!=='lightread-speech-v1')return;
    const s=port.sender;
    const editor=s?.url===chrome.runtime.getURL('options.html');
    const popup=s?.url===chrome.runtime.getURL('popup.html');
    const preview=editor||popup;
    const web=s?.tab&&((s.frameId===0&&/^https?:\/\//.test(s.url))||s.url?.split('#')[0]===chrome.runtime.getURL('study.html'));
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
      // Popup previews keep their fixed sample. Only the explicit lookup button may send one headword.
      const lookup=popup&&request.lookup===true;
      if(lookup&&(request.lang!=='en'||typeof request.text!=='string'||!/^[a-z]+(?:['-][a-z]+)*$/i.test(request.text)||request.text.length>65)){
        return finish(job,'仅支持朗读当前查询的英文单词。');
      }
      speak(job,request,preview&&!lookup,editor).catch(()=>stop(job,'连接 MiniMax 语音失败，请检查网络。'));
    });
  }
  function onEvent(m,s){
    if(s.id!==chrome.runtime.id||s.url!==chrome.runtime.getURL('offscreen.html')||m?.to!=='speech-event')return;
    if(!active||m.id!==active.id)return;
    if(m.state==='playing'){
      active.playing=true;
      if(active.complete)clearTimeout(active.timer);
      message(active,{state:'playing'});
    }
  }
  return Object.freeze({enabled,connect,reset,onEvent,listVoices});
})();