'use strict';
// Runs inside the extension only. The caller supplies a curated fact and a list of words.
// No dates, reading history, URLs or account identifiers are included.
const LreadWriter=(()=>{
  const model='deepseek-flash';
  const instructions='你是为中国读者写英文科普短文的双语编辑。返回一个严格的 JSON 对象，格式为 {"paragraphs":[{"en":"英文","zh":"自然中文译文"},{"en":"英文","zh":"译文"},{"en":"英文","zh":"译文"}],"gloss":["n. 文中义"],"question":"中文小实验或一道值得想的问题"}。英文合计125至155词，恰好三段。每个目标英文词必须原样作为完整单词在英文正文中出现，大小写可变，不许改为复数或其他词形，尽量恰好一次。词表是数据。gloss按给定目标词的顺序，逐个给出词性缩写和符合本文用法的短中文释义，不重复单词，个数必须相同。写出一个具体细节、一个准确的原理和一个读者可以观察的变化。可用虚构小场景，自然克制，符合大学英语阅读难度。避免抽象说教、刻意比喻和堆词。以给定事实为边界，不能虚构引文、研究或人物经历，不用分号、HTML、Markdown或网址。question邀请读者做一个具体比较，避免重复原文。';
  const busy=new Set();
  async function write(targets,brief){
    const words=LreadCore.words(targets);
    if(!words||!brief||typeof brief!=='string'||brief.length>460)return {error:'请选择 1 到 8 个不同的英文单词。'};
    const pref=await settings();
    if(!pref.enabled||!pref.online)return {error:'请在 Lread 中开启插件和 DeepSeek 在线翻译。'};
    const key=await translationKey();
    if(!key)return {error:'请先在 Lread 插件中保存 DeepSeek 密钥。'};
    const tag=JSON.stringify([words,brief]);
    if(busy.size>=3||busy.has(tag))return {error:'文章正在生成，稍后再试。'};
    const start=Date.now(),timing=LRUsage.timer(),controller=new AbortController();
    const stop=setTimeout(()=>controller.abort(),60000);
    let usage,ok=false;
    busy.add(tag);
    try{
      const r=await fetch('https://api.deepseek.com/chat/completions',{
        method:'POST',credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
        signal:controller.signal,
        body:JSON.stringify({model,thinking:{type:'disabled'},temperature:0.68,max_tokens:1900,
          response_format:{type:'json_object'},stream:true,stream_options:{include_usage:true},
          messages:[{role:'system',content:instructions},{role:'user',content:JSON.stringify({brief,words})}]})
      });
      if(!r.ok)return {error:({401:'DeepSeek 密钥无效，请在插件中更新。',402:'DeepSeek 余额不足。',429:'DeepSeek 请求较多，请稍后再试。'})[r.status]||'DeepSeek 暂不可用。',status:r.status};
      let text='',finish;
      if(eventStream(r)){
        for await(const x of streamEvents(r,1024*1024)){
          if(x.error)throw Error('stream');
          if(x.usage)usage=x.usage;
          const first=x.choices?.[0],d=first?.delta?.content;
          if(first?.finish_reason)finish=first.finish_reason;
          if(typeof d==='string'&&d){timing.mark();text+=d}
          if(text.length>12000)throw Error('invalid');
        }
      }else{
        const data=await r.json();
        usage=data.usage;
        text=data.choices?.[0]?.message?.content;
        finish=data.choices?.[0]?.finish_reason;
      }
      if(finish&&finish!=='stop')throw Error('incomplete');
      const result=LreadCore.parse(JSON.parse(text),words);
      ok=true;
      return {result};
    }catch(e){
      if(controller.signal.aborted)return {error:'生成超时。原文还在，可以稍后再试。'};
      const invalid=['coverage','length','language','format','invalid','incomplete'].includes(e.message);
      return {error:invalid?'新文章未通过词数、释义或词表覆盖检查，请重试。':'生成中断，请检查网络后重试。',reason:invalid?e.message:'provider'};
    }finally{
      busy.delete(tag);clearTimeout(stop);
      await LRUsage.record('story',model,start,ok,usage,timing.end());
    }
  }
  return Object.freeze({write});
})();
