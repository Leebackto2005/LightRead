'use strict';
const LreadArt=(()=>{
  const icons={
    book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
    cards:'M8 6h13v14H8zM4 17V3h13M11 11h7M11 15h4',
    tune:'M3 6h3m5 0h10M3 18h10m5 0h3M6 4h5v4H6zM13 16h5v4h-5z',
    plug:'M9 8V3m6 5V3M5 8h14m-12 0v4a5 5 0 0 0 10 0V8m-5 9v4',
    out:'M6 18 18 6M6 6h12v12',plus:'M12 4v16M4 12h16',
    grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    menu:'M3 6h18M3 12h18M3 18h18',close:'M5 5l14 14M19 5 5 19',
    search:'M16.8 10.1a6.9 6.9 0 1 0-13.8 0 6.9 6.9 0 0 0 13.8 0ZM15 15l6 6',
    disc:'M21 12a9 9 0 1 0-18 0 9 9 0 0 0 18 0Zm-6 0a3 3 0 1 0-6 0 3 3 0 0 0 6 0ZM6.8 10a6 6 0 0 1 3.3-3.2',
    right:'M9 5l7 7-7 7',left:'M15 5l-7 7 7 7',check:'m4 12 5 5L20 6',
    loop:'M20 10a8 8 0 0 0-14-3L3 10m0-6v6h6m-5 4a8 8 0 0 0 14 3l3-3m0 6v-6h-6',
    eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Zm13 0a3 3 0 1 0-6 0 3 3 0 1 0 6 0Z',
    translate:'M3 6h11M8 3v3m3 0c0 4-3 8-8 11m2-8q2 4 6 6m1 5 5-12 5 12m-8-4h6',
    pen:'m4 15 12-12 5 5-12 12-6 1zm9-9 5 5M4 15l5 5',
    expand:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
    compass:'M21 12a9 9 0 1 0-18 0 9 9 0 0 0 18 0Zm-5-4-3 6-5 2 3-6z',
    bookmark:'M6 4Q6 3 7 3h10q1 0 1 1v17l-6-4-6 4z',
    audio:'M3 10v4m4-9v14m5-16v18m5-15v12m4-8v4',
    film:'M3 4h18v16H3zM7 4v16M17 4v16M3 9h4m10 0h4M3 15h4m10 0h4',
    shirt:'m8 4-6 4 3 5 2-1v9h10v-9l2 1 3-5-6-4q-4 6-8 0z',
    fold:'m2 5 7-2 6 3 7-2v15l-7 2-6-3-7 2zm7-2v15m6-12v15',
    code:'m7 6-5 6 5 6M17 6l5 6-5 6M14 3l-4 18',
    photo:'M3 7h4l2-3h6l2 3h4v13H3zM16 13a4 4 0 1 0-8 0 4 4 0 0 0 8 0Z'
  };
  const ns='http://www.w3.org/2000/svg';
  function svg(path,view='0 0 24 24',fill=false){
    const node=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path');
    node.setAttribute('viewBox',view);node.setAttribute('aria-hidden','true');node.setAttribute('focusable','false');
    if(fill)node.setAttribute('fill','currentColor');
    else for(const [a,v] of Object.entries({fill:'none',stroke:'currentColor','stroke-width':1.8,'stroke-linecap':'round','stroke-linejoin':'round'}))node.setAttribute(a,v);
    p.setAttribute('d',path);node.append(p);return node;
  }
  const icon=name=>svg(icons[name]);
  const categories={'声音':['audio','SOUND'],'胶片':['film','FILM'],'时尚':['shirt','FASHION'],'设计':['fold','DESIGN'],'计算机':['code','COMPUTING'],'影像':['photo','PHOTO']};
  function brand(){
    const pixels=['16 16 16 16 16 16 31','0 0 23 24 16 16 16','0 0 14 17 31 16 15','0 0 14 1 15 17 15','1 1 15 17 17 17 15'];
    let d='';
    pixels.forEach((letter,i)=>letter.split(' ').forEach((row,r)=>{
      for(let x=0;x<5;x++)if(Number(row)&(16>>x))d+='M'+(x+6*i)+' '+r+'h1v1h-1z';
    }));
    const mark=svg(d,'0 0 29 7',true);mark.setAttribute('shape-rendering','crispEdges');return mark;
  }
  // Orthographic ASCII raster. A depth buffer keeps overlapping folds, threads and film edges legible.
  function plate(canvas,topic){
    const w=Math.round(canvas.clientWidth),h=Math.round(canvas.clientHeight);
    if(w<4||!h)return;
    const dpi=Math.min(devicePixelRatio||1,2),ctx=canvas.getContext('2d');
    canvas.width=w*dpi;canvas.height=h*dpi;ctx.scale(dpi,dpi);
    const {sin,cos,abs,pow,max,min,sqrt,floor,PI}=Math,cell=w<270?3.4:4.25,line=cell*1.52;
    const nx=Math.ceil(w/cell),ny=Math.ceil(h/line),s=min(w/2.2,h/1.5);
    const dep=new Float32Array(nx*ny).fill(-100),val=new Float32Array(nx*ny);
    const wrap=n=>n-floor(n);
    function dot(x,y,z,l){
      const i=floor((w*.54+x*s)/cell),j=floor((h*.51-y*s)/line);
      if(i<0||i>=nx||j<0||j>=ny)return;
      const n=i+j*nx;
      if(z>=dep[n]){dep[n]=z;val[n]=l}
    }
    const step=cell/s*.48;
    if(topic==='声音'){
      for(let u=-1.65;u<1.7;u+=step/2)for(let v=-1;v<=1;v+=step*.95){
        const a=u*4.5+v*1.6+sin(1.9*u)*.8,b=cos(v*2.2+u*2.3);
        const amp=.38+.14*cos(4*u-2*v);
        const y=.23*v+sin(a)*amp+.085*b+.075*u;
        const gleam=pow(max(0,cos(a+.55)),3);
        dot(u+.32*v,y,-v,.19+.58*gleam+.23*sin(5*v+3*u)+.14*cos(v*27)+.17*abs(v));
      }
    }else if(topic==='胶片'||topic==='影像'){
      for(let u=-1.9;u<1.9;u+=step*.46)for(let v=-1;v<=1;v+=step){
        const a=u*3.4,head=wrap((u+.22)/.69),rail=abs(v)>.74;
        if(rail&&abs(v)<.94&&wrap((u+.22)*8/.69)<.58)continue;
        const lit=abs(v)>.97||head<.028||abs(v)>.704||head>.966;
        const shade=.16+.54*pow((sin(a+1.2)+1)/2,2);
        dot(u+.14*v,.27*sin(a)+.4*v+.13*u,.25*cos(a)-v*.2,lit?.54+shade:shade*.59+.22*abs(sin(9*head+v)));
      }
    }else if(topic==='时尚'){
      for(let x=-1.35;x<=1.35;x+=step)for(let y=-.92;y<.92;y+=step){
        const u=x*5+y*3.1,v=x*3.1-y*5,r=wrap(u),t=wrap(v);
        const top=wrap((floor(u)-floor(v))/4)<.75;
        const f=top?r:t, a=top?t:r;
        if(f<.04)continue;
        const z=sin(f*PI);
        dot(x,y+sin(x*4)*.15,z,(top?.51:.96)*z*(1+.18*sin(a*9)+.12*cos(f*30+a*7)));
      }
    }else if(topic==='设计'){
      for(let u=-1.75;u<1.75;u+=step)for(let v=-1;v<=1;v+=step){
        const fold=wrap(u*1.65+.24),side=fold>.5?1:0,t=abs(fold-.5);
        const ink=abs(v)<.56&&wrap(v*6)<.25&&t>.08&&t<.46;
        dot(u,.21*u+.45*v+.7*t-.18,t,(side?.31:.85)*(.76+t)*(ink?.24:1));
      }
    }else{
      for(let i=-5;i<=5;i++)for(let j=-4;j<=4;j++){
        const up=.23*(.6+sin(i*.9+.7*j)),dim=.6+.4*cos(.62*i-.8*j);
        for(let u=0;u<=1;u+=step*3)for(let v=0;v<=1;v+=step*3)for(let f=0;f<3;f++){
          const a=i+.91*(f===1?1:u),b=j+.91*(f===2?1:f===1?u:v),z=up-(f?.39*v:0);
          dot((a-b)*.147,(a+b)*.08+z-.12,a+b+z*7,[.98,.36,.6][f]*dim);
        }
      }
    }
    const shades=' .:;+=*xX%#@',palette=['#3e2d69','#563998','#6f48ba','#905af3','#a274ff','#b38bff','#c4a2ff','#dfcaff','#f2eaff'];
    ctx.font='bold '+(cell*1.85)+'px Consolas, "Courier New", monospace';ctx.textBaseline='top';
    for(let k=0;k<val.length;k++){
      const i=k%nx,j=floor(k/nx);
      const noise=wrap(sin(i*9.91+j*78.28)*13279);
      const level=min(.999,max(0,val[k]+.19*(noise-.5)));
      if(dep[k]<-90||level<.055)continue;
      ctx.fillStyle=palette[floor(level*palette.length)];
      ctx.fillText(shades[max(1,floor(level*shades.length))],i*cell,j*line);
    }
  }
  return Object.freeze({brand,icon,categories,plate});
})();
