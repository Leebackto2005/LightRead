// Only the service worker writes. One local aggregate per Beijing day and operation/model.
// Store amounts as 1/100,000,000 yuan to avoid losing tiny per-token charges.
const LRUsage=(()=>{
  const key='apiUsageV1', dayMs=86400000;
  const china=ms=>new Date(ms+8*3600000);
  const day=ms=>china(ms).toISOString().slice(0,10);
  // State Council 2026 and 2027 holiday periods. Weekends always use off-peak pricing.
  const holidays={
    2026:[[101,103],[215,223],[404,406],[501,505],[619,621],[925,927],[1001,1007]],
    2027:[[101,103],[205,213],[403,405],[501,505],[609,609],[915,915],[1001,1007]]
  };
  function peak(ms){
    const d=china(ms),weekday=d.getUTCDay(),h=d.getUTCHours(),md=100*(d.getUTCMonth()+1)+d.getUTCDate();
    return weekday>0&&weekday<6&&((h>=9&&h<12)||(h>=14&&h<18))&&
      !holidays[d.getUTCFullYear()]?.some(([a,b])=>md>=a&&md<=b);
  }
  const count=n=>Number.isSafeInteger(n)&&n>=0&&n<=10000000;
  function price(kind,model,start,data){
    if(kind==='voices')return {};
    if(kind==='tts'){
      const chars=data?.usage_characters;
      if(!count(chars)||!chars||!VoiceConfig.models.includes(model))return {unknown:1};
      return {chars,ticks:chars*(model.endsWith('-hd')?35000:20000)};
    }
    const input=data?.prompt_tokens,output=data?.completion_tokens;
    if(!count(input)||!count(output)||model!=='deepseek-flash')return {unknown:1};
    let hits=data.prompt_cache_hit_tokens,miss=data.prompt_cache_miss_tokens;
    if(!count(hits)&&count(miss))hits=input-miss;
    if(!count(miss)&&count(hits))miss=input-hits;
    if(!count(hits)||!count(miss)||hits+miss!==input)return {input,output,unknown:1};
    const high=peak(start);
    return {input,output,hits,ticks:(hits*2+miss*100+output*400)*(high?2:1),peak:high?1:0};
  }
  const blank=()=>({requests:0,failed:0,cache:0,input:0,output:0,hits:0,chars:0,ticks:0,
    peak:0,unknown:0,timed:0,firstMs:0,finishMs:0});
  const clock=()=>globalThis.performance?.now()??Date.now();
  function timer(){
    const begin=clock();
    let first;
    return {
      mark(){first??=clock()},
      end(){
        const finish=clock();
        return {firstMs:Math.round((first??finish)-begin),finishMs:Math.round(finish-begin)};
      }
    };
  }
  function averages(row){
    if(!row.timed)return null;
    return {first:Math.round(row.firstMs/row.timed),finish:Math.round(row.finishMs/row.timed)};
  }
  function add(row,delta){
    for(const k of Object.keys(blank()))row[k]=(row[k]||0)+(delta[k]||0);
  }
  let queue=Promise.resolve(),batch=null;
  function record(kind,model,start,ok,data,time=null,cached=false){
    const delta=cached?{cache:1}:{requests:1,failed:ok?0:1,...price(kind,model,start,data)};
    if(ok&&!cached&&count(time?.firstMs)&&count(time?.finishMs)&&time.firstMs<=time.finishMs){
      delta.timed=1;delta.firstMs=time.firstMs;delta.finishMs=time.finishMs;
    }
    // Snapshot numerical counters only. Never enqueue a response, text, key, or URL.
    const date=day(start),id=kind+'|'+model;
    if(!batch){
      const changes=batch={};
      queue=queue.then(async()=>{
        // Concurrent translation and grammar responses share one read/write.
        // Cut off this batch before set() so arrivals during a write are queued.
        let store;
        try{store=await chrome.storage.local.get({[key]:{}})}
        finally{batch=null}
        const days=store[key];
        for(const [date,rows] of Object.entries(changes)){
          const items=days[date]??={};
          for(const [id,counts] of Object.entries(rows))add(items[id]??=blank(),counts);
        }
        await chrome.storage.local.set({[key]:days});
      }).catch(()=>console.warn('Lread未能保存本次用量，请检查本地存储空间。'));
    }
    const rows=batch[date]??={};
    add(rows[id]??=blank(),delta);
    return queue;
  }
  const hit=(kind,model)=>record(kind,model,Date.now(),true,null,null,true);
  function summary(days,period,now=Date.now()){
    const today=day(now);
    const from=period==='today'?today:period==='week'?day(now-6*dayMs):period==='month'?today.slice(0,7)+'-01':'';
    const total=blank(),rows={};
    for(const [date,items] of Object.entries(days)){
      if(date<from||date>today)continue;
      for(const [id,data] of Object.entries(items)){
        const [kind,model]=id.split('|');
        if(!['translation','analysis','story','tts','voices'].includes(kind))continue;
        const row=rows[id]??={kind,model,...blank()};
        add(row,data);add(total,data);
      }
    }
    return {total,rows:Object.values(rows)};
  }
  return Object.freeze({key,day,peak,price,record,hit,summary,timer,averages});
})();
