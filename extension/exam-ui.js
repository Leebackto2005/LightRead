'use strict';
function lreadBookUI({$,node,btn,modal,icon,all,go,compose,seed,stored,persist,refresh}){
  const {labels,resolve,parseFile,merge}=LreadExam;
  const picked=new Set(),limit=8;
  let source=stored,book,warning='',side='seen',filter='',page=0,pattern='pending',busy=false;
  try{book=resolve(seed,source)}
  catch(e){
    source=null;warning=e.message+' 已暂时停用原导入明细。';
    try{book=resolve(seed,null)}catch{seed=null;book=resolve(null,null)}
  }
  function badge(){
    const open=$('examOpen'),card=$('examBadge');
    open.onclick=()=>openBook();
    card.replaceChildren();card.hidden=!book.total;
    if(!book.total)return;
    const top=btn('',()=>openBook(),'bookTitle');
    const title=node('strong','',book.title);title.title=book.title;
    top.append(title,icon('right'));
    const line=node('div','bookNumbers');
    for(const [s,n] of [['seen',book.learned],['fresh',book.left]]){
      const item=btn('',()=>openBook(s));item.append(node('span','',labels[s]),node('strong','code',n));line.append(item);
    }
    const bar=node('progress');bar.max=book.total;bar.value=book.learned;
    bar.setAttribute('aria-label','考研词书已背 '+book.percentage);
    const total=node('div','bookTotal');
    total.append(node('span','',book.official?'扇贝 · 全书 '+book.total+' 词':'本机 · '+book.total+' 词'),node('span','code',book.percentage));
    card.append(top,total,bar,line);
  }
  function openBook(prefer=''){
    if(prefer){side=prefer;filter='';page=0}
    const head=node('div','bookOverview'),name=node('div','bookTitle');
    name.append(node('strong','',book.title),node('span','code',book.percentage));
    const bar=node('progress');bar.max=book.total||1;bar.value=book.learned;bar.setAttribute('aria-label','已背进度');
    const info=node('div','subtle',book.official?
      '扇贝 · '+book.date+' · 全书 '+book.total+' 词，已背 '+book.learned+' 词，未背 '+book.left+' 词。':
      book.total?'本机导入 '+book.total+' 词。未注明学习状态的词归入「待核实」。':'导入本机词表，按已背、未背查看单词。');
    head.append(name,bar,info);
    const box=node('details','importBox'),toggle=node('summary','','本机导入');
    box.append(toggle);
    const help=node('p','subtle','支持 UTF-8 的 TXT、CSV、TSV 或 JSON。每行一个英文词，或按「单词,状态」两列填写。可先导入全书，再导入带状态的清单。');
    const sample=node('pre','bookExample','word,status\ngrain,已背\npattern,未背');
    const importRow=node('div','importRow'),format=node('select');
    format.setAttribute('aria-label','无状态列时如何导入');
    for(const [k,label] of [['pending','词表或带状态的文件'],['seen','已背清单'],['fresh','未背清单']]){
      const option=node('option','',label);option.value=k;format.append(option);
    }
    format.value=pattern;format.onchange=()=>{pattern=format.value};
    const file=node('input');file.type='file';file.accept='.csv,.txt,.tsv,.json';file.hidden=true;
    const pick=btn('选择文件',()=>file.click(),'solid');
    const status=node('p','subtle');status.setAttribute('role','status');
    file.onchange=async()=>{
      const input=file.files[0];if(!input||busy)return;
      const def=format.value;pick.disabled=busy=true;
      try{
        if(input.size>4000000)throw Error('文件过大，请导入 4 MB 以内的词表。');
        const data=parseFile(await input.text(),def);
        const prev=book.older?source.rows.map(([w,s])=>[w,s==='fresh'?'pending':s]):source?.rows||[];
        const proposal={rows:merge(prev,data),title:seed?.title||'',date:book.date,learned:book.learned};
        const next=resolve(seed,proposal);
        if(persist)await persist(proposal);
        const added=next.items.size-book.items.size;
        source=proposal;book=next;badge();refresh();
        page=0;filter='';side=['seen','fresh','pending'].find(k=>data.some(([w])=>book.items.get(w)===k))||'seen';
        warning='已核对 '+data.length+' 个词，新增 '+added+' 个。'+(persist?'仅保存在本机插件中。':'本页关闭后导入内容会消失。');
        if($('modal').open&&box.isConnected)openBook();
      }catch(e){
        status.textContent=e.message+' 导入前的词表已保留。';
      }finally{pick.disabled=busy=false;file.value=''}
    };
    importRow.append(format,pick,file);
    box.append(help,sample,importRow,node('p','subtle',persist?'只写入本机插件，不改动扇贝进度。':'文件只在这页解析，不上传，刷新或关闭后需重新导入。'),status);
    box.open=!book.total;
    const parts=[head];
    if(warning||book.older)parts.push(node('p','bookNotice',warning||(book.older?'扇贝进度已有变化。上次导入的未背词已转为待核实，请补充最新明细。':'')));
    if(!book.total){
      modal('考研词书',...parts,box,node('p','subtle','在已连接扇贝词书的 Lread 插件里，可以直接打开个人读本。'));return;
    }
    if(!book.groups.pending.length&&side==='pending')side='seen';
    if(!prefer&&!book.official&&!book.groups[side].length)
      side=['seen','fresh','pending'].find(k=>book.groups[k].length)||'seen';
    const tabs=node('div','bookTabs');tabs.setAttribute('role','group');tabs.setAttribute('aria-label','按学习状态筛选');
    const sets=[['seen',book.learned],['fresh',book.left]];
    if(book.groups.pending.length)sets.push(['pending',book.groups.pending.length]);
    for(const [k,n] of sets){
      const t=btn(labels[k]+' '+n,()=>{if(k!==side)openBook(k)});t.setAttribute('aria-pressed',side===k);
      tabs.append(t);
    }
    const count=sets.find(([k])=>k===side)[1],got=book.groups[side].length;
    const note=node('p','subtle',got===count?'本组共 '+count+' 个词。'+(book.official?'阅读与自测不改变扇贝进度。':''):
      '已有 '+got+' / '+count+' 个词的逐词明细，另有 '+(count-got)+' 个只计入总数。');
    parts.push(tabs);if(got)parts.push(note);
    const pickedRow=node('div','bookQueue');
    function updatePick(){
      const items=[...picked];
      pickedRow.hidden=!items.length;
      const label=node('div','subtle','已选 '+items.length+' / '+limit+' · '+items.join(', '));
      pickedRow.replaceChildren(label,btn('清空',()=>{picked.clear();list();updatePick()}),
        btn('去串文',()=>compose([...picked]),'solid'));
    }
    const targets=new Map();
    for(const a of all)for(const w of a.words)if(!targets.has(w))targets.set(w,a);
    const search=node('input','bookSearch');search.type='search';search.placeholder='查找本组的英文单词或释义';
    search.setAttribute('aria-label',search.placeholder);search.value=filter;
    const content=node('div','bookList'),nav=node('div','bookPages'),size=12;
    function list(){
      const q=LreadCore.normal(filter),rows=book.groups[side].slice().sort().filter(w=>{
        const a=targets.get(w);
        return !q||w.includes(q)||(a&&a.gloss[a.words.indexOf(w)].includes(q));
      });
      const pages=Math.max(1,Math.ceil(rows.length/size));
      page=Math.min(page,pages-1);content.replaceChildren();content.scrollTop=0;
      for(const w of rows.slice(page*size,page*size+size)){
        const row=node('div','bookItem'),a=targets.get(w);
        const label=node('div','bookEntry');
        label.append(node('b','',w));
        if(a)label.append(node('small','',a.gloss[a.words.indexOf(w)]));
        row.append(label);
        if(a){
          const jump=btn('',()=>go(a,w,{reset:true}),'bookJump');jump.title='读 '+a.title;
          jump.setAttribute('aria-label','在 '+a.title+' 中读 '+w);
          jump.append(node('span','',a.title),icon('out'));row.append(jump);
        }
        if(compose&&LreadCore.words([w])){
          const plus=btn('',()=>{
            if(picked.has(w))picked.delete(w);else if(picked.size<limit)picked.add(w);
            paint();updatePick();
            content.querySelectorAll('.bookAdd').forEach(b=>{b.disabled=picked.size>=limit&&b.getAttribute('aria-pressed')!=='true'});
          },'bookAdd');
          function paint(){
            const yes=picked.has(w);
            plus.setAttribute('aria-pressed',yes);plus.setAttribute('aria-label',(yes?'移出串文 ':'加入串文 ')+w);
            plus.disabled=picked.size>=limit&&!yes;plus.title=yes?'移出串文':'加入串文';
            plus.replaceChildren(icon(yes?'check':'plus'));
          }
          paint();row.append(plus);
        }
        content.append(row);
      }
      if(!rows.length)content.append(node('p','empty','本组没有匹配的词。'));
      const left=btn('上一页',()=>{page--;list()}),right=btn('下一页',()=>{page++;list()});
      left.disabled=page<=0;right.disabled=page>=pages-1;
      nav.replaceChildren(left,node('span','code',rows.length+' 词 · '+(page+1)+' / '+pages),right);
      nav.hidden=pages===1;
    }
    updatePick();parts.push(pickedRow);
    if(got){
      search.oninput=()=>{filter=search.value;page=0;list()};
      list();
      parts.push(search,content,nav);
    }else{
      parts.push(node('p','bookNotice',count?'扇贝显示'+labels[side]+' '+count+' 个词，目前只提供了总数。可导入同一版词书的「'+labels[side]+'清单」查看词条。':'此分组暂无单词。'));
      box.open=!!count;
    }
    modal('考研词书',...parts,box);
  }
  badge();
  return {tag:word=>labels[book.items.get(word)]||'',open:openBook,words:k=>book.groups[k].filter(w=>LreadCore.words([w]))};
}
