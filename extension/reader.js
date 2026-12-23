'use strict';
(async()=>{
  const $=id=>document.getElementById(id);
  const {normal,tokens,pieces,parse,words,cloze,grade}=LreadCore;
  const {icon,brand,categories,plate}=LreadArt;
  const installed=location.protocol==='chrome-extension:'&&!!globalThis.chrome?.runtime?.id;
  const offline=location.protocol==='file:';
  const base='https://wuliaoplus.fun/lightread/';
  const embedded=typeof LreadOffline!=='undefined'?LreadOffline:null;
  const framed=installed&&window.parent!==window;
  const owner='https://wuliaoplus.fun';
  if(framed){
    const ticket=location.hash.slice(1);
    if(window.parent!==window.top||location.ancestorOrigins[0]!==owner||
       !/^bridge-[a-f0-9-]{36}$/.test(ticket)||
       !(await chrome.runtime.sendMessage({to:'worker',op:'verifyReader',ticket}).catch(()=>null))?.valid){
      document.body.replaceChildren();return;
    }
    window.__lreadVerified=true;setupLreadSelection();
  }
  const small=matchMedia('(max-width: 1080px)');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const node=(tag,cls='',text='')=>{
    const n=document.createElement(tag);n.className=cls;n.textContent=text;return n;
  };
  const btn=(text,fn,cls='')=>{const b=node('button',cls,text);b.type='button';b.onclick=fn;return b};
  const pad=n=>String(n).padStart(2,'0');
  for(const x of document.querySelectorAll('[data-icon]'))x.append(icon(x.dataset.icon));
  $('brandArt').append(brand());
  const say=(()=>{let timer;return t=>{
    clearTimeout(timer);$('status').textContent=t;
    if(t)timer=setTimeout(()=>$('status').textContent='',3200);
  }})();
  const session=installed?'extension':offline?'file':'open';
  const prefix='lread.v1.'+session+'.';
  function get(k,def){try{return JSON.parse(localStorage.getItem(prefix+k))??def}catch{return def}}
  function save(k,v){
    try{localStorage.setItem(prefix+k,JSON.stringify(v));return true}
    catch{say('本机存储不可用，进度只在本页保留。');return false}
  }
  async function asset(f){
    if(!installed)return null;
    try{
      const r=await fetch(chrome.runtime.getURL(f),{credentials:'omit',cache:'no-store'});
      if(r.ok)return await r.json();
    }catch{}
    return null;
  }
  const checkList=arr=>{
    if(!Array.isArray(arr))return [];
    const out=[];
    for(const a of arr){
      try{
        if(!/^[a-z0-9-]{3,48}$/.test(a.id)||!Object.hasOwn(categories,a.category)||
          typeof a.zh!=='string'||typeof a.title!=='string'||typeof a.source!=='string'||
          !/^https:\/\/[a-z\d.-]+\//.test(a.link)||!words(a.words))continue;
        out.push({...a,...parse(a,a.words)});
      }catch{}
    }
    return out;
  };
  const [personal,examSeed,examStore]=await Promise.all([
    embedded||asset('edition.json'),embedded?.exam||asset('exam.json'),
    installed?chrome.storage.local.get(LreadExam.key).then(v=>v[LreadExam.key]).catch(()=>null):null
  ]);
  const keepExam=installed?data=>chrome.storage.local.set({[LreadExam.key]:data}):null;
  const publicSet=checkList(LreadLibrary);
  const mySet=checkList(personal?.items);
  const newSet=new Set(personal?.fresh||[]);
  const created=installed?checkList(get('created',[])):[];
  let daily=null;
  const all=[...created,...mySet,...publicSet];
  const todaySet=[];
  let dayPlan=null,openGroup=null,dayBusy=false;
  if(!publicSet.length){$('story').textContent='未加载到读物，请刷新页面。';return}
  const records=get('scores',{}),readItems=new Set(get('complete',[])),recent=get('last','');
  const settings=get('preferences',{size:21,animation:true,highlight:true});
  const recordFor=(a,w)=>records[a.id+'_'+w];
  const targetById=id=>all.find(a=>a.id===id);
  const initialId=framed||((installed||offline)&&!location.hash&&mySet.length)?'mine':location.hash.slice(1);
  const lastPrivate=[...mySet,...created].find(a=>a.id===recent);
  const preferred=(initialId==='mine'?(lastPrivate||mySet[0]||created[0]):targetById(initialId))||
    targetById(recent)||mySet[0]||all[0];
  if(installed&&initialId)history.replaceState(null,'',location.pathname);
  let story=preferred,section=sectionOf(story),mode='en',category='',wordIndex=0;
  let guesses=[],checked=false,titleTimer,canvasRefresh=0,composerDraft='',writing=false;
  const allChapters=()=>section==='today'?todaySet:section==='mine'?mySet:section==='made'?created:publicSet;
  const sectionTitle=()=>section==='today'?'今日串读':section==='mine'?'考研串读':section==='made'?'我的串文':'公开选读';
  function sectionOf(a){return todaySet.includes(a)?'today':mySet.includes(a)?'mine':created.includes(a)?'made':'open'}
  function filtered(){
    const s=normal($('search').value);
    return allChapters().filter(a=>(!category||a.category===category)&&
      (!s||[a.category,a.title,a.zh,...a.words,...a.gloss].some(t=>normal(t).includes(s))));
  }
  function score(a,w,val){
    const id=a.id+'_'+w;
    if(val)records[id]=val;else delete records[id];
    save('scores',records);updateDue();
  }
  function dueItems(){
    return all.flatMap(a=>a.words.filter(w=>recordFor(a,w)==='again').map(w=>({a,w})));
  }
  function updateDue(){
    const count=dueItems().length;
    $('due').textContent=count;$('due').hidden=!count;
  }
  function sidebar(){
    const set=allChapters(),matches=filtered();
    $('edition').textContent=sectionTitle();
    $('editionCount').textContent=pad(set.length);
    $('filters').replaceChildren(...['',...new Set(set.map(a=>a.category))].map(t=>{
      const b=btn('',()=>{category=t;sidebar()},'sq');
      b.title=t||'全部';b.setAttribute('aria-label',b.title);b.setAttribute('aria-pressed',t===category);
      if(t)b.append(icon(categories[t][0]));else b.textContent='全部';
      return b;
    }));
    $('resultCount').textContent=matches.length+' 篇';
    const nodes=matches.map(a=>{
      const b=btn('',()=>go(a),'chapter');b.setAttribute('aria-current',a===story?'page':'false');
      b.append(node('span','code',pad(set.indexOf(a)+1)));
      const label=node('span','chapterLabel');
      label.append(node('strong','',a.title),node('span','',a.zh));
      b.append(label);
      if(readItems.has(a.id))b.append(icon('check'));
      else if(a===story)b.append(node('i','dot'));
      return b;
    });
    if(!nodes.length)nodes.push(node('p','empty','没有匹配的篇目。换个关键词，或切回全部主题。'));
    $('chapters').replaceChildren(...nodes);
    $('shelfName').textContent=mySet.length||created.length?'切换读本':'选读说明';
    const count=set.filter(a=>readItems.has(a.id)).length;
    $('shelfRatio').textContent=pad(count)+' / '+pad(set.length);
    $('shelfMeter').max=set.length;$('shelfMeter').value=count;
    const steps=Math.min(set.length,28);
    const done=steps?Math.round(count*steps/set.length):0;
    $('readTrack').replaceChildren(node('span','','#'.repeat(done)),document.createTextNode('·'.repeat(steps-done)));
  }
  function openIndex(v){
    document.body.classList.toggle('showIndex',v);$('shade').hidden=!v;
    $('hamburger').setAttribute('aria-expanded',v);
    for(const id of ['main','side'])$(id).inert=v;
    if(v)$('chapters').querySelector('[aria-current="page"]')?.scrollIntoView({block:'nearest'});
  }
  $('hamburger').onclick=()=>openIndex(true);
  $('closeIndex').onclick=$('shade').onclick=()=>openIndex(false);
  function findChapter(open){
    $('finder').hidden=!open;$('findChapter').setAttribute('aria-expanded',open);
    if(open)$('search').focus();
    else if(category||$('search').value){resetQuery();sidebar()}
  }
  $('findChapter').onclick=()=>findChapter($('finder').hidden);
  $('search').oninput=sidebar;
  function resetQuery(){category='';$('search').value=''}
  function go(item,selectWord='',options={}){
    if(!item)return;
    const nextSection=sectionOf(item);
    if(options.reset||section!==nextSection)resetQuery();
    if($('modal').open)$('modal').close();
    openIndex(false);closeWord();
    section=nextSection;story=item;mode='en';guesses=[];checked=false;selectedHit='';
    wordIndex=Math.max(0,story.words.indexOf(selectWord));
    save('last',story.id);
    if(!offline&&!installed)history.replaceState(null,'','#'+story.id);
    render();
    if(selectWord)choose(wordIndex,true,true);
    else window.scrollTo(0,0);
  }
  const fullText=a=>a.paragraphs.map(p=>p.en).join(' ');
  const animates=()=>settings.animation&&!reduced.matches;
  function draw(){
    cancelAnimationFrame(canvasRefresh);
    canvasRefresh=requestAnimationFrame(()=>plate($('plate'),story.category));
  }
  const artResize=new ResizeObserver(draw);artResize.observe($('plate'));
  function heading(){
    clearInterval(titleTimer);
    const title=story.title,box=$('title');
    box.textContent='';box.setAttribute('aria-label',title);
    const reserve=node('span','reserve',title);reserve.setAttribute('aria-hidden','true');
    const visible=node('span','typed',title);visible.setAttribute('aria-hidden','true');
    box.append(reserve,visible);
    $('hero').classList.remove('animate');
    if(animates()){
      void box.offsetWidth;
      $('hero').classList.add('animate');
      let i=1;visible.textContent=title[0];
      titleTimer=setInterval(()=>{
        visible.textContent=title.slice(0,++i);
        if(i>=title.length)clearInterval(titleTimer);
      },Math.min(39,560/title.length));
    }
    $('replay').hidden=!animates();
  }
  $('replay').onclick=heading;
  function info(){
    const set=allChapters(),pos=set.indexOf(story);
    document.title=story.title+' · Lread';
    const [sym,tag]=categories[story.category];
    $('artType').replaceChildren(icon(sym),document.createTextNode(tag+' / '+story.category));
    $('issueNo').textContent='NO.'+pad(pos+1);
    $('subtitle').textContent=story.zh;
    $('metrics').textContent=tokens(fullText(story)).length+' 词 · '+story.words.length+' 个目标词';
    $('question').textContent=story.question;
    $('source').href=story.link;$('source').replaceChildren(document.createTextNode('延伸阅读 · '+story.source),icon('out'));
    $('credit').textContent=created.includes(story)||section==='today'?'DeepSeek 生成 · 内容供练习参考':'DeepSeek 初拟 · Lread 校订';
    $('prev').disabled=pos===0;
    const more=section==='today'&&pos===set.length-1&&dayPlan.groups.length>set.length;
    $('next').replaceChildren(document.createTextNode(more?'生成下一篇':pos===set.length-1?'回到首篇':'下一篇'),icon('right'));
    $('read').lastElementChild.textContent=readItems.has(story.id)?'已读':'标为已读';
    $('read').setAttribute('aria-pressed',readItems.has(story.id));
  }
  $('prev').onclick=()=>go(allChapters()[allChapters().indexOf(story)-1], '',{reset:true});
  $('next').onclick=e=>{
    const list=allChapters(),n=list.indexOf(story)+1;
    if(section==='today'&&n===list.length&&n<dayPlan.groups.length){
      if(e.isTrusted&&!dayBusy)openGroup(n,true);
    }else go(list[n%list.length],'',{reset:true});
  };
  $('read').onclick=()=>{
    if(readItems.has(story.id))readItems.delete(story.id);else readItems.add(story.id);
    save('complete',[...readItems]);info();sidebar();
  };
  function closeWord(){$('focusCard').classList.remove('float')}
  $('mobileClose').onclick=closeWord;
  let selectedHit='';
  function choose(i,show=false,scroll=false,hit=null){
    wordIndex=i;
    const matches=[...$('story').querySelectorAll('[data-word="'+i+'"]')];
    const target=hit||(!scroll&&matches.find(el=>el.dataset.hit===selectedHit))||matches[0];
    selectedHit=target?.dataset.hit||'';
    for(const el of document.querySelectorAll('[data-word]')){
      el.setAttribute('aria-pressed',el.classList.contains('target')?el===target:Number(el.dataset.word)===i);
    }
    const floating=small.matches||document.body.classList.contains('focus');
    if(show&&floating)$('focusCard').classList.add('float');
    const word=story.words[i],gloss=story.gloss[i],value=recordFor(story,word);
    const state=exam.tag(word);
    const tag=section==='today'?(story.fresh.includes(word)?'已背 · 新词':'已背 · 复习词'):
      section==='mine'?(newSet.has(word)?'已背 · 新词':'已背 · 复习词'):state?'考研 · '+state:'';
    const heading=node('div','wordHead');
    heading.append(node('strong','',word));
    if(tag)heading.append(node('span','badge',tag));
    const box=$('focusBody');
    box.replaceChildren(heading,node('p','',gloss));
    if(target){
      const [paragraph,offset]=selectedHit.split(':').map(Number);
      const quote=LreadCore.sentenceAt(story.paragraphs[paragraph].en,offset);
      const line=node('p','quote');
      line.lang='en';
      pieces(quote).forEach((fragment,index)=>{
        line.append(index%2&&normal(fragment)===word?node('strong','',fragment):document.createTextNode(fragment));
      });
      if(quote)box.append(line);
    }
    for(const key of ['known','again'])$(key).setAttribute('aria-pressed',value===key);
    if(target&&scroll){
      target.scrollIntoView({block:'center',behavior:animates()?'smooth':'instant'});
      target.focus({preventScroll:true});
    }else if(target&&show&&floating){
      const a=target.getBoundingClientRect(),b=$('focusCard').getBoundingClientRect();
      if(a.bottom>b.top-12&&a.right>b.left)window.scrollBy(0,a.bottom-b.top+18);
    }
    if(show&&!floating)$('side').scrollTop=0;
  }
  function wordPanel(){
    const hide=mode==='test'&&!checked;
    $('wordCount').textContent=pad(story.words.filter(w=>recordFor(story,w)==='known').length)+'/'+pad(story.words.length);
    const indices=story.words.map((_,n)=>n);
    if(hide)indices.sort((a,b)=>story.words[a].localeCompare(story.words[b]));
    $('wordList').replaceChildren(...indices.map(i=>{
      const word=story.words[i],s=recordFor(story,word);
      const b=btn('',()=>{if(hide)insert(word);else choose(i,true,true)},'wordRow');
      if(!hide)b.dataset.word=i;
      b.append(node('span','wordKey',word));
      const def=story.gloss[i].replace(/^[a-z.]+\.?\s*/i,'').split(/[，、（]/)[0];
      const tail=node('span','shortGloss',hide?'＋':def);
      b.append(tail);
      if(s&&!hide)b.append(node('i','flag '+s));
      return b;
    }));
    const list=$('wordCard');
    if(hide&&!list.dataset.practice){
      list.dataset.practice=list.open?'open':'closed';list.open=true;
    }else if(!hide&&list.dataset.practice){
      list.open=list.dataset.practice==='open';delete list.dataset.practice;
    }
    $('focusCard').hidden=hide;$('quiz').replaceChildren(icon(mode==='test'?'book':'pen'),document.createTextNode(mode==='test'?'返回阅读':'填空自测'),icon('right'));
    if(!hide)choose(wordIndex);
  }
  for(const key of ['known','again'])$(key).onclick=()=>{
    const w=story.words[wordIndex];
    const value=recordFor(story,w)===key?'':key;
    score(story,w,value);wordPanel();
    say(w+(value==='again'?' 已放入复习':value==='known'?' 已标记为掌握':' 已取消标记'));
  };
  function render(){
    sidebar();heading();draw();info();body();updateDue();
    const b=$('chapters').querySelector('[aria-current="page"]');
    if(b&&b.offsetTop+b.offsetHeight>$('chapters').clientHeight)$('chapters').scrollTop=Math.max(0,b.offsetTop-60);
  }
  let focusedBlank=0;
  function insert(word){
    const inputs=[...document.querySelectorAll('.gap')];
    const field=inputs[focusedBlank]||inputs.find(i=>!i.value);
    if(!field)return;
    field.value=word;field.dispatchEvent(new Event('input'));
    const next=inputs.find(i=>!i.value);
    if(next)next.focus();else $('check').focus();
  }
  function blank(n){
    const f=node('input','gap');f.setAttribute('aria-label','第 '+(n+1)+' 空');
    f.placeholder=pad(n+1);f.maxLength=42;f.autocomplete='off';f.spellcheck=false;
    f.setAttribute('autocapitalize','none');f.value=guesses[n]||'';
    f.oninput=()=>{guesses[n]=f.value};f.onfocus=()=>{focusedBlank=n};
    f.onkeydown=e=>{
      if(e.key==='Enter'){
        e.preventDefault();
        const inputs=$('story').querySelectorAll('.gap');(inputs[n+1]||$('check')).focus();
      }
    };
    return f;
  }
  function body(){
    const test=mode==='test',blind=test&&!checked;
    const order=cloze(story),seen=new Set(),results=grade(story,guesses);
    document.body.classList.toggle('testing',blind);
    document.body.classList.toggle('plain',settings.highlight===false&&!test);
    document.querySelectorAll('[data-mode]').forEach(n=>n.setAttribute('aria-pressed',n.dataset.mode===mode));
    $('story').replaceChildren();
    if(blind){
      focusedBlank=Math.max(0,order.findIndex((w,n)=>!guesses[n]));
      $('story').append(node('p','tip','按上下文填入本篇单词。相同编号共用一个答案。'));
      const bank=node('details','bank');
      bank.append(node('summary','','查看备选词'));
      for(const w of [...order].sort())bank.append(btn(w,()=>insert(w)));
      $('story').append(bank);
    }
    story.paragraphs.forEach((p,index)=>{
      const section=node('section','para'),row=node('p','en');row.lang='en';
      const zh=node('p','zh',p.zh);zh.hidden=mode!=='dual';zh.id='zh-'+index;
      const show=btn('',()=>{
        zh.hidden=!zh.hidden;show.setAttribute('aria-expanded',String(!zh.hidden));
      },'toggleZh');
      show.setAttribute('aria-expanded',String(!zh.hidden));
      show.setAttribute('aria-controls',zh.id);
      show.setAttribute('aria-label','第 '+(index+1)+' 段译文');
      show.title='显示或隐藏本段译文';show.append(icon('translate'));
      if(!blind)section.append(show);
      let offset=0;
      pieces(p.en).forEach((fragment,part)=>{
        const start=offset;offset+=fragment.length;
        const w=normal(fragment),i=part%2?story.words.indexOf(w):-1;
        if(i<0){row.append(document.createTextNode(fragment));return}
        const n=order.indexOf(w);
        if(blind){
          if(!seen.has(w))row.append(blank(n));
          else row.append(btn('['+pad(n+1)+']',()=>$('story').querySelectorAll('.gap')[n]?.focus(),'cross'));
        }else{
          // A native button suppresses selection drags in Chromium. This inline
          // focusable word keeps normal text selection and keyboard activation.
          const word=node('span','target',fragment);word.tabIndex=0;word.setAttribute('role','button');
          word.onclick=()=>{if(window.getSelection()?.isCollapsed!==false)choose(i,true,false,word)};
          word.onkeydown=e=>{
            if(e.key===' '||e.key==='Enter'){e.preventDefault();choose(i,true,false,word)}
          };
          word.dataset.word=i;word.dataset.hit=index+':'+start;
          if(test)word.classList.add(results[n].correct?'right':'wrong');
          row.append(word);
        }
        seen.add(w);
      });
      section.append(row,zh);$('story').append(section);
    });
    $('further').hidden=blind;
    $('practice').hidden=!test;$('practice').replaceChildren();
    if(blind){
      const check=btn('核对答案',()=>{
        const any=guesses.some(g=>g?.trim());
        if(!any){$('story').querySelector('.gap').focus();say('先试着填一个词。');return}
        checked=true;
        const next=grade(story,guesses);
        next.forEach(r=>score(story,r.word,r.correct?'known':'again'));
        body();$('practice').scrollIntoView({block:'center'});
      },'solid');check.id='check';
      $('practice').append(check,node('span','subtle','空白和答错的词会加入复习。'));
    }else if(test){
      const line=node('div','resultsLine');
      line.append(node('b','',results.filter(r=>r.correct).length+' / '+results.length+' 答对'),
        btn('再做一次',()=>{guesses=[];checked=false;body();$('story').querySelector('.gap')?.focus()}),
        btn('返回原文',()=>switchMode('en')));
      $('practice').append(line);
      results.forEach((r,n)=>{
        const tr=node('div','result '+(r.correct?'pass':'fail'));
        tr.append(node('span','code',pad(n+1)),node('span','guess',r.correct?'✓':guesses[n]?.trim()||'未填'),
          btn(r.word,()=>choose(story.words.indexOf(r.word),true,true)),node('span','',story.gloss[story.words.indexOf(r.word)]));
        $('practice').append(tr);
      });
    }
    wordPanel();
  }
  function switchMode(next){
    if(next===mode)return;
    closeWord();mode=next;body();
    if(next==='test'&&!checked)$('story').querySelector('.gap')?.focus({preventScroll:true});
    $('tools').scrollIntoView({block:'nearest'});
  }
  for(const b of document.querySelectorAll('[data-mode]'))b.onclick=()=>switchMode(b.dataset.mode);
  $('quiz').onclick=()=>{switchMode(mode==='test'?'en':'test');$('tools').scrollIntoView({block:'start'})};
  $('library').onclick=()=>{switchMode('en');window.scrollTo(0,0)};
  $('brand').onclick=()=>go(allChapters()[0],'',{reset:true});
  function focusView(on){
    document.body.classList.toggle('focus',on);$('distraction').setAttribute('aria-pressed',on);
    $('focusLabel').textContent=$('distraction').title=on?'退出专注':'专注阅读';
    closeWord();
  }
  $('distraction').onclick=()=>focusView(!document.body.classList.contains('focus'));
  function modal(title,...content){
    closeWord();openIndex(false);
    $('modalTitle').textContent=title;
    $('modalBody').replaceChildren(...content);
    if(!$('modal').open)$('modal').showModal();
    $('modalBody').scrollTop=0;
  }
  $('dismiss').onclick=()=>$('modal').close();
  $('modal').onclick=e=>{if(e.target!==$('modal'))return;
    const r=$('modal').getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('modal').close()};
  $('review').onclick=()=>{
    const items=dueItems();
    const hint=node('p','subtle',items.length?'先回想词义，再翻开检查。点出处可以回到原文。':'文中选词后点「再练」，或先做一轮填空。答错或没填的词会留在这里。');
    const stack=node('div','mistakes');
    const rerender=()=>{if($('modal').open)$('review').click()};
    for(const {a,w} of items){
      const group=node('div','mistake'),reveal=node('details');
      reveal.append(node('summary','',w),node('p','',a.gloss[a.words.indexOf(w)]));
      group.append(reveal,btn(a.title+' ↗',()=>go(a,w,{reset:true})),btn('掌握',()=>{score(a,w,'known');wordPanel();rerender()}));
      stack.append(group);
    }
    modal('待复习 · '+items.length,hint,stack,btn(items.length?'回到第一处':'试试本篇填空',()=>{
      $('modal').close();
      if(items.length)go(items[0].a,items[0].w,{reset:true});
      else switchMode('test');
    },'solid'));
  };
  function setPrefs(){
    document.documentElement.style.setProperty('--font-size',Math.max(16,Math.min(24,settings.size||21))+'px');
  }
  $('type').onclick=()=>{
    const group=node('div','choices');
    const size=node('input');size.type='range';size.min=16;size.max=24;size.value=settings.size;
    const out=node('span','code',size.value+' px');
    size.oninput=()=>{settings.size=+size.value;out.textContent=size.value+' px';setPrefs();save('preferences',settings)};
    const row=node('label','choice','英文字号');row.append(size,out);group.append(row);
    for(const [k,name] of [['highlight','标出目标词'],['animation','播放标题动画']]){
      const label=node('label','choice',name),input=node('input');input.type='checkbox';input.checked=!!settings[k];
      if(k==='animation'&&reduced.matches){input.checked=false;input.disabled=true;label.append(node('small','','系统已减少动态效果'))}
      input.onchange=()=>{settings[k]=input.checked;save('preferences',settings);if(k==='animation')heading();else body()};
      label.append(input);group.append(label);
    }
    modal('阅读偏好',group,node('p','subtle','按 / 查找本辑文章和单词。按 Esc 收起浮层或退出专注阅读。'));
  };
  function about(){
    const text=installed?'个人读物和练习留在本机。新串文时，所选词和主题会发给 DeepSeek。网页不接收个人词表。':
      offline?'这份离线读本含个人词表，请保存在自己的设备上。':
      '这里收录独立选编的双语短文。练习记录只保存在当前浏览器。使用已安装的 Lread 可切换到个人词表。';
    const box=node('div','aboutText');
    for(const s of ['每篇围绕一个问题。点带下划线的词看释义和原句，点段落旁的译文图标，单独翻开这一段。读完切到「填空」，再试着把词放回去。',text,
      '文中场景为学习创作。每篇末尾的延伸阅读提供知识背景，外部资料不涉及你的练习记录。'])box.append(node('p','',s));
    modal('关于 Lread',box);
  }
  $('about').onclick=about;
  if(!installed&&!offline&&$('installGuide')){
    const showInstall=()=>{
      const download=$('downloadPlugin').cloneNode(false);
      download.removeAttribute('id');download.className='installLink';
      download.textContent='下载插件 · Edge / Ego Lite';
      modal('安装 Lread',$('installGuide').content.cloneNode(true),download);
    };
    $('installHelp').onclick=showInstall;
    $('installMobile').onclick=showInstall;
  }
  $('setShelf').onclick=()=>{
    if(!mySet.length&&!created.length)return about();
    const list=node('div','shelves');
    for(const [label,items] of [['今日串读',todaySet],['考研串读',mySet],['我的串文',created],['公开选读',publicSet]]){
      if(!items.length)continue;
      const b=btn('',()=>go(items.includes(story)?story:items[0],'',{reset:true}),'shelfRow');
      b.append(node('strong','',label+' · '+items.length+' 篇'),node('small','',items===todaySet?
        dayPlan.date+' · 已生成 '+todaySet.length+' / '+dayPlan.groups.length+' 篇':items===mySet?
        personal.date+' · '+personal.book+' · '+newSet.size+' 新词 / '+personal.review.length+' 复习词':
        items===created?'用自己选的词写成的文章':'胶片、声音、时尚、设计与计算机'),icon('right'));list.append(b);
    }
    modal('选择读本',list);
  };
  function openSite(){
    if(framed){window.parent.postMessage('lread-public',owner);return}
    const url=base+(section==='open'?'#'+story.id:'#public');
    window.open(url,'_blank','noopener,noreferrer');
  }
  function composeFrom(list){
    if(list)composerDraft=list.join(', ');
    if(framed){
      const draft=list||[];
      chrome.runtime.sendMessage({to:'worker',op:'openCompose',words:draft}).then(r=>{
        if(!r?.ok)throw Error();
        if($('modal').open)$('modal').close();
      }).catch(()=>{if($('modal').open)$('modal').close();say('请在插件的「词文串学」里打开新串文。')});
      return;
    }
    composer();
  }
  function composer(){
    if(writing){say('正在写作，完成后会在本机打开。');return}
    const area=node('textarea');area.rows=3;area.maxLength=450;area.placeholder='例如 grain, shadow, print';
    area.setAttribute('aria-label','要串起来的英文单词');area.spellcheck=false;
    area.value=composerDraft;
    area.oninput=()=>{composerDraft=area.value};
    const fill=arr=>{area.value=arr.join(', ');area.oninput()};
    const picks=node('div','picks'),dd=node('select');dd.setAttribute('aria-label','科普主题');
    for(const a of publicSet){
      const opt=node('option','',a.category+' · '+a.zh);opt.value=a.key;dd.append(opt);
    }
    const message=node('p','formNote','可改写选词。用英文逗号或空格隔开。');
    const useBook=async()=>{
      const local=chrome.storage.local;
      const fields=typeof local.getKeys==='function'?(await local.getKeys()).filter(k=>k.startsWith('word:')):null;
      const obj=await local.get(fields);
      const list=Object.entries(obj).filter(([k,v])=>k.startsWith('word:')&&words([v?.word]))
        .sort((a,b)=>b[1].at-a[1].at).slice(0,8).map(([,v])=>normal(v.word));
      if(list.length)fill(list);else message.textContent='生词本里还没有合适的词。你也可以手动输入。';
    };
    picks.append(btn('本篇用词',()=>fill(story.words)),btn('生词本',useBook),btn('待复习',()=>{
      const due=[...new Set(dueItems().map(x=>x.w))].slice(0,8);
      if(!due.length)message.textContent='暂时没有要复习的词。';else fill(due);
    }));
    if(mySet.length)picks.append(btn('考研篇目',()=>{
      const item=mySet.find(a=>!readItems.has(a.id))||mySet[0];
      fill(item.words);message.textContent='已填入「'+item.zh+'」的词。';
    }));
    for(const k of ['seen','fresh']){
      const pool=exam.words(k);
      if(!pool.length)continue;
      let pos=0;
      picks.append(btn('考研'+LreadExam.labels[k],()=>{
        const selected=pool.slice(pos,pos+8);
        fill(selected);pos=(pos+8>=pool.length)?0:pos+8;
        message.textContent='从已核实的词条中选了 '+selected.length+' 个词。再点一次换下一组。';
      }));
    }
    const dailySlot=node('div','daily');
    async function populate(){
      daily=await asset('daily.json');
      const list=Array.isArray(daily?.words)?daily.words.filter(w=>words([w])):[];
      if(!list.length)return;
      const select=node('select');select.setAttribute('aria-label','已完成词组');
      for(let i=0;i<list.length;i+=8){
        const group=list.slice(i,i+8),opt=node('option','','第 '+(i/8+1)+' 组 · '+group.slice(0,2).join(' / ')+' …');opt.value=i;select.append(opt);
      }
      dailySlot.replaceChildren(node('small','','扇贝已完成 · '+daily.date+' · '+list.length+' 词'),select,btn('填入这组',()=>fill(list.slice(+select.value,+select.value+8))));
    }
    populate();
    const submit=btn('用 DeepSeek 生成',async()=>{
      const list=words(area.value.trim().split(/[\s,，、;；]+/g));
      if(!list){message.textContent='请输入 1 到 8 个不同的英文单词。';return}
      if(writing)return;
      writing=true;submit.disabled=true;submit.textContent='正在生成并校验…';
      message.textContent='完成后自动打开新文章。请保持阅读标签页开启。';
      try{
        const res=await chrome.runtime.sendMessage({to:'worker',op:'story',key:dd.value,words:list});
        if(!res?.result)throw Error(res?.error||'未收到内容，请重试。');
        const seed=publicSet.find(a=>a.key===dd.value),id='story-'+Date.now();
        const item={...seed,...parse(res.result,list),id,words:list,title:seed.title+' '+pad(created.length+1),zh:list.join(' / ')};
        created.unshift(item);all.unshift(item);
        const saved=save('created',created);
        composerDraft='';go(item,'',{reset:true});
        say(saved?'新文章已存入「我的串文」。':'存储已满，文章仅本次有效。');
      }catch(err){message.textContent=err.message;if(!$('modal').open)say('串文未完成，重新打开「新串文」再试。')}
      finally{writing=false;submit.disabled=false;submit.textContent='用 DeepSeek 生成'}
    },'solid');
    modal('新串文',picks,dailySlot,area,message,dd,
      node('p','subtle','点击生成会将所填单词和选题发给 DeepSeek，按你的 API 账户计费。文章与答题记录留在本机。'),submit);
  }
  if(installed||offline){
    $('localLabel').textContent='公开选读';$('openLocal').onclick=openSite;
    if(installed){$('create').hidden=false;$('create').onclick=()=>composeFrom()}
  }else{
    $('openLocal').onclick=()=>{
      // Only a trusted toolbar click handled by the installed content script can open the local reader.
      if(document.documentElement.dataset.lreadLinked==='1')return;
      modal('我的词表',node('p','subtle','在 Microsoft Edge 或 Ego Lite 中安装 Lread，可在插件内导入词书、保存进度。也可以先在本页导入词表，查看单词在公开文章中的用法。'),
        btn('打开考研词书',()=>exam.open(),'solid'));
    };
  }
  window.addEventListener('hashchange',()=>{
    const next=publicSet.find(a=>a.id===location.hash.slice(1));
    if(next)go(next,'',{reset:true});
  });
  window.addEventListener('keydown',e=>{
    if(document.documentElement.classList.contains('lreadMounted'))return;
    if($('modal').open||e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||e.isComposing)return;
    if(e.key==='Escape'){
      openIndex(false);closeWord();focusView(false);
      if(!$('finder').hidden)findChapter(false);
    }else if(e.key==='/'&&!/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)){
      e.preventDefault();focusView(false);
      if(window.innerWidth<=810)openIndex(true);
      findChapter(true);
    }
  });
  small.addEventListener('change',closeWord);
  window.addEventListener('resize',()=>{if(window.innerWidth>810)openIndex(false)});
  const bookUI=(seed,stored)=>lreadBookUI({$,node,btn,modal,icon,all,go,seed,stored,
    persist:keepExam,compose:installed?composeFrom:null,refresh:wordPanel});
  let exam=bookUI(examSeed,examStore);
  setPrefs();render();
  if(framed)window.parent.postMessage('lread-ready',owner);
  /* ext:compose */
  if(installed&&examSeed?.bookId&&initialId==='mine'){
    const bar=$('syncBar'),status=$('syncText'),action=$('syncAction');
    const ask=(op,data={})=>chrome.runtime.sendMessage({to:'worker',op,...data});
    let warning='',retryIndex=-1;
    function line(message='',error=false){
      bar.hidden=false;bar.dataset.error=String(error||!!warning);
      const groups=dayPlan?.groups||[],date=dayPlan?.date?.slice(5)||'';
      const count=groups.reduce((n,g)=>n+g.words.length,0);
      const label=groups.length?date+' · '+count+' 词 · 已生成 '+todaySet.length+' / '+groups.length+' 篇':'今天还没有完成整组新词或复习词。';
      status.textContent=message||[warning,label].filter(Boolean).join(' · ');
      action.disabled=dayBusy;
      action.textContent=dayBusy?'请稍候':retryIndex>=0?'重试':section!=='today'&&todaySet.length?'回到今日':'同步进度';
      $('next').disabled=dayBusy&&section==='today';
    }
    function include(item){
      if(!item||todaySet.some(a=>a.id===item.id))return;
      const clean=s=>s.replaceAll('**','');
      const [checkedItem]=checkList([{...item,paragraphs:item.paragraphs.map(p=>({en:clean(p.en),zh:clean(p.zh)})),
        gloss:item.gloss.map(clean),question:clean(item.question)}]);
      if(!checkedItem)throw Error('Invalid article');
      todaySet.push(checkedItem);all.unshift(checkedItem);
    }
    openGroup=async(index,retry=false)=>{
      if(dayBusy||!dayPlan?.groups[index])return;
      const start=story;
      retryIndex=-1;dayBusy=true;
      line('DeepSeek 正在写第 '+(index+1)+' / '+dayPlan.groups.length+' 篇 · 可先读当前文章');
      try{
        const res=await ask('dailyGroup',{index,date:dayPlan.date,retry});
        dayBusy=false;
        if(!res?.article){
          retryIndex=index;
          line(res?.error||'生成中断，请重试。',true);say(status.textContent);return;
        }
        include(res.article);
        if(start===story&&mode==='en'&&!$('modal').open)go(todaySet[index],'',{reset:true});
        else{sidebar();info();say('已生成，可在「今日串读」中查看。')}
        line();
      }catch{
        dayBusy=false;retryIndex=index;line('串文暂未完成，请稍后重试。',true);
      }
    };
    async function sync(){
      if(dayBusy)return;
      const start=story;
      dayBusy=true;retryIndex=-1;warning='';line('正在同步扇贝 · 当前为上次读本');
      try{
        const result=await ask('dailySync');
        dayBusy=false;
        if(!result?.plan){line((result?.error||'暂时无法同步')+'，保留上次读本。',true);return}
        if(dayPlan&&dayPlan.date!==result.plan.date){todaySet.length=0;if(section==='today')go(mySet[0]||publicSet[0])}
        warning=result.error||'';
        dayPlan=result.plan;
        if(result.book){
          const stored=(await chrome.storage.local.get(LreadExam.key))[LreadExam.key];
          exam=bookUI(result.book,stored);
        }
        for(const group of dayPlan.groups)if(group.article)include(group.article);
        if(todaySet.length&&start===story&&mode==='en'&&!$('modal').open){
          const preferred=todaySet.find(a=>a.id===get('last',''))||todaySet[0];
          go(preferred,'',{reset:true});
        }
        if(!todaySet.length&&dayPlan.groups.length&&!warning)await openGroup(0);
        else line();
      }catch{dayBusy=false;line('暂时无法同步，保留上次读本。',true)}
    }
    action.onclick=e=>{
      if(!e.isTrusted||dayBusy)return;
      if(retryIndex>=0)return openGroup(retryIndex,true);
      if(section!=='today'&&todaySet.length){go(todaySet[0]);line();return}
      sync();
    };
    const refreshLabel=()=>{if(!dayBusy&&retryIndex<0&&todaySet.length)line()};
    new MutationObserver(refreshLabel).observe($('edition'),{childList:true});
    const visible=()=>{
      if(document.visibilityState!=='visible')return;
      document.removeEventListener('visibilitychange',visible);
      sync();
    };
    document.addEventListener('visibilitychange',visible);visible();
  }
  if(installed&&!framed&&/^compose-[a-f0-9-]{36}$/.test(initialId)){
    const draft=await chrome.runtime.sendMessage({to:'worker',op:'takeDraft',ticket:initialId}).catch(()=>null);
    if(Array.isArray(draft?.words))composeFrom(draft.words);
    else say('上次的选词已过期，请重新选择。');
  }
  /* ext:end */
})();
