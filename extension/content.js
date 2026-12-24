function setupLreadSelection(){
  'use strict';
  // In an embedded reader, registration is deferred until a one-use invitation is accepted.
  if(globalThis.location?.protocol==='chrome-extension:'&&window.top!==window&&!window.__lreadVerified)return;
  const ask=async(op,args={})=>chrome.runtime.sendMessage({to:'worker',op,...args});
  const site=globalThis.location?.origin==='https://wuliaoplus.fun'&&
    ['/lightread/','/lightread/index.html'].includes(location.pathname);
  if(site&&window.top===window){
    const connect=()=>{
      const button=document.getElementById('openLocal');
      if(!button)return;
      const html=document.documentElement;
      const linked=()=>{try{return !!chrome.runtime.id}catch{return false}};
      html.dataset.lreadLinked='1';
      let frame=null,loading=false,timer=0,previous=[],focusTarget=null,publicTitle=null;
      function dismiss(restore=false){
        clearTimeout(timer);loading=false;
        frame?.remove();frame=null;
        for(const x of previous)x.inert=false;
        if(publicTitle){document.title=publicTitle;publicTitle=null}
        previous=[];html.classList.remove('lreadMounted');
        if(restore)focusTarget?.focus({preventScroll:true});
      }
      const fallback=()=>ask('openReader').catch(()=>{delete html.dataset.lreadLinked});
      window.addEventListener('message',event=>{
        if(!linked()||!frame||event.source!==frame.contentWindow||event.origin+'/'!==chrome.runtime.getURL(''))return;
        if(event.data==='lread-public'){dismiss(true);return}
        if(event.data!=='lread-ready'||!loading)return;
        clearTimeout(timer);loading=false;
        publicTitle=document.title;document.title='Lread · 考研串读';
        focusTarget=document.activeElement;
        previous=Array.from(document.body.children).filter(n=>n!==frame&&!n.inert);
        for(const n of previous)n.inert=true;
        html.classList.add('lreadMounted');
        frame.hidden=false;frame.focus({preventScroll:true});
      });
      async function reveal(explicit){
        if(loading||frame)return;
        if(!linked()){delete html.dataset.lreadLinked;return}
        if(!document.getElementById('examOpen')){if(explicit)fallback();return}
        loading=true;
        const data=await ask('localReader').catch(()=>null);
        if(!loading)return;
        if(!data?.ticket){
          loading=false;
          if(explicit)fallback();
          return;
        }
        if(!explicit&&(location.hash||document.querySelector('dialog[open]'))){loading=false;return}
        if(explicit&&location.hash)history.replaceState(null,'',location.pathname+location.search);
        frame=document.createElement('iframe');frame.hidden=true;frame.id='lreadPrivate';
        frame.title='Lread 本机考研阅读';frame.referrerPolicy='no-referrer';
        frame.src=chrome.runtime.getURL('study.html')+'#'+data.ticket;
        timer=setTimeout(()=>{dismiss();if(explicit)fallback()},4500);
        document.body.append(frame);
      }
      button.addEventListener('click',e=>{
        if(!e.isTrusted||button!==document.getElementById('openLocal'))return;
        if(!linked()){delete html.dataset.lreadLinked;return}
        reveal(true);
      },true);
      window.addEventListener('hashchange',()=>{if(location.hash)dismiss()});
      if(!location.hash)reveal(false);
    };
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',connect,{once:true});else connect();
  }
  const el=(name,cls='',text='')=>{const n=document.createElement(name);n.className=cls;n.textContent=text;return n};
  const button=(name,cls,value,onClick)=>{
    const n=el('button',cls,value);
    n.type='button';n.title=name;n.setAttribute('aria-label',name);
    n.onclick=e=>{if(e.isTrusted){e.stopPropagation();onClick(n)}};
    return n;
  };
  const css=':host{all:initial!important;color-scheme:light!important}*{box-sizing:border-box}button{font:inherit;border:0;color:inherit;padding:0;background:transparent;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:5px;line-height:1.4}button:focus-visible{outline:2px solid #0c9379;outline-offset:2px}button:disabled{opacity:.6}button:hover{filter:brightness(.88)}'+
    '.card,.veil{font:14px/1.55 "Segoe UI","Microsoft YaHei","PingFang SC",Arial,sans-serif;text-align:left;letter-spacing:normal;color:#18191b;position:fixed;z-index:2147483647;direction:ltr;white-space:normal;overflow-wrap:anywhere}'+
    '.card{width:min(360px,calc(100vw - 20px));max-height:min(78vh,600px);overflow-y:auto;overscroll-behavior:contain;background:#fff;border-radius:13px;box-shadow:0 12px 36px #131c2421,0 2px 6px #131c2410,0 0 0 1px #1a212608;padding:18px 20px 20px;user-select:text;}'+
    '.notice{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:14px 16px;color:#435e23;background:#fffaf0}.notice .error{color:#883429}.x{font:22px/1 Arial;width:30px;height:30px;border-radius:6px;flex:none}'+
    '.veil{inset:0;cursor:crosshair;user-select:none;touch-action:none;background:#25391426}.mask{position:absolute;display:none;border:2px solid #9ec641;box-shadow:0 0 0 50000px #17261154}.tip{position:absolute;top:24px;left:50%;transform:translateX(-50%);background:#283919ed;border-radius:24px;color:white;padding:10px 20px;font-size:14px;white-space:nowrap}.veil>*{pointer-events:none}';
  let host,shadow,card,token=0,boxing=false,anchor,selectionTimer,detachArt,detachMotion;
  const player=createLightReadPlayer();
  const client=createLightReadText(),fetchSentence=client.read;
  const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
  const bilingual=typeof createLreadBilingual==='function'?createLreadBilingual({ask,close}):null;
  // A live Range moves when the reader rebuilds a paragraph. Keep the original
  // endpoints and the raw selection, even when lookup expands a partial word.
  let sourceSelection=null,sourceObserver=null,selectingCardText=false;
  function trackSelection(source){
    if(!source)return; // OCR has a rectangle, no document selection.
    sourceSelection=source;
    // Removing a paragraph can collapse a Range without a selectionchange
    // event in Chromium. Watch only the two paths, never the whole subtree.
    sourceObserver=new MutationObserver(releaseStaleSelection);
    const seen=new Set();
    for(let node of [source.startContainer,source.endContainer]){
      while(node&&!seen.has(node)){
        seen.add(node);
        sourceObserver.observe(node,node.nodeType===3?{characterData:true}:{childList:true});
        node=node.parentNode;
      }
    }
  }
  function matchesSource(source){
    const sel=getSelection();
    if(!source||!sel||sel.isCollapsed||sel.rangeCount!==1)return false;
    const r=sel.getRangeAt(0);
    return r.startContainer===source.startContainer&&r.startOffset===source.startOffset&&
      r.endContainer===source.endContainer&&r.endOffset===source.endOffset&&sel.toString()===source.raw;
  }
  function releaseStaleSelection(){
    if(!sourceSelection||selectingCardText||matchesSource(sourceSelection))return;
    // A user may select a definition inside the closed shadow root to copy it.
    const inner=shadow?.getSelection?.();
    if(inner&&!inner.isCollapsed&&card?.contains(inner.anchorNode))return;
    close();
  }
  function close(){
    sourceObserver?.disconnect();sourceObserver=null;
    sourceSelection=null;selectingCardText=false;
    player.stop(true);token++;
    detachArt?.();detachArt=null;
    detachMotion?.();detachMotion=null;
    if(frame){cancelAnimationFrame(frame);frame=0}
    client.close();
    cancelSelection();host?.remove();host=shadow=card=anchor=null;boxing=false;
  }
  function mount(){
    host=el('div');
    host.setAttribute('data-lightread','open');
    host.style.setProperty('display','block','important');
    host.style.setProperty('position','fixed','important');
    host.style.setProperty('z-index','2147483647','important');
    host.style.setProperty('inset','0 auto auto 0','important');
    shadow=host.attachShadow({mode:'closed'});
    shadow.append(el('style','',css+LreadSelection.style));
    document.documentElement.append(host);
  }
  const fit=(v,min,max)=>Math.max(min,Math.min(v,max));
  let frame=0;
  function position(){
    if(!card||frame)return;
    frame=requestAnimationFrame(()=>{
      frame=0;
      place();
    });
  }
  function place(){
    if(!anchor||!card)return;
    const viewport=document.documentElement.clientWidth||innerWidth;
    const available=Math.min(innerWidth,viewport);
    if(card.classList.contains('paper'))card.style.maxWidth=Math.max(1,available-20)+'px';
    const a=anchor,w=card.offsetWidth,h=card.offsetHeight;
    const below=innerHeight-a.bottom-10,above=a.top-10;
    const top=below>=h||below>=above?a.bottom+8:a.top-h-8;
    let left=a.right-50;
    if(left+w>available-10)left=a.right-w;
    card.style.top=fit(top,10,innerHeight-h-10)+'px';
    card.style.left=fit(left,10,available-w-10)+'px';
  }
  function show(cls,...nodes){
    if(!host)mount();
    if(!card){
      card=el('section');card.setAttribute('role','dialog');card.setAttribute('aria-label','Lread');
      card.addEventListener('mousedown',e=>{
        if(e.target.closest('button'))e.preventDefault();
        // Chromium collapses the page selection before starting a drag inside the card.
        else if(e.button===0)selectingCardText=true;
      });
      shadow.append(card);
    }
    if(cls==='paper'){
      const sheet=nodes[0],body=el('div','scrollBody');
      body.append(...sheet.querySelectorAll('.panel'));
      body.addEventListener('scroll',()=>sheet.classList.toggle('scrolled',body.scrollTop>2),{passive:true});
      sheet.append(body);
    }
    card.className='card '+cls;
    card.replaceChildren(...nodes);place();
  }
  const quit=()=>button('关闭 Lread','x','×',close);
  function notice(msg,error=false){show('notice',el('span',error?'error':'wait',msg),quit())}
  function status(message){if(!card)return;card.querySelector('.note')?.remove();(card.querySelector('.scrollBody')||card).append(el('div','note',message));position()}
  function speaker(text,key){
    const labels={word:'朗读单词',en:'朗读英文原句',zh:'朗读中文译文'};
    const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
    icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('aria-hidden','true');
    const path=document.createElementNS('http://www.w3.org/2000/svg','path');
    for(const [k,v] of Object.entries({stroke:'currentColor','stroke-width':1.85,'stroke-linecap':'round','stroke-linejoin':'round',fill:'none'}))path.setAttribute(k,v);
    icon.append(path);
    const b=button(labels[key],'listen','',()=>{
      card?.querySelector('.note')?.remove();
      const id=token;
      player.toggle(key,text,key==='zh'?'zh':'en',(state,error)=>{
        if(id!==token||!card)return;
        const target=card.querySelector('button[data-audio="'+key+'"]');
        if(target)paint(target,state);
        if(error)status(error);
      });
    });
    b.dataset.audio=key;b.append(icon);
    function paint(node,state){
      const playing=state==='playing',busy=state==='loading';
      const label=playing?'停止朗读':busy?'取消合成':labels[key];
      node.dataset.state=state;
      node.title=label+' · MiniMax';
      node.setAttribute('aria-label',label);
      node.setAttribute('aria-pressed',String(busy||playing));
      const p=node.querySelector('path');
      p.setAttribute('d',playing?'M7 7H17V17H7Z':busy?'M20 12A8 8 0 1 1 12 4':'M3 9H7L12 5V19L7 15H3ZM16 8Q20 12 16 16M19 5Q26 12 19 19');
      p.setAttribute('fill',playing?'currentColor':'none');
    }
    paint(b,player.state(key));
    return b;
  }
  function exampleFor(word){
    const sel=getSelection();const n=sel?.anchorNode;
    if(n?.nodeType!==3||sel.focusNode!==n)return '';
    const i=Math.min(sel.anchorOffset,sel.focusOffset);
    let text=n.nodeValue;
    const lo=Math.max(0,i-250),hi=Math.min(text.length,i+250);
    const before=text.slice(lo,i).split(/(?:[.!?]\s+|\n)/).at(-1);
    const after=text.slice(i,hi).split(/(?<=[.!?])\s+|\n/)[0];
    let line=(before+after).trim().replace(/\s+/g,' ');
    const block=n.parentElement?.closest('p,li,blockquote');
    const paragraph=block&&block.childElementCount<50&&!block.querySelector('input,textarea,select,code,[contenteditable],[aria-hidden=true]')?block.innerText:'';
    if(paragraph&&paragraph.length<4500){
      const parts=paragraph.split(/(?<=[.!?])\s+|\n/);
      const full=parts.find(s=>s.includes(line));
      if(full&&full.length<420)line=full.trim().replace(/\s+/g,' ');
    }
    if(line.length<word.length+5||line.length>420||!/^[^<>{}]+$/.test(line))return '';
    return LRWords.clean(line);
  }
  let lastStyle='mix',lastGlass=true;
  function paper(kind,appearance){
    const shell=el('div','sheet '+kind);
    const head=el('div','head'),wash=el('div','wash'),logo=el('div','logo');
    logo.setAttribute('aria-label','Lread');logo.append(LreadArt.brand());wash.setAttribute('aria-hidden','true');
    const preference=matchMedia('(prefers-reduced-motion: reduce)');
    let paused=preference.matches;
    const pause=button('暂停动画','tool','',()=>{paused=!paused;state()});
    function state(){
      shell.classList.toggle('paused',paused);
      shell.classList.toggle('motion',!paused);
      if(paused)shell.classList.add('settled');
      LreadSelection.setPaused(wash,paused);
      const name=paused?'继续动画':'暂停动画';
      pause.setAttribute('aria-label',name);pause.title=name;
      pause.setAttribute('aria-pressed',String(paused));
      pause.replaceChildren(LreadSelection.mark(paused?'play':'pause',2));
    }
    function reduce(){paused=preference.matches;state()}
    preference.addEventListener('change',reduce);
    detachMotion=()=>{
      preference.removeEventListener('change',reduce);
      LreadSelection.release(wash);
    };
    const x=button('关闭 Lread','tool','',close);x.append(LreadSelection.mark('close',2));
    state();head.append(logo,pause,x);
    shell.append(wash,head);
    // A word carries the style with its lookup. Never block translation on a preference.
    function applyStyle({cardStyle,cardGlass}){
      const name=cardStyle==='print'||cardStyle==='graph'?cardStyle:'mix';
      lastGlass=cardGlass!==false;
      shell.classList.toggle('glass',lastGlass);
      if(shell.dataset.style===name)return;
      lastStyle=name;shell.dataset.style=name;
      const field=LreadSelection.background(wash);
      detachArt?.();detachArt=null;
      // Give text the first paint. The mesh and the cached glyph tile are
      // independent, and an old selection can disappear between any two frames.
      requestAnimationFrame(()=>requestAnimationFrame(()=>{
        if(!field.isConnected)return;
        try{LreadSelection.surface(wash,name==='graph',paused)}catch{}
        requestAnimationFrame(()=>{
          if(!field.isConnected)return;
          try{detachArt=LreadSelection.scatter(field,name)}catch{}
        });
      }));
    }
    applyStyle(appearance||{cardStyle:lastStyle,cardGlass:lastGlass});
    if(kind==='sentence')ask('cardAppearance').then(value=>{
      if(!shell.isConnected||typeof value?.cardStyle!=='string')return;
      const changed=value.cardStyle!==lastStyle;
      applyStyle(value);
      if(changed)position();
    }).catch(()=>{});
    return {shell,head};
  }
  function header(i,label,credit=''){
    const top=el('div','top'),title=el('div','caption'),bar=el('div','bar');
    title.append(el('span','no','0'+i),el('span','',label));
    if(credit)title.append(el('span','signature',credit));
    top.append(title,bar);return {top,title,bar};
  }
  function copyButton(text){
    const label=el('span','','复制'),b=button('复制译文','copy','',async()=>{
      try{await navigator.clipboard.writeText(text);label.textContent='已复制'}
      catch{label.textContent='请手动复制'}
      setTimeout(()=>{if(b.isConnected)label.textContent='复制'},1800);
    });
    b.append(LreadSelection.mark('copy',2.1),label);return b;
  }
  function term(text){
    const word=el('strong','term',text),ink=el('span','imprint');
    ink.setAttribute('aria-hidden','true');ink.dataset.ink=text;
    word.append(ink);return word;
  }
  function wordView(d,example,hint){
    const {shell,head}=paper('word',d),panel=el('div','panel');
    const heading=el('div','entry'),row=el('div','lex'),pronounce=el('div','phon');
    pronounce.append(row,speaker(d.source,'word'));
    heading.append(term(d.source),pronounce);
    panel.append(heading);
    const id=token;
    function displayIPA(uk,us){
      row.replaceChildren();
      if(uk===us)us='';
      if(!uk&&!us&&d.phone)row.append(el('span','ipa','/'+d.phone+'/'));
      for(const [name,ipa] of [['英',uk],['美',us]]){
        if(!ipa)continue;
        const line=el('span','ipa');
        if(uk&&us)line.append(el('span','accent',name));
        line.append(el('span','','/'+ipa+'/'));row.append(line);
      }
      row.hidden=!row.children.length;
    }
    displayIPA(d.uk,d.us);
    ask('examWord',{word:d.source}).then(info=>{
      if(id!==token||!['已背','未背','待核实'].includes(info?.status))return;
      head.insertBefore(el('span','tag','考研 · '+info.status),save);position();
    }).catch(()=>{});
    ask('wordInfo',{word:d.source,needIPA:d.uk===undefined}).then(info=>{
      if(id!==token||!info)return;
      if(info.paused===true)return close();
      if(Array.isArray(info.ipa))displayIPA(...info.ipa);
      position();
    }).catch(()=>{});
    // Only a match next to the selection can take precedence over dictionary senses.
    const contextual=hint&&!hint.example;
    const senses=el('div','senses'),more=el('div','more'),foot=el('div','wordFoot');
    function collocation(h){
      const block=el('div','usageHint'),caption=el('div','phrase');
      caption.append(el('span','',h.example?'常见搭配':'原文搭配'),el('strong','',h.phrase));
      const [meaning,...detail]=h.meaning.split('。');
      block.append(caption,el('div','translation',meaning));
      if(detail.join('。').trim())block.append(el('div','explanation',detail.join('。')));
      return block;
    }
    const lines=d.answer.split('\n').filter(Boolean);
    for(const [i,line] of lines.entries()){
      const match=/^([a-z]{1,7}\.|[\[【][^\]】]{1,7}[\]】])\s*(.+)$/i.exec(line);
      const item=el('div','meaning');
      if(match)item.append(el('span','part',match[1]));
      item.append(el('span','',match?match[2]:line));
      (contextual||i>=3?more:senses).append(item);
    }
    if(d.base)senses.append(el('div','muted','原形  '+d.base+'   '+d.meaning));
    if(contextual)panel.append(collocation(hint));
    if(senses.childNodes.length)panel.append(senses);
    if(hint?.example)more.append(collocation(hint));
    if(example)more.append(el('div','example',example));
    if(more.childNodes.length){
      const label=contextual?(example?'单词本义与原句':'单词本义'):
        lines.length>3?'更多释义':hint?.example?'常见搭配':'查看原句';
      more.id='wordDetails';more.hidden=true;
      const toggle=button(label,'disclose',label,b=>{
        more.hidden=!more.hidden;
        b.setAttribute('aria-expanded',String(!more.hidden));position();
      });
      toggle.prepend(LreadArt.icon('right'));
      toggle.setAttribute('aria-controls',more.id);toggle.setAttribute('aria-expanded','false');
      foot.append(toggle);
    }else foot.append(el('span','minor','本地词典'));
    foot.append(copyButton(contextual?hint.meaning:d.answer));
    panel.append(foot,more);
    const save=button('加入生词本','tool','',async b=>{
      b.disabled=true;
      try{const ok=await ask('bookmark',{word:d.source,add:!d.saved});if(typeof ok!=='boolean'||ok===d.saved)throw Error();d.saved=ok;draw();b.classList.toggle('justSaved',ok)}
      catch{status('保存失败，请稍后重试。')}finally{b.disabled=false}
    });
    function draw(){
      save.replaceChildren(LreadSelection.mark(d.saved?'done':'save'));
      save.setAttribute('aria-label',d.saved?'移出生词本':'加入生词本');
      save.setAttribute('aria-pressed',String(!!d.saved));
      save.title=d.saved?'点击移出本地生词本':'加入本地生词本';save.classList.toggle('saved',d.saved);
    }
    draw();head.insertBefore(save,head.children[1]);
    shell.append(panel);
    show('paper',shell);
  }
  function sentenceView(text,ticket){
    const data=[null,null],busy=[false,false],short=text.length<=24&&text.split(/\s+/).length<=3;
    let partial='',progress=null;
    const {shell}=paper('sentence');
    if(text.length>50)shell.classList.add('longSentence');
    // Reuse the source term as an analysis arrives so it only receives one imprint.
    const sourceTerm=short?term(text):null;
    const panels=[el('div','panel'),el('div','panel')];
    function color(role){
      if(/补足|补语|表语/.test(role))return 4;
      if(/主语/.test(role))return 0;
      if(/谓语|动词|助动|系动/.test(role))return 2;
      if(/宾语/.test(role))return 3;
      if(/定语|介词/.test(role))return 1;
      if(/状语|副词/.test(role))return 5;
      return 6;
    }
    function pieceFor({label,value}){
      const piece=el('div','chunk c'+color(label));
      piece.append(el('span','partText',value),el('span','role',label));
      return piece;
    }
    function showProgress(){
      const panel=panels[1],chips=panel.querySelector('.chips');
      if(!chips||short){draw(1);return}
      const length=chips.children.length;
      if(length)chips.lastElementChild.firstElementChild.textContent=progress.parts[length-1].value;
      for(let i=length;i<progress.parts.length;i++)chips.append(pieceFor(progress.parts[i]));
      panel.querySelector('.remainder').textContent=progress.tail;
      position();
    }
    function draw(i){
      if(ticket!==token)return;
      const d=data[i],panel=panels[i];
      const {top,title,bar}=header(i?2:1,i?'句子成分':'中文翻译',i?'':'DeepSeek');
      if(i&&sourceTerm?.isConnected)shell.classList.add('settled');
      if(i&&panel.querySelector('.chips'))shell.classList.add('ruled');
      panel.replaceChildren(top);
      if(!i){
        const quote=el('div','raw sourceQuote',text);
        panel.append(quote);
        if(short)bar.append(speaker(text,'en'));
      }
      if(i){
        if(d?.skip||d?.error)bar.append(button('分析句子成分','ex',d.skip?'分析成分':'重新分析',()=>request(1,false)));
        const parts=Array.isArray(d?.answer)?d.answer:progress?.parts;
        if(short&&(!parts||parts.length<=1)){
          const entry=el('div','entry'),lex=el('div','lex');
          entry.append(sourceTerm);
          entry.append(speaker(text,'en'));
          const [label,code]=LreadSelection.identify(text,parts?.[0]);
          if(parts?.length){lex.append(el('span','tag',label));if(code)lex.append(el('span','',code))}
          else if(!d)lex.append(el('span','minor','正在标注…'));
          else if(d.error&&!data[0]?.error)lex.append(el('span','minor',d.error));
          panel.append(entry,lex);
        }else{
          bar.append(speaker(text,'en'));
          if(parts){
            const chips=el('div','chips');
            for(const part of parts)chips.append(pieceFor(part));
            panel.append(chips);
            if(progress&&!d){
              title.append(el('span','progressLabel','标注中…'));
              panel.append(el('div','remainder',progress.tail));
            }
          }else{
            panel.append(el('div','raw',text));
            if(!d)panel.append(el('div','minor','正在标注句子成分…'));
            else if(d.error&&!data[0]?.error)panel.append(el('div','minor',d.error));
          }
        }
      }else if(d?.answer){
        bar.append(copyButton(d.answer));
        if(!short)bar.append(speaker(d.answer,'zh'));
        panel.append(el('div',d.answer.length>23?'translation long':'translation',d.answer));
      }else if(d?.error){
        bar.append(button('重试翻译','ex','重试',()=>{request(0,false);if(data[1]?.error)request(1,true)}));
        panel.append(el('div','error',d.error));
      }else if(partial){
        const draft=el('div','translation',partial);
        draft.setAttribute('aria-busy','true');
        panel.append(draft);
      }else panel.append(el('div','wait','正在翻译…'));
      position();
    }
    async function request(i,auto){
      if(busy[i]||ticket!==token)return;
      busy[i]=true;data[i]=null;
      if(i)progress=null;else partial='';
      draw(i);
      const res=await fetchSentence(text,!!i,auto,value=>{
        if(ticket!==token||!busy[i])return;
        if(i){
          if(!Array.isArray(value?.parts)||!value.parts.length||value.parts.length<(progress?.parts.length||0))return;
          progress=value;showProgress();return;
        }
        partial=value;
        const draft=panels[0].querySelector('[aria-busy="true"]');
        if(!draft){draw(0);return}
        draft.textContent=value;position();
      });
      busy[i]=false;
      if(token!==ticket)return;
      if(res?.hide){close();return}
      if(i)progress=null;
      data[i]=res||{error:'请求失败，请重试。'};
      if(i&&data[i].skip&&!panels[i].hidden){request(1,false);return}
      draw(i);
    }
    const tabs=el('div','panel sentenceTabs');
    tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','句子工具');
    function select(i){
      panels.forEach((p,k)=>{
        p.hidden=k!==i;tabs.children[k].setAttribute('aria-selected',String(k===i));
        tabs.children[k].tabIndex=k===i?0:-1;
      });
      if(i&&(!data[1]||data[1].skip))request(1,false);
      position();
    }
    ['翻译','长难句分析'].forEach((name,i)=>{
      const b=button(name,'',name,()=>select(i));
      b.setAttribute('role','tab');b.id='lr-tab-'+i;
      b.setAttribute('aria-controls','lr-view-'+i);panels[i].id='lr-view-'+i;
      panels[i].setAttribute('role','tabpanel');panels[i].setAttribute('aria-labelledby',b.id);
      b.onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();select(1-i);tabs.children[1-i].focus()}};
      tabs.append(b);
    });
    select(0);
    request(0,false);request(1,true);
    shell.append(tabs,...panels);
    show('paper',shell);
  }
  async function read(value,rect,example='',hint=null,source=null){
    close();anchor=rect;trackSelection(source);const id=token;
    const text=LRWords.clean(value).trim().replace(/\s+/g,' ');
    if(text.length>1200){notice('请一次选取 1200 字符以内的英文。',true);return}
    if(!LRWords.single(text)){sentenceView(text,id);return}
    const timer=setTimeout(()=>{if(id===token)notice('正在查本地词典…')},65);
    try{
      let data;
      for(let attempt=0;attempt<2;attempt++){
        try{data=await ask('read',{value:text,quick:true,localOnly:true})}
        catch(e){if(attempt||!chrome.runtime?.id)throw e}
        if(data||token!==id)break;
      }
      if(id!==token)return;
      if(data?.hide)close();
      else if(data?.error)notice(data.error,true);
      else if(data?.type==='word')wordView(data,example,hint||(!example&&LRWords.example(data.source)));
      else notice('本地词典未响应，请重试或刷新本页。',true);
    }catch{if(token===id)notice('Lread已更新，刷新此页面即可。',true)}
    finally{clearTimeout(timer)}
  }
  function editable(n){
    const e=n?.nodeType===1?n:n?.parentElement;
    return !e||e.isContentEditable||e.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[data-lightread],pre,code');
  }
  // A pointer gesture is the authority to read. A selectionchange alone
  // (for example a script calling selectAll or restoring focus) never is.
  let gesture=null,settling=null,lastWake=-Infinity;
  function cancelSelection(){
    gesture=settling=null;
    clearTimeout(selectionTimer);
  }
  function warm(){
    // A cold MV3 worker can start while the user is dragging. No polling,
    // no selection contents, provider calls or storage reads in this message.
    const now=performance.now();
    if(now-lastWake<24000)return;
    lastWake=now;
    try{ask('ready').catch(()=>{lastWake=-Infinity})}catch{lastWake=-Infinity}
  }
  function modelForSelection(g){
    const sel=getSelection();
    if(!sel||sel.isCollapsed||sel.rangeCount!==1||editable(sel.anchorNode)||editable(sel.focusNode)||
        document.activeElement?.matches('input,textarea,select,[role="textbox"]')||document.activeElement?.isContentEditable)return;
    const range=sel.getRangeAt(0);
    const root=range.commonAncestorContainer;
    if(root.nodeType===1){
      for(const privateNode of root.querySelectorAll('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[data-lightread],pre,code')){
        if(range.intersectsNode(privateNode))return;
      }
    }
    const raw=sel.toString();
    const value=LRWords.clean(raw).trim();
    if(!value||value.length>1200||!/[A-Za-z]/.test(value))return;
    if(/[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(value))return;
    const rects=Array.from(range.getClientRects()).filter(r=>r.width>.3&&r.height>2);
    if(!rects.length){
      const box=range.getBoundingClientRect();
      if(!box.width||!box.height)return;
      rects.push(box);
    }
    const near=(x,y)=>rects.find(r=>x>=r.left-24&&x<=r.right+24&&y>=r.top-22&&y<=r.bottom+22);
    // When a drag continues into the margin, the initial edge still identifies
    // this selection. Never reject it solely because of the pointer-up point.
    const end=near(g.x,g.y),start=near(g.startX,g.startY);
    if(!g.shift&&!end&&!start)return;
    const rect=end||rects[g.x<g.startX?0:rects.length-1];
    const item=LRWords.single(value)?LRWords.context(range,raw):null;
    const {startContainer,startOffset,endContainer,endOffset}=range;
    return {value:item?.word||value,rect,item,raw,source:{startContainer,startOffset,endContainer,endOffset,raw}};
  }
  function commitSelection(g){
    if(g!==settling||boxing||document.hidden)return;
    if(performance.now()>g.until){cancelSelection();return}
    const next=modelForSelection(g);
    if(!next)return;
    // Only a local word may be recovered after a page cleared and restored
    // the selection. Online requests require the actual, stable released text.
    if(!next.item&&next.raw!==g.released)return;
    const finish=()=>{
      if(g!==settling||boxing||document.hidden)return;
      if(!matchesSource(next.source))return;
      cancelSelection();
      // Only local word lookups use the surrounding sentence as an example.
      const example=next.item||LRWords.single(next.value)?exampleFor(next.value):'';
      read(next.value,next.rect,example,next.item&&LRWords.hint(next.item),next.source);
    };
    clearTimeout(selectionTimer);
    if(!next.item||g.keyboard)selectionTimer=setTimeout(finish,g.keyboard?115:34);
    else finish();
  }
  function settle(g){
    g.until=performance.now()+320;
    g.released=getSelection()?.toString()||'';
    settling=g;
    clearTimeout(selectionTimer);
    // After the mouseup default action, before the next paint in the common case.
    selectionTimer=setTimeout(()=>commitSelection(g),0);
  }
  function down(e){
    if(!e.isTrusted||boxing||bilingual?.picking()||e.composedPath().includes(host))return;
    close();
    if(e.button!==0||e.ctrlKey||e.metaKey||e.altKey||editable(e.composedPath()[0]))return;
    gesture={startX:e.clientX,startY:e.clientY,id:e.pointerId,shift:e.shiftKey};
  }
  function up(e){
    if(selectingCardText&&e.isTrusted){
      selectingCardText=false;
      releaseStaleSelection();
      return;
    }
    if(!e.isTrusted||!gesture||boxing||e.button!==0||
        (e.pointerId!=null&&gesture.id!=null&&e.pointerId!==gesture.id))return;
    const g=gesture;gesture=null;
    if(e.composedPath().includes(host)||editable(e.composedPath()[0]))return;
    g.x=e.clientX;g.y=e.clientY;
    g.shift=g.shift||e.shiftKey;
    if(!getSelection()?.isCollapsed||g.shift||Math.abs(g.startX-g.x)+Math.abs(g.startY-g.y)>2)settle(g);
  }
  // Listen early, including pages which change a range during mouseup.
  window.addEventListener('pointerdown',down,true);
  window.addEventListener('mousedown',e=>{if(!gesture&&!window.PointerEvent)down(e)},true);
  window.addEventListener('pointerup',up,true);
  window.addEventListener('mouseup',up,true);
  window.addEventListener('pointercancel',()=>{
    cancelSelection();selectingCardText=false;releaseStaleSelection();
  },true);
  window.addEventListener('dblclick',e=>{
    if(!e.isTrusted||settling||host||boxing||e.button!==0||e.ctrlKey||e.metaKey||e.altKey||editable(e.composedPath()[0]))return;
    settle({startX:e.clientX,startY:e.clientY,x:e.clientX,y:e.clientY});
  },true);
  document.addEventListener('selectionchange',()=>{
    releaseStaleSelection();
    if(gesture&&!document.hidden&&!getSelection()?.isCollapsed)warm();
    if(!settling)return;
    if(performance.now()>settling.until){cancelSelection();return}
    const g=settling;
    if(!getSelection()?.isCollapsed){
      clearTimeout(selectionTimer);
      selectionTimer=setTimeout(()=>commitSelection(g),0);
    }
  },true);
  window.addEventListener('keyup',e=>{
    if(e.isTrusted&&!boxing&&e.shiftKey&&/^(Arrow|Home|End)/.test(e.key)&&!editable(e.target))
      settle({keyboard:true,shift:true});
  },true);
  window.addEventListener('keydown',e=>{
    if(bilingual&&e.isTrusted&&e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.repeat&&
        ['KeyA','KeyS'].includes(e.code)&&!editable(e.target)){
      bilingual.fallback(e.code==='KeyA'?'read-page':'read-block');
    }
    if(e.key==='Escape'&&bilingual&&!host)bilingual.stop();
    if(!globalThis.location?.protocol?.startsWith('chrome-extension')&&e.isTrusted&&e.altKey&&!e.shiftKey&&!e.ctrlKey&&!e.metaKey&&e.code==='KeyQ'&&!e.repeat&&!editable(e.target)){
      const id=token;
      // Let Edge deliver the registered command first. Don't consume reassigned keys.
      setTimeout(async()=>{
        if(boxing||id!==token)return;
        if(await ask('allowBox').catch(()=>false)&&!boxing&&id===token&&!document.hidden)boxMode();
      },90);
    }
    if(e.key==='Escape'||e.shiftKey&&/^(Arrow|Home|End)/.test(e.key))cancelSelection();
    if(e.key==='Escape'&&(host||sourceSelection)){if(boxing){e.preventDefault();e.stopPropagation()}close()}
  },true);
  window.addEventListener('scroll',e=>{if((host||sourceSelection)&&!boxing&&!e.composedPath().includes(host))close()},true);
  window.addEventListener('blur',()=>{if(sourceSelection)close()});
  window.addEventListener('resize',close);
  window.addEventListener('pagehide',close);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)close()});
  // For same-origin images and canvases, only the selected pixels are needed.
  function localImage(r){
    const e=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
    if(!(e instanceof HTMLCanvasElement||e instanceof HTMLImageElement))return null;
    const a=e.getBoundingClientRect(),style=getComputedStyle(e);
    if(r.left<a.left||r.right>a.right||r.top<a.top||r.bottom>a.bottom||style.transform!=='none'||style.objectFit!=='fill')return null;
    if(['paddingTop','paddingRight','paddingBottom','paddingLeft','borderTopWidth','borderRightWidth','borderBottomWidth','borderLeftWidth'].some(k=>parseFloat(style[k])))return null;
    const sx=(e.naturalWidth||e.width)/a.width,sy=(e.naturalHeight||e.height)/a.height;
    const scale=Math.min(sx,sy,2600/r.width,1450/r.height);
    if(!scale)return null;
    try{
      const c=document.createElement('canvas');
      c.width=Math.max(1,Math.round(r.width*scale));c.height=Math.max(1,Math.round(r.height*scale));
      const ctx=c.getContext('2d');
      ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);
      ctx.drawImage(e,(r.left-a.left)*sx,(r.top-a.top)*sy,r.width*sx,r.height*sy,0,0,c.width,c.height);
      return c.toDataURL('image/png');
    }catch{return null}
  }
  function boxMode(){
    bilingual?.cancelPick();
    close();mount();boxing=true;
    // A deliberate box command can prepare the local OCR engine while dragging.
    ask('prepareOCR').catch(()=>{});
    const veil=el('div','veil'),mask=el('div','mask'),tip=el('div','tip','拖动框选英文　·　Esc 取消');
    veil.append(mask,tip);shadow.append(veil);
    let start=null;
    function rectangle(e){
      const x=fit(e.clientX,0,innerWidth),y=fit(e.clientY,0,innerHeight);
      return new DOMRect(Math.min(x,start.x),Math.min(y,start.y),Math.abs(x-start.x),Math.abs(y-start.y));
    }
    veil.onpointerdown=e=>{
      if(e.button!==0||!e.isTrusted)return;
      e.preventDefault();e.stopPropagation();veil.setPointerCapture(e.pointerId);
      start={x:e.clientX,y:e.clientY};tip.remove();veil.style.background='transparent';
    };
    veil.onpointermove=e=>{
      if(!start)return;
      const r=rectangle(e);
      Object.assign(mask.style,{display:'block',left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'});
    };
    veil.onpointercancel=close;
    veil.onpointerup=async e=>{
      if(!start||!e.isTrusted)return;
      e.preventDefault();e.stopPropagation();
      const r=rectangle(e);
      close();
      if(r.width<7||r.height<6)return;
      const bounds=[r.left/innerWidth,r.top/innerHeight,r.right/innerWidth,r.bottom/innerHeight];
      anchor=r;const id=token;
      const local=localImage(r);
      // A direct canvas crop has no overlay to wait for. A viewport screenshot
      // still waits until the selection veil has left the compositor.
      if(!local){await nextFrame();await nextFrame()}
      if(id!==token)return;
      const timer=setTimeout(()=>{if(token===id)notice('正在本机识别英文…')},135);
      try{
        const res=await ask('scan',{box:bounds,local});
        if(id!==token)return;
        if(res?.hide)return close();
        if(res?.text)read(res.text,r);
        else notice(res?.error||'请重新框选。',true);
      }catch{if(id===token)notice('识别失败，请刷新后重试。',true)}
      finally{clearTimeout(timer)}
    };
  }
  chrome.runtime.onMessage.addListener((m,_,send)=>{
    if(m.op==='ping'){send({version:chrome.runtime.getManifest().version});return}
    if(m.op==='box'){if(!boxing)boxMode();send(true)}
    if(m.op==='pageMode'&&bilingual){
      if(editable(document.activeElement)&&document.activeElement!==host){send(false);return}
      bilingual.toggle(m.cmd);send(true)
    }
    if(m.op==='pause'){close();bilingual?.stop()}
  });

}
if(globalThis.location?.protocol!=='chrome-extension:'||window.top===window)setupLreadSelection();
