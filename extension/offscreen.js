const local=p=>chrome.runtime.getURL('ocr/'+p);
let engine,idle,stage='';
async function recognize(shot,box){
  clearTimeout(idle);stage='裁剪';
  if(!shot?.startsWith('data:image/png;base64,'))return {error:'未取得选区图像。'};
  const bytes=Uint8Array.from(atob(shot.split(',')[1]),c=>c.charCodeAt(0));
  stage='解码图片';
  const picture=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
  stage='处理图片';
  const [x,y,r,b]=box.map((n,i)=>Math.round(n*(i%2?picture.height:picture.width)));
  const w=r-x,h=b-y;
  if(w<7||h<6){picture.close();return {error:'选区太小，请重新框选。'}}
  const factor=Math.min(3,2700/w,1450/h);
  const width=Math.ceil(w*factor),height=Math.ceil(h*factor);
  const canvas=document.createElement('canvas');
  canvas.width=width+40; canvas.height=height+40;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.fillStyle='#fff'; ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(picture,x,y,w,h,20,20,width,height);
  picture.close();
  const map=ctx.getImageData(20,20,width,height);
  const p=map.data;
  let light=0;
  for(let i=0;i<p.length;i+=4){
    p[i]=Math.round(p[i]*.299+p[i+1]*.587+p[i+2]*.114);
    if(p[i]>=128)light++;
  }
  const dark=light<width*height*.5;
  for(let i=0;i<p.length;i+=4){
    const g=dark?255-p[i]:p[i];
    p[i]=p[i+1]=p[i+2]=Math.max(0,Math.min(255,(g-128)*1.45+128));
  }
  ctx.putImageData(map,20,20);
  stage='启动';
  if(!engine) engine=await Tesseract.createWorker('eng',1,{
    workerPath:local('worker.min.js'),workerBlobURL:false,corePath:local(''),langPath:local('').slice(0,-1),
    gzip:true,cacheMethod:'none',logger:m=>{stage=m.status},errorHandler:()=>{stage='读取语言包'}
  });
  await engine.setParameters({tessedit_pageseg_mode:'6',user_defined_dpi:'300'});
  stage='识别';const {data}=await engine.recognize(canvas.toDataURL('image/png'));
  canvas.width=canvas.height=1;
  return {text:data.text.trim().replace(/\s+/g,' '),confidence:data.confidence};
}
function dispose(){
  engine?.terminate(); engine=null;
}
chrome.runtime.onMessage.addListener((msg,sender,respond)=>{
  if(msg?.to!=='ocr'||sender.id!==chrome.runtime.id||sender.tab)return;
  let timeout;
  Promise.race([recognize(msg.shot,msg.box),new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('timeout')),11500)})])
  .then(respond,()=>{dispose();respond({error:'本机识别未完成（'+stage+'），请重新框选。'})})
  .finally(()=>{clearTimeout(timeout);idle=setTimeout(dispose,90000)});
  return true;
});