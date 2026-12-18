'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync,readdirSync}=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {webcrypto}=require('node:crypto');
const root=path.resolve(__dirname,'../extension');
const source=f=>readFileSync(path.join(root,f),'utf8');
const fixture={id:'example',url:'https://example.org/',frameId:0,tab:{id:7}};
const extensionPage=page=>'chrome-extension://example/'+page;
const noop=()=>{};
const fakeAudio='494433'+'00'.repeat(380);
const demo={base_resp:{status_code:0},data:{status:2,audio:fakeAudio}};
const env=()=>({crypto:webcrypto,AbortController,AbortSignal,setTimeout,clearTimeout,btoa,atob,TextEncoder,TextDecoder});
function mock({pref={},reply=demo,route,player,has=true}={}){
  const calls=[],posted=[],listeners=[],events=[];
  const prefs={enabled:true,online:true,speech:true,autoStudy:true,...pref};
  const speech={has:async()=>has,get:async()=>has?'DUMMY-TTS':''};
  const browser={
    storage:{local:{get:async def=>({...def,...prefs}),setAccessLevel:async()=>{}},onChanged:{addListener:noop}},
    commands:{onCommand:{addListener:noop}},
    runtime:{
      id:'example',getURL:extensionPage,getContexts:async()=>[{}],
      onConnect:{addListener:fn=>listeners.push(fn)},onMessage:{addListener:fn=>events.push(fn)},
      async sendMessage(m){
        posted.push(m);
        if(m.to==='player'&&m.op==='play'){
          for(const fn of events)fn({to:'speech-event',state:'playing',id:m.id},{id:'example',url:extensionPage('offscreen.html')});
        }
        return player?player(m):{ok:true};
      }
    }
  };
  const cx=vm.createContext({...env(),chrome:browser,vault:{speech,get:async()=>'DUMMY-TRANSLATE'},
    importScripts:noop,
    fetch:async(url,options)=>{
      if(url.startsWith(extensionPage(''))){
        const file=url.slice(extensionPage('').length);
        return {ok:true,json:async()=>JSON.parse(source(file)),text:async()=>source(file)};
      }
      const request={url,options,body:JSON.parse(options.body)};
      calls.push(request);
      if(route)return route(request);
      return {status:200,ok:true,json:async()=>reply};
    }
  });
  vm.runInContext(['syntax.js','vocab.js','tts.js','worker.js'].map(source).join('\n'),cx);
  const api=vm.runInContext('LightReadTTS',cx);
  function port(sender=fixture){
    let message,closed;
    const p={sender,name:'lightread-speech-v1',responses:[],disconnected:false,
      postMessage:m=>p.responses.push(m),disconnect(){p.disconnected=true;closed?.()},
      onMessage:{addListener:fn=>message=fn},onDisconnect:{addListener:fn=>closed=fn},
      play(text='Reading opens a window.',lang='en'){message?.({op:'play',text,lang})},
      stop(){message?.({op:'stop'})}
    };
    listeners[0](p);
    return p;
  }
  return {cx,port,api,calls,posted,prefs};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('Manifest loads each source file, only two external hosts',()=>{
  const m=JSON.parse(source('manifest.json'));
  assert.equal(m.manifest_version,3);
  assert.deepEqual(m.host_permissions,['https://api.deepseek.com/*','https://api.minimaxi.com/*']);
  for(const f of [...m.content_scripts[0].js,m.background.service_worker,m.action.default_popup])assert.ok(source(f).length);
  for(const f of readdirSync(root).filter(n=>n.endsWith('.js')))new vm.Script(source(f),{filename:f});
  for(const f of ['popup.html','offscreen.html']){
    for(const [,file] of source(f).matchAll(/<script src="([^"]+)"/g)){
      assert.ok(!file.includes(':'));assert.ok(source(file).length>100);
    }
  }
});
test('Annotation preserves original text and refuses missing or changed words',()=>{
  const {cx}=mock();
  const align=parts=>cx.matchParts('Tea tastes good.',JSON.stringify({parts}));
  const parts=[['主语','Tea'],['谓语','tastes'],['表语','good']];
  assert.equal(align(parts).at(-1).value,'good.');
  assert.equal(align(parts.slice(1)),null);
  assert.equal(align([...parts].reverse()),null);
  assert.equal(align([['主语','Coffee'],...parts.slice(1)]),null);
  assert.equal(align([['<img>','Tea tastes good.']]),null);
});
test('Word, IPA and definition are local even with online features switched off',async()=>{
  const {cx,calls}=mock({pref:{speech:false,online:false}});
  const item=await cx.result('window');
  assert.equal(item.type,'word');assert.match(item.answer,/窗/);
  assert.ok(item.uk&&item.us);
  assert.match((await cx.result('Reading opens a window.')).error,/已关闭/);
  assert.equal(calls.length,0);
});
test('Distinguishes task-based English from keys, email and URLs',()=>{
  const {cx}=mock();
  assert.equal(cx.classify('We use task-based learning.').text,'We use task-based learning.');
  for(const s of ['Do not send mail@example.org','Read https://example.net','Secret: sample','The API key is sk-'+'b'.repeat(32),'a '.repeat(700)]){
    assert.ok(cx.classify(s).error);
  }
});
test('DeepSeek credential and endpoint are isolated from speech',async()=>{
  const {cx,calls}=mock({pref:{speech:false},reply:{choices:[{message:{content:'这是译文。'},finish_reason:'stop'}]}});
  assert.equal((await cx.result('Read an English sentence.')).answer,'这是译文。');
  assert.equal(calls.length,1);assert.equal(calls[0].url,'https://api.deepseek.com/chat/completions');
  assert.equal(calls[0].options.headers.Authorization,'Bearer DUMMY-TRANSLATE');
});
test('MiniMax uses the exact official model, voice, language and no page metadata',async t=>{
  const m=mock();t.after(m.api.reset);
  const p=m.port();p.play('window');await tick();
  assert.equal(m.calls.length,1);
  const {url,body,options}=m.calls[0];
  assert.equal(url,'https://api.minimaxi.com/v1/t2a_v2');
  assert.equal(body.voice_setting.voice_id,'Chinese_patitent_teacher');
  assert.equal(body.model,'speech-2.8-turbo');
  assert.equal(body.text,'window');assert.equal(body.language_boost,'English');
  assert.equal(body.stream,false);assert.equal(body.audio_setting.format,'mp3');
  assert.equal(body.output_format,'hex');
  assert.equal(options.headers.Authorization,'Bearer DUMMY-TTS');
  assert.equal(options.redirect,'error');assert.equal(options.credentials,'omit');
  assert.equal(options.referrerPolicy,'no-referrer');
  assert.ok(!options.body.includes(fixture.url));
  assert.equal(Buffer.from(m.posted[0].audio,'base64').toString('hex'),fakeAudio);
  assert.deepEqual(p.responses.map(m=>m.state),['loading','playing','idle']);
  assert.ok(!JSON.stringify(p.responses).includes('DUMMY'));
});
test('Chinese translation and popup preview both use the requested teacher',async t=>{
  const m=mock();t.after(m.api.reset);
  m.port().play('一扇窗。','zh');await tick();
  m.port({id:'example',url:extensionPage('popup.html')}).play('ignored','en');await tick();
  assert.equal(m.calls[0].body.text,'一扇窗。');
  assert.equal(m.calls[1].body.text,'阅读打开了一扇通往世界的窗。');
  for(const c of m.calls)assert.equal(c.body.language_boost,'Chinese');
});
test('Speech is disabled when paused, switched off, or not configured',async()=>{
  for(const config of [{pref:{enabled:false}},{pref:{speech:false}},{has:false}]){
    const m=mock(config),p=m.port();p.play();await tick();
    assert.equal(m.calls.length,0);assert.equal(p.responses.at(-1).state,'error');
  }
});
test('Untrusted callers and invalid text cannot start synthesis',async()=>{
  const m=mock();
  for(const sender of [{...fixture,id:'other'},{...fixture,url:'file:///blocked'},{...fixture,frameId:5}]){
    const p=m.port(sender);assert.ok(p.disconnected);p.play();
  }
  for(const s of ['','@example','https://example.net','api key: this is private','sk-'+'a'.repeat(45),'a'.repeat(1201)]){
    const p=m.port();p.play(s);await tick();assert.equal(p.responses.at(-1).state,'error');
  }
  assert.equal(m.calls.length,0);
});
test('Repeating a clip reuses audio unless reset',async t=>{
  const m=mock();t.after(m.api.reset);
  m.port().play();await tick();m.port().play();await tick();
  assert.equal(m.calls.length,1);assert.equal(m.posted.length,2);
  m.api.reset();m.port().play();await tick();assert.equal(m.calls.length,2);
});
test('Closing a card and replacing a selection abort outstanding HTTP requests',async t=>{
  const requests=[];
  const m=mock({route:({options})=>new Promise(resolve=>requests.push({resolve,options}))});t.after(m.api.reset);
  const a=m.port();a.play();await tick();
  const b=m.port();b.play('another');await tick();
  assert.equal(requests[0].options.signal.aborted,true);
  b.disconnect();assert.equal(requests[1].options.signal.aborted,true);
  for(const req of requests)req.resolve({status:200,json:async()=>demo});
  await tick();assert.equal(m.posted.length,0);
});
test('Stop targets only the active playback ID',async t=>{
  const m=mock({player:msg=>msg.op==='play'?new Promise(()=>{}):{ok:true}});t.after(m.api.reset);
  const p=m.port();p.play();await tick();p.stop();await tick();
  assert.equal(m.posted.length,2);assert.equal(m.posted[0].id,m.posted[1].id);assert.equal(m.posted[1].op,'stop');
  assert.equal(p.responses.at(-1).state,'idle');
});
test('Provider failures are translated without disclosing raw diagnostics',async()=>{
  for(const code of [1004,1008,20132,2042,2049,2056]){
    const m=mock({reply:{base_resp:{status_code:code,status_msg:'DUMMY-PRIVATE'}}});
    const p=m.port();p.play();await tick();const response=p.responses.at(-1);
    assert.equal(response.state,'error');assert.ok(!JSON.stringify(response).includes('DUMMY'));
    assert.equal(m.posted.length,0);
  }
});
test('Bad or incomplete responses are not played or cached',async()=>{
  for(const audio of [null,'00','ffxx'.repeat(90),'00'.repeat(90)]){
    const m=mock({reply:{base_resp:{status_code:0},data:{status:2,audio}}});
    const p=m.port();p.play();await tick();
    assert.equal(p.responses.at(-1).state,'error');assert.equal(m.posted.length,0);
  }
});
test('Translation and speech keys have distinct encrypted slots and independent deletion',async()=>{
  const records=new Map();
  const store={put:(v,k)=>{records.set(k,v);return {}},get:k=>({result:records.get(k)}),delete:k=>{records.delete(k);return {}}};
  const db={transaction(){const tx={objectStore:()=>store};setImmediate(()=>tx.oncomplete());return tx}};
  const indexedDB={open(){const r={result:db};setImmediate(()=>r.onsuccess());return r}};
  const v=vm.runInNewContext(source('vault.js')+'\nvault',{...env(),indexedDB});
  const deep='sk-'+'d'.repeat(31),voice='sk-'+'api-'+'v'.repeat(68);
  await v.set(deep);await v.speech.set(voice);
  assert.equal((await v.get())===deep,true);assert.equal((await v.speech.get())===voice,true);
  assert.equal(records.get('minimax-speech').key.extractable,false);
  assert.equal(records.get('api').key.extractable,false);
  await assert.rejects(v.set(voice));await assert.rejects(v.speech.set(deep));
  await v.speech.clear();assert.equal(await v.speech.has(),false);assert.equal(await v.has(),true);
});
