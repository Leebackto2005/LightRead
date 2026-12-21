const local=p=>chrome.runtime.getURL('ocr/'+p);
let engine,idle,stage='',preparing;
function decodeBytes(base64){
  if(typeof Uint8Array.fromBase64==='function')return Uint8Array.fromBase64(base64);
  const binary=atob(base64),bytes=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
  return bytes;
}
function prepare(){
  if(engine)return Promise.resolve(engine);
  if(preparing)return preparing;
  const task=(async()=>{
    const candidate=await Tesseract.createWorker('eng',1,{
      workerPath:local('worker.min.js'),workerBlobURL:false,corePath:local(''),langPath:local('').slice(0,-1),
      gzip:true,cacheMethod:'none',logger:m=>{stage=m.status},errorHandler:()=>{stage='读取语言包'}
    });
    try{
      await candidate.setParameters({tessedit_pageseg_mode:'6',user_defined_dpi:'300'});
      if(preparing!==task)throw Error('OCR no longer active');
      engine=candidate;
      return engine;
    }catch(e){candidate.terminate();throw e}
  })().finally(()=>{if(preparing===task)preparing=null});
  preparing=task;
  return task;
}
// Remove margins around a solid colour selection before interpolation.
// Otherwise a sliver of white outside a dark highlight can look like an "I",
// or fuse to the first and last strokes of the word after inversion.
function highlightBounds(p,w,h){
  if(w>1100||h>180||w<9||h<8)return;
  let sample=0,votes=0;
  const color=i=>((p[i]&240)<<8)|((p[i+1]&240)<<4)|(p[i+2]>>4);
  for(let i=0;i<p.length;i+=4){
    const max=Math.max(p[i],p[i+1],p[i+2]),min=Math.min(p[i],p[i+1],p[i+2]);
    if(max-min<50)continue;
    const c=color(i);
    if(!votes){sample=c;votes=1}
    else votes+=sample===c?1:-1;
  }
  if(!votes)return;
  const rows=new Uint16Array(h),cols=new Uint16Array(w);
  let total=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    if(color((w*y+x)*4)===sample){cols[x]++;rows[y]++;total++}
  }
  if(total<w*h*.24)return;
  const left=cols.findIndex(n=>n>=h*.28),top=rows.findIndex(n=>n>=w*.38);
  if(left<0||top<0)return;
  let right=w,bottom=h;
  while(right>left&&cols[right-1]<h*.28)right--;
  while(bottom>top&&rows[bottom-1]<w*.38)bottom--;
  const width=right-left,height=bottom-top;
  if(width<.65*w||height<.47*h||total<width*height*.41)return;
  return {left,top,width,height};
}
function enhance(p){
  let light=0;
  for(let i=0;i<p.length;i+=4){
    p[i]=Math.round(p[i]*.299+p[i+1]*.587+p[i+2]*.114);
    if(p[i]>=128)light++;
  }
  const dark=light<p.length/8;
  for(let i=0;i<p.length;i+=4){
    const g=dark?255-p[i]:p[i];
    p[i]=p[i+1]=p[i+2]=Math.max(0,Math.min(255,(g-128)*1.45+128));
  }
}
async function recognize(shot,box){
  clearTimeout(idle);stage='裁剪';
  if(!shot?.startsWith('data:image/png;base64,'))return {error:'未取得选区图像。'};
  const png=shot.slice(shot.indexOf(',')+1);
  const bytes=decodeBytes(png);
  stage='解码图片';
  const picture=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
  stage='处理图片';
  const [x,y,r,b]=box.map((n,i)=>Math.round(n*(i%2?picture.height:picture.width)));
  const w=r-x,h=b-y;
  if(w<7||h<6){picture.close();return {error:'选区太小，请重新框选。'}}
  const canvas=document.createElement('canvas');
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  let sx=x,sy=y,sw=w,sh=h,selected;
  if(w<=1100&&h<=180){
    canvas.width=w;canvas.height=h;
    ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);
    ctx.drawImage(picture,x,y,w,h,0,0,w,h);
    selected=highlightBounds(ctx.getImageData(0,0,w,h).data,w,h);
    if(selected){
      sx+=selected.left;sy+=selected.top;sw=selected.width;sh=selected.height;
    }
  }
  const factor=Math.min(3,2700/sw,1450/sh);
  const width=Math.ceil(sw*factor),height=Math.ceil(sh*factor);
  canvas.width=width+40;canvas.height=height+40;
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.imageSmoothingEnabled=!selected;
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(picture,sx,sy,sw,sh,20,20,width,height);
  picture.close();
  const map=ctx.getImageData(20,20,width,height);
  enhance(map.data);
  ctx.putImageData(map,20,20);
  stage='启动';
  const worker=await prepare();
  stage='识别';
  try{
    // Avoid converting the canvas into a JS string of base64 pixels and back.
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if(!blob)throw Error('PNG encoding failed');
    const bytes=new Uint8Array(await blob.arrayBuffer());
    const oneLine=sh<=46&&sw>sh||selected&&sh<=72&&sw>=sh*1.35;
    const {data}=await worker.recognize(bytes,oneLine?{tessedit_pageseg_mode:'7'}:{});
    let best=data;
    if(oneLine&&sw<=sh*7&&(!data.text.trim()||data.confidence<48)){
      // A second local pass is reserved for an uncertain, short selection.
      const alternate=await worker.recognize(bytes,{tessedit_pageseg_mode:'8'});
      if(/^[a-zA-Z'-]+$/.test(alternate.data.text.trim())&&alternate.data.confidence>best.confidence)best=alternate.data;
    }
    return {text:best.text.trim().replace(/\s+/g,' '),confidence:best.confidence};
  }finally{canvas.width=canvas.height=1}
}
function dispose(){
  preparing=null;engine?.terminate(); engine=null;
}
chrome.runtime.onMessage.addListener((msg,sender,respond)=>{
  if(msg?.to!=='ocr'||sender.id!==chrome.runtime.id||sender.tab)return;
  if(msg.op==='prepare'){
    clearTimeout(idle);
    idle=setTimeout(dispose,90000);
    prepare().catch(()=>{});respond(true);return;
  }
  let timeout;
  Promise.race([recognize(msg.shot,msg.box),new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('timeout')),11500)})])
  .then(respond,()=>{dispose();respond({error:'本机识别未完成（'+stage+'），请重新框选。'})})
  .finally(()=>{clearTimeout(timeout);idle=setTimeout(dispose,90000)});
  return true;
});