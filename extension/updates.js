'use strict';
// Only GitHub's public release metadata is fetched. Never import code or follow
// a link from the response. Download links are reconstructed for this repository.
const LreadUpdates=(()=>{
  const project='Leebackto2005/LightRead';
  const api='https://api.github.com/repos/'+project+'/releases/latest';
  const releases='https://github.com/'+project+'/releases/';
  const key='lreadUpdatesV1',alarm='lread.checkUpdates',minute=60000,interval=360*minute;
  const version=()=>chrome.runtime.getManifest().version;
  const valid=v=>typeof v==='string'&&/^(?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){2}$/.test(v)
    &&v.split('.').every(n=>Number(n)<=65535);
  function newer(candidate,current){
    if(!valid(candidate)||!valid(current))return false;
    const a=candidate.split('.').map(Number),b=current.split('.').map(Number);
    return (a[0]-b[0]||a[1]-b[1]||a[2]-b[2])>0;
  }
  const download=v=>releases+'download/v'+v+'/Lread.zip';
  const notes=v=>releases+'tag/v'+v;
  function parse(data){
    if(data?.draft!==false||data.prerelease!==false||typeof data.tag_name!=='string'
      ||!data.tag_name.startsWith('v'))return null;
    const v=data.tag_name.slice(1);
    if(!valid(v)||data.html_url!==notes(v)||!Array.isArray(data.assets))return null;
    const files=data.assets.filter(f=>f?.name==='Lread.zip');
    const zip=files[0];
    return files.length===1&&zip.state==='uploaded'&&Number.isSafeInteger(zip.size)&&zip.size>0
      &&zip.browser_download_url===download(v)?v:null;
  }

  // All state changes are serialized. An outstanding network request never
  // holds this queue, so turning off background checks takes effect immediately.
  let queue=Promise.resolve(),pending=null;
  const serial=fn=>{
    const next=queue.then(fn);
    queue=next.catch(()=>{});
    return next;
  };
  async function read(){
    const x=(await chrome.storage.local.get(key))[key]||{};
    const time=n=>Number.isSafeInteger(n)&&n>0?n:0;
    return {
      enabled:x.enabled!==false,latest:valid(x.latest)?x.latest:'',skip:valid(x.skip)?x.skip:'',
      checkedAt:time(x.checkedAt),nextAt:time(x.nextAt),retryAt:time(x.retryAt),
      error:['network','limited','release'].includes(x.error)?x.error:'',
      failures:Math.min(5,time(x.failures))
    };
  }
  function view(s){
    const current=version(),available=newer(s.latest,current);
    return {
      current,latest:s.latest,enabled:s.enabled,checkedAt:s.checkedAt,
      error:s.error,retryAt:s.retryAt,available,
      skipped:available&&s.skip===s.latest,
      url:available?download(s.latest):'',notes:available?notes(s.latest):releases+'latest'
    };
  }
  async function display(s){
    const v=view(s),show=s.enabled&&v.available&&!v.skipped;
    const action=chrome.action;
    if(!action)return;
    const title=show?'Lread '+v.latest+' 可更新 · 打开插件下载':chrome.runtime.getManifest().action.default_title;
    if(show)await action.setBadgeBackgroundColor({color:'#A3104B'});
    await Promise.all([action.setBadgeText({text:show?'新':''}),action.setTitle({title})]);
  }
  async function schedule(s){
    if(!chrome.alarms)return;
    const current=await chrome.alarms.get(alarm);
    if(!s.enabled){if(current)await chrome.alarms.clear(alarm);return}
    // A single alarm also recovers a check interrupted by worker shutdown.
    const when=Math.max(Date.now()+minute,s.nextAt,s.retryAt);
    if(!current||Math.abs(current.scheduledTime-when)>5000)await chrome.alarms.create(alarm,{when});
  }
  async function sync(s,save){
    if(save)await chrome.storage.local.set({[key]:s});
    await Promise.allSettled([display(s),schedule(s)]);
    return view(s);
  }
  function limitUntil(headers){
    const now=Date.now(),raw=headers.get('retry-after');
    const retry=raw&&/^\d+$/.test(raw)?now+Number(raw)*1000:Date.parse(raw||'');
    const reset=headers.get('x-ratelimit-remaining')==='0'?Number(headers.get('x-ratelimit-reset'))*1000:0;
    return Math.max(now+minute,...[retry,reset].filter(x=>Number.isSafeInteger(x)));
  }
  async function request(signal){
    try{
      const response=await fetch(api,{
        credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal
      });
      if(response.status===429||response.status===403)
        return {error:'limited',retryAt:limitUntil(response.headers)};
      if(response.status===404)return {error:'release'};
      if(!response.ok)return {error:'network'};
      const latest=parse(await response.json());
      return latest?{latest}:{error:'release'};
    }catch{return {error:'network'}}
  }
  async function finish(job,result){
    if(job!==pending)return view(await read());
    try{
      const s=await read(),now=Date.now();
      if(result.latest){
        const v=result.latest;
        if(s.skip!==v||!newer(v,version()))s.skip='';
        Object.assign(s,{latest:v,checkedAt:now,nextAt:now+interval,retryAt:0,error:'',failures:0});
      }else{
        // Loss of connectivity must not erase a previously confirmed release.
        // A withdrawn release or an unexpected asset should hide the old link.
        if(result.error==='release')s.latest='';
        const delay=Math.min(interval,15*minute*2**s.failures);
        const retryAt=result.error==='limited'?Math.max(result.retryAt,now+minute*2**s.failures):0;
        Object.assign(s,{error:result.error,nextAt:Math.max(now+delay,retryAt),retryAt,
          failures:Math.min(s.failures+1,5)});
      }
      return await sync(s,true);
    }finally{pending=null}
  }
  function begin(manual){
    return serial(async()=>{
      const s=await read(),now=Date.now();
      if(pending)return {job:pending.promise};
      if(now<s.retryAt||(!manual&&(!s.enabled||now<s.nextAt))){
        return {status:await sync(s,false)};
      }
      const job={controller:new AbortController(),manual};
      const timer=setTimeout(()=>job.controller.abort(),12000);
      job.promise=request(job.controller.signal).finally(()=>clearTimeout(timer))
        .then(result=>serial(()=>finish(job,result)));
      pending=job;
      await schedule({...s,nextAt:now+15*minute}).catch(()=>{});
      return {job:job.promise};
    }).then(r=>r.job||r.status);
  }
  function command(msg){
    if(msg.action==='check')return begin(true);
    return serial(async()=>{
      const s=await read();
      if(msg.action==='status')return view(s);
      if(msg.action==='automatic'&&typeof msg.enabled==='boolean'){
        s.enabled=msg.enabled;
        if(!s.enabled&&pending&&!pending.manual){
          pending.controller.abort();pending=null;
        }
        const v=await sync(s,true);
        if(s.enabled)wake();
        return v;
      }
      if(msg.action==='skip'&&msg.version===s.latest&&newer(s.latest,version())){
        s.skip=s.latest;return sync(s,true);
      }
      return view(s);
    });
  }
  function wake(){begin(false).catch(()=>{})}
  function start(){
    if(!chrome.alarms)return;
    chrome.alarms.onAlarm.addListener(a=>{if(a.name===alarm)wake()});
    chrome.runtime.onStartup.addListener(wake);
    chrome.runtime.onInstalled.addListener(wake);
    // Browser restarts can clear alarms. Restore a missing one on worker load;
    // never poll the network per selection or keep the service worker alive.
    chrome.alarms.get(alarm).then(async a=>{
      if(!a&&(await read()).enabled)wake();
    }).catch(()=>{});
  }
  return Object.freeze({start,command});
})();
