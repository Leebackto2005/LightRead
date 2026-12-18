(() => {
  'use strict';
  const ask=(op,args={})=>chrome.runtime.sendMessage({to:'worker',op,...args});
  const el=(name,cls='',text='')=>{const n=document.createElement(name);n.className=cls;n.textContent=text;return n};
  const button=(name,cls,value,onClick)=>{
    const n=el('button',cls,value);
    n.type='button';n.title=name;n.setAttribute('aria-label',name);
    n.onclick=e=>{if(e.isTrusted){e.stopPropagation();onClick(n)}};
    return n;
  };
  const css=':host{all:initial!important;color-scheme:light!important}*{box-sizing:border-box}button{font:inherit;border:0;color:inherit;padding:0;background:transparent;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:5px;line-height:1.4}button:focus-visible{outline:2px solid #0c9379;outline-offset:2px}button:disabled{opacity:.6}button:hover{filter:brightness(.88)}'+
    '.card,.veil{font:14px/1.55 "Segoe UI","Microsoft YaHei","PingFang SC",Arial,sans-serif;text-align:left;letter-spacing:normal;color:#18191b;position:fixed;z-index:2147483647;direction:ltr;white-space:normal;overflow-wrap:anywhere}'+
    '.card{width:min(360px,calc(100vw - 20px));max-height:min(78vh,600px);overflow-y:auto;overscroll-behavior:contain;background:#fff;border-radius:13px;box-shadow:0 12px 36px #131c2421,0 2px 6px #131c2410,0 0 0 1px #1a212608;padding:18px 20px 20px;user-select:text;animation:show .13s ease-out}@keyframes show{from{opacity:.1;transform:translateY(3px)}}'+
    '.top,.row,.foot,.switch,.ipa,.bar{display:flex;align-items:center}.top{justify-content:space-between;gap:10px}.title{font-size:25px;font-weight:700;line-height:1.23;letter-spacing:-.55px}.x{font:22px/1 Arial;color:#87898b;width:26px;height:26px;border-radius:50%;flex-shrink:0}.x:hover{background:#f4f6f6}.row{gap:8px 18px;flex-wrap:wrap;border-bottom:1px solid #e8ebed;padding:9px 0 11px;margin-bottom:11px}.ipa{gap:7px;font-size:13px;color:#363b3c}.green,.read,.accent{color:#098570}.accent{font:600 12px "Microsoft YaHei",sans-serif}.read{padding:2px}.meaning{display:flex;align-items:baseline;gap:7px;margin:5px 0;line-height:1.65}.part{flex-shrink:0;background:#f4f6f6;border-radius:4px;padding:0 5px;line-height:19px;font-size:12px;color:#6b7374}.muted{font-size:12px;color:#757b7c;margin:7px 0}.ex{color:#098671;margin-top:8px;font-size:13px}.example{margin-top:8px;background:#f5f8f8;border-radius:7px;padding:10px 12px;color:#394446;white-space:pre-wrap}.save{display:flex;font-weight:600;font-size:14px;margin-top:16px;width:100%;height:40px;background:#1c9e88;color:white;border-radius:8px}.saved{color:#098572;background:#eaf8f4}.notice{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:14px 16px}.line{white-space:pre-wrap;line-height:1.8;font-size:16px}.switch{border-radius:9px;background:#f1f3f4;padding:3px;gap:4px}.tab{font-size:13px;font-weight:600;padding:6px 13px;color:#89918f;border-radius:6px}.active{background:white;color:#08826d;box-shadow:0 1px 4px #171c1c17}.wide{padding:0;width:min(420px,calc(100vw - 20px))}.wide .top{padding:12px 16px;border-bottom:1px solid #f0f2f3}.body{padding:16px 20px 18px}.foot{border-top:1px solid #eff1f2;color:#8d9594;padding:9px 20px;font-size:12px;justify-content:space-between}.source{font-size:14px;line-height:1.58;color:#687271;margin-bottom:9px}.bar{gap:14px}.error{font-size:14px;color:#925021}.note{margin-top:10px;color:#33766b;font-size:12px}.wait{color:#147863}.veil{inset:0;cursor:crosshair;user-select:none;touch-action:none;background:#052e2926}.mask{position:absolute;display:none;border:2px solid #20c5a7;box-shadow:0 0 0 50000px #052e294a}.tip{position:absolute;top:24px;left:50%;transform:translateX(-50%);background:#183c38ed;border-radius:24px;color:white;padding:10px 20px;font-size:14px;white-space:nowrap}.veil>*{pointer-events:none}@media(prefers-reduced-motion:reduce){.card{animation:none}}';
  let host,shadow,card,token=0,boxing=false,anchor,selectionTimer,isDown=false,startNode;
  const player=createLightReadPlayer();
  const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
  function close(){
    player.stop(true);token++;
    clearTimeout(selectionTimer);host?.remove();host=shadow=card=anchor=null;boxing=false;isDown=false;
  }
  function mount(){
    host=el('div');
    host.setAttribute('data-lightread','open');
    host.style.setProperty('display','block','important');
    host.style.setProperty('position','fixed','important');
    host.style.setProperty('z-index','2147483647','important');
    host.style.setProperty('inset','0 auto auto 0','important');
    shadow=host.attachShadow({mode:'closed'});
    shadow.append(el('style','',css+speechCss));
    document.documentElement.append(host);
  }
  const fit=(v,min,max)=>Math.max(min,Math.min(v,max));
  function position(){
    if(!anchor||!card)return;
    const a=anchor,w=card.offsetWidth,h=card.offsetHeight;
    const below=innerHeight-a.bottom-10,above=a.top-10;
    const top=below>=h||below>=above?a.bottom+8:a.top-h-8;
    let left=a.right-50;
    if(left+w>innerWidth-10)left=a.right-w;
    card.style.top=fit(top,10,innerHeight-h-10)+'px';
    card.style.left=fit(left,10,innerWidth-w-10)+'px';
  }
  function show(cls,...nodes){
    if(!host)mount();
    if(!card){
      card=el('section');card.setAttribute('role','dialog');card.setAttribute('aria-label','轻译');
      card.addEventListener('mousedown',e=>{if(e.target.closest('button'))e.preventDefault()});
      shadow.append(card);
    }
    card.className='card '+cls;
    card.replaceChildren(...nodes);position();
  }
  const quit=()=>button('关闭轻译','x','×',close);
  function notice(msg,error=false){show('notice',el('span',error?'error':'wait',msg),quit())}
  function status(message){if(!card)return;card.querySelector('.note')?.remove();card.append(el('div','note',message));position()}
  const speechCss=
    '.entryHeading{min-width:0;display:flex;align-items:center;gap:10px}.listen{display:inline-flex;flex:none;width:27px;height:27px;border-radius:50%;background:#e9f7f3;color:#11866e;padding:0;vertical-align:middle;transition:background 100ms,color 100ms}.listen:hover{background:#d6f2ea}.listen:focus-visible{outline:2px solid #07846c}.listen[data-state=playing]{color:#fff;background:#11977e}.listen svg{width:16px;height:16px;display:block;pointer-events:none}.listen[data-state=loading] svg{animation:lr-rotate 1.05s linear infinite}@keyframes lr-rotate{to{transform:rotate(360deg)}}.pair .note{background:white;border-radius:9px;padding:9px 16px;margin:0}@media(prefers-reduced-motion:reduce){.listen[data-state=loading] svg{animation:none}}';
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
      node.title=label+' · 温柔女教师';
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
    if(block&&block.innerText.length<4500){
      const parts=block.innerText.split(/(?<=[.!?])\s+|\n/);
      const full=parts.find(s=>s.includes(line));
      if(full&&full.length<420)line=full.trim().replace(/\s+/g,' ');
    }
    if(line.length<word.length+5||line.length>420||!/^[^<>{}]+$/.test(line))return '';
    return line;
  }
  function wordView(d,example){
    const top=el('div','top'),heading=el('div','entryHeading');
    heading.append(el('strong','title',d.source));top.append(heading,quit());
    const id=token;
    ask('speechState').then(yes=>{
      if(id===token&&yes===true){heading.append(speaker(d.source,'word'));position()}
    }).catch(()=>{});
    const row=el('div','row');
    if(!d.uk&&!d.us&&d.phone)row.append(el('span','ipa','/'+d.phone+'/'));
    for(const [name,ipa] of [['英',d.uk],['美',d.us]]){
      const line=el('div','ipa');line.append(el('span','accent',name));
      if(!ipa)continue;
      line.append(el('span','',ipa));row.append(line);
    }
    const desc=el('div');
    for(const line of d.answer.split('\n')){
      const match=/^([a-z]{1,7}\.|[\[【][^\]】]{1,7}[\]】])\s*(.+)$/i.exec(line);
      const item=el('div','meaning');
      if(match)item.append(el('span','part',match[1]));
      item.append(el('span','',match?match[2]:line));desc.append(item);
    }
    if(d.base)desc.append(el('div','muted','原形  '+d.base+'   '+d.meaning));
    if(example){
      const eg=el('div','example',example);eg.hidden=true;
      const ex=button('查看例句','ex','查看例句  ﹀',b=>{eg.hidden=!eg.hidden;b.textContent=eg.hidden?'查看例句  ﹀':'收起例句  ︿';position()});
      desc.append(ex,eg);
    }
    const save=button('加入生词本','save','',async b=>{
      b.disabled=true;
      try{const ok=await ask('bookmark',{word:d.source,add:!d.saved});if(typeof ok!=='boolean'||ok===d.saved)throw Error();d.saved=ok;draw()}
      catch{status('保存失败，请稍后重试。')}finally{b.disabled=false}
    });
    function draw(){save.textContent=d.saved?'✓  已加入生词本':'＋  加入生词本';save.setAttribute('aria-label',d.saved?'移出生词本':'加入生词本');save.title=d.saved?'点击移出本地生词本':'加入本地生词本';save.classList.toggle('saved',d.saved)}
    draw();show('',top,...(row.children.length?[row]:[]),desc,save);
  }
  function sentenceView(text,ticket){
    const data=[null,null],busy=[false,false];
    let speechEnabled=false;
    const styles='.pair{width:min(468px,calc(100vw - 20px));padding:0;box-shadow:none;background:transparent;border-radius:13px;overflow:auto;filter:drop-shadow(0 7px 14px #14252222);display:flex;flex-direction:column;gap:6px;max-height:calc(100vh - 22px)}.panel{background:#fff;border-radius:13px;border:1px solid #e6eae9;flex-shrink:0;padding:14px 17px 17px}.pair .top{margin-bottom:11px;line-height:1.2}.caption{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:650;letter-spacing:.1px}.caption:before{content:"";display:block;width:3px;height:13px;border-radius:4px;background:#18a78a}.pair .bar{gap:12px}.pair .x{height:22px;width:21px}.pair .read{color:#7a8784}.chips{display:flex;align-items:flex-start;gap:10px 5px;flex-wrap:wrap;font:16px/1.42 "Segoe UI",Arial,sans-serif}.chunk{max-width:100%;display:flex;align-items:flex-start;flex-direction:column;gap:3px}.role{font:600 11px/1.35 "Microsoft YaHei",sans-serif;color:var(--ink);margin-left:3px;user-select:none}.partText{padding:3px 7px 4px;border-radius:5px;background:var(--fill);color:#1f2625;max-width:100%;white-space:pre-wrap}.c0{--ink:#8052c9;--fill:#eee7ff}.c1{--ink:#2484bc;--fill:#e2f2ff}.c2{--ink:#218656;--fill:#def3df}.c3{--ink:#be6a19;--fill:#fff0da}.c4{--ink:#a27709;--fill:#fff3bf}.c5{--ink:#b04e76;--fill:#ffe5ee}.c6{--ink:#147f7a;--fill:#d9f4ef}.translation{font:16px/1.75 "Segoe UI","Microsoft YaHei",sans-serif;white-space:pre-wrap}.signature{color:#94a09c;font-size:11px;font-weight:400}.copy{font-size:12px;color:#5b7771}.pair .ex{margin:0}.minor{font-size:12px;color:#758580;margin-top:9px}.raw{font:16px/1.55 "Segoe UI",Arial,sans-serif}.pair .lower{padding-bottom:14px}.lower .top{margin-bottom:6px}.pair .wait{font-size:14px}';
    const cssEl=el('style','',styles);
    const panels=[el('div','panel lower'),el('div','panel')];
    function color(role){
      if(/补足|补语|表语/.test(role))return 4;
      if(/主语/.test(role))return 0;
      if(/谓语|动词|助动|系动/.test(role))return 2;
      if(/宾语/.test(role))return 3;
      if(/定语|介词/.test(role))return 1;
      if(/状语|副词/.test(role))return 5;
      return 6;
    }
    function draw(i){
      if(ticket!==token)return;
      const d=data[i],panel=panels[i],top=el('div','top'),bar=el('div','bar');
      const title=el('div','caption',i?'句子成分':'中文翻译');
      if(!i)title.append(el('span','signature','DeepSeek'));
      top.append(title,bar);panel.replaceChildren(top);
      if(i){
        if(d?.skip||d?.error)bar.append(button('分析句子成分','ex',d.skip?'分析成分':'重新分析',()=>request(1,false)));
        if(speechEnabled)bar.append(speaker(text,'en'));bar.append(quit());
        if(Array.isArray(d?.answer)){
          const chips=el('div','chips');
          for(const {label,value} of d.answer){
            const piece=el('div','chunk c'+color(label));piece.append(el('span','role',label),el('span','partText',value));chips.append(piece);
          }
          panel.append(chips);
        }else{
          panel.append(el('div','raw',text));
          if(!d)panel.append(el('div','minor','正在标注句子成分…'));
          else if(d.error&&!data[0]?.error)panel.append(el('div','minor',d.error));
        }
      }else if(d?.answer){
        if(speechEnabled)bar.append(speaker(d.answer,'zh'));
        bar.append(button('复制译文','copy','复制',async b=>{
          try{await navigator.clipboard.writeText(d.answer);b.textContent='已复制'}catch{b.textContent='请手动复制'}
        }));
        panel.append(el('div','translation',d.answer));
      }else if(d?.error){
        bar.append(button('重试翻译','ex','重试',()=>{request(0,false);if(data[1]?.error)request(1,true)}));
        panel.append(el('div','error',d.error));
      }else panel.append(el('div','wait','正在翻译…'));
      position();
    }
    async function request(i,auto){
      if(busy[i]||ticket!==token)return;
      busy[i]=true;data[i]=null;draw(i);
      let res;
      try{res=await ask(auto?'study':'read',{value:text,analysis:!!i})}
      catch{res={error:'连接轻译失败，请刷新网页。'}}
      busy[i]=false;
      if(token!==ticket)return;
      if(res?.hide){close();return}
      data[i]=res||{error:'请求失败，请重试。'};
      draw(i);
    }
    show('pair',cssEl,panels[1],panels[0]);
    ask('speechState').then(yes=>{
      if(yes===true&&token===ticket){speechEnabled=true;draw(0);draw(1)}
    }).catch(()=>{});
    request(0,false);request(1,true);
  }
  async function read(value,rect,example=''){
    close();anchor=rect;const id=token;
    const text=value.trim().replace(/\s+/g,' ');
    if(text.length>1200){notice('请一次选取 1200 字符以内的英文。',true);return}
    if(!/^[^a-z]*[a-z]+(?:[-'’][a-z]+)*[^a-z]*$/i.test(text)){sentenceView(text,id);return}
    const timer=setTimeout(()=>{if(id===token)notice('正在查本地词典…')},150);
    try{
      const data=await ask('read',{value:text});
      if(id!==token)return;
      if(data?.hide)close();
      else if(data?.error)notice(data.error,true);
      else if(data?.type==='word')wordView(data,example);
      else notice('未找到对应释义。',true);
    }catch{if(token===id)notice('轻译已更新，刷新此页面即可。',true)}
    finally{clearTimeout(timer)}
  }
  function editable(n){
    const e=n?.nodeType===1?n:n?.parentElement;
    return !e||e.isContentEditable||e.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[data-lightread],pre,code');
  }
  function select(e){
    const sel=getSelection();
    if(!sel||sel.isCollapsed||sel.rangeCount!==1||editable(sel.anchorNode)||editable(sel.focusNode)||editable(document.activeElement))return;
    const range=sel.getRangeAt(0);
    const value=sel.toString().trim();
    if(!/[A-Za-z]/.test(value)||/[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(value))return;
    if(value.length>1200||range.commonAncestorContainer.nodeType===1&&range.commonAncestorContainer.querySelector('input[type=password]'))return;
    const rects=Array.from(range.getClientRects()).filter(r=>r.width>1&&r.height>3);
    if(!rects.length)return;
    const rect=rects.find(r=>e.clientY>=r.top-2&&e.clientY<=r.bottom+2&&e.clientX>=r.left-12&&e.clientX<=r.right+12)||rects.at(-1);
    if(!e.shiftKey&&(e.clientY<rect.top-22||e.clientY>rect.bottom+22||e.clientX<rect.left-26||e.clientX>rect.right+26))return;
    const example=value.length<66?exampleFor(value):'';
    clearTimeout(selectionTimer);
    selectionTimer=setTimeout(()=>{if(!boxing&&getSelection()?.toString().trim()===value)read(value,rect,example)},e.shiftKey?260:95);
  }
  window.addEventListener('pointerdown',e=>{
    if(!e.isTrusted||boxing||e.composedPath().includes(host))return;
    close();isDown=e.button===0&&!e.ctrlKey&&!e.metaKey&&!editable(e.composedPath()[0]);
    startNode=e.composedPath()[0];
  },true);
  window.addEventListener('pointerup',e=>{
    if(!e.isTrusted||!isDown||boxing||e.button!==0||editable(startNode)||e.composedPath().includes(host))return;
    isDown=false;select(e);
  },true);
  window.addEventListener('keyup',e=>{
    if(e.isTrusted&&!boxing&&e.shiftKey&&/^(Arrow|Home|End)/.test(e.key))select(e);
  },true);
  window.addEventListener('keydown',e=>{
    if(e.isTrusted&&e.altKey&&!e.shiftKey&&!e.ctrlKey&&!e.metaKey&&e.code==='KeyQ'&&!e.repeat&&!editable(e.target)){
      e.preventDefault();
      const id=token;
      setTimeout(async()=>{if(!boxing&&id===token&&await ask('allowBox').catch(()=>false))boxMode()},90);
    }
    if(e.key==='Escape'&&host){if(boxing){e.preventDefault();e.stopPropagation()}close()}
  },true);
  window.addEventListener('scroll',e=>{if(host&&!boxing&&!e.composedPath().includes(host))close()},true);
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
    close();mount();boxing=true;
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
      await nextFrame();await nextFrame();
      if(id!==token)return;
      const timer=setTimeout(()=>{if(token===id)notice('正在本机识别英文…')},450);
      try{
        const res=await ask('scan',{box:bounds,local:localImage(r)});
        if(id!==token)return;
        if(res?.hide)return close();
        if(res?.text)read(res.text,r);
        else notice(res?.error||'请重新框选。',true);
      }catch{if(id===token)notice('识别失败，请刷新后重试。',true)}
      finally{clearTimeout(timer)}
    };
  }
  chrome.runtime.onMessage.addListener((m,_,send)=>{
    if(m.op==='box'){if(!boxing)boxMode();send(true)}
    if(m.op==='pause')close();
  });

})();