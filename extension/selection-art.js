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
  const style=`
[hidden]{display:none!important}
.card.paper{
  --ink:#24331c;--text:#425622;--muted:#596747;--purple:#7735bf;--hair:#657c2b38;
  --paper:#fff9ef;--mono:"Cascadia Mono",Consolas,"Courier New",monospace;
  --sans:"Microsoft YaHei","PingFang SC",sans-serif;
  width:min(496px,calc(100vw - 20px));padding:0;isolation:isolate;container-type:inline-size;
  color:var(--ink);background:var(--paper);font:14px/1.55 Arial,var(--sans);border-radius:15px;
  box-shadow:0 4px 8px #24201809,0 13px 32px -7px #2d2c1f25,0 0 0 1px #4c441619;
  max-height:calc(100dvh - 22px);overflow:hidden
}
.sheet{position:relative;isolation:isolate;overflow:hidden;max-height:inherit}
.wash{position:absolute;inset:0;z-index:-1;overflow:hidden;pointer-events:none;user-select:none;
  background:radial-gradient(ellipse 83% 120% at 100% 0%,#def6ab 7%,#e7f7c1 39%,transparent 85%),linear-gradient(140deg,#fff9ed,#fffaf2 64%,#f9f6e4)}
.wash:after{content:"";position:absolute;inset:0;
  background:linear-gradient(105deg,#fff9efef 6%,#fff9efed 36%,transparent 78%),linear-gradient(0deg,#fff9efeb 1%,#fff9efc5 29%,transparent 68%),radial-gradient(ellipse 32% 15% at 83% 9%,#edfbd6 11%,#eefbcfeb 52%,transparent)}
.sentence .wash:after{background:linear-gradient(95deg,#fff9efff,#fff9efed 37%,#fff9ef73),linear-gradient(0deg,#fff9efed,transparent 82%),radial-gradient(ellipse 30% 14% at 86% 10%,#ecfacbf3,transparent)}
.ascend{height:46.7741935484cqw;position:absolute;left:0;right:0;top:0;animation:lreadRise 21s linear infinite;opacity:.93}
.ascend canvas{display:block;width:100%}
@keyframes lreadRise{to{transform:translate3d(0,-100%,0)}}
.paused .ascend{animation-play-state:paused}
@media(hover:hover) and (prefers-reduced-motion:no-preference){
  .ascend canvas{transition:translate .5s ease-out}
  .sheet:not(.paused):hover .ascend canvas{translate:3px 0}
  .paused .ascend canvas{transition:none}
}
@media(prefers-reduced-motion:no-preference){
  .sheet:not(.paused) .justSaved svg{animation:markSaved .25s ease-out}
}
@keyframes markSaved{from{transform:scale(.72)}60%{transform:scale(1.14)}to{transform:scale(1)}}
.scrollBody{padding:51px 23px 0;max-height:inherit;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#bcca94 transparent;scroll-padding-top:54px}
.scrolled .scrollBody{mask-image:linear-gradient(transparent 45px,black 53px)}
.head,.top,.bar,.entry,.lex,.caption,.phon,.ipa,.phrase,.wordFoot,.meaning{display:flex;align-items:center}
.head{position:absolute;z-index:1;inset:10px 16px auto 23px;gap:2px}
.logo{display:inline-flex;align-items:end;gap:3px;color:#405c19;user-select:none;margin-right:auto}
.logo svg{width:59px;height:auto;display:block}
.logo:after{content:"";display:block;width:9px;height:2.2px;background:#8636e7}
.paper button{border-radius:7px;flex:none;color:var(--text);padding:0 4px;min-height:32px;font:13px var(--sans)}
.paper button:hover{background:#62762c14;filter:none}
.paper button:focus-visible{outline-color:#8545bd}
.paper button svg{width:16px;height:16px;pointer-events:none}
.paper .tool,.paper .listen{width:33px;height:33px;padding:0}
.paper .tool svg,.paper .listen svg{width:18px;height:18px}
.paper .listen[data-state=playing],.paper .saved{color:var(--purple);background:#ecddff}
.listen[data-state=loading] svg{animation:turn 1s linear infinite}
@keyframes turn{to{transform:rotate(360deg)}}
.entry{gap:4px 13px;flex-wrap:wrap;margin:2px 0 11px}
.term{font:700 clamp(24px,7.85cqw,39px)/1.15 var(--mono);letter-spacing:-.045em;max-width:100%;white-space:pre-wrap;color:#253b16}
.phon{min-width:0;gap:4px;padding-top:4px}
.lex{min-width:0;font:14px/1.42 "Segoe UI",var(--sans);gap:4px 10px;color:var(--muted);flex-wrap:wrap}
.ipa{gap:4px;min-width:0}
.accent{font-size:11px;color:#56683e}
.tag{border-radius:5px;padding:3px 7px;background:#e8f4c2;color:var(--text);font:600 12px/1.45 var(--sans);margin-right:4px}
.phrase{gap:10px;flex-wrap:wrap;margin-bottom:5px;font:600 12px/1.5 var(--sans);color:var(--muted);letter-spacing:.04em}
.phrase strong{font:600 15px/1.5 var(--mono);color:#5b397f;letter-spacing:-.035em}
.phrase strong:before{content:"";display:inline-block;width:1px;height:12px;background:var(--hair);margin-right:10px;vertical-align:middle}
.usageHint .translation{font-size:24px;letter-spacing:.02em}
.explanation{font:14px/1.73 var(--sans);color:#39402d;max-width:324px;text-wrap:balance}
.wordFoot{margin-top:17px;border-top:1px solid var(--hair);min-height:49px;justify-content:space-between;gap:4px}
.wordFoot .disclose{margin-left:-5px}
.wordFoot .copy{margin-right:-5px}
.disclose svg{transform:rotate(90deg)}
.disclose[aria-expanded=true] svg{transform:rotate(-90deg)}
.senses{margin-top:8px}
.meaning{font:600 17px/1.55 var(--sans);gap:8px;align-items:baseline;margin:4px 0}
.part{font:600 13px/1.4 var(--mono);color:#476321;min-width:25px;flex-shrink:0}
.more{padding:0 0 16px}
.more .meaning,.more .translation{font-size:15px;font-weight:500}
.example{font:17px/1.55 Georgia,serif;margin:10px 0 0;padding-left:12px;border-left:2px solid #bca1d9;white-space:pre-wrap}
.sentence .scrollBody{padding-top:46px;padding-bottom:14px}
.top{justify-content:space-between;gap:4px;min-height:33px;margin-right:-6px}
.bar{gap:3px}
.caption{color:var(--muted);font:600 12px/1.5 var(--sans);gap:9px;letter-spacing:.035em;flex-wrap:wrap}
.no{font:bold 12px var(--mono);color:#627342}
.signature{font:12px var(--mono);color:#656c4f;letter-spacing:0}
.lower{border-top:1px dashed var(--hair);margin-top:14px;padding-top:5px}
.translation{margin-top:2px;font:700 19px/1.6 var(--sans);white-space:pre-wrap}
.translation.long{font:550 16px/1.77 var(--sans)}
.sentence .term{font-size:clamp(22px,6.5cqw,32px)}
.sentence .entry{margin:4px 0;gap:7px}
.raw,.remainder{font:500 17px/1.55 Arial,sans-serif;white-space:pre-wrap}
.remainder{font-size:15px;color:var(--muted)}
.chips{display:flex;flex-wrap:wrap;gap:12px 9px;align-items:flex-start;margin:3px 0 0}
.chunk{display:flex;flex-direction:column;align-items:flex-start;gap:4px;max-width:100%;min-width:0}
.role{font:600 12px/1.45 var(--sans);color:var(--label);user-select:none}
.partText{color:#27341e;border-bottom:2px solid var(--label);border-color:color-mix(in srgb,var(--label),white 29%);padding-bottom:2px;font:600 19px/1.4 Arial,sans-serif;letter-spacing:-.018em;white-space:pre-wrap;max-width:100%}
.c0{--label:#6933a1}.c1{--label:#285a89}.c2{--label:#42670f}.c3{--label:#875610}.c4{--label:#725c13}.c5{--label:#934365}.c6{--label:#206b63}
.minor,.wait,.note,.error,.muted,.progressLabel{font:500 12px/1.65 var(--sans);color:#596747}
.muted,.wait{margin-top:6px}.error{color:#94441e}
.paper .ex{color:#6930a1}
.note{padding:9px 11px;margin:8px 0 12px;background:#f2edd6;border-radius:8px}
@container(max-width:415px){
  .head{left:15px;right:9px;top:7px}.scrollBody{padding:46px 15px 0}.sentence .scrollBody{padding-top:41px}
  .head .tag{font-size:11px;margin-right:0;padding:2px 4px}
  .partText{font-size:17px}.translation{font-size:17px}.usageHint .translation{font-size:22px}
  .chips{gap:11px}.chips:has(.chunk:nth-child(4):last-child) .chunk{flex:1 1 40%}
  .wordFoot{margin-top:12px;min-height:45px}.entry{gap:1px 8px}.phon{padding:0}.lex{font-size:13px}
  .signature{display:none}.meaning{font-size:16px}.explanation{font-size:13.5px}
  .wash:after,.sentence .wash:after{background:linear-gradient(100deg,#fff9efef 5%,#fff9efe0 45%,#fff9ef52),linear-gradient(0deg,#fff9eff7 1%,transparent 84%)}
}
@container(max-width:300px){.head .tool{width:28px}.caption{gap:3px}.logo svg{width:48px}.top{flex-wrap:wrap}}
@media(prefers-reduced-motion:reduce){.sheet:not(.motion) .ascend,.listen[data-state=loading] svg{animation:none}}
`;
  return Object.freeze({style,mark,scatter,identify});
})();
