'use strict';
// A book's aggregate and its identified entries are different facts.
const LreadExam=(()=>{
  const key='lreadExamV1',max=50000;
  const labels={seen:'已背',fresh:'未背',pending:'待核实'};
  const bad=msg=>{throw new Error(msg)};
  const term=value=>{
    const word=typeof value==='string'?LreadCore.normal(value).replace(/\s+/g,' '):'';
    if(!word||word.length>72||!/^[a-z]+(?:[ '-][a-z]+)*$/.test(word)||/^sk-[a-z-]{14,}$/.test(word))
      bad('词条应是英文单词或短语。请检查分隔符和表头。');
    return word;
  };
  function state(raw,def='pending'){
    if(raw==null||raw==='')return def;
    const k=String(raw).trim().toLowerCase();
    if(/^(已背|已学|学过|已学过|已掌握|learned|learnt|finished|known|seen|true|1)$/.test(k))return 'seen';
    if(/^(未背|未学|未学过|没背|unlearned|unlearnt|new|fresh|false|0)$/.test(k))return 'fresh';
    if(/^(待核实|未分类|unknown|pending)$/.test(k))return 'pending';
    bad('学习状态无法识别，请使用「已背」「未背」或「待核实」。');
  }
  function combine(map,w,s){
    const before=map.get(w);
    if(before&&before!==s&&s!=='pending'&&before!=='pending')bad('同一个词出现了两种学习状态，请核对词表。');
    if(!before||before==='pending')map.set(w,s);
  }
  function parseFile(text,def='pending'){
    if(typeof text!=='string'||text.length>4000000)bad('请导入不超过 4 MB 的文件。');
    const src=text.replace(/^\uFEFF/,'').trim(),map=new Map();
    if(!Object.hasOwn(labels,def))bad('请选择正确的词表类型。');
    const add=(w,s)=>combine(map,term(w),state(s,def));
    if(/^[{\[]/.test(src)){
      let data;
      try{data=JSON.parse(src)}catch{bad('无法解析 JSON，请检查文件。')}
      const rows=Array.isArray(data)?data:data?.words;
      if(!Array.isArray(rows))bad('JSON 需要词条数组或 words 数组。');
      for(const row of rows){
        if(typeof row==='string')add(row);
        else if(Array.isArray(row))add(row[0],row[1]);
        else add(row?.word??row?.单词,row?.status??row?.learned??row?.状态);
      }
    }else{
      let first=true,wi=0,si=1;
      for(const line of src.split(/\r\n?|\n/g)){
        if(!line.trim())continue;
        const cells=line.split(/[，,\t]/).map(x=>x.trim().replace(/^"(.*)"$/,'$1').trim());
        if(first){
          first=false;
          const word=cells.findIndex(x=>/^(word|vocabulary|单词|词条|英文)$/i.test(x));
          if(word!==-1&&(cells.length>1||/^(单词|词条|英文)$/.test(cells[0]))){
            wi=word;si=cells.findIndex(x=>/^(status|learned|state|状态|学习状态|已背)$/i.test(x));continue;
          }
        }
        add(cells[wi],cells[si]);
      }
    }
    if(!map.size||map.size>max)bad('需要 1 到 50,000 个不同的词条。');
    return [...map];
  }
  function merge(prev,next){
    const map=new Map();
    for(const entries of [prev,next]){
      if(!Array.isArray(entries)||entries.length>max)bad('词表格式或大小异常。');
      for(const entry of entries){
        if(!Array.isArray(entry)||entry.length!==2)bad('词条不完整。');
        combine(map,term(entry[0]),state(entry[1]));
      }
    }
    if(map.size>max)bad('合并后词条过多，请重新选择。');
    return [...map];
  }
  function resolve(seed,local){
    const official=!!seed,base=new Map();
    if(official){
      if(!Number.isSafeInteger(seed.total)||seed.total<1||seed.total>max||!Number.isSafeInteger(seed.learned)||
         seed.learned<0||seed.learned>seed.total||!Array.isArray(seed.known)||typeof seed.title!=='string')
        bad('词书进度数据不完整。');
      for(const word of seed.known)base.set(term(word),'seen');
    }
    if(local?.title&&local.title!==seed?.title)bad('导入的词条属于另一本词书。');
    const older=!!(local?.date&&seed?.date&&local.date<=seed.date&&local.learned!==seed.learned);
    for(let [w,s] of merge([],local?.rows||[])){
      if(older&&s==='fresh')s='pending';
      combine(base,w,s);
    }
    const groups={seen:[],fresh:[],pending:[]};
    for(const [w,s] of base)groups[s].push(w);
    const total=official?seed.total:base.size;
    const learned=official?seed.learned:groups.seen.length;
    const left=official?total-learned:groups.fresh.length;
    if(base.size>total||groups.seen.length>learned||groups.fresh.length>left)bad('词条数与整书进度不符，请确认是同一版词书、同一次导出。');
    // Infer the complement only after a complete matching roster and one complete side.
    if(official&&base.size===total&&groups.pending.length){
      const side=groups.seen.length===learned?'fresh':groups.fresh.length===left?'seen':'';
      if(side){
        for(const w of groups.pending){base.set(w,side);groups[side].push(w)}
        groups.pending=[];
      }
    }
    return {title:seed?.title||'我的考研词书',date:seed?.date||'',official,total,learned,left,
      groups,older,items:base,percentage:total?(100*learned/total).toFixed(2)+'%':'—'};
  }
  return Object.freeze({key,labels,parseFile,merge,resolve,term});
})();
