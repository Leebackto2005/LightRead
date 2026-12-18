const $=id=>document.getElementById(id);
const say=s=>$('message').textContent=s;
const ask=op=>chrome.runtime.sendMessage({to:'worker',op});
const preview=createLightReadPlayer();
let configured=false;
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
  $('capture').disabled=!$('enabled').checked;
  $('autoStudy').disabled=!$('online').checked;
  $('listen').disabled=!$('enabled').checked||!$('speech').checked||!configured;
  if($('listen').disabled)preview.stop();
  $('listen').title=!configured?'请先保存 MiniMax 语音密钥':'试听温柔女教师';
}
async function entries(){
  const items=await chrome.storage.local.get(null);
  words=Object.entries(items).filter(([k])=>k.startsWith('word:')).sort((a,b)=>b[1].at-a[1].at);
  $('count').textContent=words.length;
  $('list').replaceChildren();$('export').disabled=!words.length;
  if(!words.length){$('list').textContent='在单词释义下方点「加入生词本」就能收藏。';return}
  for(const [id,w] of words){
    const item=document.createElement('div'),head=document.createElement('div'),title=document.createElement('strong'),def=document.createElement('p'),del=document.createElement('button');
    item.className='item';head.className='word';title.textContent=w.word;def.textContent=w.meaning;del.className='remove';del.textContent='移除';
    del.onclick=async()=>{await chrome.storage.local.remove(id);await entries()};
    head.append(title,del);item.append(head,def);$('list').append(item);
  }
}
function tab(book){
  preview.stop();
  $('book').hidden=!book;$('home').hidden=book;
  $('homeTab').classList.toggle('on',!book);$('wordsTab').classList.toggle('on',book);
  say('');if(book)entries();
}
$('homeTab').onclick=()=>tab(false);$('wordsTab').onclick=()=>tab(true);
$('export').onclick=()=>{
  const csv=v=>'"'+v.replace(/^[=+@-]/,"'$&").replace(/"/g,'""')+'"';
  const s='\ufeff单词,释义\r\n'+words.map(([,w])=>[csv(w.word),csv(w.meaning)].join(',')).join('\r\n');
  const url=URL.createObjectURL(new Blob([s],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.download='轻译生词本.csv';a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
};
$('store').onclick=async()=>{
  try{
    await vault.set($('api').value.trim());$('api').value='';
    await ask('clear');await keyLabel();say('已保存在本机。可点击「测试翻译」验证。');
  }catch{say('请检查密钥格式，或重新打开轻译再试。')}
};
$('api').onkeydown=e=>{if(e.key==='Enter')$('store').click()};
$('forget').onclick=async()=>{
  await vault.clear();$('api').value='';await ask('clear');await keyLabel();say('已清除本机密钥。');
};
$('test').onclick=async()=>{
  $('test').disabled=true;say('正在验证翻译…');
  try{await ask('clear');const r=await ask('test');say(r.answer||r.error||'请开启轻译和在线翻译。')}
  catch{say('未能连接轻译服务。')}finally{$('test').disabled=false}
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
    $('listen').setAttribute('aria-label',title+'温柔女教师');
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
window.addEventListener('pagehide',()=>preview.stop(true));
$('capture').onclick=async()=>{if(await ask('start'))window.close();else say('请在普通网页上刷新一次，再试框选。')};
(async()=>{
  const prefs=await chrome.storage.local.get({enabled:true,online:true,autoStudy:true,speech:true});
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
        await ask('clear');
        for(const tab of await chrome.tabs.query({}))chrome.tabs.sendMessage(tab.id,{op:'pause'}).catch(()=>{});
      }
    };
  }
  update();
  $('config').open=!await keyLabel();
  await speechLabel();
  const cmd=(await chrome.commands.getAll()).find(c=>c.name==='read-box');
  $('keyLabel').textContent=cmd?.shortcut||'拖动选区';
  await entries();
})();