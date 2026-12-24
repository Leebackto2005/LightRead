'use strict';
// Runs only on ordinary web pages. Keep original text nodes, links and listeners intact.
function createLreadBilingual({ask,close}){
  const blocks='p,h1,h2,h3,h4,h5,h6,li,blockquote,figcaption,dd,dt,td,th,div,section,article,summary,[role="paragraph"]';
  const ignore='[data-lread-inline],[data-lightread],[hidden],[inert],[aria-hidden="true"],[contenteditable],input,textarea,select,form,button,code,pre,kbd,script,style,noscript,svg,canvas,iframe,[role="textbox"],[role="button"],[translate="no"],.notranslate';
  const excludes=ignore+',nav,footer,[role="navigation"],[role="toolbar"],[role="menu"],[role="dialog"],dialog';
  const active=new Map();
  let mode='',bar=null,outline=null,epoch=0,listener=null,timer,stamp=-1000,working=false;
  function textOf(p){
    if(!p?.isConnected||p.closest(excludes)||p.querySelector(blocks)||!p.getClientRects().length)return '';
    if(p.querySelector(ignore)||p.matches('div,article,section')&&p.querySelector('ul,ol,table,main,header,aside,figure'))return '';
    if(p.checkVisibility&&!p.checkVisibility({opacityProperty:true,visibilityProperty:true}))return '';
    for(const child of p.querySelectorAll('*')){
      if(child.checkVisibility&&!child.checkVisibility({opacityProperty:true,visibilityProperty:true})&&child.textContent.trim())return '';
    }
    const text=LRWords.clean(p.innerText||'').replace(/\s+/g,' ').trim();
    if(!/[a-z]{2}/i.test(text)||!/[a-z].*\s.*[a-z]/i.test(text)||/[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]|https?:|www\.|@|(?:^|[^a-z])sk[-_]|bearer\s|password\s*[:=]|api[-_ ]?key\s*[:=]|secret\s*[:=]|\b\d[\d -]{7,}\d\b|[a-zA-Z0-9_-]{28,}|[{}<>]|:\/\//i.test(text))return '';
    return text;
  }
  function chunks(text){
    const list=[];
    while(text.length>1200){
      const sample=text.slice(0,1150);
      const end=Math.max(sample.lastIndexOf('. '),sample.lastIndexOf('! '),sample.lastIndexOf('? '));
      const split=end>500?end+1:sample.lastIndexOf(' ');
      if(split<1)return [];
      list.push(text.slice(0,split));text=text.slice(split).trim();
    }
    return list.concat(text);
  }
  function layer(p){
    const host=document.createElement('span');
    host.setAttribute('data-lread-inline',p?'translation':'controls');
    host.setAttribute('translate','no');
    const root=host.attachShadow({mode:'closed'});
    const style=document.createElement('style');
    style.textContent=':host{all:initial!important;display:block!important}*{box-sizing:border-box}button{cursor:pointer;color:inherit;border:0;font:600 13px/1.6 system-ui;background:none;border-radius:8px;padding:5px 9px}button:hover{background:#0001}button:focus-visible{outline:2px solid #ab1750}'+
      '.tools{display:flex;align-items:center;gap:8px;flex-wrap:wrap;color:#314826;background:#fffcf5f7;border:1px solid #cad8bc;box-shadow:0 8px 30px #13260926;border-radius:15px;padding:8px 11px;font:500 13px/1.6 system-ui;max-width:min(510px,94vw);backdrop-filter:blur(18px)}b{font:700 15px monospace}b:after{content:"_";color:#922ae0}.primary{background:#385424;color:white}.primary:hover{background:#243d14}.zh{margin:.35em 0 .95em;border-inline-start:3px solid #82ab53;padding:.35em .85em;border-radius:0 7px 7px 0;line-height:1.8;font-family:system-ui,"Microsoft YaHei",sans-serif;overflow-wrap:anywhere;background:#8aa96a14;white-space:pre-wrap;letter-spacing:normal}';
    root.append(style);
    if(p){
      // Put table cells and list items inside their semantic parent.
      if(p.matches('li,td,th,dd,dt'))p.append(host);else p.after(host);
    }else{
      for(const [key,val] of Object.entries({position:'fixed',left:'50%',bottom:'20px',transform:'translateX(-50%)','z-index':'2147483647',width:'max-content'}))host.style.setProperty(key,val,'important');
      document.documentElement.append(host);
    }
    return {host,root};
  }
  function node(tag,text,cls=''){
    const n=document.createElement(tag);n.className=cls;n.textContent=text;return n;
  }
  function tool(text,label='',run=null){
    bar?.remove();
    const {host,root}=layer();bar=host;
    const row=node('div','','tools'),description=node('span',text);
    description.setAttribute('role','status');row.append(node('b','Lread'),description);
    const button=(name,fn,cls)=>{
      const b=node('button',name,cls);b.type='button';b.onclick=e=>{if(e.isTrusted)fn()};row.append(b);
    };
    if(label)button(label,run,'primary');
    button(active.size?'恢复原文':'取消',stop);
    root.append(row);
  }
  function cancelPick(){
    listener?.abort();listener=null;outline?.remove();outline=null;
    if(mode==='pick'){mode='';bar?.remove();bar=null}
  }
  function stop(){
    epoch++;clearTimeout(timer);cancelPick();bar?.remove();bar=null;mode='';working=false;
    for(const {host,client} of active.values()){client.close();host.remove()}
    active.clear();
  }
  function pick(){
    mode='pick';tool('移到英文段落上，点击翻译 · Esc 退出');
    outline=document.createElement('div');
    outline.style.cssText='position:fixed;pointer-events:none;display:none;z-index:2147483646;border:2px solid #82ac49;border-radius:7px;background:#b1dd561b;';
    document.documentElement.append(outline);
    listener=new AbortController();
    const opts={signal:listener.signal,capture:true};
    const target=e=>{
      if(!e.isTrusted||e.target===bar||!e.target?.closest||e.target.closest(ignore))return;
      const p=e.target.closest(blocks);
      if(textOf(p))return p;
    };
    window.addEventListener('pointermove',e=>{
      const p=target(e);
      if(!p){outline.style.display='none';return}
      const r=p.getBoundingClientRect();
      Object.assign(outline.style,{display:'block',left:r.x-4+'px',top:r.y-3+'px',width:r.width+8+'px',height:r.height+6+'px'});
    },opts);
    window.addEventListener('scroll',()=>{outline.style.display='none'},opts);
    window.addEventListener('click',e=>{
      if(!e.isTrusted||e.target===bar)return;
      const p=target(e);
      if(!p){tool('请选择包含多个英文单词的正文段落');return}
      e.preventDefault();e.stopImmediatePropagation();
      cancelPick();run([{p,text:textOf(p)}],false);
    },opts);
  }
  async function translate({p,text},id){
    if(!text||textOf(p)!==text)return false;
    const old=active.get(p);
    if(old){old.client.close();old.host.remove();active.delete(p)}
    const {fontSize,color}=getComputedStyle(p);
    const {root,host}=layer(p),client=createLightReadText();
    active.set(p,{host,client});
    const box=node('div','正在翻译…','zh');box.lang='zh-CN';
    box.style.color=color;box.style.fontSize=Math.min(21,Math.max(14,parseFloat(fontSize)))+'px';
    root.append(box);
    const results=[],parts=chunks(text);
    for(const part of parts){
      const result=await client.read(part,false,false,v=>{if(id===epoch)box.textContent=results.join('')+v});
      if(id!==epoch)return false;
      if(!p.isConnected||!host.isConnected||(!p.contains(host)&&textOf(p)!==text)){
        host.remove();active.delete(p);return false;
      }
      if(typeof result?.answer!=='string'){box.textContent=result?.error||'未能翻译这一段。';return false}
      results.push(result.answer);box.textContent=results.join('');
    }
    return parts.length>0;
  }
  async function run(rows,full){
    if(working)return;
    working=true;mode=full?'page':'block';
    const id=epoch,failed=[];let i=0,done=0;
    tool('正在翻译 · 0 / '+rows.length);
    async function consume(){
      while(id===epoch&&i<rows.length){
        const row=rows[i++];
        const ok=await translate(row,id).catch(()=>false);
        if(id!==epoch)return;
        if(!ok)failed.push(row);
        tool('正在翻译 · '+(++done)+' / '+rows.length);
      }
    }
    await Promise.all([consume(),consume()]);
    if(id!==epoch)return;
    working=false;
    const count=rows.length-failed.length;
    if(failed.length)tool('已翻译 '+count+' 段 · '+failed.length+' 段未完成','重试',()=>run(failed,full));
    else tool(full?'双语对照 · '+count+' 段':'段落已翻译 · Alt+S 继续点选');
  }
  async function toggle(cmd){
    stamp=performance.now();close();
    if(mode==='pick'&&cmd==='read-block'){cancelPick();if(active.size){mode='block';tool('已保留译文 · Alt+S 继续点选')}return}
    if(cmd==='read-page'&&['page','confirm'].includes(mode)){stop();return}
    if(cmd==='read-block'&&mode==='block'&&!working){cancelPick();epoch++}
    else stop();
    const id=epoch;
    const ok=await ask('canTranslate').catch(()=>null);
    if(id!==epoch)return;
    if(!ok?.ok){tool(ok?.error||'请刷新页面后重试。');return}
    if(cmd==='read-block'){pick();return}
    const rows=[];
    for(const p of document.body.querySelectorAll(blocks)){
      const text=textOf(p);
      if(text)rows.push({p,text});
    }
    if(!rows.length){tool('未找到可翻译的英文正文');return}
    mode='confirm';
    const calls=rows.reduce((n,r)=>n+chunks(r.text).length,0);
    tool('将向 DeepSeek 发送 '+rows.length+' 段英文，预计 '+calls+' 次翻译，按量计费。','开始翻译',()=>run(rows,true));
  }
  function fallback(cmd){
    const start=stamp;
    clearTimeout(timer);
    timer=setTimeout(async()=>{
      if(stamp!==start||document.hidden)return;
      if(await ask('allowMode',{cmd}).catch(()=>false)&&stamp===start&&!document.hidden)toggle(cmd);
    },140);
  }
  window.addEventListener('pagehide',stop);
  return {toggle,stop,cancelPick,fallback,picking:()=>mode==='pick'};
}
