'use strict';
// Position and colour are expressed in the reference card's 1488 × 968 coordinate system.
// The raster scrolls behind a fixed mask. The reading surface never moves.
const LreadSelection=(()=>{
  const grid=[
    ':::*x8ss88ss:x::+x.', ':::+*#s8s@sss81s:xss:', ' ssSssS8SSSSxS%SSS1s8:::',
    ' :x::SxSxsSSssS8sSSs1:xss:', '  :sS#sSSSSsxSSSx8SsSSSs:xsS:', '  :*SxS1SSSS**SSss8sSSSSSSSSsS:',
    '   :sxsS8s8SsS8Ss8S>_SsSSSSS8xSSsx', '    sSxsSS8%SS81SS1SsS88SSS{}SsSSx',
    '     :x[]sSsS@SSSX8SsSsSSs8SSsxsss:', '     ::xs*sxsSxsSSSS8SSSSSSSxSsXSs:',
    '      ::*SSSSS881SS1SSSSXSSSss8SS:8:', '       xSsS+SS88##S8xS8SSSS[*]Sxsss:',
    '       ::ss1s1Ss8SsxSS8Ss#SS18S8X*S:', '        :S*s1SSxS0S88ssSSSSxs8SSSx:',
    '        :sSSxSxsSSs88x08SsSSSsSS#S8:', '        :*sSsXS88Sss8SsSsSs88SxSs8S:',
    '         :SSSs8s8SS#8XXSsSsSSS8SS1x:', '          XSSs#s8S888xSS8SSS8sSXS1x:',
    '          :sSSx*8s0s8#Ssxs8s#SSssss:', '           :xSsXsS8S18#88SSs88@SxSsS',
    '            :SsSS8*81s%SxS8SSsSSsSs:',
    '             :Ss*1S1S*SS8s8SSS88#s8:',
    '              ::XS*Sssxs1SSS8#S8xx*:',
    '                :::x*sSsS@SxSSxS[]:%'
  ];
  const marks=[
    '4x dx','3+ 9@ hx','5s e%','2x 4: 6x 8x aSg l%','7s h8g ns ps',
    '3* 71 9s b* d& gx rs','5x cs j> k_ mS sx','4s 6x b% r{g s}g',
    '7[ 8] d@ hX ms ps ws','7x ex sx vX','8* j1 w:','b+g h# m8g q[w r*w s]w vx',
    'es jx p# x*','a* h0g rx xx','9s m0 w#g','dXg js ps ux ws','as ps xx',
    'ds ks m8g uX w1 xx','bs f* i0 ox s# vs','fx k1 u@ wx ys','i* m% ss zs',
    'fs j1 l* w#g ys','i* ks mx y*','ns p@ rx ux w[ x] z%'
  ];
  const rasters=new Map();
  // 51 columns, 24 rows. Adjacent tiles share a precise cell pitch.
  function makeTile(print){
    const tile=document.createElement('canvas');
    tile.width=1488;tile.height=696;
    const ctx=tile.getContext('2d');
    if(!ctx)return null;
    ctx.textAlign='center';ctx.textBaseline='middle';
    let seed=18;
    const noise=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};
    const filler='SSsxSS8S1SSS:Sx8SsSSSsS8';
    for(let r=0;r<grid.length;r++){
      const row=grid[r],pick=new Map(marks[r].split(' ').map(k=>[parseInt(k[0],36),k.slice(1)]));
      for(let col=0;col<51;col++){
        const j=col-14;
        const item=pick.get(j);
        let char=item?item[0]:row[j];
        let green=item?.[1]==='g',accent=!!item&&!green&&item[1]!=='w';
        if(!char||char===' '){
          const mark=noise();
          green=mark>.965;accent=mark<.16;
          const set=green?'8X+S0':accent?'s*%x1@#':filler;
          char=set[Math.floor(noise()*set.length)];
        }
        const strong='@%#{}[]+X08>'.includes(char);
        // Reuse a small set of font sizes. A unique fractional font for every
        // cell made a cold lookup spend most of its draw time on font setup.
        const size=(green?26:accent?(strong?23:18):char===':'?14:22)+(noise()>.5?1:-1);
        const x=(col+.5)*1488/51,y=(r+.5)*29;
        ctx.font='bold '+size+'px "Consolas","Courier New",monospace';
        ctx.fillStyle=green?(print?'#9c3615':'#719408'):accent?'#bd0756':noise()<.12?'#ad5438':print?'#ffd3e2':'#fff';
        ctx.globalAlpha=(!strong&&noise()>.86)?.69:.99;
        const letter=char==='s'&&noise()>.26?'S':char;
        if(strong&&size>18){ctx.lineWidth=.8;ctx.strokeStyle=ctx.fillStyle;ctx.strokeText(letter,x,y)}
        ctx.fillText(letter,x,y);
      }
    }
    return tile;
  }
  function scatter(root,style='mix'){
    if(root.firstChild||!root.isConnected)return;
    const print=style==='print';
    const tile=rasters.get(print)?.deref()||makeTile(print);
    if(!tile)return;
    rasters.set(print,new WeakRef(tile));
    const strip=document.createElement('div'),canvas=document.createElement('canvas');
    strip.className='ascend';canvas.setAttribute('aria-hidden','true');strip.append(canvas);root.append(strip);
    let count=0;
    function fit(){
      if(!root.isConnected)return;
      const height=strip.getBoundingClientRect().height;
      const copies=Math.ceil((root.clientHeight+.5)/Math.max(1,height))+1;
      if(copies<=count)return;
      // One surface, integer row boundaries and an exact one-tile CSS displacement.
      const width=Math.min(tile.width,Math.max(64,Math.round(root.clientWidth*Math.max(2,devicePixelRatio||1))));
      const step=Math.max(1,Math.round(width*tile.height/tile.width));
      const ctx=canvas.getContext('2d');
      if(!ctx)return;
      canvas.width=width;canvas.height=step*copies;canvas.style.height=copies*100+'%';
      ctx.imageSmoothingQuality='medium';
      for(let i=0;i<copies;i++)ctx.drawImage(tile,0,i*step,width,step);
      count=copies;
    }
    fit();
    const observer=new ResizeObserver(fit);
    observer.observe(root);
    return ()=>observer.disconnect();
  }
  // A fixed 16px ruling meets a moving, two-ink surface at the right edge.
  // Each phase has identical path commands so the browser can interpolate the
  // curves. There is no script loop, DOM measurement or random work per frame.
  const paths=new Map();
  function meshPath(graph,phase){
    const nx=graph?15:11,ny=graph?23:12,pulse=2*Math.PI*phase;
    const point=(a,b)=>{
      const lobe=Math.sin(4.8*b+2.7*a+pulse);
      const ripple=Math.cos(4.4*a+2.1*b-.9-pulse);
      if(graph){
        const strength=Math.sin(Math.PI*a)*Math.sin(Math.PI*b);
        return [240*a+17*strength*lobe,368*b+20*strength*ripple];
      }
      return [73+185*a-37*b+18*lobe+9*Math.sin(pulse+5*a-3*b),
        51+222*b-66*a+26*Math.sin(4.4*a-.9+2.1*b)+17*Math.sin(pulse+5*a+3*b)];
    };
    // Interpolating segments keep the horizontal and vertical strokes on the
    // same surface, including when the right edge folds back on itself.
    const pair=p=>p.map(v=>v.toFixed(1)).join(' ');
    function curve(at){
      const steps=5,pts=Array.from({length:steps+3},(_,n)=>at((n-1)/steps));
      let d='M'+pair(pts[1]);
      for(let n=1;n<=steps;n++){
        const [p,a,b,q]=pts.slice(n-1,n+3);
        d+='C'+pair(a.map((v,k)=>v+(b[k]-p[k])/6))+' '+
          pair(b.map((v,k)=>v-(q[k]-a[k])/6))+' '+pair(b);
      }
      return d;
    }
    let d='';
    for(let i=0;i<=nx;i++)d+=curve(t=>point(i/nx,t));
    for(let i=0;i<=ny;i++)d+=curve(t=>point(t,i/ny));
    return d;
  }
  function surface(wash,graph,paused){
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
    svg.setAttribute('class','mesh');
    svg.setAttribute('viewBox',graph?'0 0 240 368':'0 0 242 276');
    svg.setAttribute('preserveAspectRatio','none');
    svg.setAttribute('fill','none');
    let frames=paths.get(graph);
    if(!frames){
      const cycle=Array.from({length:12},(_,k)=>meshPath(graph,k/12));
      cycle.push(cycle[0]);
      frames={first:cycle[0],keys:cycle.map(d=>({d:'path("'+d+'")'}))};
      paths.set(graph,frames);
    }
    for(const ink of graph?['rose']:['rust','rose']){
      const path=document.createElementNS(ns,'path');
      path.setAttribute('d',frames.first);path.setAttribute('class',ink);
      if(ink==='rust')path.setAttribute('transform','translate(2 1) scale(1.018 1.019)');
      svg.append(path);
      if(path.animate&&CSS.supports('d','path("M0 0L1 1")')){
        const motion=path.animate(frames.keys,{duration:graph?6400:5600,iterations:Infinity,easing:'linear'});
        if(paused)motion.pause();
      }
    }
    wash.append(svg);
  }
  function setPaused(wash,paused){
    // Freeze the CSS tracks and paths at the same sample, including compositor animations.
    for(const motion of wash.getAnimations({subtree:true})){
      if(!paused){motion.play();continue}
      const time=motion.currentTime;
      motion.pause();
      if(time!=null)motion.currentTime=time;
    }
  }
  function release(wash){
    for(const motion of wash.getAnimations({subtree:true}))motion.cancel();
  }
  function background(wash){
    release(wash);
    const field=document.createElement('div'),drift=document.createElement('div');
    field.className='field';drift.className='drift';
    // Independent starting positions and durations keep the bright marks out of lockstep.
    const glints=['+','8','{ }','S','X','#','0','>_','%','*','@','[ ]','x','_','&','/'];
    for(let i=0;i<glints.length;i++){
      const character=document.createElement('i');
      character.dataset.symbol=glints[i];
      character.style.left=(4+i*43%89)+'%';
      const duration=6+i*7%9;
      character.style.animationDuration=duration+'s';
      character.style.animationDelay=-(.18+i*.618%1)*duration+'s';
      drift.append(character);
    }
    wash.replaceChildren(field,drift);
    return field;
  }
  function glyph(d,stroke=2){
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path');
    for(const [k,v] of Object.entries({'viewBox':'0 0 24 24','aria-hidden':'true','stroke-width':stroke,fill:'none',stroke:'currentColor','stroke-linecap':'round','stroke-linejoin':'round'}))svg.setAttribute(k,v);
    p.setAttribute('d',d);svg.append(p);return svg;
  }
  const shapes={
    close:'M5 5l14 14M19 5 5 19',pause:'M7 5v14M17 5v14',play:'m7 4 12 8-12 8Z',
    copy:'M15 16H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2ZM17 8h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-3',
    save:'M6 3H18V21L12 17 6 21Z',done:'M4 12l5 5L20 6'
  };
  const mark=(name,w)=>glyph(shapes[name],w);
  function identify(value,part){
    const label=part?.label||'';
    if(/人名|姓名/.test(label))return ['专有名词','PROPN · 人名'];
    if(/地名/.test(label))return ['专有名词','PROPN · 地名'];
    if(/专有名词|机构名/.test(label))return ['专有名词','PROPN'];
    if(/名词短语/.test(label))return [label,'NP'];
    if(/动词短语/.test(label))return [label,'VP'];
    return [label||'原文',''];
  }
  const style=`
[hidden]{display:none!important}
.sentenceTabs{display:flex;gap:4px;width:fit-content;max-width:100%;border:1px solid #63772b30;border-radius:12px;background:#ffffff69;padding:3px;margin:6px 0 10px}
.paper .sentenceTabs button{font:600 13px/1.45 system-ui;padding:6px 13px;border-radius:9px;color:var(--ink)}
.paper .sentenceTabs button[aria-selected=true]{background:#364c22;color:#fffdf7}
.card.paper{
  --ink:#24371b;--text:#36412b;--muted:#42502e;--icon:#3a4c22;--accent:#9e1047;--hair:#a743533e;
  --paper:#fffaf1;--mono:"Cascadia Mono",Consolas,"Courier New",monospace;
  --sans:"Microsoft YaHei","PingFang SC",sans-serif;
  --ease-out:cubic-bezier(.23,1,.32,1);--gap:24px;
  width:min(496px,calc(100vw - 20px));padding:0;isolation:isolate;container-type:inline-size;
  color:var(--ink);background:var(--paper);font:14px/1.55 Arial,var(--sans);border-radius:15px;
  box-shadow:0 4px 8px #24201809,0 13px 32px -7px #2d2c1f25,0 0 0 1px #4c441619;
  max-height:calc(100dvh - 22px);overflow:hidden
}
.sheet{position:relative;isolation:isolate;overflow:hidden;max-height:inherit;color:var(--ink);background:var(--paper)}
.wash,.field,.drift,.wash:before{position:absolute;inset:0;overflow:hidden;pointer-events:none;user-select:none}
.wash{z-index:-1;contain:strict;
  background:radial-gradient(ellipse 61% 127% at 101% 21%,#e3f4a9,#edf7cb 41%,transparent 87%),var(--paper)}
.wash:before{content:"";--fine:#dc0f6242;--major:#bd074f29;
  background:linear-gradient(90deg,var(--major) 1px,transparent 1px) -8px -8px/64px 64px,
    linear-gradient(var(--major) 1px,transparent 1px) -8px -8px/64px 64px,
    linear-gradient(90deg,var(--fine) 1px,transparent 1px) -8px -8px/16px 16px,
    linear-gradient(var(--fine) 1px,transparent 1px) -8px -8px/16px 16px;
  mask-image:linear-gradient(98deg,#0001 31%,#0004 59%,#000b 74%,#0003 89%),linear-gradient(#0002 5%,#000 34%,#000 68%,#0002 99%);
  mask-composite:intersect}
.field,.drift{
  mask-image:linear-gradient(101deg,transparent 9%,#0001 46%,#000 84%),linear-gradient(transparent 5%,#000 32%,#000 73%,transparent 97%);
  mask-composite:intersect}
.field{opacity:.7}
.ascend{height:46.7741935484cqw;position:absolute;left:0;right:0;top:0;animation:lreadRise 12s linear infinite}
.ascend canvas{display:block;width:100%;animation:lreadSway 6s ease-in-out infinite alternate}
@keyframes lreadRise{to{transform:translate3d(0,-100%,0)}}
@keyframes lreadSway{from{transform:translate3d(-5px,0,0)}to{transform:translate3d(5px,0,0)}}
.drift{left:38%;mask-image:linear-gradient(103deg,transparent 23%,#000 74%),linear-gradient(transparent 10%,#000 34%,#000 70%,transparent 91%)}
.drift i{position:absolute;height:100%;top:100%;font:700 14px/1 var(--mono);color:#bd0058;
  animation:lreadFly 9s linear infinite}
.drift i:before{content:attr(data-symbol);display:block;white-space:pre}
.drift i:nth-child(3n){font-size:17px;color:#b13c16}
.drift i:nth-child(4n){font-size:12px;color:#668309}
.drift i:nth-child(even):before{animation:lreadSway 2s ease-in-out infinite alternate-reverse}
@keyframes lreadFly{
  0%{transform:translate3d(0,0,0)}
  25%{transform:translate3d(13px,-25%,0)}
  50%{transform:translate3d(-4px,-50%,0)}
  75%{transform:translate3d(-14px,-75%,0)}
  100%{transform:translate3d(0,-100%,0)}
}
.mesh{position:absolute;top:0;right:-2%;width:49%;height:100%;max-height:360px;opacity:.62;
  mask-image:linear-gradient(98deg,transparent 2%,#0001 22%,#000e 55%,#000 95%),linear-gradient(180deg,#0001 5%,#0006 23%,#000 49%,#000 71%,transparent 92%);mask-composite:intersect}
.mesh .rose{stroke:#dd0066;stroke-width:1.15}
.mesh .rust{stroke:#be451c;stroke-width:1.05}
.wash:after{content:"";position:absolute;right:24px;bottom:64px;width:27px;height:27px;
  background:linear-gradient(#c52d54 0 0) center/100% 1px no-repeat,linear-gradient(#c52d54 0 0) center/1px 100% no-repeat,
   radial-gradient(circle,#0000 7.5px,#cc1366 8px 8.6px,#0000 9px);
  filter:drop-shadow(1.6px 1.2px #b7551e);opacity:.77}
[data-style=graph] .mesh{width:240px;right:8px;max-height:none;height:368px;top:-8px;opacity:.36;
  mask-image:linear-gradient(90deg,transparent,#000 70%),linear-gradient(transparent,#000 26%,#000 54%,transparent 82%)}
[data-style=graph] .wash:before{opacity:.97}
[data-style=graph] .wash:after{background:linear-gradient(#d51c65 0 0) center/100% 1px no-repeat,linear-gradient(#d51c65 0 0) center/1px 100% no-repeat;
  filter:none;right:50px;top:179px;width:11px;height:11px}
[data-style=print]{--ink:#302027;--text:#4d2933;--accent:#af004e;--icon:#672643;--muted:#693931;--hair:#b2432260;--paper:#fff6e8}
[data-style=print] .wash{background:linear-gradient(106deg,#fff7eb 32%,#fff0db 75%,#ffdfc9)}
[data-style=print] .wash:before{display:none}
[data-style=print] .field{opacity:.48}
[data-style=print] .mesh{opacity:.7}
[data-style=print] .drift i:nth-child(4n){color:#ac3411}
.sheet.sentence .wash:after,.word:has(.more:not([hidden])) .wash:after,.scrolled .wash:after{display:none}
.sentence .mesh{width:42%;right:-4%;opacity:.29}
.sentence .field{opacity:.34}
.sentence .drift{opacity:.42}
.sentence .wash:before{opacity:.59}
.longSentence .wash,.scrolled .wash,.word:has(.more:not([hidden])) .wash{opacity:.72}
.word:has(.senses:not(:empty)) .wash{opacity:.86}
.word:has(.senses:not(:empty)) .mesh,.word:has(.senses:not(:empty)) .drift{mask-image:linear-gradient(100deg,transparent 24%,#0003 52%,black 95%),linear-gradient(transparent 10%,black 38%,#000d 67%,transparent 91%)}
.word:has(.senses:not(:empty)) .wash:after{display:none}
.sentence[data-style=graph] .mesh{opacity:.18}
.sentence[data-style=print] .mesh{opacity:.35}
.sentence[data-style=print] .field{opacity:.23}
/* Keep the glyph itself sharp and selectable. Only the two ink impressions settle. */
.term{position:relative;isolation:isolate}
.imprint,.imprint:before,.imprint:after{position:absolute;inset:0;pointer-events:none;user-select:none;z-index:-1}
.imprint:before,.imprint:after{content:attr(data-ink);color:#d61465;opacity:.32;transform:translate(1px,1px)}
.imprint:after{color:#b34623;opacity:.15;transform:translate(-.6px,0)}
@media(hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference){
  .sheet:not(.paused) .imprint:before,.sheet:not(.paused) .imprint:after{
    transition:transform 180ms var(--ease-out),opacity 180ms ease}
  .sheet:not(.paused) .term:hover .imprint:before{transform:translate(3.5px,1.5px);opacity:.6}
  .sheet:not(.paused) .term:hover .imprint:after{transform:translate(-2.5px,-1px);opacity:.44}
  .sheet:not(.paused) .role:before{transition:transform 160ms var(--ease-out)}
  .sheet:not(.paused) .chunk:hover .role:before{transform:scaleY(1.75)}
}
@media(prefers-reduced-motion:no-preference){
  .sheet:not(.paused) .justSaved svg{animation:markSaved .25s var(--ease-out)}
  .sheet:not(.settled) .imprint:before{animation:inkRose 250ms var(--ease-out)}
  .sheet:not(.settled) .imprint:after{animation:inkRust 250ms var(--ease-out)}
  .sheet:not(.paused,.ruled) .role:before{animation:ruleIn 200ms var(--ease-out)}
}
@keyframes inkRose{from{opacity:.62;transform:translate(7px,3px) skewX(-7deg)}}
@keyframes inkRust{from{opacity:.47;transform:translate(-5px,-2px)}}
@keyframes ruleIn{from{transform:scaleX(.14);opacity:.5}}
@keyframes markSaved{from{transform:scale(.72)}60%{transform:scale(1.14)}to{transform:scale(1)}}
.paused .ascend,.paused .ascend canvas,.paused .drift i,.paused .drift i:before{animation-play-state:paused}
@media(prefers-reduced-motion:reduce){
  .sheet:not(.motion) .ascend,.sheet:not(.motion) .ascend canvas,.sheet:not(.motion) .drift i,
  .sheet:not(.motion) .drift i:before,.listen[data-state=loading] svg{animation:none}
}
@media(forced-colors:active){
  .wash,.imprint{display:none}
  .paper .saved{outline:1px solid Highlight}
}
.scrollBody{padding:52px var(--gap) 0;max-height:inherit;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#bec593 transparent;scroll-padding-top:54px}
.scrolled .scrollBody{mask-image:linear-gradient(transparent 45px,black 53px)}
.head,.top,.bar,.entry,.lex,.caption,.phon,.ipa,.phrase,.wordFoot,.meaning{display:flex;align-items:center}
.head{position:absolute;z-index:1;inset:8px calc(var(--gap) - 8px) auto var(--gap);gap:2px;height:36px}
.logo{display:inline-flex;align-items:end;gap:3px;color:var(--icon);user-select:none;margin-right:auto}
.logo svg{width:59px;height:auto;display:block}
.logo:after{content:"";display:block;width:9px;height:2.2px;background:var(--accent)}
.paper button{border-radius:7px;flex:none;color:var(--icon);padding:0 4px;min-height:32px;font:13px var(--sans)}
.paper button:hover{background:color-mix(in srgb,var(--accent) 9%,transparent);filter:none}
.paper button:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.paper button svg{width:16px;height:16px;pointer-events:none}
.paper .tool,.paper .listen{width:34px;height:34px;padding:0}
.paper .tool svg,.paper .listen svg{width:18px;height:18px}
.paper .listen[aria-pressed=true],.paper .saved{color:var(--accent);background:#fce3ea}
.listen[data-state=loading] svg{animation:turn 1s linear infinite}
@keyframes turn{to{transform:rotate(360deg)}}
.entry{gap:4px 14px;flex-wrap:wrap;margin:0 0 8px;min-height:48px}
.term{font:700 clamp(24px,8.5cqw,40px)/1.15 var(--mono);letter-spacing:-.055em;max-width:100%;white-space:pre-wrap}
.phon{min-width:0;gap:4px}
.lex{min-width:0;font:14px/1.42 "Segoe UI",var(--sans);gap:4px 12px;color:var(--text);flex-wrap:wrap}
.ipa{gap:4px;min-width:0}
.accent{font-size:11px}
.tag{border-radius:5px;padding:3px 7px;background:#e8f4c2;color:#354021;font:600 12px/1.45 var(--sans);margin-right:4px}
.phrase{gap:10px;flex-wrap:wrap;min-height:24px;margin-bottom:2px;font:600 12px/1.5 var(--sans);color:var(--muted);letter-spacing:.03em}
.phrase strong{font:600 16px/1.5 var(--mono);color:var(--accent);letter-spacing:-.02em}
.phrase strong:before{content:"";display:inline-block;width:1px;height:12px;background:var(--hair);margin-right:10px;vertical-align:middle}
.usageHint .translation{font-size:24px;letter-spacing:.01em;line-height:36px}
.explanation{margin:3px 0 0;font:14px/24px var(--sans);color:var(--text);max-width:322px;text-wrap:balance}
.wordFoot{margin-top:16px;border-top:1px solid var(--hair);min-height:49px;justify-content:space-between;gap:4px}
.wordFoot .disclose{margin-left:-5px}
.wordFoot .copy{margin-right:-5px}
.disclose svg{transform:rotate(90deg)}
.disclose[aria-expanded=true] svg{transform:rotate(-90deg)}
.paper .copy,.paper .disclose{min-height:36px}
.senses{margin-top:8px}
.meaning{font:600 17px/1.55 var(--sans);gap:8px;align-items:baseline;margin:4px 0;text-wrap:pretty}
.part{font:600 13px/1.4 var(--mono);color:var(--muted);min-width:25px;flex-shrink:0}
.more{padding:0 0 20px}
.more .meaning,.more .translation{font-size:15px;font-weight:500}
.example{font:17px/1.55 Georgia,serif;margin:10px 0 0;padding-left:12px;border-left:2px solid var(--accent);white-space:pre-wrap}
.sentence .scrollBody{padding-top:48px;padding-bottom:17px}
.top{justify-content:space-between;gap:4px;min-height:34px;margin-right:-8px}
.bar{gap:3px}
.caption{color:var(--muted);font:600 12px/1.5 var(--sans);gap:8px;letter-spacing:.02em;flex-wrap:wrap}
.no{font:bold 13px var(--mono);color:var(--accent)}
.signature{font:12px var(--mono);color:var(--muted);letter-spacing:0}
.lower{border-top:1px dashed var(--hair);margin-top:16px;padding-top:8px}
.translation{font:700 19px/1.46 var(--sans);white-space:pre-wrap}
.sentence .translation{margin-top:4px}
.sentence .sourceQuote{font:500 15px/1.55 var(--sans);color:var(--muted);padding:3px 0 8px;overflow-wrap:anywhere}
.translation.long{font:550 16px/1.77 var(--sans);text-wrap:pretty}
.sentence .term{font-size:clamp(22px,6.5cqw,32px)}
.sentence .entry{margin:4px 0;gap:7px}
.raw,.remainder{font:500 17px/1.55 Arial,sans-serif;white-space:pre-wrap}
.remainder{font-size:15px;color:var(--muted)}
.chips{display:flex;flex-wrap:wrap;gap:12px 11px;align-items:flex-start;margin:6px 0 0}
.chunk{display:flex;flex-direction:column;align-items:flex-start;gap:5px;max-width:100%;min-width:0}
.role{position:relative;width:100%;font:600 12px/1.45 var(--sans);color:var(--label);user-select:none;text-shadow:0 0 2px var(--paper),0 0 5px var(--paper)}
.role:before{content:"";position:absolute;inset:-7px 0 auto;height:2px;background:color-mix(in srgb,var(--label),white 29%);transform-origin:left}
.partText{padding-bottom:4px;font:600 19px/1.4 Arial,sans-serif;letter-spacing:-.018em;white-space:pre-wrap;max-width:100%}
.longSentence .partText{font-size:17px}
.c0{--label:#81235a}.c1{--label:#215878}.c2{--label:#2e501e}.c3{--label:#863816}
.c4{--label:#675112}.c5{--label:#772f64}.c6{--label:#165855}
.minor,.wait,.note,.error,.muted,.progressLabel{font:500 12px/1.65 var(--sans);color:var(--muted)}
.muted,.wait{margin-top:6px}.error{color:#873c18}
.paper .ex{color:var(--accent)}
.note{padding:9px 11px;margin:8px 0 12px;background:#f2edd6;border-radius:8px}
.word .lex,.word .meaning,.word .example,.word .muted,.word .explanation,.sentence .translation,.word .phrase strong{
  text-shadow:0 0 2px var(--paper),0 0 5px var(--paper),0 0 7px var(--paper)}
.word .lex{border-radius:3px;background:linear-gradient(100deg,transparent,#fffaf299 83%)}
.word .meaning span:last-child{min-width:0}
.word .meaning span:last-child,.example{max-width:100%}
.paper .copy,.paper .listen{position:relative;isolation:isolate}
.copy:before,.listen:before{content:'';position:absolute;inset:0 -6px;z-index:-1;pointer-events:none;
  background:radial-gradient(ellipse closest-side,var(--paper) 35%,transparent 100%);opacity:.91}
.listen[aria-pressed=true]:before{display:none}
[data-style=print] .wordFoot{border-top-style:dashed}
[data-style=print] .logo{color:#923517}
[data-style=print] .logo:after{background:#dc1168;box-shadow:-2px -2px #f3b99c}
[data-style=print] .term{font-family:Georgia,serif;font-style:italic;font-weight:900;letter-spacing:-.06em;color:#4b152b}
[data-style=print].word .term{font-size:clamp(33px,10cqw,49px);line-height:.99}
[data-style=print].word .entry{column-gap:18px;min-height:52px;margin-bottom:11px}
[data-style=print] .phon{padding-top:6px}
[data-style=print] .lex{gap:4px 8px}
[data-style=print] .phrase{margin:0 0 5px;gap:9px}
[data-style=print] .phrase strong{background:#bc0054;color:#fff7ef;padding:1px 6px;transform:rotate(-1.2deg);font-size:15px;text-shadow:none}
[data-style=print] .phrase strong:before{display:none}
[data-style=print] .explanation{max-width:min(290px,82%)}
[data-style=print] .no{font:italic 700 16px Georgia}
[data-style=print] .tag{background:#fbe0d2;color:#6b2837}
@container(max-width:456px){
  .sheet{--gap:18px}
  .partText{font-size:17px}
  .word .mesh{opacity:.42}
  .word .mesh,.word:has(.senses:not(:empty)) .mesh{mask-image:linear-gradient(100deg,transparent 33%,#0002 56%,black 99%),linear-gradient(transparent 8%,black 50%,#0009 73%,transparent 92%)}
  .word .field{opacity:.51}
  .word .drift{opacity:.7}
}
@container(max-width:415px){
  .sheet{--gap:16px}
  .head{right:9px;top:7px}.scrollBody{padding-top:46px}.sentence .scrollBody{padding-top:44px}
  .head .tag{font-size:11px;margin-right:0;padding:2px 4px}
  .translation{font-size:17px}.usageHint .translation{font-size:22px}
  .chips:has(.chunk:nth-child(4):last-child) .chunk{flex:1 1 40%}
  .wordFoot{margin-top:12px;min-height:45px}.entry{gap:1px 8px}.lex{font-size:13px;column-gap:6px}
  .signature{display:none}.meaning{font-size:16px}.explanation{font-size:13.5px}
  .wash:after{display:none}
  .word .drift{opacity:.5}
  [data-style=print] .phon{padding-top:0}
  [data-style=print] .explanation{max-width:92%}
}
@container(max-width:360px){
  .sheet.word .mesh{opacity:.31}.sheet.word .field{opacity:.28}.sheet .drift{opacity:.34}
  .wordFoot{margin-top:10px;min-height:44px}.explanation{font-size:13px;line-height:22px}
  .sheet .wordFoot button{font-size:12px}
}
@container(max-width:300px){.head .tool{width:28px}.caption{gap:3px}.logo svg{width:48px}.top{flex-wrap:wrap}}
/* A single backdrop samples the page. Keep the type and moving artwork above it.
   The extension's own switch controls transparency. High contrast and browsers
   without backdrop support retain the original solid paper. */
@supports (backdrop-filter:blur(1px)) and selector(:has(> .glass)){
  @media (forced-colors:none) and (not (prefers-contrast:more)){
    .card.paper:has(> .glass){
      background:transparent;border-radius:20px;
      backdrop-filter:blur(21px) saturate(150%) brightness(1.07);
      box-shadow:0 1px 2px #17243717,0 6px 14px -5px #1329411d,0 22px 42px -14px #13293e42,0 0 0 .7px #34455a26
    }
    .sheet.glass{
      --frost:255 253 249;--bloom:216 245 132;
      --ink:#192e1b;--text:#253425;--muted:#324126;--icon:#243617;--accent:#800338;
      --mist:linear-gradient(110deg,rgb(var(--frost)/.84) 6%,rgb(var(--frost)/.79) 44%,rgb(var(--frost)/.36) 88%);
      background:var(--mist);border-radius:inherit
    }
    .glass[data-style=print]{
      --frost:255 248 238;--bloom:255 184 132;
      --ink:#2e1822;--text:#432131;--muted:#603024;--icon:#511d30;--accent:#810037
    }
    .glass .wash{
      background:radial-gradient(ellipse 63% 117% at 103% 32%,rgb(var(--bloom)/.60),rgb(var(--bloom)/.29) 43%,transparent 86%),
        radial-gradient(ellipse 63% 65% at 23% 108%,#c0e7fa59,transparent 90%),
        radial-gradient(ellipse 55% 45% at 35% -5%,#ffddd55e,transparent 98%)
    }
    .sheet.glass:is(.sentence,.scrolled,:has(.senses:not(:empty)),:has(.more:not([hidden]))){
      --mist:linear-gradient(110deg,rgb(var(--frost)/.86) 6%,rgb(var(--frost)/.82) 50%,rgb(var(--frost)/.66) 94%)
    }
    /* Frost fills the reading area. The two-pixel bevel never intercepts clicks or selection. */
    .glass:before,.glass:after{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;user-select:none}
    .glass:before{z-index:-1;
      background:radial-gradient(ellipse 94% 57% at 18% -14%,#ffffffe0,transparent 93%),
        linear-gradient(119deg,transparent 32%,#ffffff0a 46%,#ffffff42 47%,transparent 67%),
        linear-gradient(0deg,rgb(var(--frost)/.54),transparent 21%);
      box-shadow:inset 0 -4px 12px #f1fbff44,inset -2px -2px 5px #49556b15,inset 1px 1px 6px #fff8
    }
    .glass:after{z-index:2;padding:2px;
      background:linear-gradient(142deg,white 9%,#ffffff82 36%,#f7ffff0d 54%,#ffffffe5 79%,#fff7 96%),
        linear-gradient(41deg,#8de3f76e,transparent 21%,transparent 78%,#ffc6e586);
      mask:linear-gradient(black 0 0) content-box,linear-gradient(black 0 0);
      mask-composite:exclude;
      box-shadow:inset 0 1px 0 #fff9,inset 0 -1px 0 #ffffffb3
    }
    .glass .lex{background:transparent}
    .glass .lex,.glass .meaning,.glass .example,.glass .muted,.glass .explanation,
    .glass .translation,.glass .phrase strong,.glass .role{
      text-shadow:0 0 3px rgb(var(--frost)/.7),0 0 6px rgb(var(--frost)/.45)
    }
    .glass .copy:before,.glass .listen:before{
      background:radial-gradient(ellipse closest-side,rgb(var(--frost)/.88) 21%,rgb(var(--frost)/.66) 61%,transparent 100%);
      opacity:.84
    }
    .glass .wordFoot{border-color:#88435e29}
    .glass .role{color:color-mix(in srgb,var(--label),black 20%)}
    .glass .head .tool:not(.saved){background:radial-gradient(ellipse at center,#fffef680,transparent 73%)}
    .glass .head .tool:not(.saved):hover{background:#fffc}
    @container(max-width:456px){
      .sheet.glass{--mist:linear-gradient(105deg,rgb(var(--frost)/.89) 13%,rgb(var(--frost)/.73))}
      .sheet.glass.word .mesh{opacity:.32}
    }
    @container(max-width:360px){
      .sheet.glass.word .mesh{opacity:.24}
      .sheet.glass.word .drift{opacity:.26}
    }
  }
}
`;
  return Object.freeze({style,mark,scatter,identify,background,surface,setPaused,release});
})();
