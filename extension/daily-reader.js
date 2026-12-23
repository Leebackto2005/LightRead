'use strict';
// Private daily readings. Only the extension reader can request a group.
// Web pages cannot supply prompts or word lists for this workflow.
const LreadDaily=(()=>{
  const name='fun.wuliaoplus.lread.shanbay',prefix='lreadDay:',batch=8;
  const active=new Map(),locks=new Map();
  let queue=Promise.resolve();
  function serial(fn){
    const work=queue.then(fn);queue=work.catch(()=>{});return work;
  }
  const day=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Shanghai'});
  function shared(map,key,fn){
    if(!map.has(key))map.set(key,Promise.resolve().then(fn).finally(()=>map.delete(key)));
    return map.get(key);
  }
  const storage=()=>chrome.storage.local;
  const read=async key=>(await storage().get(key))[key];
  const valid=word=>!!LreadCore.words([word]);
  function plan(data,old){
    const {daily:d,book}=data||{};
    if(!d||!book||d.date!==day()||d.date!==book.date||!Array.isArray(d.words)||d.words.length>1200||
       !d.words.every(valid)||!Array.isArray(d.fresh)||!d.fresh.every(valid)||
       !book.bookId||!LreadExam.resolve(book,null).total)throw Error('Invalid progress');
    const known=new Set(book.known),fresh=new Set(d.fresh);
    const list=[...new Set(d.words)];
    if(!list.every(w=>known.has(w)))throw Error('Unconfirmed word');
    const same=old?.date===d.date&&old.bookId===book.bookId;
    const groups=same?old.groups.slice():[];
    const used=new Set(groups.flatMap(g=>g.words));
    const remaining=list.filter(w=>!used.has(w));
    for(let i=0;i<remaining.length;i+=batch){
      const words=remaining.slice(i,i+batch);
      groups.push({words,fresh:words.filter(w=>fresh.has(w))});
    }
    return {date:d.date,bookId:book.bookId,groups};
  }
  function update(){
    return shared(active,'today',async()=>{
      const key=prefix+day(),old=await read(key);
      let data;
      try{
        data=await chrome.runtime.sendNativeMessage(name,{op:'today'});
      }catch{return {error:'未连接本机扇贝助手',plan:old}}
      if(data?.error)return {error:'扇贝同步未完成',plan:old};
      return serial(async()=>{try{
        const next=plan(data,await read(key));
        await storage().set({[key]:next});
        return {plan:next,book:data.book};
      }catch{return {error:'进度未通过校验',plan:old}}});
    });
  }
  async function open(index,date,retry){
    if(!Number.isInteger(index)||index<0||date!==day())return {error:'日期已更新，请刷新阅读页。'};
    const key=prefix+date;
    return shared(locks,key+':'+index,async()=>{
      const group=(await read(key))?.groups?.[index];
      if(!group||!LreadCore.words(group.words))return {error:'请先同步今日词表。'};
      if(index>0&&!(await read(key)).groups[index-1]?.article)return {error:'请先完成上一组。'};
      if(group.article)return {article:group.article};
      const attempt=key+':attempt:'+index,last=await read(attempt);
      if(last&&Date.now()-last<(retry?10000:600000))return {error:'这组词刚尝试过生成，请稍后重试。'};
      const keys=Object.keys(LreadTopics);
      const topic=keys[(Math.floor(Date.parse(date)/86400000)+index)%keys.length];
      const {brief,...meta}=LreadTopics[topic];
      await storage().set({[attempt]:Date.now()});
      const r=await LreadWriter.write(group.words,brief+' 用新的场景和观察角度展开。所有文本使用纯文本，不加星号或加粗标记。');
      if(!r.result)return {error:r.error||'串文未完成。'};
      const article={...meta,...r.result,id:'day-'+date+'-'+index,key:topic,words:group.words,
        fresh:group.fresh,date,zh:meta.zh+' · '+(index+1)};
      return serial(async()=>{
        const latest=await read(key),slot=latest?.groups[index];
        if(!slot||JSON.stringify(slot.words)!==JSON.stringify(group.words))return {error:'词表已变动，请刷新。'};
        slot.article=article;
        await storage().set({[key]:latest});
        await storage().remove(attempt);
        return {article};
      });
    });
  }
  return {update,open,plan};
})();
