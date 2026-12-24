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
const popupArt={brand:()=>({}),icon:()=>({})};
const fakeAudio='494433'+'00'.repeat(380);
const demo={base_resp:{status_code:0},data:{status:2,audio:fakeAudio}};
const env=()=>({crypto:webcrypto,AbortController,AbortSignal,setTimeout,clearTimeout,btoa,atob,TextEncoder,TextDecoder});
function mock({pref={},reply=demo,route,player,has=true}={}){
  const calls=[],posted=[],listeners=[],events=[];
  const prefs={enabled:true,online:true,speech:true,autoStudy:true,...pref};
  const speech={has:async()=>has,get:async()=>has?'DUMMY-TTS':''};
  const browser={
    storage:{local:{get:async def=>({...def,...structuredClone(prefs)}),set:async data=>Object.assign(prefs,structuredClone(data)),setAccessLevel:async()=>{}},onChanged:{addListener:noop}},
    commands:{onCommand:{addListener:noop}},
    runtime:{
      id:'example',getURL:extensionPage,getContexts:async()=>[{}],
      onConnect:{addListener:fn=>listeners.push(fn)},onMessage:{addListener:fn=>events.push(fn)},
      async sendMessage(m){
        posted.push(m);
        if(m.to==='player'&&(m.op==='play'||m.op==='replay'&&!player)){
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
        return {ok:true,json:async()=>JSON.parse(source(file)),text:async()=>source(file),
          arrayBuffer:async()=>{const b=readFileSync(path.join(root,file));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}};
      }
      const request={url,options,body:JSON.parse(options.body)};
      calls.push(request);
      if(route)return route(request);
      return {status:200,ok:true,json:async()=>reply};
    }
  });
  vm.runInContext(['words.js','syntax.js','vocab.js','voice-config.js','usage.js','stream.js','tts.js','study-core.js','exam.js','study-topics.js','study-ai.js','updates.js','worker.js'].map(source).join('\n'),cx);
  const api=vm.runInContext('LightReadTTS',cx);
  function port(sender=fixture){
    let message,closed;
    const p={sender,name:'lightread-speech-v1',responses:[],disconnected:false,
      postMessage:m=>p.responses.push(m),disconnect(){p.disconnected=true;closed?.()},
      onMessage:{addListener:fn=>message=fn},onDisconnect:{addListener:fn=>closed=fn},
      play(text='Reading opens a window.',lang='en',profile,lookup=false){message?.({op:'play',text,lang,profile,lookup})},
      stop(){message?.({op:'stop'})}
    };
    for(const listen of listeners)listen(p);
    return p;
  }
  return {cx,port,api,calls,posted,prefs,events,listeners};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('Manifest loads local scripts, keeps two host grants and scopes the update request',()=>{
  const m=JSON.parse(source('manifest.json'));
  assert.equal(m.manifest_version,3);
  assert.deepEqual(m.host_permissions,['https://api.deepseek.com/*','https://api.minimaxi.com/*']);
  assert.deepEqual([...m.permissions].sort(),['activeTab','alarms','nativeMessaging','offscreen','storage']);
  const external=m.content_security_policy.extension_pages.match(/https:\/\/[^; ]+/g);
  assert.deepEqual(external,['https://api.deepseek.com','https://api.minimaxi.com','https://api.github.com/repos/Leebackto2005/LightRead/releases/latest']);
  for(const f of [...m.content_scripts[0].js,m.background.service_worker,m.action.default_popup])assert.ok(source(f).length);
  for(const f of readdirSync(root).filter(n=>n.endsWith('.js')))new vm.Script(source(f),{filename:f});
  for(const f of ['popup.html','offscreen.html',m.options_ui.page]){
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

const optionsSender={id:'example',url:extensionPage('options.html'),tab:{id:9},frameId:0};
const profile={model:'speech-2.6-hd',voiceId:'Chinese (Mandarin)_News_Anchor',voiceName:'新闻女声',speed:1.27,vol:0.85,pitch:-2};
const vmget=(m,k)=>vm.runInContext(k,m.cx);
const totals=m=>vmget(m,'LRUsage').summary(m.prefs.apiUsageV1||{},'all');
test('All eight models validate, but invalid speech options and keys cannot be submitted',()=>{
  const v=vmget(mock(),'VoiceConfig');
  assert.equal(v.models.length,8);
  for(const model of v.models)assert.ok(v.check({...profile,model}));
  for(const bad of [{vol:0},{vol:10.01},{pitch:-13},{speed:0.4},{speed:2.1},{pitch:1.2},{model:'bad'},
    {voiceId:'sk-'+'a'.repeat(40)},{voiceId:'http://example.org'},{voiceId:'<a>'},{voiceId:'a\nb'}])
    assert.equal(v.check({...profile,...bad}),null);
  assert.ok(v.check({...profile,speed:2,vol:10,pitch:12}));
  assert.ok(v.check({...profile,speed:0.5,vol:0.01,pitch:-12}));
});
test('Settings preview uses draft values and fixed samples; web cannot override the saved profile',async t=>{
  const m=mock({reply:{...demo,extra_info:{usage_characters:36}}});t.after(m.api.reset);
  m.port(optionsSender).play('secret','en',profile);await tick();
  const {voice_setting:v,model,text}=m.calls[0].body;
  assert.deepEqual(v,{voice_id:profile.voiceId,speed:1.27,vol:0.85,pitch:-2});
  assert.equal(model,profile.model);assert.equal(text,'Reading opens a window to the world.');
  assert.equal(m.prefs.speechProfile,undefined);
  m.port(optionsSender).play('secret','zh',{...profile,pitch:13});await tick();
  assert.equal(m.calls.length,1);
  m.port().play(text,'en',profile);await tick();
  assert.equal(m.calls[1].body.voice_setting.voice_id,'Chinese_patitent_teacher');
  m.prefs.speechProfile=profile;
  m.port().play(text);await tick();assert.equal(m.calls.length,2);
  for(const change of [{vol:2},{pitch:3},{speed:1.75},{voiceId:'Serene_Woman'},{model:'speech-01-hd'}]){
    m.prefs.speechProfile={...profile,...change};m.port().play(text);await tick();
  }
  const {total}=totals(m);
  assert.equal(m.calls.length,7);assert.equal(total.requests,7);assert.equal(total.chars,7*36);
  assert.equal(total.cache,1);assert.equal(total.ticks,36*(6*35000+20000));
  assert.doesNotMatch(JSON.stringify(m.prefs.apiUsageV1),/Reading|secret|DUMMY|News_Anchor|example/);
});
test('Only settings can query system voices, with safe pagination and no raw API reply',async()=>{
  const page=(list,extra)=>({status:200,ok:true,json:async()=>({base_resp:{status_code:0},system_voice:list,...extra})});
  const m=mock({route:async({body})=>body.cursor?page([{voice_id:'Serene_Woman'},{voice_id:'bad\nid'}],{}):
    page([{voice_id:'female-chengshu',voice_name:'成熟女性',description:['private']}],{has_more:true,next_cursor:'abc'})});
  const handler=m.events.at(-1),msg={to:'worker',op:'voices'};
  const rejected=await new Promise(resolve=>handler(msg,fixture,resolve));
  assert.ok(rejected.hide);assert.equal(m.calls.length,0);
  const result=await new Promise(resolve=>handler(msg,optionsSender,resolve));
  assert.equal(m.calls.length,2);assert.equal(m.calls[1].body.cursor,'abc');
  assert.equal(m.calls[0].body.voice_type,'system');
  assert.equal(m.calls[0].url,'https://api.minimaxi.com/v1/get_voice');
  assert.equal(result.voices.length,2);assert.doesNotMatch(JSON.stringify(result),/private|DUMMY/);
  assert.equal(totals(m).total.requests,2);assert.equal(totals(m).total.unknown,0);
  const noKey=mock({has:false});assert.equal((await noKey.api.listVoices()).ok,false);assert.equal(noKey.calls.length,0);
});
test('Concurrent translation and annotation use two API calls, one local hit; no text stored',async()=>{
  const m=mock({route:async ({body})=>({status:200,ok:true,json:async()=>({
    usage:{prompt_tokens:20,prompt_cache_hit_tokens:6,completion_tokens:10},
    choices:[{message:{content:body.response_format?'{"parts":[["主语","Birds"],["谓语","sing."]]}':'鸟儿在唱歌。'},finish_reason:'stop'}]
  })})});
  const text='Birds sing.';
  await Promise.all([m.cx.result(text),m.cx.result(text,true),m.cx.result(text)]);
  await m.cx.result(text);await m.cx.result('read');
  assert.equal(m.calls.length,2);assert.equal(totals(m).rows.length,2);
  const {total}=totals(m);assert.equal(total.input,40);assert.equal(total.output,20);
  assert.equal(total.hits,12);assert.equal(total.cache,1);assert.equal(total.failed,0);
  assert.doesNotMatch(JSON.stringify(m.prefs.apiUsageV1),/Birds|唱歌|DUMMY/);
});
test('Cost estimates use numeric API usage, weekday periods in Beijing and actual model rates',()=>{
  const u=vmget(mock(),'LRUsage');
  const metrics={prompt_tokens:100,prompt_cache_hit_tokens:20,prompt_cache_miss_tokens:80,completion_tokens:50};
  const base=Date.parse('2026-12-21T01:00Z');
  const price=t=>u.price('analysis','deepseek-flash',t,metrics).ticks;
  assert.equal(price(base),56080);
  assert.equal(price(base-1),28040);
  assert.equal(price(base+3*3600000),28040);
  assert.equal(price(base+5*3600000),56080);
  assert.equal(price(base+9*3600000),28040);
  for(const date of ['2026-12-19','2027-01-01','2026-10-02','2027-02-09'])assert.equal(price(Date.parse(date+'T02:00Z')),28040);
  assert.equal(u.price('tts','speech-2.8-hd',base,{usage_characters:10000,word_count:1}).ticks,350000000);
  assert.equal(u.price('tts','speech-01-turbo',base,{usage_characters:10000}).ticks,200000000);
  assert.equal(u.price('tts','speech-01-turbo',base,{word_count:50}).unknown,1);
  assert.equal(u.price('translation','deepseek-flash',base,{prompt_tokens:100,completion_tokens:50}).unknown,1);
});
test('Daily totals survive simultaneous updates and period filters including Beijing midnight',async()=>{
  const m=mock(),u=vmget(m,'LRUsage'),t=Date.parse('2026-11-30T16:00:00Z');
  await Promise.all(Array.from({length:24},(_,i)=>u.record('tts','speech-2.8-hd',t-i*86400000,true,{usage_characters:6})));
  const count=(p,now=t)=>u.summary(m.prefs.apiUsageV1,p,now).total.requests;
  assert.equal(count('all'),24);assert.equal(count('month'),1);assert.equal(count('week'),7);
  assert.equal(count('today'),1);assert.equal(count('month',t-1),23);
});
test('Network errors count once; invalid input does not count; missing usage stays unpriced',async t=>{
  const m=mock({route:async()=>{throw Error('private transport error')}});t.after(m.api.reset);
  m.port().play('https://example.org');await tick();m.port().play('words');await tick();
  await m.cx.result('Read something.');
  const {total}=totals(m);assert.equal(total.failed,2);assert.equal(total.requests,2);assert.equal(total.unknown,2);
  assert.equal(total.ticks,0);assert.doesNotMatch(JSON.stringify(m.prefs.apiUsageV1),/private/);
});

function streamFixture(type='text/event-stream; charset=utf-8'){
  let input;
  const body=new ReadableStream({start(c){input=c}});
  return {
    response:new Response(body,{headers:{'Content-Type':type}}),
    write(value,split=false){
      const text=typeof value==='string'?value:'data: '+JSON.stringify(value)+'\r\n\r\n';
      const bytes=new TextEncoder().encode(text);
      if(split){for(const byte of bytes)input.enqueue(Uint8Array.of(byte))}
      else input.enqueue(bytes);
    },
    close(){input.close()}
  };
}
function reader(m,value,analysis=false,auto=false,sender=fixture){
  let accept,closed;
  const port={name:'lightread-text-v1',sender,responses:[],disconnected:false,
    onDisconnect:{addListener:fn=>closed=fn},onMessage:{addListener:fn=>accept=fn},
    postMessage(msg){this.responses.push(msg)},disconnect(){this.disconnected=true;closed?.()}};
  for(const listener of m.listeners)listener(port);
  accept?.({op:'read',value,analysis,auto});
  return port;
}
test('Quick word response does not load either IPA table; whole word and pronunciation still agree',async()=>{
  const m=mock({pref:{online:false}}),fetch=m.cx.fetch,paths=[];
  m.cx.fetch=async (url,...args)=>{paths.push(url);return fetch(url,...args)};
  const fast=await m.cx.result('Window',false,{quick:true});
  assert.match(fast.answer,/窗/);assert.equal(fast.uk,undefined);
  assert.equal(paths.some(p=>p.includes('/ipa/')||p.includes('ipa-en')),false);
  const pair=await new Promise(resolve=>m.events.at(-1)({to:'worker',op:'ipa',word:'Window'},fixture,resolve));
  const full=await m.cx.result('Window');
  assert.deepEqual([...pair],[full.uk,full.us]);assert.ok(pair.every(Boolean));
  assert.equal(paths.filter(p=>p.includes('/ipa/')).length,1);assert.equal(paths.some(p=>p.includes('ipa-en')),false);assert.equal(m.calls.length,0);
});
test('All available IPA headwords retain their original UK and US readings in the correct bucket',async()=>{
  const m=mock(),expected=new Map();
  for(const [i,accent] of ['UK','US'].entries()){
    for(const line of source('licenses/ipa-en_'+accent+'.txt').trimEnd().split(/\r?\n/)){
      const [head,ipa]=line.split('\t'),word=head.toLowerCase();
      if(!/^[a-z'-]{1,65}$/.test(word))continue;
      if(!expected.has(word))expected.set(word,['','']);
      expected.get(word)[i]=ipa.split(',')[0].replace(/\//g,'');
    }
  }
  for(const f of readdirSync(path.join(root,'ipa'))){
    const lines=source('ipa/'+f).trimEnd().split('\n');
    for(const line of lines){
      const [word,uk,us='']=line.split('\t');
      assert.equal(m.cx.ipaId(word)+'.tsv',f);
      assert.deepEqual([uk,us],expected.get(word),word);
      expected.delete(word);
    }
    for(const entry of [lines[0],lines[Math.floor(lines.length/2)],lines.at(-1)]){
      const [word,uk,us='']=entry.split('\t');
      assert.deepEqual([...(await m.cx.pronunciation(word))],[uk,us],word);
    }
  }
  assert.equal(expected.size,0);
  assert.ok(vmget(m,'recentIPA.size')<=256);assert.ok(vmget(m,'ipaBuckets.size')<=16);
});
const delta=content=>({choices:[{delta:{content},finish_reason:null}]});
const lastText={choices:[{delta:{},finish_reason:'stop'}],usage:{prompt_tokens:24,completion_tokens:5,prompt_cache_hit_tokens:0}};
test('First translated text arrives before completion, even across UTF-8 packet boundaries',async()=>{
  const wire=streamFixture(),m=mock({route:async()=>wire.response});
  const a=reader(m,'Birds sing.');
  await tick();assert.equal(m.calls[0].body.stream,true);
  wire.write(': heartbeat\n\n');wire.write(delta('鸟儿'),true);await tick();
  assert.deepEqual(a.responses.map(r=>r.partial),['鸟儿']);assert.equal(totals(m).total.requests,0);
  const b=reader(m,'Birds sing.');await tick();assert.equal(b.responses[0].partial,'鸟儿');
  a.disconnect();assert.equal(m.calls[0].options.signal.aborted,false);
  wire.write(delta('在歌唱。'));wire.write(lastText);wire.write('data: [DONE]\r\n\r\n');wire.close();await tick();
  assert.equal(b.responses.at(-1).data.answer,'鸟儿在歌唱。');
  assert.equal(a.responses.length,1);
  assert.equal(totals(m).total.requests,1);assert.equal(totals(m).total.output,5);
  const again=reader(m,'Birds sing.');await tick();assert.equal(again.responses[0].data.answer,'鸟儿在歌唱。');
  assert.equal(m.calls.length,1);assert.equal(totals(m).total.cache,1);
});
test('Cancelled selection frees capacity immediately and late data does not replace a new result',async()=>{
  const m=mock({route:async({options,body})=>{
    if(body.messages.at(-1).content==='Old sentence.')return new Promise((_,reject)=>{
      options.signal.addEventListener('abort',()=>reject(options.signal.reason),{once:true});
    });
    return {ok:true,json:async()=>({choices:[{message:{content:'新句子。'},finish_reason:'stop'}]})};
  }});
  const old=reader(m,'Old sentence.');await tick();old.disconnect();
  const fresh=reader(m,'New sentence.');await tick();
  assert.equal(m.calls.length,2);assert.equal(m.calls[0].options.signal.aborted,true);
  assert.equal(old.responses.length,0);assert.equal(fresh.responses.at(-1).data.answer,'新句子。');
  assert.equal(totals(m).total.failed,1);assert.equal(vmget(m,'pending.size'),0);
});
test('No incomplete stream is cached or left available as the final answer',async()=>{
  const wire=streamFixture(),m=mock({route:async()=>wire.response});
  const card=reader(m,'Rain falls.');wire.write(delta('半句'));wire.close();await tick();
  assert.ok(card.responses.at(-1).data.error);assert.equal(vmget(m,'cache.size'),0);
  assert.equal(totals(m).total.failed,1);
});
test('New ports enforce origin, local-only mode and automatic annotation preference',async()=>{
  const m=mock({pref:{autoStudy:false}});
  assert.ok(reader(m,'Birds fly.',false,false,{...fixture,frameId:2}).disconnected);
  const a=reader(m,'Birds fly.',true,true);await tick();assert.ok(a.responses[0].data.skip);
  m.prefs.online=false;
  const b=reader(m,'Birds fly.');await tick();assert.match(b.responses[0].data.error,/已关闭/);
  m.prefs.online=true;
  const c=reader(m,'Do not read https://example.com');await tick();assert.ok(c.responses[0].data.error);
  assert.equal(m.calls.length,0);
});
const longSentence='A reader lives a thousand lives before he dies, and every story opens a new door.';
const voicePiece=audio=>({data:{status:1,audio},base_resp:{status_code:0}});
const lastVoice={data:{status:2},extra_info:{usage_characters:80},base_resp:{status_code:0}};
test('Long speech feeds the first bytes before billing arrives, seals once, and replays from cache',async t=>{
  const wire=streamFixture(),m=mock({route:async()=>wire.response});t.after(m.api.reset);
  const a=m.port();a.play(longSentence);await tick();
  assert.equal(m.calls[0].body.stream_options.exclude_aggregated_audio,true);
  wire.write(voicePiece(fakeAudio.slice(0,400)));await tick();
  assert.equal(m.posted[0].op,'feed');assert.equal(m.posted[0].first,true);
  assert.equal(totals(m).total.requests,0);
  wire.write(voicePiece(fakeAudio.slice(400)));wire.write(lastVoice);wire.close();await tick();
  assert.deepEqual(m.posted.map(x=>x.op),['feed','feed','seal']);
  assert.equal(totals(m).total.chars,80);assert.equal(totals(m).total.requests,1);
  m.port().play(longSentence);await tick();
  assert.equal(m.calls.length,1);assert.equal(m.posted.at(-1).op,'replay');
  assert.equal(m.posted.at(-1).token,m.posted[0].id);
  assert.equal(m.posted.at(-1).audio,undefined);
  assert.equal(m.posted.filter(x=>x.op==='feed').map(x=>Buffer.from(x.audio,'base64').toString('hex')).join(''),fakeAudio);
  assert.equal(totals(m).total.cache,1);
});
test('MP3 player without streaming support plays the same response once without second synthesis',async t=>{
  const wire=streamFixture();
  const m=mock({route:async()=>wire.response,player:async msg=>({ok:msg.op!=='feed'})});t.after(m.api.reset);
  const a=m.port();a.play(longSentence);
  wire.write(voicePiece(fakeAudio));wire.write(lastVoice);wire.close();await tick();
  assert.equal(m.calls.length,1);assert.equal(m.posted.filter(x=>x.op==='play').length,1);
  assert.equal(a.responses.at(-1).state,'idle');assert.equal(totals(m).total.requests,1);
});
test('Incomplete speech is stopped, never cached; short speech still uses regular MP3',async t=>{
  const wire=streamFixture(),m=mock({route:async()=>wire.response});t.after(m.api.reset);
  const a=m.port();a.play(longSentence);wire.write(voicePiece(fakeAudio));wire.close();await tick();
  assert.equal(a.responses.at(-1).state,'error');assert.equal(m.posted.at(-1).op,'stop');
  assert.equal(totals(m).total.failed,1);
  m.port().play(longSentence);await tick();assert.equal(m.calls.length,2);
});
test('Local OCR preparation shares one engine and never acquires a screenshot',async()=>{
  let workers=0,configured=0,terminated=0,listener;
  const cx=vm.createContext({...env(),chrome:{runtime:{id:'example',getURL:extensionPage,onMessage:{addListener:fn=>listener=fn}}},
    Tesseract:{async createWorker(){workers++;return {async setParameters(){configured++},terminate(){terminated++}}}}});
  vm.runInContext(source('offscreen.js'),cx);
  assert.equal(listener({to:'ocr',op:'prepare'},{id:'example',tab:{}},()=>assert.fail('web caller')),undefined);
  listener({to:'ocr',op:'prepare'},{id:'example'},r=>assert.equal(r,true));
  await Promise.all([cx.prepare(),cx.prepare()]);assert.equal(workers,1);assert.equal(configured,1);
  vm.runInContext('clearTimeout(idle);dispose()',cx);
  assert.equal(terminated,1);
});

test('Offscreen MP3 playback queues successive appends and seals after the last update only',async()=>{
  const listeners=[],played=[],revoked=[],buffers=[],reports=[];
  class MediaSource {
    static isTypeSupported(type){return type==='audio/mpeg'}
    addEventListener(event,listener){if(event==='sourceopen')this.open=()=>{this.readyState='open';listener()}}
    removeEventListener(){}
    addSourceBuffer(){
      const buf={updating:false,appendBuffer(bytes){
        assert.equal(this.updating,false);this.updating=true;buffers.push(Buffer.from(bytes).toString('hex'));
      },drain(){this.updating=false;this.onupdateend()}};
      this.buf=buf;return buf;
    }
    endOfStream(){this.readyState='ended'}
  }
  const urls=[];
  class Audio {
    constructor(){played.push(this)}
    async play(){}
    pause(){}
    removeAttribute(){}
    load(){}
  }
  const cx=vm.createContext({...env(),Audio,Blob,MediaSource,
    setInterval:()=>1,clearInterval:noop,
    URL:{createObjectURL:x=>{urls.push(x);return 'blob:fake'},revokeObjectURL:x=>revoked.push(x)},
    chrome:{runtime:{id:'example',getURL:extensionPage,onMessage:{addListener:fn=>listeners.push(fn)},
    sendMessage:async m=>reports.push(m)}}});
  vm.runInContext(source('offscreen.js')+'\n'+source('audio.js'),cx);
  const call=(data,cb)=>listeners.at(-1)({to:'player',id:'123',...data},{id:'example'},cb);
  const audio=btoa('AB');
  call({op:'feed',first:true,audio},reply=>assert.ok(reply.ok));
  call({op:'feed',first:false,audio:btoa('CD')},reply=>assert.ok(reply.ok));
  assert.equal(played.length,1);assert.equal(buffers.length,0);
  const sourceObject=urls[0];sourceObject.open();
  played[0].onplaying();assert.equal(reports[0].state,'playing');
  let sealed;
  assert.equal(call({op:'seal',until:Date.now()+15000},res=>sealed=res),true);
  assert.deepEqual(buffers,['4142']);assert.equal(sourceObject.readyState,'open');
  sourceObject.buf.drain();assert.deepEqual(buffers,['4142','4344']);
  sourceObject.buf.drain();assert.equal(sourceObject.readyState,'ended');
  assert.equal(sealed,undefined);played[0].onended();assert.ok(sealed.ok);assert.equal(revoked.length,1);
  call({op:'play',id:'456',audio},r=>assert.ok(r.ok));
  call({op:'stop',id:'123'},()=>{});assert.equal(revoked.length,1);
  call({op:'stop',id:'456'},()=>{});assert.equal(revoked.length,2);
  call({op:'replay',token:'unknown'},r=>assert.ok(r.miss));
  call({op:'replay',id:'789',token:'123'},r=>assert.ok(r.ok));
  assert.equal(await urls.at(-1).text(),'ABCD');played.at(-1).onended();
  call({op:'forget',token:'123'},r=>assert.ok(r.ok));
  call({op:'replay',id:'890',token:'123'},r=>assert.ok(r.miss));
  assert.equal(revoked.length,3);
});
test('No storage wait before first translation response or warm cache hit',async()=>{
  const m=mock({reply:{choices:[{finish_reason:'stop',message:{content:'好。'}}]}});
  let unlock;
  m.cx.chrome.storage.local.set=()=>new Promise(resolve=>unlock=resolve);
  const a=reader(m,'All right.');await tick();assert.equal(a.responses[0].data.answer,'好。');
  const b=reader(m,'All right.');await tick();assert.equal(b.responses[0].data.answer,'好。');
  assert.equal(m.calls.length,1);unlock();await tick();unlock();await tick();
});
test('MiniMax JSON audio list and a normal full reply use only one request each',async t=>{
  for(const reply of [[voicePiece(fakeAudio),lastVoice],demo]){
    const m=mock({reply});t.after(m.api.reset);
    const p=m.port();p.play(longSentence);await tick();
    assert.equal(m.calls.length,1);assert.equal(p.responses.at(-1).state,'idle');
    assert.equal(m.posted.at(-1).op,Array.isArray(reply)?'seal':'play');
  }
});
test('Releasing an English selection opens the translation directly, only for a stable gesture',()=>{
  const events={},views=[],text='Nunhead Festivals',node={nodeType:3,parentElement:{closest:()=>null}};
  const rect={left:10,right:160,top:10,bottom:30,width:150,height:20};
  const range={startContainer:node,startOffset:0,endContainer:node,endOffset:text.length,
    commonAncestorContainer:node,getClientRects:()=>[rect]};
  const selection={anchorNode:node,focusNode:node,isCollapsed:false,rangeCount:1,
    getRangeAt:()=>range,toString:()=>selection.isCollapsed?'':text};
  const listen=(key,fn)=>events[key]=fn;
  const timers=new Set();
  const cx=vm.createContext({...env(),performance:{now:()=>0},getSelection:()=>selection,
    setTimeout(fn){timers.add(fn);return fn},clearTimeout:fn=>timers.delete(fn),
    createLightReadPlayer:()=>({stop:noop}),MutationObserver:class{observe(){}disconnect(){}},
    window:{addEventListener:listen},document:{addEventListener:listen},
    chrome:{runtime:{onMessage:{addListener:noop},sendMessage:async()=>true}},
    showSentence:value=>views.push(value)});
  vm.runInContext(source('words.js')+'\n'+source('client.js')+'\n'+source('content.js').replace(
    '  const nextFrame=', '  sentenceView=showSentence;const nextFrame='),cx);
  const event={isTrusted:true,button:0,clientX:10,clientY:20,composedPath:()=>[node]};
  const drag=()=>{events.pointerdown(event);events.pointerup({...event,clientX:159})};
  const settle=()=>{for(const fn of timers){timers.delete(fn);fn()}};
  events.selectionchange();settle();assert.deepEqual(views,[]);
  drag();selection.isCollapsed=true;events.selectionchange();settle();assert.deepEqual(views,[]);
  selection.isCollapsed=false;drag();events.selectionchange();settle();
  assert.deepEqual(views,[text]);
});
test('Selection cards follow the original range, including while a lookup is pending',async()=>{
  const events={},pending=[];
  let selection,notify,disconnects=0,stops=0;
  const cx=vm.createContext({...env(),getSelection:()=>selection,
    createLightReadPlayer:()=>({stop(){stops++}}),
    MutationObserver:class{
      constructor(cb){notify=cb}
      observe(){}
      disconnect(){disconnects++}
    },
    window:{addEventListener:noop},document:{addEventListener:(key,fn)=>events[key]=fn},
    chrome:{runtime:{onMessage:{addListener:noop},sendMessage:()=>new Promise(resolve=>pending.push(resolve))}}});
  vm.runInContext(source('words.js')+'\n'+source('client.js')+'\n'+source('content.js').replace(
    '  const nextFrame=', '  globalThis.qa={read,close};const nextFrame='),cx);
  // A partial drag on "close" must keep the card for the expanded word.
  const node={nodeType:3},range={startContainer:node,endContainer:node,startOffset:1,endOffset:4};
  const select=r=>({rangeCount:1,isCollapsed:false,getRangeAt:()=>r,toString:()=>'los'});
  const read=()=>cx.qa.read('close',{},'',null,{...range,raw:'los'});
  selection=select(range);
  const first=read();
  events.selectionchange();notify();assert.equal(disconnects,0);
  selection=select({...range,startContainer:{},endContainer:{}});
  events.selectionchange();assert.equal(disconnects,1);
  selection=select(range);
  const second=read();
  pending.shift()({hide:true});await first;assert.equal(disconnects,1);
  // A replaced paragraph can collapse the range without firing selectionchange.
  selection={rangeCount:0,isCollapsed:true};notify();assert.equal(disconnects,2);
  pending.shift()({hide:true});await second;
  selection=select(range);
  const third=read();
  selection={rangeCount:0,isCollapsed:true};events.selectionchange();assert.equal(disconnects,3);
  pending.shift()({hide:true});await third;
  const ocr=cx.qa.read('close',{}),before=stops;
  events.selectionchange();assert.equal(stops,before);
  pending.shift()({hide:true});await ocr;
});
test('Word and sentence content scripts ignore late completions from closed cards',async()=>{
  const ports=[];
  const cx=vm.createContext({...env(),createLightReadPlayer:()=>({stop:noop}),
    window:{addEventListener:noop},document:{addEventListener:noop},
    chrome:{runtime:{onMessage:{addListener:noop},connect(){
      const p={disconnected:false,onMessage:{addListener:f=>p.accept=f},onDisconnect:{addListener:noop},
        postMessage:msg=>p.msg=msg,disconnect(){this.disconnected=true}};
      ports.push(p);return p;
    }}}});
  vm.runInContext(source('words.js')+'\n'+source('client.js')+'\n'+source('content.js').replace('  const nextFrame=', '  globalThis.qa={fetchSentence,close};const nextFrame='),cx);
  const history=[];
  const a=cx.qa.fetchSentence('Some text.',false,false,x=>history.push(x));
  ports[0].accept({ready:true});ports[0].accept({partial:'部分'});cx.qa.close();
  assert.ok((await a).hide);assert.ok(ports[0].disconnected);
  const b=cx.qa.fetchSentence('New text.',false,false,x=>history.push(x));
  ports[1].accept({ready:true});ports[0].accept({data:{answer:'过期文本'}});ports[1].accept({data:{answer:'新文本'}});
  assert.equal((await b).answer,'新文本');assert.deepEqual(history,['部分']);
});

test('Byte lookups return the original dictionary entries including delimiters and missing neighbours',()=>{
  const m=mock(),lookup=m.cx.dictionaryEntry;
  let entries=0;
  for(const f of readdirSync(path.join(root,'dict')).filter(f=>f.endsWith('.json'))){
    const bytes=new Uint8Array(readFileSync(path.join(root,'dict',f)));
    const data=JSON.parse(new TextDecoder().decode(bytes)),words=Object.keys(data);
    for(const word of words){
      assert.equal(JSON.stringify(lookup(bytes,word)),JSON.stringify(data[word]),word);
      entries++;
    }
    for(const word of [words[0],words.at(-1),words[words.length>>>1],'','zzzzzzz','x']){
      assert.equal(lookup(bytes,word+'-unfound'),null);
    }
  }
  assert.ok(entries>=399200);
  const unusual={a:['','a ":[" test'],b:['','带有 : 标点, "]"']};
  const buf=new TextEncoder().encode(JSON.stringify(unusual));
  assert.equal(lookup(buf,'a')[1],unusual.a[1]);assert.equal(lookup(buf,'b')[1],unusual.b[1]);
});
test('Preview uses only intact, consecutive source phrases, even across JSON escapes',()=>{
  const m=mock(),text='I said "hello".',preview=m.cx.progressiveParts(text);
  const json=JSON.stringify({parts:[['主语','I'],['谓语','said'],['宾语','"hello".']]});
  const updates=[];
  for(let n=1;n<=json.length;n++){
    const partial=preview(json.slice(0,n));
    if(partial)updates.push(partial);
  }
  assert.deepEqual(updates.map(x=>x.parts.length),[1,2,3]);
  assert.equal(updates[1].tail,'"hello".');
  assert.equal(updates[2].parts[2].value,'"hello".');
  for(const bad of ['Bird','sing','Birds fly','Birdies']){
    assert.equal(m.cx.progressiveParts('Birds sing.')(JSON.stringify({parts:[['主语',bad]]})),null);
  }
});
test('Aligned grammar arrives before the end, with one request and separate first and full timers',async()=>{
  const wire=streamFixture(),m=mock({route:async()=>wire.response});
  let now=0;m.cx.performance={now:()=>now};
  const a=reader(m,'Birds sing.',true,true);await tick();
  assert.equal(m.calls[0].body.stream,true);
  now=15;wire.write(delta('{"parts":[["主语","Birds"],'),true);await tick();
  const first=a.responses[0].partial;
  assert.equal(first.parts[0].value,'Birds');assert.equal(first.tail,'sing.');
  const b=reader(m,'Birds sing.',true);await tick();assert.equal(b.responses[0].partial.tail,'sing.');
  now=100;wire.write(delta('["谓语","sing."]]}'));wire.write(lastText);wire.close();await tick();
  assert.equal(a.responses.at(-1).data.answer[1].value,'sing.');
  assert.equal(b.responses.at(-1).data.answer.length,2);assert.equal(m.calls.length,1);
  const u=totals(m).total;
  assert.equal(u.timed,1);assert.equal(u.firstMs,15);assert.equal(u.finishMs,100);
  assert.equal(JSON.stringify(m.prefs).includes('Birds'),false);
});
test('An incorrect last phrase discards the preview instead of creating a cache hit or timing sample',async()=>{
  const wire=streamFixture(),m=mock({route:async()=>wire.response});
  const r=reader(m,'Birds sing.',true);await tick();
  wire.write(delta('{"parts":[["主语","Birds"],'));await tick();
  assert.equal(r.responses[0].partial.parts[0].label,'主语');
  wire.write(delta('["谓语","fly."]]}'));wire.write(lastText);wire.close();await tick();
  assert.ok(r.responses.at(-1).data.error);assert.equal(vmget(m,'cache.size'),0);
  assert.equal(totals(m).total.timed,0);assert.equal(totals(m).total.failed,1);
});
test('Simultaneous usage events share a write and keep old counters outside timing averages',async()=>{
  const m=mock(),u=vmget(m,'LRUsage'),start=Date.now(),model='deepseek-flash';
  m.prefs.apiUsageV1={[u.day(start)]:{['translation|'+model]:{requests:5,ticks:200}}};
  assert.equal(u.averages(totals(m).total),null);
  const db=m.cx.chrome.storage.local,save=db.set;let writes=0;
  db.set=async d=>{writes++;await save(d)};
  const time={firstMs:30,finishMs:100};
  await Promise.all([...Array.from({length:20},()=>u.record('translation',model,start,true,null,time)),
    u.hit('translation',model),u.record('analysis',model,start,false,null,time)]);
  const r=totals(m).total;
  assert.equal(writes,1);assert.equal(r.requests,26);assert.equal(r.cache,1);assert.equal(r.failed,1);
  assert.equal(r.ticks,200);assert.equal(r.timed,20);assert.equal(u.averages(r).first,30);
  assert.equal(u.averages(r).finish,100);
});
test('A warm replay sends only a token, and a lost player refills locally without another synthesis',async t=>{
  for(const lost of [false,true]){
    const m=mock({player:async msg=>lost&&msg.op==='replay'?{miss:true}:{ok:true}});t.after(m.api.reset);
    m.port().play();await tick();m.port().play();await tick();
    assert.equal(m.calls.length,1);assert.equal(m.posted.length,lost?3:2);
    const [original,replay,retry]=m.posted;
    assert.equal(original.op,'play');assert.equal(replay.op,'replay');assert.ok(replay.token);
    assert.equal(original.token,replay.token);assert.equal('audio' in replay,false);
    if(lost){assert.equal(retry.op,'play');assert.equal(original.audio,retry.audio)}
    assert.equal(totals(m).total.cache,1);assert.equal(totals(m).total.timed,1);
    m.api.reset();assert.equal(m.posted.at(-1).op,'forget');
  }
});

test('The vocabulary popup delays entries, pages them by 30 and exports unseen rows too',async()=>{
  for(const getKeys of [true,false]){
    const db=Object.fromEntries(Array.from({length:62},(_,i)=>['word:w'+i,{word:'w'+i,meaning:'词'+i,at:i}]));
    db.apiUsageV1={};db.speechProfile=null;
    let blob;const reads=[];
    const el=()=>({children:[],focus:noop,classList:{toggle:noop},setAttribute:noop,click:noop,
      append(...items){for(const item of items)this.children.push(...(item.fragment?item.children:[item]))},
      replaceChildren(){this.children.length=0}
    });
    const nodes=Object.fromEntries([...source('popup.html').matchAll(/ id="([^"]+)"/g)].map(([,id])=>[id,el()]));
    nodes.book.hidden=true;
    const local={
      get:async k=>{
        reads.push(k);
        if(!k)return db;
        if(Array.isArray(k))return Object.fromEntries(k.map(id=>[id,db[id]]));
        return k;
      }
    };
    if(getKeys)local.getKeys=async()=>Object.keys(db);
    const ctx={Blob,URL:{createObjectURL:b=>{blob=b;return 'blob:local'},revokeObjectURL:noop},setTimeout:noop,
      createLightReadPlayer:()=>({stop:noop}),vault:{has:async()=>true,speech:{has:async()=>false}},
      window:{addEventListener:noop},document:{getElementById:id=>nodes[id],createElement:el,
        createDocumentFragment:()=>({...el(),fragment:true})},
      chrome:{storage:{local,onChanged:{addListener:noop}},commands:{getAll:async()=>[]}}};
    ctx.LreadArt=popupArt;
    vm.runInNewContext(['words.js','client.js','voice-config.js','popup.js'].map(source).join('\n'),ctx);await tick();
    assert.equal(+nodes.count.textContent,62);
    assert.equal(nodes.list.children.length,0);
    if(getKeys)assert.ok(reads.every(value=>value!==null&&!Array.isArray(value)));
    nodes.wordsTab.onclick();await tick();
    assert.equal(nodes.list.children.length,30);assert.equal(nodes.moreWords.hidden,false);
    nodes.export.onclick();const lines=(await blob.text()).split('\r\n');
    assert.equal(lines.length,63);assert.equal(lines[1],'"w61","词61"');assert.equal(lines.at(-1),'"w0","词0"');
    nodes.moreWords.onclick();assert.equal(nodes.list.children.length,60);
    nodes.moreWords.onclick();assert.equal(nodes.list.children.length,62);assert.equal(nodes.moreWords.hidden,true);
  }
});
test('Word card uses one settings read, then reuses both pronunciations while respecting pause and speech switches',async()=>{
  const m=mock(),local=m.cx.chrome.storage.local,read=local.get;
  let reads=0;local.get=async k=>{reads++;return read(k)};
  const fast=await m.cx.result('Window',false,{quick:true});assert.equal(reads,1);assert.equal(fast.uk,undefined);
  const details=needIPA=>new Promise(resolve=>m.events.at(-1)({to:'worker',op:'wordInfo',word:'Window',needIPA},fixture,resolve));
  const a=await details(true);assert.equal(a.speech,true);assert.ok(a.ipa.every(Boolean));
  m.prefs['word:window']={word:'Window',meaning:'窗',at:1};
  const warm=await m.cx.result('Window',false,{quick:true});assert.equal(warm.saved,true);
  assert.deepEqual([warm.uk,warm.us],[...a.ipa]);assert.equal(reads,3);
  m.prefs.speech=false;
  const b=await details(false);assert.equal(b.speech,false);assert.equal(b.ipa,null);
  m.prefs.enabled=false;assert.equal((await details(true)).hide,true);
  assert.equal(m.calls.length,0);
});

test('A partial word at either boundary, ligatures and invisible joiners resolve locally without losing letters',async()=>{
  const m=mock(),words=vmget(m,'LRWords');
  for(const [selection,left,right] of [['ﬂange','this ',' effect.'],['lange','this f',' effect.'],['flang','this ','e effect.'],
    ['ﬂa\u200bnge','this ',' effect.'],['lan','this f','ge effect.'],['flange ','this ','effect.']]){
    const item=words.expand(selection,left,right);
    assert.equal(item.word,'flange');
    assert.match(words.hint(item).meaning,/镶边/);
    const entry=await m.cx.result(item.word);
    assert.equal(entry.type,'word');assert.match(entry.answer,/凸缘/);
  }
  assert.equal((await m.cx.result('ﬂange')).source,'flange');
  assert.equal(words.single('oﬃce'),'office');
  assert.equal(words.single('in\u00advisible'),'invisible');
  assert.equal(words.single('ｂｏｏｋ'),'book');
  assert.equal(words.single("isn’t"),"isn't");
  assert.equal(words.single('ice‑cream'),'ice-cream');
  assert.equal(words.expand('flange effect','this ',' here'),null);
  assert.equal(words.hint(words.expand('flange','a ',' joint')),null);
  assert.equal(words.expand('effect','flange ',' today').word,'effect');
  assert.equal(m.calls.length,0);
});
test('A local-only word message cannot submit a sentence or a page context to a provider',async()=>{
  const m=mock(),message=(op,extra={})=>new Promise(resolve=>m.events.at(-1)({to:'worker',op,...extra},fixture,resolve));
  assert.equal((await message('ready')).protocol,2);
  assert.ok((await message('read',{value:'Phrase accidentally selected.',localOnly:true})).error);
  assert.equal((await message('read',{value:'ﬂange',localOnly:true})).type,'word');
  assert.equal(m.calls.length,0);
});
test('The popup accepts typed words, local phrases and one confirmed sentence via the actual worker protocol',async()=>{
  const m=mock({reply:{choices:[{finish_reason:'stop',message:{content:'鸟儿鸣唱。'}}]}}),nodes={};
  for(const [,id] of source('popup.html').matchAll(/ id="([^"]+)"/g))
    nodes[id]={append:noop,focus:noop,classList:{toggle:noop},setAttribute:noop,disabled:false,hidden:id==='book'||id==='answer'};
  const ports=[];
  function connect({name}){
    const sender={id:'example',url:extensionPage('popup.html')};
    const client={onDisconnect:{addListener:f=>client.disconnected=f},onMessage:{addListener:f=>client.receive=f},
      postMessage:data=>queueMicrotask(()=>worker.receive(data)),disconnect:()=>worker.disconnected?.()};
    const worker={sender,name,onDisconnect:{addListener:f=>worker.disconnected=f},onMessage:{addListener:f=>worker.receive=f},
      postMessage:data=>queueMicrotask(()=>client.receive(data)),disconnect:()=>client.disconnected?.()};
    ports.push(worker);for(const f of m.listeners)f(worker);
    return client;
  }
  const cx={...env(),createLightReadPlayer:()=>({stop:noop}),vault:{has:async()=>true,speech:{has:async()=>true}},
    window:{addEventListener:noop},document:{getElementById:k=>nodes[k]},
    chrome:{storage:{local:{get:async k=>k,getKeys:async()=>[]},onChanged:{addListener:noop}},runtime:{connect},commands:{getAll:async()=>[]}}};
  cx.LreadArt=popupArt;
  vm.runInNewContext(['words.js','client.js','voice-config.js','popup.js'].map(source).join('\n'),cx);
  await tick();
  const type=v=>{nodes.query.value=v;nodes.query.oninput()};
  const enter=()=>nodes.lookupForm.onsubmit({preventDefault:noop});
  type('flange');assert.equal(ports.length,0);await enter();assert.match(nodes.sense.textContent,/凸缘/);
  assert.match(nodes.phraseMeaning.textContent,/镶边/);assert.equal(m.calls.length,0);
  assert.equal(nodes.pair.hidden,false);assert.equal(nodes.pronounce.hidden,false);
  type('flange effect');assert.ok(nodes.pair.hidden&&nodes.pronounce.hidden);await enter();assert.match(nodes.sense.textContent,/镶边/);assert.equal(m.calls.length,0);
  type('Birds sing.');assert.equal(m.calls.length,0);await enter();
  assert.equal(nodes.sense.textContent,'鸟儿鸣唱。');assert.equal(m.calls.length,1);
  assert.equal(m.calls[0].body.messages.at(-1).content,'Birds sing.');
  type('the contact is alice@example.org');await enter();assert.equal(m.calls.length,1);
  nodes.online.checked=false;type('New sentence.');await enter();assert.equal(m.calls.length,1);
  assert.equal(m.posted.length,0);
});
test('An unacknowledged connection is retried, but a sent request is never replayed after disconnect',async()=>{
  const ports=[];
  const c=vm.createContext({...env(),chrome:{runtime:{connect(){
    const p={requests:[],disconnect:noop,onDisconnect:{addListener:f=>p.lost=f},
      onMessage:{addListener:f=>p.send=f},postMessage:m=>p.requests.push(m)};
    ports.push(p);return p;
  }}}});
  const client=vm.runInContext(source('client.js')+'\ncreateLightReadText()',c);
  const task=client.read('Test words.',false,false,noop);
  assert.equal(ports[0].requests.length,0);ports[0].lost();
  assert.equal(ports.length,2);ports[0].send({ready:true});assert.equal(ports[0].requests.length,0);
  ports[1].send({ready:true});ports[1].send({ready:true});assert.equal(ports[1].requests.length,1);
  ports[1].lost();assert.match((await task).error,/中断/);assert.equal(ports.length,2);
  const wait=client.read('Different text.',false,false,noop);
  client.close();assert.ok((await wait).hide);ports[2].send({ready:true});assert.equal(ports[2].requests.length,0);
});
test('A tight coloured selection discards its margin and plain images keep their full crop',()=>{
  const c=vm.createContext({...env(),chrome:{runtime:{id:'example',getURL:extensionPage,onMessage:{addListener:noop}}}});
  vm.runInContext(source('offscreen.js'),c);
  const pix=new Uint8ClampedArray(63*35*4).fill(255);
  assert.equal(c.highlightBounds(pix,63,35),undefined);
  for(let y=1;y<34;y++)for(let x=1;x<62;x++)if(x%6||y<9||y>26)pix.set([64,0,255,255],(y*63+x)*4);
  assert.deepEqual({...c.highlightBounds(pix,63,35)},{left:1,top:1,width:61,height:33});
  c.enhance(pix);assert.ok(pix[(63+1)*4]>=235);assert.equal(pix[(63*16+6)*4],0);
});
test('DeepSeek connection failures surface the category and leave the local dictionary usable',async()=>{
  for(const [status,label] of [[401,/密钥/],[402,/余额/],[429,/频繁/],[503,/繁忙/]]){
    const m=mock({route:async()=>({status,ok:false})});
    const res=await m.cx.result('Read this.');
    assert.ok(res.error.includes(String(status)));assert.match(res.error,label);
    assert.equal((await m.cx.result('flange')).type,'word');assert.equal(m.calls.length,1);
  }
});

test('The public edition uses six articles with distinct target sets and round-trips every blank',()=>{
  const m=mock(),core=vmget(m,'LreadCore'),stories=vmget(m,source('reader-data.js')+'\nLreadLibrary');
  assert.equal(stories.length,6);assert.equal(new Set(stories.flatMap(x=>x.words)).size,48);
  for(const item of stories){
    const result=core.parse(item,item.words);
    assert.equal(result.gloss.length,8);
    const answers=core.cloze(item);
    assert.equal(answers.length,8);
    assert.ok(core.grade(item,answers.map(w=>w.toUpperCase())).every(r=>r.correct));
    assert.ok(core.grade(item,[]).every(r=>!r.correct));
    assert.throws(()=>core.parse({...item,question:'<script>fake</script>'},item.words));
    assert.throws(()=>core.parse(item,[...item.words.slice(0,-1),'qzxyzzq']));
  }
});
test('The reading card uses the clicked occurrence, including hyphenated text and typographic apostrophes',()=>{
  const text='A delay can change the tone. As the delay changes, the sound shifts! Is it a delay?';
  for(const segment of [vmget(mock(),'LreadCore.sentenceAt'),
      vm.runInNewContext(source('study-core.js')+'\nLreadCore.sentenceAt',{Intl:{}})]){
    assert.equal(segment(text,text.indexOf('delay')),'A delay can change the tone.');
    assert.equal(segment(text,text.indexOf('delay',5)),'As the delay changes, the sound shifts!');
    assert.equal(segment(text,text.lastIndexOf('delay')),'Is it a delay?');
    const line='Noise falls. Don’t clip the high-frequency signal. Listen again.';
    assert.equal(segment(line,line.indexOf('high-frequency')),'Don’t clip the high-frequency signal.');
  }
});
test('Aggregate totals are not per-word labels, even with a partially identified full book',()=>{
  const e=vmget(mock(),'LreadExam'),seed={title:'Example',date:'2026-01-01',total:6,learned:3,known:['grain','seam']};
  const first=e.resolve(seed);
  assert.equal(first.percentage,'50.00%');assert.equal(first.items.size,2);assert.equal(first.left,3);
  assert.equal(first.groups.fresh.length,0);assert.equal(first.items.get('missing'),undefined);
  const list=e.parseFile('word,status\ngrain,已背\nseam,已背\nthread,\nflange,\nsound,\nprint,');
  const missing=e.resolve(seed,{rows:list});
  assert.equal(missing.groups.pending.length,4);assert.equal(missing.groups.fresh.length,0);
  const done=e.resolve(seed,{rows:e.merge(list,[['print','seen']])});
  assert.equal(done.groups.pending.length,0);assert.equal(done.groups.fresh.length,3);
  assert.equal(done.items.get('sound'),'fresh');
  const reverse=e.resolve(seed,{rows:e.merge(list,e.parseFile('sound\nflange\nthread','fresh'))});
  assert.equal(reverse.items.get('print'),'seen');
  assert.equal(e.resolve(seed,{rows:e.parseFile('thread\nprint,已背')}).items.get('thread'),'pending');
});
test('Import accepts local English and Chinese formats, rejects ambiguous or unsafe entries and preserves old data',()=>{
  const e=vmget(mock(),'LreadExam');
  const a=e.parseFile('\uFEFF单词\t学习状态\r\nSand\t已学\r\nsand\t已背\r\nwell-known\t未学\r\n');
  assert.deepEqual(Array.from(a,r=>r.join('=')),['sand=seen','well-known=fresh']);
  assert.equal(e.parseFile('word\nprint\nflange').length,3);
  const b=e.parseFile('[{"word":"frame","learned":false},{"word":"sand","learned":true}]');
  assert.equal(e.merge(a,b).length,3);
  for(const file of ['word,status\nsand,也许','"sample",未知','grain,已背\ngrain,未背','<img src=x>','{"foo":"bar"}','', '123', '["<svg>"]']){
    assert.throws(()=>e.parseFile(file));
  }
  assert.throws(()=>e.merge(a,[['sand','fresh']]));
  assert.equal(a[0][1],'seen');
  const seed={title:'A',date:'2026-02-01',total:4,learned:2,known:['sand']};
  assert.throws(()=>e.resolve(seed,{title:'Other',rows:a}));
  assert.throws(()=>e.resolve(seed,{rows:e.parseFile('grain\nprint','seen')}));
  assert.throws(()=>e.resolve(seed,{rows:e.parseFile('sand','fresh')}));
  const old=e.resolve(seed,{rows:a,date:'2026-02-01',learned:1,title:'A'});
  assert.equal(old.items.get('well-known'),'pending');
  assert.equal(e.resolve(null,{rows:e.parseFile('grain\nsand')}).left,0);
});
const askWorker=(m,msg,sender)=>new Promise(resolve=>{
  if(!m.events.at(-1)({to:'worker',...msg},sender,resolve))resolve(undefined);
});
test('Website receives an expiring one-use invitation scoped to the requesting tab, never the roster',async()=>{
  const m=mock({pref:{lreadExamV1:{rows:[['grain','seen'],['thread','fresh']]}}});
  const owner={...fixture,url:'https://wuliaoplus.fun/lightread/'};
  const inner={...fixture,url:extensionPage('study.html'),frameId:3};
  const open=sender=>askWorker(m,{op:'localReader'},sender);
  const verify=(data,sender=inner)=>askWorker(m,{op:'verifyReader',ticket:data.ticket},sender);
  assert.equal((await open(fixture)).unsupported,true);
  assert.equal((await open({...owner,url:'https://wuliaoplus.fun/lightreadx/'})).unsupported,true);
  assert.equal((await open({...owner,url:'https://wuliaoplus.fun.invalid/lightread/'})).unsupported,true);
  const r=await open(owner);
  assert.deepEqual(Object.keys(r),['ticket']);
  assert.equal((await verify(r)).valid,true);
  assert.equal((await verify(r)).valid,false);
  assert.equal((await verify(await open(owner),{...inner,tab:{id:9}})).valid,false);
  const stale=await open(owner);vmget(m,'invitations').get(stale.ticket).until=0;
  assert.equal((await verify(stale)).valid,false);
  assert.equal((await askWorker(m,{op:'examWord',word:'Grain'},fixture)).status,'已背');
  assert.equal((await askWorker(m,{op:'examWord',word:'thread'},fixture)).status,'未背');
  assert.equal((await askWorker(m,{op:'examWord',word:'missing'},fixture)).status,'');
  assert.equal(m.calls.length,0);
  assert.deepEqual(JSON.parse(source('manifest.json')).web_accessible_resources,[{resources:['study.html'],matches:['https://wuliaoplus.fun/*']}]);
});
test('No paid story generation in a frame, a web page or from unvalidated input',async()=>{
  const m=mock(),stories=vmget(m,source('reader-data.js')+'\nLreadLibrary');
  const article=stories[0],key=article.key;
  const inner={...fixture,url:extensionPage('study.html'),frameId:4},top={...inner,frameId:0};
  const request={op:'story',key,words:article.words};
  assert.equal((await askWorker(m,request,inner)).unsupported,true);
  assert.equal((await askWorker(m,request,fixture)).unsupported,true);
  assert.equal((await askWorker(m,{...request,key:'toString'},top)).unsupported,true);
  assert.ok((await askWorker(m,{...request,words:['example','EXAMPLE']},top)).error);
  assert.equal(m.calls.length,0);
  const tabs=[];
  m.cx.chrome.tabs={create:async item=>tabs.push(item)};
  assert.equal((await askWorker(m,{op:'openCompose',words:['grain']},inner)).ok,true);
  assert.equal(tabs.length,1);assert.ok(!tabs[0].url.includes('grain'));
  const ticket=tabs[0].url.split('#')[1];
  const q={op:'takeDraft',ticket};
  assert.equal((await askWorker(m,q,inner)).unsupported,true);
  assert.equal((await askWorker(m,q,top)).words[0],'grain');
  assert.equal((await askWorker(m,q,top)).words,null);
  assert.equal(m.calls.length,0);
  const ok=mock({reply:{choices:[{message:{content:JSON.stringify(article)},finish_reason:'stop'}]}});
  const out=await askWorker(ok,request,top);
  assert.equal(out.result?.gloss.length,8);assert.equal(ok.calls.length,1);
});
test('The rising ASCII strip covers tall results, draws again only on growth and releases its observer',()=>{
  let height=243,draws=0,attached=0,watch=null,strip,canvas;
  const fake={fillText:noop,strokeText:noop,drawImage(){draws++}};
  const cx=vm.createContext({
    devicePixelRatio:1,
    ResizeObserver:class {constructor(fn){watch=fn}observe(){attached++}disconnect(){attached--}},
    document:{createElement:()=>({getContext:()=>fake,setAttribute:noop,style:{},
      append(n){canvas=n},getBoundingClientRect:()=>({height:232})})}
  });
  const art=vm.runInContext(source('selection-art.js')+'\nLreadSelection',cx);
  const root={append(n){strip=n},clientWidth:496,get clientHeight(){return height},isConnected:true};
  const stop=art.scatter(root);
  assert.equal(attached,1);assert.equal(strip.className,'ascend');
  assert.equal(canvas.style.height,'300%');assert.equal(draws,3);
  watch();assert.equal(draws,3);height=996;watch();assert.equal(canvas.style.height,'600%');
  assert.match(art.style,/animation:lreadRise [\d.]+s linear infinite/);
  assert.match(art.style,/translate3d\(0,-100%,0\)/);
  assert.match(art.style,/\.paused \.ascend/);
  assert.match(art.style,/prefers-reduced-motion/);
  stop();assert.equal(attached,0);
});

test('The word and sentence cards share a validated local theme and do not need a provider',async()=>{
  for(const [pref,expected] of [[undefined,'mix'],['print','print'],['graph','graph'],['mix','mix'],['invalid','mix'],[{},'mix']]){
    const m=mock({pref:{cardStyle:pref}}),send=m.events.at(-1);
    const ask=op=>new Promise(resolve=>send({to:'worker',...op},fixture,resolve));
    const local=m.cx.chrome.storage.local,read=local.get;
    let reads=0;
    local.get=async query=>{reads++;return read(query)};
    const word=await ask({op:'read',value:'flange',localOnly:true,quick:true});
    assert.equal(word.cardStyle,expected);
    assert.equal(reads,1);
    assert.equal(word.cardGlass,true);
    assert.deepEqual(structuredClone(await ask({op:'cardAppearance'})),{cardStyle:expected,cardGlass:true});
    assert.equal(m.calls.length,0);
  }
});

test('Glass is independent of print style, stays local and does not add a lookup round trip',async()=>{
  for(const pref of [true,false,'false',null,{}]){
    const m=mock({pref:{cardStyle:'print',cardGlass:pref,online:false,unrelated:'keep local'}}),send=m.events.at(-1);
    const ask=op=>new Promise(resolve=>send({to:'worker',...op},fixture,resolve));
    const appearance={cardStyle:'print',cardGlass:pref!==false};
    assert.deepEqual(structuredClone(await ask({op:'cardAppearance'})),appearance);
    const word=await ask({op:'read',value:'flange',localOnly:true,quick:true});
    assert.equal(word.cardGlass,appearance.cardGlass);
    assert.equal(word.cardStyle,'print');
    assert.equal('unrelated' in word,false);
    const normal=await m.cx.result('window');
    assert.equal('cardGlass' in normal,false);
    assert.equal(m.calls.length,0);
  }
});

test('The popup restores the last saved grid if a change fails and writes no other settings',async()=>{
  const elements=Object.fromEntries([...source('popup.html').matchAll(/ id="([^"]+)"/g)].map(([,id])=>
    [id,{append:noop,setAttribute:noop,hidden:id==='book'||id==='answer'}]));
  let fail=false;
  const saved=[];
  const cx={...env(),createLightReadPlayer:()=>({stop:noop}),LreadArt:popupArt,
    vault:{has:async()=>false,speech:{has:async()=>false}},window:{addEventListener:noop},
    document:{getElementById:id=>elements[id]},
    chrome:{storage:{local:{get:async d=>d.cardStyle?{...d,cardStyle:'graph'}:d,getKeys:async()=>[],
      set:async d=>{if(fail)throw Error();saved.push(structuredClone(d))}},onChanged:{addListener:noop}},
      runtime:{id:'example'},tabs:{},commands:{getAll:async()=>[]}}};
  vm.runInNewContext(['words.js','client.js','voice-config.js','popup.js'].map(source).join('\n'),cx);
  await tick();
  const el=elements.cardStyle;
  assert.equal(el.value,'graph');
  el.value='print';await el.onchange();
  fail=true;el.value='mix';await el.onchange();
  assert.equal(el.value,'print');assert.equal(el.disabled,false);
  assert.deepEqual(saved,[{cardStyle:'print'}]);assert.match(elements.message.textContent,/未保存/);
  const glass=elements.cardGlass;
  assert.equal(glass.checked,true);
  fail=false;glass.checked=false;await glass.onchange();
  assert.equal(el.value,'print');assert.equal(glass.checked,false);
  fail=true;glass.checked=true;await glass.onchange();
  assert.equal(glass.checked,false);assert.equal(glass.disabled,false);
  assert.deepEqual(saved,[{cardStyle:'print'},{cardGlass:false}]);
  assert.match(elements.message.textContent,/未保存/);
});

test('The mesh is a seamless loop and its motion can be stopped and released',()=>{
  const motions=[],paths=[];
  const cx=vm.createContext({CSS:{supports:()=>true},document:{createElementNS:()=>({
    setAttribute:noop,append:noop,
    animate(keys,opts){
      paths.push(keys);
      assert.equal(opts.iterations,Infinity);
      const job={currentTime:5,play(){this.playing=true},pause(){this.playing=false},cancel(){this.cancelled=true}};
      motions.push(job);return job;
    }
  })}});
  const art=vm.runInContext(source('selection-art.js')+'\nLreadSelection',cx);
  const wash={append:noop,getAnimations:()=>motions};
  art.surface(wash,true,true);art.surface(wash,false,true);
  assert.equal(motions.length,3);
  for(const frames of paths){
    assert.equal(frames[0].d,frames.at(-1).d);
    assert.notEqual(frames[0].d,frames[1].d);
    assert.ok(frames.every(f=>!f.d.includes('NaN')&&f.d.split('C').length===frames[0].d.split('C').length));
  }
  assert.ok(motions.every(m=>!m.playing));
  art.setPaused(wash,false);assert.ok(motions.every(m=>m.playing));
  art.setPaused(wash,true);assert.ok(motions.every(m=>!m.playing&&m.currentTime===5));
  art.release(wash);assert.ok(motions.every(m=>m.cancelled));
});

test('Edge and Ego Lite open the correct browser settings without extra permissions',async()=>{
  for(const [nav,scheme] of [
    [{userAgentData:{brands:[{brand:'Microsoft Edge'}]}},'edge'],
    [{userAgent:'Chrome/159.0 Edg/159.0'},'edge'],
    [{userAgent:'Chrome/159.0'},'chrome'],
    [undefined,'chrome']
  ]){
    const opened=[];
    const elements=Object.fromEntries([...source('popup.html').matchAll(/ id="([^"]+)"/g)].map(([,id])=>
      [id,{append:noop,setAttribute:noop,hidden:id==='book'||id==='answer'}]));
    const cx={...env(),navigator:nav,createLightReadPlayer:()=>({stop:noop}),
      vault:{has:async()=>false,speech:{has:async()=>false}},window:{addEventListener:noop},
      document:{getElementById:id=>elements[id]},
      chrome:{storage:{local:{get:async d=>d,getKeys:async()=>[]},onChanged:{addListener:noop}},
        runtime:{id:'example'},tabs:{create:async({url})=>opened.push(url)},
        commands:{getAll:async()=>[{name:'read-box',shortcut:'Ctrl+Shift+Q'}]}}};
    cx.LreadArt=popupArt;
    vm.runInNewContext(['words.js','client.js','voice-config.js','popup.js'].map(source).join('\n'),cx);
    await tick();
    assert.equal(elements.keyLabel.textContent,'Ctrl+Shift+Q');
    await elements.manageSite.onclick();await elements.setShortcut.onclick();
    assert.deepEqual(opened,[scheme+'://extensions/?id=example',scheme+'://extensions/shortcuts']);
    cx.chrome.tabs.create=async()=>{throw Error('blocked')};
    await elements.setShortcut.onclick();
    assert.ok(elements.message.textContent.includes(scheme+'://extensions/shortcuts'));
  }
});
test('Alt+Q fallback respects the assigned shortcut and the extension switch',async()=>{
  const m=mock(),ask=()=>new Promise(resolve=>m.events.at(-1)({to:'worker',op:'allowBox'},fixture,resolve));
  for(const shortcut of ['Alt+Q','Ctrl+Shift+U','']){
    m.cx.chrome.commands.getAll=async()=>[{name:'read-box',shortcut}];
    assert.equal(await ask(),shortcut==='Alt+Q');
  }
  m.cx.chrome.commands.getAll=async()=>{throw Error('not available')};
  assert.equal(await ask(),false);
  m.prefs.enabled=false;m.cx.chrome.commands.getAll=async()=>[{name:'read-box',shortcut:'Alt+Q'}];
  assert.equal(await ask(),false);
  assert.equal(m.calls.length,0);
});

test('Only a deliberate popup headword action speaks a single English word instead of the demo sentence',async t=>{
  const m=mock();t.after(m.api.reset);
  const speak=(text,lang='en')=>{
    const client=m.port({id:'example',url:extensionPage('popup.html')});
    client.play(text,lang,undefined,true);return client;
  };
  for(const [text,lang] of [['two words'],[''],['a'.repeat(66)],['name@example.org'],['hello','zh']]){
    const call=speak(text,lang);await tick();
    assert.equal(call.responses.at(-1).state,'error');
  }
  assert.equal(m.calls.length,0);
  speak('flange');await tick();
  assert.equal(m.calls.length,1);
  assert.equal(m.calls[0].body.text,'flange');
  assert.equal(m.calls[0].body.language_boost,'English');
});

const updateKey='lreadUpdatesV1',updateAlarm='lread.checkUpdates';
const updateRoot='https://github.com/Leebackto2005/LightRead/releases/';
function published(v='1.10.0'){
  return {tag_name:'v'+v,draft:false,prerelease:false,html_url:updateRoot+'tag/v'+v,
    assets:[{name:'Lread.zip',state:'uploaded',size:1234,browser_download_url:updateRoot+'download/v'+v+'/Lread.zip'}]};
}
function updateMock(current='1.9.9',saved={}){
  const m={current,now:1800000000000,saved,calls:[],badge:'',alarms:new Map(),result:()=>Response.json(published())};
  const event=k=>({addListener:cb=>{m[k]=cb}});
  const chrome={
    runtime:{getManifest:()=>({version:m.current,action:{default_title:'Lread'}}),
      onStartup:event('startup'),onInstalled:event('installed')},
    alarms:{onAlarm:event('alarm'),get:async k=>m.alarms.get(k),
      clear:async k=>m.alarms.delete(k),create:async(k,a)=>m.alarms.set(k,{name:k,scheduledTime:a.when})},
    action:{setBadgeText:async({text})=>{m.badge=text},setBadgeBackgroundColor:async()=>{},
      setTitle:async({title})=>{m.title=title}},
    storage:{local:{get:async k=>({[k]:structuredClone(m.saved)}),
      set:async data=>{m.saved=structuredClone(data[updateKey])}}}
  };
  const provider=vm.runInNewContext(source('updates.js')+'\nLreadUpdates',{
    ...env(),chrome,Date:class extends Date{static now(){return m.now}},
    fetch:async(url,options)=>{m.calls.push({url,options});return m.result(options)}
  });
  m.start=provider.start;
  m.run=(action,params)=>provider.command({action,...params});
  m.minutes=()=>Math.round((m.alarms.get(updateAlarm).scheduledTime-m.now)/60000);
  m.fire=async()=>{
    const a=m.alarms.get(updateAlarm);
    m.now=a.scheduledTime;m.alarms.delete(updateAlarm);m.alarm(a);await tick();
  };
  return m;
}
test('Update checks use one anonymous GitHub request and compare version components numerically',async()=>{
  const m=updateMock();
  const [a,b]=await Promise.all([m.run('check'),m.run('check')]);
  assert.deepEqual(a,b);assert.equal(m.calls.length,1);
  const {url,options}=m.calls[0];
  assert.equal(url,'https://api.github.com/repos/Leebackto2005/LightRead/releases/latest');
  assert.equal(options.credentials,'omit');assert.equal(options.referrerPolicy,'no-referrer');
  assert.equal(options.redirect,'error');assert.equal(options.body,undefined);assert.equal(options.headers,undefined);
  assert.equal(a.available,true);assert.equal(a.url,updateRoot+'download/v1.10.0/Lread.zip');
  assert.equal(a.notes,updateRoot+'tag/v1.10.0');assert.equal(m.badge,'新');assert.equal(m.minutes(),360);
  for(const current of ['1.10.0','1.10.1','2.0.0']){
    m.current=current;
    const s=await m.run('check');
    assert.equal(s.available,false);assert.equal(s.url,'');assert.equal(m.badge,'');assert.equal(m.title,'Lread');
  }
});
test('Private, partial or foreign release assets never yield a download URL',async()=>{
  const m=updateMock();
  for(const change of [
    x=>x.draft=true,x=>x.prerelease=true,x=>x.tag_name='v1.11.0',x=>x.html_url='https://example.org/',
    x=>x.assets=[],x=>x.assets.push(x.assets[0]),x=>x.assets[0].state='new',x=>x.assets[0].size=0,
    x=>x.assets[0].browser_download_url='https://example.org/Lread.zip',
    x=>x.assets[0].browser_download_url+='?redirect=other',x=>x.assets[0].name='Source code.zip',
    ...['1.10.1-beta','1.10','1.11.2.3','01.10.0','70000.0.0','1.10.2/../other'].map(v=>x=>Object.assign(x,published(v)))
  ]){
    const data=published();change(data);m.result=()=>Response.json(data);
    const r=await m.run('check');
    assert.equal(r.error,'release');assert.equal(r.url,'');assert.equal(m.badge,'');
  }
  m.result=()=>Response.json(published());await m.run('check');
  m.result=()=>new Response(null,{status:404});
  assert.equal((await m.run('check')).available,false);assert.equal(m.badge,'');
});
test('Overlapping install/startup, unrelated alarms and worker restarts respect the persisted schedule',async()=>{
  const m=updateMock();m.start();m.installed();m.startup();await tick();
  assert.equal(m.calls.length,1);assert.equal(m.alarms.size,1);assert.equal(m.minutes(),360);
  m.now+=60000;m.alarm({name:'unrelated'});m.startup();await tick();
  assert.equal(m.calls.length,1);assert.equal(m.minutes(),359);
  const restart=updateMock(m.current,m.saved);restart.now=m.now;restart.start();await tick();
  assert.equal(restart.calls.length,0);assert.equal(restart.minutes(),359);assert.equal(restart.badge,'新');
  await restart.fire();assert.equal(restart.calls.length,1);assert.equal(restart.minutes(),360);
  restart.current='1.10.0';restart.installed();await tick();
  assert.equal(restart.badge,'');assert.equal(restart.calls.length,1);
});
test('Skip applies to the exact release only and manual checks still return its download',async()=>{
  const m=updateMock();await m.run('check');
  assert.equal((await m.run('skip',{version:'1.9.5'})).skipped,false);
  await m.run('skip',{version:'1.10.0'});assert.equal(m.badge,'');
  const reboot=updateMock(m.current,m.saved);reboot.start();await tick();
  const s=await reboot.run('check');
  assert.equal(s.skipped,true);assert.ok(s.url);assert.equal(reboot.badge,'');
  reboot.result=()=>Response.json(published('1.10.1'));await reboot.fire();
  assert.equal(reboot.badge,'新');assert.equal(reboot.saved.skip,'');assert.equal(reboot.saved.latest,'1.10.1');
});
test('Disabling checks cancels in-flight background work, clears alarms and keeps manual checks available',async()=>{
  const m=updateMock();
  m.result=({signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Error())));
  m.start();await tick();
  assert.equal(m.calls.length,1);await m.run('automatic',{enabled:false});await tick();
  assert.ok(m.calls[0].options.signal.aborted);assert.equal(m.alarms.size,0);assert.equal(m.saved.error,'');
  m.startup();m.installed();await tick();assert.equal(m.calls.length,1);
  m.result=()=>Response.json(published());
  assert.equal((await m.run('check')).available,true);
  assert.equal(m.badge,'');assert.equal(m.alarms.size,0);assert.equal(m.saved.enabled,false);
  await m.run('automatic',{enabled:true});await tick();
  assert.equal(m.badge,'新');assert.equal(m.minutes(),360);assert.equal(m.calls.length,2);
});
test('Network failures retry with backoff, keep a verified update, and recover on success',async()=>{
  const m=updateMock();m.start();await tick();
  const old=m.saved.checkedAt;m.result=()=>{throw Error('offline')};
  for(const minutes of [15,30,60,120,240,360,360]){
    await m.fire();assert.equal(m.minutes(),minutes);assert.equal(m.saved.checkedAt,old);
    assert.equal(m.saved.error,'network');assert.equal(m.badge,'新');
    assert.equal((await m.run('status')).url,updateRoot+'download/v1.10.0/Lread.zip');
  }
  m.result=()=>Response.json(published('1.10.2'));await m.fire();
  assert.equal(m.saved.failures,0);assert.equal(m.saved.error,'');assert.equal(m.saved.latest,'1.10.2');
});
test('GitHub rate limits block both manual and scheduled requests until the retry window',async()=>{
  for(const status of [403,429]){
    const m=updateMock();m.start();
    const reset=(m.now+2400000)/1000;
    m.result=()=>new Response(null,{status,headers:status===403?
      {'x-ratelimit-remaining':'0','x-ratelimit-reset':String(reset)}:{'retry-after':'2400'}});
    await tick();assert.equal(m.minutes(),40);
    assert.equal((await m.run('check')).error,'limited');assert.equal(m.calls.length,1);
    m.result=()=>Response.json(published());await m.fire();assert.equal(m.calls.length,2);
    assert.equal(m.saved.retryAt,0);assert.equal(m.minutes(),360);
  }
});
test('Only Lread popup messages can manage updates or initiate a manual check',async()=>{
  const m=mock();m.cx.chrome.runtime.getManifest=()=>({version:'1.9.9',action:{default_title:'Lread'}});
  const msg={op:'updates',action:'automatic',enabled:false};
  for(const sender of [fixture,{...fixture,url:extensionPage('study.html')},{...fixture,url:extensionPage('options.html')}]){
    assert.equal((await askWorker(m,msg,sender)).unsupported,true);
    assert.equal((await askWorker(m,{...msg,action:'check'},sender)).unsupported,true);
  }
  assert.equal(m.prefs[updateKey],undefined);assert.equal(m.calls.length,0);
  const popup={id:'example',url:extensionPage('popup.html')};
  assert.equal((await askWorker(m,msg,popup)).enabled,false);assert.equal(m.prefs[updateKey].enabled,false);
  assert.equal((await askWorker(m,{...msg,action:'status'},popup)).current,'1.9.9');
});
test('Block and page shortcuts respect unassigned keys, remapping and pause',async()=>{
  const m=mock(),manifest=JSON.parse(source('manifest.json'));
  for(const [cmd,key] of [['read-block','Alt+S'],['read-page','Alt+A']]){
    assert.equal(manifest.commands[cmd].suggested_key.default,key);
    for(const shortcut of ['',key,'Ctrl+Shift+X']){
      m.cx.chrome.commands.getAll=async()=>[{name:cmd,shortcut}];
      assert.equal(await askWorker(m,{op:'allowMode',cmd},fixture),shortcut===key);
    }
  }
  m.prefs.enabled=false;
  assert.ok((await askWorker(m,{op:'canTranslate'},fixture)).error);
  assert.equal(m.calls.length,0);
});
test('Only popup can dispatch translation commands, always to the top frame',async()=>{
  const m=mock(),sent=[];
  m.cx.chrome.tabs={query:async()=>[{id:7}],sendMessage:async(id,msg,opts)=>{
    sent.push([id,msg.cmd,opts.frameId]);return true;
  }};
  const msg={op:'pageMode',cmd:'read-page'},popup={id:'example',url:extensionPage('popup.html')};
  assert.equal((await askWorker(m,msg,fixture)).unsupported,true);
  assert.equal(await askWorker(m,{...msg,cmd:'other'},popup),false);
  assert.equal(await askWorker(m,msg,popup),true);
  assert.deepEqual(sent,[[7,'read-page',0]]);
});
test('Long paragraph splitting preserves English text within provider limits',()=>{
  const chunks=vm.runInNewContext(source('bilingual.js').replace('  function layer(p){','  return chunks;function layer(p){')+'\ncreateLreadBilingual({})',{});
  const text='A paragraph can span several lines. '.repeat(105).trim();
  const parts=chunks(text);
  assert.ok(parts.length>2&&parts.every(p=>p.length<=1200));
  assert.equal(parts.join(' '),text);
});
