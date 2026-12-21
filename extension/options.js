(()=>{
  'use strict';
  const $=id=>document.getElementById(id);
  $('brand').append(LreadArt.brand());
  const defaults=VoiceConfig.defaults;
  const presets=[
    [defaults.voiceId,defaults.voiceName],['female-chengshu','成熟女性'],['female-tianmei','甜美女性'],
    ['male-qn-qingse','青涩青年'],['Chinese (Mandarin)_News_Anchor','新闻女声'],
    ['English_Graceful_Lady','Graceful Lady'],['English_Trustworthy_Man','Trustworthy Man']
  ];
  const player=createLightReadPlayer(),params=['speed','vol','pitch'];
  const active=(id,value)=>$(id).setAttribute('aria-pressed',String(value));
  let voices=new Map(presets),saved,selected,manual=false,lang='zh',busy=false;
  let period='today',days={};
  function notice(text='',error=false){
    $('notice').textContent=text;
    $('notice').classList.toggle('error',error);
  }
  function draft(){
    const voiceId=manual?$('voiceId').value.trim():selected;
    const voiceName=voices.get(voiceId)||(voiceId===saved?.voiceId?saved.voiceName:voiceId);
    if(params.some(id=>!$(id+'Value').validity.valid))return null;
    const settings=Object.fromEntries(params.map(id=>[id,$(id+'Value').valueAsNumber]));
    return VoiceConfig.check({model:$('model').value,voiceId,voiceName,...settings});
  }
  function update(){
    const profile=draft(),dirty=JSON.stringify(profile)!==JSON.stringify(saved);
    $('price').textContent=$('model').value.endsWith('-hd')?'¥3.50 / 万字符':'¥2.00 / 万字符';
    $('chosen').textContent=manual?'手动输入 Voice ID':voices.get(selected)||selected;
    $('chosen').title=manual?'':selected;
    $('custom').hidden=!manual;
    $('status').textContent=dirty?'尚未保存':'当前设置已生效';
    $('status').classList.toggle('dirty',dirty);
    $('play').disabled=!profile||busy;
    $('save').disabled=!dirty||!profile||busy;
    const loud=profile?.vol>2;
    $('tip').classList.toggle('warn',!profile||loud);
    $('tip').textContent=!profile
      ?(manual&&!VoiceConfig.validId($('voiceId').value.trim())?'请填写有效的 Voice ID，勿填 API 密钥。':'语速 0.5–2，音量 0.01–10，音高为 −12 到 12 的整数。')
      :loud?'当前音量较高，建议调低后再试听。':'语速和音量以 1 为基准，音高 0 为原声。';
  }
  function edit(){
    player.stop();notice('');update();
  }
  function paint(id){
    const el=$(id);
    el.style.setProperty('--pos',100*(el.valueAsNumber-Number(el.min))/(el.max-el.min)+'%');
    el.setAttribute('aria-valuetext',el.value+(id==='pitch'?'':' 倍'));
  }
  function fill(profile){
    $('model').value=profile.model;
    manual=!voices.has(profile.voiceId);selected=profile.voiceId;
    $('voiceId').value=manual?profile.voiceId:'';
    for(const id of params){
      $(id).value=$(id+'Value').value=profile[id];paint(id);
    }
    edit();
  }
  for(const id of params){
    const slider=$(id),field=$(id+'Value');
    slider.oninput=()=>{field.value=slider.value;paint(id);edit()};
    field.oninput=()=>{
      if(field.validity.valid&&field.value!==''){slider.value=field.value;paint(id)}
      edit();
    };
  }
  for(const model of VoiceConfig.models)$('model').add(new Option(model,model));
  $('model').onchange=edit;
  $('voiceId').oninput=edit;
  let entries=[];
  function catalog(list,synced){
    const prior=selected&&voices.get(selected);
    voices=new Map([...presets,...list.map(v=>[v.voice_id,v.voice_name])]);
    for(const [id,name] of presets)if(voices.get(id)===id||id===defaults.voiceId)voices.set(id,name);
    if(!manual&&prior&&!voices.has(selected))voices.set(selected,prior);
    entries=[...voices].map(([id,name])=>({id,name,terms:(name+' '+id).toLowerCase()}));
    $('catalog').textContent=synced?voices.size+' 个音色可选，也可填 ID':'内置 '+voices.size+' 个音色，同步获取更多';
  }
  function menu(open){
    $('menu').hidden=!open;
    $('choose').setAttribute('aria-expanded',String(open));
    if(open){$('search').value='';filter();$('search').focus()}
  }
  function filter(){
    const q=$('search').value.trim().toLowerCase(),items=[];
    for(const entry of entries){
      const {id,name,terms}=entry;
      if(q&&!terms.includes(q))continue;
      if(!entry.button){
        const b=document.createElement('button');
        b.type='button';b.textContent=name;
        if(id!==name){const sub=document.createElement('small');sub.textContent=id;b.append(sub)}
        b.onclick=()=>{
          manual=false;selected=id;$('voiceId').value='';menu(false);edit();$('choose').focus();
        };
        entry.button=b;
      }
      entry.button.setAttribute('aria-pressed',String(!manual&&id===selected));
      items.push(entry.button);
    }
    $('choices').replaceChildren(...items);
    if(!items.length)$('choices').textContent='没有匹配的音色，可同步列表或手动输入。';
    $('choices').scrollTop=0;
  }
  $('choose').onclick=()=>menu($('menu').hidden);
  $('search').oninput=filter;
  $('search').onkeydown=e=>{
    if(e.isComposing)return;
    if(e.key==='Enter')$('choices').firstElementChild?.click();
    if(e.key==='ArrowDown'){e.preventDefault();$('choices').firstElementChild?.focus()}
  };
  $('picker').onkeydown=e=>{
    if(e.key==='Escape'){menu(false);$('choose').focus()}
  };
  for(const event of ['pointerdown','focusin'])document.addEventListener(event,e=>{
    if(!$('menu').hidden&&!$('picker').contains(e.target))menu(false);
  });
  $('manual').onclick=()=>{manual=true;menu(false);edit();$('voiceId').focus()};
  $('sync').onclick=async()=>{
    $('sync').disabled=true;$('sync').textContent='同步中…';menu(false);
    try{
      const result=await chrome.runtime.sendMessage({to:'worker',op:'voices'});
      if(!result?.ok)return notice(result?.error||'同步失败，请重新打开设置页。',true);
      const list=VoiceConfig.voices(result.voices);
      await chrome.storage.local.set({systemVoices:list});
      catalog(list,true);update();if(!$('menu').hidden)filter();notice('已同步 '+list.length+' 个系统音色，可按名称或 ID 搜索。');
    }catch{notice('未能更新音色列表，已保留原有音色。',true)}
    finally{$('sync').disabled=false;$('sync').textContent='同步系统音色'}
  };
  $('reset').onclick=()=>{
    fill(defaults);
    notice($('save').disabled?'当前使用默认设置。':'已恢复默认参数，点击保存后生效。');
  };
  $('save').onclick=async()=>{
    const profile=draft();if(!profile||busy)return;
    player.stop();busy=true;update();
    try{
      await chrome.storage.local.set({speechProfile:profile});
      saved=profile;notice('设置已保存，下次朗读使用新声音。');
    }catch{notice('未能保存，请检查本地存储空间。',true)}
    finally{busy=false;update()}
  };
  function language(id){
    player.stop();lang=id;
    for(const k of ['zh','en'])active(k,k===id);
    $('sentence').textContent=id==='zh'?'阅读打开了一扇通往世界的窗。':'Reading opens a window to the world.';
    notice('');
  }
  $('zh').onclick=()=>language('zh');$('en').onclick=()=>language('en');
  $('play').onclick=e=>{
    const profile=draft();if(!e.isTrusted||!profile)return;
    notice('');
    player.toggle('preview','',lang,(state,error)=>{
      $('play').classList.toggle('busy',state==='loading'||state==='playing');
      const label=state==='loading'?'取消合成':state==='playing'?'停止试听':'试听';
      $('play').setAttribute('aria-label',label);$('playLabel').textContent=label;
      if(error)notice(error,true);
    },profile);
  };
  window.addEventListener('pagehide',()=>player.stop(true));
  $('jump').onclick=()=>{$('stats').focus();$('stats').scrollIntoView({block:'start'})};

  const fmt=n=>n.toLocaleString('zh-CN');
  const yuan=ticks=>ticks?(ticks/1e8).toFixed(8).replace(/0+$/,'').replace(/\.$/,''):'0.00';
  const labels={translation:'句子翻译',analysis:'成分标注',story:'词文串学',tts:'语音合成',voices:'音色查询'};
  function duration(ms){
    if(ms===0)return '< 1 ms';
    return ms<1000?ms+' ms':(ms/1000).toFixed(2)+' 秒';
  }
  function renderTiming(rows,total){
    const body=$('timingRows');
    body.replaceChildren();
    $('timingCount').textContent=total.timed?' · '+fmt(total.timed)+' 次':'';
    $('timingTable').hidden=!total.timed;
    $('timingEmpty').hidden=!!total.timed;
    if(!$('timing').open)return;
    for(const row of rows){
      const avg=LRUsage.averages(row);
      if(!avg)continue;
      const tr=document.createElement('tr'),title=document.createElement('td');
      const model=document.createElement('small');
      title.textContent=labels[row.kind];model.textContent=row.model;title.append(model);tr.append(title);
      for(const v of [fmt(row.timed),duration(avg.first),duration(avg.finish)]){
        const td=document.createElement('td');td.textContent=v;tr.append(td);
      }
      body.append(tr);
    }
  }
  $('timing').ontoggle=()=>{
    if($('timing').open){
      const {total,rows}=LRUsage.summary(days,period);
      renderTiming(rows,total);
    }
  };
  function render(){
    const {total,rows}=LRUsage.summary(days,period);
    renderTiming(rows,total);
    $('requests').textContent=fmt(total.requests);
    $('cost').textContent=total.unknown&&total.unknown===total.requests?'待核对':yuan(total.ticks);
    $('cached').textContent=fmt(total.cache);$('failed').textContent=fmt(total.failed);
    $('unknown').hidden=!total.unknown;
    $('unknown').textContent='有 '+fmt(total.unknown)+' 次请求缺少完整用量，未计入费用，请以平台账单核对。';
    $('rows').replaceChildren();
    for(const kind of Object.keys(labels)){
      const items=rows.filter(row=>row.kind===kind);
      if(!items.length)items.push({kind,model:kind==='voices'?'get_voice':kind==='tts'?'MiniMax':'deepseek-flash',requests:0,failed:0,ticks:0});
      for(const r of items){
        const tr=document.createElement('tr'),name=document.createElement('td'),model=document.createElement('small');
        name.textContent=labels[kind];model.textContent=r.model;name.append(model);tr.append(name);
        const tokens=r.input+r.output;
        const units=kind==='voices'||!r.requests?'—':kind==='tts'?(r.chars?fmt(r.chars)+' 字符':'—'):(tokens?fmt(tokens)+' tokens':'—');
        const cost=kind==='voices'||!r.requests||r.unknown===r.requests?'—':'¥'+yuan(r.ticks)+(r.unknown?' *':'');
        for(const value of [fmt(r.requests),fmt(r.failed),units,cost]){
          const td=document.createElement('td');td.textContent=value;
          if(tokens&&value===units)td.title='输入 '+fmt(r.input)+'，其中缓存命中 '+fmt(r.hits)+'，输出 '+fmt(r.output);
          tr.append(td);
        }
        $('rows').append(tr);
      }
    }
  }
  for(const button of $('period').children)button.onclick=()=>{
    period=button.dataset.period;
    for(const el of $('period').children)el.setAttribute('aria-pressed',String(el===button));
    render();
  };
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area!=='local')return;
    if(changes[LRUsage.key]){days=changes[LRUsage.key].newValue||{};render()}
    if(changes.speechProfile&&saved&&!busy){
      const next=VoiceConfig.check(changes.speechProfile.newValue)||defaults;
      const clean=$('save').disabled&&!!draft();saved=next;
      if(clean)fill(saved);
      else{update();notice('另一页已更新设置，保存将覆盖该修改。',true)}
    }
  });
  window.addEventListener('focus',render);
  (async()=>{
    const data=await chrome.storage.local.get({[LRUsage.key]:{},systemVoices:[],speechProfile:null});
    saved=VoiceConfig.check(data.speechProfile)||{...defaults};
    catalog(VoiceConfig.voices(data.systemVoices),!!data.systemVoices.length);
    fill(saved);language('zh');days=data[LRUsage.key];render();
  })().catch(()=>notice('无法读取本机设置，请重新打开扩展。',true));
})();
