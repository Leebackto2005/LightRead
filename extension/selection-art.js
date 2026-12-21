'use strict';
// Position and colour are expressed in the reference card's 1488 × 968 coordinate system.
// Render a repeating tile once. Only its track moves, never the text or controls.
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
  let raster;
  // 51 columns, 24 rows. Adjacent tiles share a precise cell pitch.
  function makeTile(){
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
        let green=item?.[1]==='g',purple=!!item&&!green&&item[1]!=='w';
        if(!char||char===' '){
          const mark=noise();
          green=mark>.965;purple=mark<.16;
          const set=green?'8X+S0':purple?'s*%x1@#':filler;
          char=set[Math.floor(noise()*set.length)];
        }
        const strong='@%#{}[]+X08>'.includes(char);
        const size=(green?26:purple?(strong?23:18):char===':'?14:21.8)*(noise()*.16+.92);
        const x=(col+.5)*1488/51,y=(r+.5)*29;
        ctx.font='bold '+size+'px "Consolas","Courier New",monospace';
        ctx.fillStyle=green?'#89e800':purple?'#8100ff':(noise()<.12?'#b3d46c':'#fff');
        ctx.globalAlpha=(!strong&&noise()>.86)?.69:.99;
        ctx.lineWidth=green?1:.52;ctx.strokeStyle=ctx.fillStyle;
        const letter=char==='s'&&noise()>.26?'S':char;
        if(size>16)ctx.strokeText(letter,x,y);
        ctx.fillText(letter,x,y);
      }
    }
    return tile;
  }
  function scatter(root){
    if(root.firstChild||!root.isConnected)return;
    const tile=raster?.deref()||makeTile();
    if(!tile)return;
    raster=new WeakRef(tile);
    const strip=document.createElement('div'),canvas=document.createElement('canvas');
    strip.className='ascend';canvas.setAttribute('aria-hidden','true');strip.append(canvas);root.append(strip);
    let count=0;
    function fit(){
      if(!root.isConnected)return;
      const height=strip.getBoundingClientRect().height;
      const copies=Math.ceil((root.clientHeight+.5)/Math.max(1,height))+1;
      if(copies<=count)return;
      // One surface, integer row boundaries and an exact one-tile CSS displacement.
      const width=Math.min(tile.width,Math.max(64,Math.round(root.clientWidth*Math.max(2.8,devicePixelRatio||1))));
      const step=Math.max(1,Math.round(width*tile.height/tile.width));
      const ctx=canvas.getContext('2d');
      if(!ctx)return;
      canvas.width=width;canvas.height=step*copies;canvas.style.height=copies*100+'%';
      ctx.imageSmoothingQuality='high';
      for(let i=0;i<copies;i++)ctx.drawImage(tile,0,i*step,width,step);
      count=copies;
    }
    fit();
    const observer=new ResizeObserver(fit);
    observer.observe(root);
    return ()=>observer.disconnect();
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
  const style=':host{all:initial!important;color-scheme:light!important}*{box-sizing:border-box}[hidden]{display:none!important}'+
    '.card.paper{--ink:#46630f;--text:#415d0b;--soft:#8da05f;--purple:#8804ff;--lime:#89df00;--mono:Consolas,"Courier New",monospace;--sans:"Microsoft YaHei","PingFang SC",sans-serif;color:var(--ink);width:min(496px,calc(100vw - 20px));padding:0;isolation:isolate;container-type:inline-size;background:#fef9ee;box-shadow:0 3px 9px #6c651817,0 8px 27px #3a351515,0 0 0 1px #665b2110;border-radius:14px;max-height:calc(100dvh - 22px);overflow-x:hidden;scrollbar-width:thin;scrollbar-color:#cad99a transparent;overscroll-behavior:contain}'+
    '.paper .sheet{position:relative;isolation:isolate;overflow:hidden;max-height:inherit}.paper .scrollBody{position:relative;overflow-y:auto;max-height:inherit;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#cad99a transparent;scroll-padding-top:9cqw}.paper .wash{position:absolute;z-index:-1;inset:0;overflow:hidden;pointer-events:none;user-select:none;background:radial-gradient(ellipse 12% 23% at 0% 28%,#f4ffce 3%,transparent 76%),radial-gradient(ellipse 35% 58% at 96% 64%,#effcc4,transparent 96%),radial-gradient(ellipse 41% 67% at 71% 30%,#e2f3c6 2%,#e9f9c6 55%,transparent 88%),radial-gradient(ellipse 42% 39% at 84% 2%,#ebf9c0,transparent 79%),radial-gradient(ellipse 31% 19% at 44% 5%,#e7f8bc,transparent 77%),linear-gradient(115deg,#fef8ed,#fcf7ed 42%,#fef9ee 100%)}'+
    '.paper .wash:before{content:"";position:absolute;inset:0;background:radial-gradient(ellipse 8% 14% at 97% 28%,#fffce9 0,transparent 80%),radial-gradient(ellipse 19% 10% at 42% 48%,#eaf6cd,transparent 76%),radial-gradient(ellipse 32% 10% at 25% 38%,#fef7ed,transparent 92%),radial-gradient(ellipse 11% 20% at 79% 5%,#f2fdd4,transparent 75%)}'+
    '.paper .ascend{position:absolute;inset:0 0 auto;height:46.7741935484cqw;will-change:transform;animation:lreadRise 16s linear infinite}.ascend canvas{display:block;width:100%}.paper .wash:after{content:"";position:absolute;inset:0;background:radial-gradient(ellipse 49% 54% at 17% 83%,#fff9eeef 7%,#fff9eeda 44%,transparent 91%),linear-gradient(118deg,#fff9eecc 6%,#fff9eee2 22%,#fbf9e600 42%,#fff9ee00 80%,#f9fbd932 100%),linear-gradient(180deg,#fff9ee1f 0%,transparent 14%,transparent 43%,#fff9ee4a 66%,#fff9eea0 100%),radial-gradient(ellipse 19% 15% at 94% 6%,#edf9cdfe 25%,transparent 94%)}@keyframes lreadRise{from{transform:translate3d(0,0,0)}to{transform:translate3d(0,-100%,0)}}'+
    '.paper .lower{text-shadow:0 0 4px #fff9ee,0 0 2px #fff9ee}.paper .sheet.paused .ascend{will-change:auto}.paper .compact .wash:after{background:linear-gradient(115deg,#fff9eee6 12%,#fff9ee88 36%,#fff9ee33 60%,#fff9ee55 94%),linear-gradient(180deg,transparent 8%,#fff9eed4 38%,#fff9eecc 100%)}.paper .sheet.scrolled .scrollBody{mask-image:linear-gradient(transparent max(32px,6.3cqw),black max(40px,8.5cqw))}'+
    '.paper .head{display:flex;align-items:center;gap:2.7cqw;position:absolute;top:1.36cqw;left:4.25cqw;right:2.85cqw;z-index:2}.paper .logo{font:700 4.31cqw/5.42cqw "Segoe UI",Arial,sans-serif;letter-spacing:.02em;text-rendering:geometricPrecision;color:#486817;user-select:none;margin-right:auto}.logo b{font:700 3.67cqw var(--mono);margin-left:.7cqw;letter-spacing:-.095em;color:var(--purple)}'+
    '.paper .tool,.paper .listen{color:var(--text);border-radius:1cqw;padding:0;width:3.45cqw;height:3.45cqw;line-height:1;background:none;flex:none;box-sizing:border-box}.paper .tool svg{width:2.88cqw;height:2.88cqw;pointer-events:none}.paper button:hover{background:#c4ee5a3b;filter:none}.paper button:focus-visible{outline-color:#8545bd}.paper .listen{color:var(--ink)}.paper .listen svg{width:3.42cqw;height:3.42cqw}.paper .listen[data-state=playing]{color:var(--purple);background:#ecddff}.paper .tool.saved{color:var(--purple)}'+
    '.paper .scrollBody{padding:34.05cqw 3.42cqw 3.08cqw 4.35cqw}.paper .panel{position:relative}.paper .top{display:flex;align-items:center;justify-content:space-between;gap:5px;min-height:3.86cqw;border:0;margin:0;padding:0}.paper .caption{color:var(--text);font:bold 2.62cqw/1.35 var(--sans);letter-spacing:.04em;display:flex;gap:2.15cqw;align-items:center;white-space:nowrap}.paper .no{color:#85d600;font:700 2.72cqw/1.1 var(--mono);letter-spacing:-.04em}.paper .signature{font:600 2.23cqw/1.2 "Segoe UI",Arial,sans-serif;letter-spacing:.018em;color:#9eaf76}.paper .bar{display:flex;align-items:center;gap:1.2cqw}'+
    '.paper .entry{display:flex;align-items:center;flex-wrap:wrap;gap:.6cqw 2cqw;margin:1.07cqw 0 .49cqw;min-height:4.89cqw}.paper .term{color:var(--ink);font:700 4.56cqw/1.12 var(--mono);letter-spacing:.015em;max-width:100%;white-space:pre-wrap}.term:after{display:inline-block;content:"";height:3.45cqw;width:1.15cqw;margin-left:1.69cqw;border-radius:.17cqw;background:linear-gradient(30deg,#7c00ef,#9c08ff);vertical-align:-.08em;animation:lreadType .8s step-end 3}@keyframes lreadType{50%{opacity:.35}}'+
    '.paper .lex{display:flex;align-items:center;gap:1.4cqw;min-height:3.39cqw;font:600 2.17cqw/1.3 "Segoe UI",var(--sans);color:#9eb079;flex-wrap:wrap}.paper .tag{border-radius:1.04cqw;padding:.45cqw 1.05cqw;background:linear-gradient(100deg,#e6f9a6,#e3f9ad);color:var(--text);font:700 1.91cqw/1.25 var(--sans);letter-spacing:.085em;white-space:nowrap}'+
    '.paper .lower{border-top:1px dashed #dce6c3;margin-top:2.11cqw;padding-top:1.94cqw}.paper .copy{color:var(--text);font:650 2.08cqw/1.4 var(--sans);gap:1.25cqw;letter-spacing:.04em}.paper .copy svg{width:2.62cqw;height:2.62cqw}.paper .translation{margin-top:1.22cqw;font:700 3.65cqw/1.36 var(--sans);letter-spacing:.025em;white-space:pre-wrap;color:var(--ink)}'+
    '.paper .minor,.paper .wait,.paper .note,.paper .error,.paper .ex,.paper .muted,.paper .progressLabel{font:500 max(12px,2.29cqw)/1.65 var(--sans);color:#627647}.paper .error{color:#994825}.paper .ex{color:#6d309f;margin:0;padding:2px}.paper .note{margin:0 4.3cqw 3.2cqw;padding:1.3cqw 2cqw;background:#f2edd6;border-radius:2cqw}.paper .wait{padding-top:1cqw}'+
    '.paper .compact .scrollBody{padding-top:16.6cqw}.paper .compact .translation,.paper .translation.long,.paper .meaning{font:600 max(15px,3.23cqw)/1.66 var(--sans);letter-spacing:.005em}.paper .raw{font:600 max(16px,3.4cqw)/1.5 "Segoe UI",sans-serif;white-space:pre-wrap;margin-top:1cqw}.paper .remainder{font:400 15px/1.55 "Segoe UI",sans-serif;color:#5e6a48}'+
    '.paper .chips{display:flex;flex-wrap:wrap;gap:8px 6px;align-items:flex-start;margin:2cqw 0 .4cqw}.paper .chunk{display:flex;flex-direction:column;gap:2px;max-width:100%}.paper .role{font:600 11px var(--sans);color:var(--label);user-select:none}.paper .partText{color:#38402b;background:var(--fill);border-radius:5px;padding:3px 6px;font:550 16px/1.45 "Segoe UI",sans-serif;white-space:pre-wrap}.c0{--label:#7541bb;--fill:#f0e2ff}.c1{--label:#336ba0;--fill:#deeff9}.c2{--label:#537014;--fill:#e4f7b6}.c3{--label:#95611e;--fill:#ffe7c4}.c4{--label:#896b15;--fill:#fff0b5}.c5{--label:#9d506b;--fill:#ffe0eb}.c6{--label:#26796d;--fill:#d8f5ec}'+
    '.paper .meaning{gap:8px;display:flex;align-items:baseline;line-height:1.55;margin:4px 0}.paper .part{font:600 12px var(--mono);background:#eaf4c9;color:var(--ink);padding:2px 5px;border-radius:4px}.paper .usageHint,.paper .example{background:#ebf3d2;color:#455326;padding:9px 11px;border-radius:8px;font-size:13px;margin-top:8px}.paper .usageHint strong{color:#496513}.paper .example{margin-bottom:4px}.paper .lex .ipa{font:500 max(12px,2.5cqw)/1.4 "Segoe UI",sans-serif;color:#72834d}.paper .accent{color:#587d1b;font-size:11px}.paper .sheet.paused .ascend,.paper .sheet.paused .term:after{animation-play-state:paused!important}'+
    '@container(max-width:430px){.paper .caption{font-size:13px}.paper .no{font-size:14px}.paper .signature,.paper .copy,.paper .tag,.paper .lex{font-size:11px}.paper .translation{font-size:17px}.paper .tool,.paper .listen{min-width:23px;min-height:23px}.paper .tool svg,.paper .listen svg,.paper .copy svg{width:16px;height:16px}.paper .term{font-size:21px}.paper .top{min-height:18px}.paper .logo{font-size:20px}.paper .logo b{font-size:16px}.paper .head{top:10px;gap:7px}}'+
    '@media(prefers-reduced-motion:reduce){.paper .sheet:not(.motion) .ascend,.paper .sheet:not(.motion) .term:after{animation:none!important}}';
  return Object.freeze({style,mark,scatter,identify});
})();
