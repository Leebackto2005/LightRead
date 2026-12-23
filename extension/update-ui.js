'use strict';
(()=>{
  const node=id=>document.getElementById(id);
  const banner=node('updateBanner'),button=node('updateCheck'),toggle=node('autoUpdates');
  const label=node('updateStatus'),skip=node('updateSkip'),download=node('updateDownload');
  const current=chrome.runtime.getManifest().version;
  node('installedVersion').textContent='v'+current;
  node('updateIcon').append(LreadArt.icon('loop'));
  let state,manual=false,busy=false,revision=0;
  const date=ms=>new Date(ms).toLocaleString('zh-CN',{month:'numeric',day:'numeric',
    hour:'2-digit',minute:'2-digit',hour12:false});
  function render(s){
    state=s;toggle.checked=s.enabled;toggle.disabled=false;
    node('updatePolicy').textContent=s.enabled?'每 6 小时检查 GitHub 正式版，点击后才下载。':'已关闭后台检查，仍可手动检查。';
    const show=s.available&&(manual||(s.enabled&&!s.skipped));
    banner.hidden=!show;
    if(show){
      node('newVersion').textContent='新版 '+s.latest;
      node('updateFrom').textContent='当前 '+current+(s.error?' · 上次查到':'');
      download.href=s.url;
      node('updateNotes').href=s.notes;
      skip.textContent=s.skipped||!s.enabled?'收起':'跳过此版';
    }else{
      download.removeAttribute('href');node('updateNotes').removeAttribute('href');
      node('updateInstall').open=false;
    }
    label.dataset.error=String(!!s.error);
    node('updateRecovery').hidden=!s.error;
    const last=s.checkedAt?' · '+date(s.checkedAt)+' 检查':'';
    if(s.error==='limited')label.textContent='GitHub 暂时限流，请于 '+date(s.retryAt)+' 后重试。';
    else if(s.error==='release')label.textContent='暂未找到可用的正式版安装包。';
    else if(s.error)label.textContent='暂时无法连接 GitHub，请稍后重试。';
    else if(!s.checkedAt)label.textContent=s.enabled?'正在获取 GitHub 版本信息…':'尚未检查';
    else if(s.available)label.textContent=(!show&&s.skipped?'已跳过 ':'可更新至 ')+s.latest+last;
    else label.textContent=(s.latest===current?'已是最新版本':'暂无新版 · GitHub '+s.latest)+last;
  }
  async function send(action,extra={}){
    const id=++revision;
    try{
      const s=await chrome.runtime.sendMessage({to:'worker',op:'updates',action,...extra});
      if(id!==revision)return;
      if(s?.current!==current)throw Error();
      render(s);
    }catch{
      if(id!==revision)return;
      if(state)render(state);
      label.dataset.error='true';
      node('updateRecovery').hidden=false;
      label.textContent='未能读取更新状态，请重新打开插件。';
    }
  }
  button.onclick=async()=>{
    if(busy)return;
    busy=true;manual=true;
    button.disabled=true;button.setAttribute('aria-busy','true');node('checkLabel').textContent='正在检查';
    try{await send('check')}
    finally{
      busy=false;button.disabled=false;button.setAttribute('aria-busy','false');node('checkLabel').textContent='检查更新';
    }
  };
  toggle.onchange=()=>{
    manual=false;toggle.disabled=true;
    return send('automatic',{enabled:toggle.checked});
  };
  skip.onclick=()=>{
    if(!state)return;
    manual=false;
    if(state.skipped||!state.enabled)render(state);
    else return send('skip',{version:state.latest});
  };
  download.onclick=()=>{node('updateInstall').open=true};
  node('updateReload').onclick=e=>{
    if(e.isTrusted&&state?.available&&!banner.hidden)chrome.runtime.reload();
  };
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area==='local'&&changes.lreadUpdatesV1)send('status');
  });
  send('status');
})();
