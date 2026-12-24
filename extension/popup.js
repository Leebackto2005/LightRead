const $=id=>document.getElementById(id);
$('brand').append(LreadArt.brand());
$('searchIcon').append(LreadArt.icon('search'));
$('settingsIcon').append(LreadArt.icon('tune'));
$('chevron').append(LreadArt.icon('right'));
const say=s=>$('message').textContent=s;
const ask=op=>chrome.runtime.sendMessage({to:'worker',op});
const preview=createLightReadPlayer();
let configured=false;
let voice=VoiceConfig.defaults;
async function showVoice(){
  voice=await VoiceConfig.load();
  $('voiceName').textContent=voice.voiceName;
  $('voiceName').title=voice.voiceId;
  $('voiceModel').textContent='MiniMax · '+voice.model;
  $('listen').setAttribute('aria-label','试听'+voice.voiceName);
  update();
}
$('studyTab').onclick=async()=>{
  preview.stop();
  try{await chrome.tabs.create({url:chrome.runtime.getURL('study.html')})}
  catch{say('阅读页未能打开，请重新加载 Lread。')}
};
$('options').onclick=async()=>{
  preview.stop();
  try{await chrome.runtime.openOptionsPage()}
  catch{await chrome.tabs.create({url:chrome.runtime.getURL('options.html')})}
};
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area==='local'&&changes.speechProfile){preview.stop();showVoice()}
  if(area==='local'&&changes.cardStyle)theme.show(changes.cardStyle.newValue);
  if(area==='local'&&changes.cardGlass)glass.show(changes.cardGlass.newValue);
});
// Appearance changes never run the handler that stops live translation.
function appearanceSetting(key,property,normalize){
  const input=$(key);
  let saved;
  function show(value){
    saved=normalize(value);
    input[property]=saved;
  }
  input.onchange=async()=>{
    const value=normalize(input[property]);
    input.disabled=true;
    try{
      await chrome.storage.local.set({[key]:value});
      show(value);say('');
    }catch{
      show(saved);say('外观未保存，请重新选择。');
    }finally{input.disabled=false}
  };
  return {show,init(value){show(value);input.disabled=false}};
}
const theme=appearanceSetting('cardStyle','value',v=>v==='graph'||v==='print'?v:'mix');
const glass=appearanceSetting('cardGlass','checked',v=>v!==false);
// Edge and Ego Lite share the extension APIs, but expose different settings URLs.
function extensionSettings(nav=globalThis.navigator){
  const isEdge=nav?.userAgentData?.brands?.some(b=>b.brand==='Microsoft Edge')||
    /\bEdg\/\d+/i.test(nav?.userAgent||'');
  return (isEdge?'edge':'chrome')+'://extensions/';
}
async function openSettings(shortcuts){
  const url=extensionSettings()+(shortcuts?'shortcuts':'?id='+chrome.runtime.id);
  try{await chrome.tabs.create({url})}
  catch{say('请在地址栏打开 '+url)}
}
$('manageSite').onclick=()=>openSettings(false);
$('setShortcut').onclick=()=>openSettings(true);
// Diagnose missing content scripts without requesting any additional access.
// A connectivity check sends no text or URL to the service.
async function checkAccess(){
  if(!chrome.tabs?.query||!chrome.permissions?.contains)return;
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  if(!tab?.id||tab.url&&!/^https?:/.test(tab.url))return;
  const [all,connected]=await Promise.all([
    chrome.permissions.contains({origins:['http://*/*','https://*/*']}).catch(()=>null),
    chrome.tabs.sendMessage(tab.id,{op:'ping'},{frameId:0}).catch(()=>null)
  ]);
  if(connected?.version===chrome.runtime.getManifest().version)return;
  $('accessText').textContent=all===false
    ?'此页还未连接。要在每个普通网页直接划词，请检查网站访问是否为「在所有网站上」，然后刷新网页。'
    :'此页还未连接。升级后请刷新原网页，浏览器内置页面不支持划词。';
  $('access').hidden=false;
}
// Pasting and typing do not query anything. Only an explicit submit
// sends a sentence. A manual lookup requests one translation, no annotation.
const manual=createLightReadText();
let lookupId=0,spokenWord='';
$('pronounce').onclick=e=>{
  if(!e.isTrusted||!spokenWord||!$('enabled').checked)return;
  if(!configured||!$('speech').checked){
    tab('settings');$('speechConfig').open=!configured;
    say(configured?'请先打开「点击朗读」。':'请先设置 MiniMax 语音密钥。');
    return;
  }
  say('');
  preview.toggle('lookup',spokenWord,'en',(state,error)=>{
    const busy=state==='loading'||state==='playing';
    $('pronounce').setAttribute('aria-pressed',busy);
    $('pronounce').title=busy?'停止朗读':'朗读查询单词';
    $('pronounce').setAttribute('aria-label',$('pronounce').title);
    if(error)say(error);
  });
};
function dismiss(){
  ++lookupId;manual.close();
  if(spokenWord)preview.stop();
  spokenWord='';
  $('pronounce').hidden=true;$('pair').hidden=true;
  $('answerTitle').className='';
  $('phonetics').textContent=$('phrase').textContent=$('phraseMeaning').textContent=$('phraseNote').textContent='';
  $('answer').hidden=true;
  $('sense').textContent=$('answerTitle').textContent='';
  $('lookup').disabled=!$('enabled').checked;
}
$('dismissResult').onclick=dismiss;
$('query').oninput=dismiss;
$('query').onkeydown=e=>{if(e.key==='Escape')dismiss()};
$('lookupForm').onsubmit=async e=>{
  e.preventDefault();
  const value=LRWords.clean($('query').value).trim().replace(/\s+/g,' ');
  if(!value||!$('enabled').checked||$('lookup').disabled)return;
  dismiss();const id=lookupId;
  const display=(label,text)=>{
    if(id!==lookupId)return;
    $('answer').hidden=false;
    $('answerTitle').textContent=label;
    $('sense').textContent=text;
    $('definition').scrollTop=0;
  };
  if(value.length>1200)return display('请缩短输入','一次最多查询 1200 个字符。');
  const pair=LRWords.phrase(value);
  if(pair)return display('本地搭配 · '+pair.phrase,pair.meaning);
  const word=LRWords.single(value);
  if(!word&&!$('online').checked)return display('在线翻译已关闭','可以查单词，翻译句子请在设置中打开句子翻译。');
  $('lookup').disabled=true;
  display(word?'本地词典':'DeepSeek',word?'查询中…':'翻译中…');
  try{
    const answer=await manual.read(value,false,false,text=>display('DeepSeek',text));
    if(id!==lookupId)return;
    if(answer?.hide){dismiss();return}
    if(!answer?.answer)return display('未能完成查询',answer?.error||'请重试。');
    if(answer.type==='word'){
      const ipa=[answer.uk&&'英 /'+answer.uk+'/',answer.us&&'美 /'+answer.us+'/'].filter(Boolean).join('  ')||
        (answer.phone?'/'+answer.phone+'/':'');
      const extra=LRWords.example(answer.source);
      display(answer.source,answer.answer);
      $('answerTitle').className='headword';
      $('phonetics').textContent=ipa;
      spokenWord=answer.source;
      $('pronounce').hidden=false;
      if(extra){
        const [first,...details]=extra.meaning.split('。');
        $('phrase').textContent=extra.phrase;
        $('phraseMeaning').textContent=first;$('phraseNote').textContent=details.join('。');
        $('pair').hidden=false;
      }
    }else display('中文翻译 · DeepSeek',answer.answer);
  }finally{if(id===lookupId)$('lookup').disabled=false}
};
let words=[];
async function keyLabel(){
  const yes=await vault.has();
  $('keyState').textContent=yes?'已设置':'未设置';
  $('api').placeholder=yes?'输入新密钥可替换':'输入 DeepSeek API 密钥';
  $('test').disabled=$('forget').disabled=!yes;
  return yes;
}
function update(){
  $('state').textContent=$('enabled').checked?'划词即译':'已暂停';
  $('capture').disabled=$('query').disabled=!$('enabled').checked;
  for(const cmd of ['read-block','read-page'])if($(cmd))$(cmd).disabled=!$('enabled').checked;
  if(!$('enabled').checked)dismiss();
  else if($('answer').hidden)$('lookup').disabled=false;
  $('autoStudy').disabled=!$('online').checked;
  $('listen').disabled=!$('enabled').checked||!$('speech').checked||!configured;
  if($('listen').disabled)preview.stop();
  $('listen').title=!configured?'请先保存 MiniMax 语音密钥':'试听'+voice.voiceName;
}
let bookRevision=0,shown=0;
function moreWords(){
  const list=$('list');
  const chunk=document.createDocumentFragment();
  for(const [id,w] of words.slice(shown,shown+30)){
    const item=document.createElement('div'),head=document.createElement('div'),title=document.createElement('strong'),def=document.createElement('p'),del=document.createElement('button');
    item.className='item';head.className='word';title.textContent=w.word;def.textContent=w.meaning;del.className='remove';del.textContent='移除';
    del.onclick=async()=>{
      del.disabled=true;
      try{
        await chrome.storage.local.remove(id);
        if(!item.isConnected)return;
        words=words.filter(([key])=>key!==id);
        item.remove();shown--;
        $('count').textContent=words.length;
        if(!words.length||shown<10)drawWords();
      }catch{del.disabled=false;say('移除失败，请重试。')}
    };
    head.append(title,del);item.append(head,def);chunk.append(item);
    shown++;
  }
  list.append(chunk);
  $('moreWords').hidden=shown>=words.length;
}
function drawWords(){
  $('list').replaceChildren();shown=0;$('export').disabled=!words.length;
  if(!words.length)$('list').textContent='在划词卡右上角点击书签，就能收藏单词。';
  moreWords();
}
$('moreWords').onclick=moreWords;
async function entries(countOnly=false){
  const revision=++bookRevision;
  const local=chrome.storage.local;
  try{
    const all=typeof local.getKeys==='function'?null:await local.get(null);
    const ids=(all?Object.keys(all):await local.getKeys()).filter(k=>k.startsWith('word:'));
    if(revision!==bookRevision)return;
    $('count').textContent=ids.length;
    if(countOnly)return;
    const records=all||(ids.length?await local.get(ids):{});
    if(revision!==bookRevision)return;
    words=ids.filter(id=>records[id]).map(id=>[id,records[id]]).sort((a,b)=>b[1].at-a[1].at);
    $('count').textContent=words.length;
    drawWords();
  }catch{
    if(!countOnly&&revision===bookRevision)say('无法读取生词本，请重新打开Lread。');
  }
}
let lastTab='home';
function tab(next){
  const settings=next==='settings',book=next==='book';
  preview.stop();
  if(!settings)lastTab=next;
  $('book').hidden=!book;$('home').hidden=next!=='home';
  $('preferences').hidden=!settings;
  $('settings').setAttribute('aria-expanded',settings);
  $('settingsText').textContent=settings?'返回'+(lastTab==='home'?'查词':'生词本'):'设置与用量';
  for(const [id,active] of [['homeTab',next==='home'],['wordsTab',book]]){
    $(id).classList.toggle('on',active);$(id).setAttribute('aria-pressed',active);
  }
  if(!settings){$('api').value='';$('speechApi').value=''}
  say('');
  if(book){$('export').disabled=true;entries()}
  if(next==='home')$('query').focus();
}
$('homeTab').onclick=()=>tab('home');
$('wordsTab').onclick=()=>tab('book');
$('settings').onclick=()=>tab($('preferences').hidden?'settings':lastTab);
$('export').onclick=()=>{
  const csv=v=>'"'+v.replace(/^[=+@-]/,"'$&").replace(/"/g,'""')+'"';
  const s='\ufeff单词,释义\r\n'+words.map(([,w])=>[csv(w.word),csv(w.meaning)].join(',')).join('\r\n');
  const url=URL.createObjectURL(new Blob([s],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.download='Lread生词本.csv';a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
};
$('store').onclick=async()=>{
  try{
    await vault.set($('api').value.trim());$('api').value='';
    await ask('clear');await keyLabel();say('已保存在本机。可点击「测试翻译」验证。');
  }catch{say('请检查密钥格式，或重新打开Lread再试。')}
};
$('api').onkeydown=e=>{if(e.key==='Enter')$('store').click()};
$('forget').onclick=async()=>{
  await vault.clear();$('api').value='';await ask('clear');await keyLabel();say('已清除本机密钥。');
};
$('test').onclick=async()=>{
  $('test').disabled=true;say('正在验证翻译…');
  try{await ask('clear');const r=await ask('test');say(r.answer||r.error||'请开启Lread和在线翻译。')}
  catch{say('未能连接Lread服务。')}finally{$('test').disabled=false}
};
async function speechLabel(){
  configured=await vault.speech.has();
  $('speechKeyState').textContent=configured?'已设置':'未设置';
  $('speechApi').placeholder=configured?'输入新的 MiniMax 密钥':'输入 MiniMax API 密钥';
  $('forgetSpeech').disabled=!configured;
  update();
}
$('listen').onclick=e=>{
  if(!e.isTrusted)return;
  say('');
  preview.toggle('preview','','zh',(state,error)=>{
    const title=state==='playing'?'停止':state==='loading'?'取消':'试听';
    $('listen').textContent=title;
    $('listen').setAttribute('aria-label',title+voice.voiceName);
    $('listen').dataset.busy=String(state==='playing'||state==='loading');
    if(error)say(error);
  });
};
$('storeSpeech').onclick=async()=>{
  preview.stop();
  try{
    await vault.speech.set($('speechApi').value.trim());
    $('speechApi').value='';
    await ask('resetSpeech');
    await speechLabel();
    say('语音密钥已保存在本机。可以点击「试听」。');
  }catch{say('请确认输入的是 MiniMax 国内平台的 API 密钥。')}
};
$('speechApi').onkeydown=e=>{if(e.key==='Enter')$('storeSpeech').click()};
$('forgetSpeech').onclick=async()=>{
  preview.stop();
  await vault.speech.clear();$('speechApi').value='';
  await ask('resetSpeech');await speechLabel();say('本机语音密钥已清除，翻译密钥保持不变。');
};
window.addEventListener('pagehide',()=>{manual.close();preview.stop(true)});
$('capture').onclick=async()=>{if(await ask('start'))window.close();else say('请在普通网页上刷新一次，再试框选。')};
(async()=>{
  const {cardStyle,cardGlass,...prefs}=await chrome.storage.local.get({enabled:true,online:true,autoStudy:true,speech:true,cardStyle:'mix',cardGlass:true});
  theme.init(cardStyle);glass.init(cardGlass);
  for(const [k,v] of Object.entries(prefs)){
    $(k).checked=v;
    $(k).onchange=async()=>{
      await chrome.storage.local.set({[k]:$(k).checked});update();say('');
      if(k==='speech'){
        await ask('resetSpeech');
        if($(k).checked&&!configured)$('speechConfig').open=true;
        say('下次划选时生效。');return;
      }
      if(!$(k).checked&&k!=='autoStudy'){
        dismiss();await ask('clear');
        for(const tab of await chrome.tabs.query({}))chrome.tabs.sendMessage(tab.id,{op:'pause'}).catch(()=>{});
      }
    };
  }
  update();
  if(prefs.enabled)checkAccess().catch(()=>{});
  if($('book').hidden)entries(true);
  const [hasKey,commands]=await Promise.all([keyLabel(),chrome.commands.getAll().catch(()=>[]),speechLabel(),showVoice()]);
  if(!hasKey)$('config').open=true;
  const shortcut=commands.find(c=>c.name==='read-box')?.shortcut;
  $('keyLabel').textContent=shortcut||'未绑定';
  for(const [cmd,label] of [['read-block','blockKey'],['read-page','pageKey']]){
    if(!$(cmd))continue;
    $(label).textContent=commands.find(c=>c.name===cmd)?.shortcut||'未绑定';
    $(cmd).onclick=async()=>{
      if(await chrome.runtime.sendMessage({to:'worker',op:'pageMode',cmd}))window.close();
      else say('请刷新普通网页后再试。');
    };
  }
  $('setShortcut').textContent=shortcut?'更改快捷键':'设置快捷键';
})();
