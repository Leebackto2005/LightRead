// Shared by the worker and the isolated content script. Only the content
// script sees the neighbours of a word. Never add them to a network request.
const LRWords=(()=>{
  function clean(s){
    return String(s||'').replace(/[\ufb00-\ufb06\uff21-\uff3a\uff41-\uff5a]/g,c=>c.normalize('NFKC'))
      .replace(/[\u00ad\u200b\u200c\u200d\u2060\ufeff]/g,'')
      .replace(/[\u2018\u2019\u02bc]/g,"'").replace(/[\u2010\u2011]/g,'-');
  }
  function single(text){
    const w=clean(text).replace(/^[^A-Za-z]+|[^A-Za-z]+$/g,'');
    return /^[a-z]+(?:[-'][a-z]+)*$/i.test(w)?w:'';
  }
  // Adjoining spans can split a single printed word into several text nodes.
  // Stay inside the line's inline containers. Bound both the walk and text read.
  const inline=/^(?:SPAN|A|B|I|EM|STRONG|SMALL|MARK|U|S|FONT|SUP|SUB|ABBR|CITE|Q|TIME|WBR|BDI|BDO)$/;
  function allowed(n){
    return n?.nodeType===1&&inline.test(n.tagName)&&!n.hidden&&!n.isContentEditable&&
      !n.matches('[aria-hidden=true],[role=textbox],[data-lightread]');
  }
  function side(node,offset,left){
    if(!node||node.nodeType!==3)return '';
    const limit=84;
    let text=left?node.data.slice(Math.max(0,offset-limit),offset):node.data.slice(offset,offset+limit);
    let n=node;
    for(let i=0;text.length<limit&&i<20;i++){
      const adjacent=left?n.previousSibling:n.nextSibling;
      if(!adjacent){
        if(!allowed(n.parentElement))break;
        n=n.parentElement;continue;
      }
      n=adjacent;
      while(allowed(n)&&n.childNodes.length&&i++<20)n=left?n.lastChild:n.firstChild;
      if(n.nodeType===8||n.tagName==='WBR')continue;
      if(n.nodeType!==3)break;
      const length=limit-text.length;
      text=left?n.data.slice(-length)+text:text+n.data.slice(0,length);
    }
    return clean(text);
  }
  // Complete only the same contiguous alphabetic token. Never extend a
  // sentence, jump over whitespace or change the user's visible selection.
  function expand(raw,before,after){
    const normalized=clean(raw),word=single(normalized);
    if(!word||word.length>65)return null;
    const i=normalized.indexOf(word),end=i+word.length;
    const left=clean(before)+normalized.slice(0,i),right=normalized.slice(end)+clean(after);
    const prefix=/[A-Za-z]+$/.exec(left)?.[0]||'',suffix=/^[A-Za-z]+/.exec(right)?.[0]||'';
    const whole=prefix+word+suffix;
    if(whole.length>65)return {word,left:'',right:''};
    return {word:whole,left:left.slice(0,left.length-prefix.length),right:right.slice(suffix.length)};
  }
  function context(range,raw){
    const before=side(range.startContainer,range.startOffset,true);
    const after=side(range.endContainer,range.endOffset,false);
    return expand(raw,before,after);
  }
  // Compact, offline phrase hints complement the dictionary's generic senses.
  const pairs=new Map([
    ['flange effect','镶边效果。原声与延迟后的声音混合，延迟时间不断变化，听起来就像一阵风来回扫过。'],
    ['flanging effect','镶边效果。原声和略有延迟的副本混合，产生扫动感。'],
    ['sound effect','音效，声音效果'],['record label','唱片公司，唱片厂牌'],
    ['lead singer','主唱'],['live recording','现场录音'],['track record','过往业绩，历史记录'],
    ['side effect','副作用，附带影响'],['take effect','生效，开始起作用'],
    ['cash flow','现金流量'],['working capital','营运资金'],['interest rate','利率'],
    ['balance sheet','资产负债表'],['net income','净利润'],['income statement','利润表'],
    ['supply chain','供应链'],['break down','分解，拆解，也可指发生故障'],
    ['carry out','实施，执行'],['figure out','弄清，想明白'],['point out','指出'],
    ['look up','查阅，也可指抬头看'],['set up','建立，设置'],['turn out','结果是，原来是'],
    ['run out','用完，耗尽'],['give up','放弃'],['take place','发生，举行']
  ]);
  function hint({word,left='',right=''}){
    const a=/\b([a-z]+)\s+$/i.exec(left)?.[1],b=/^\s+([a-z]+)\b/i.exec(right)?.[1];
    for(const text of [b&&word+' '+b,a&&a+' '+word]){
      if(!text)continue;
      const phrase=text.toLowerCase(),meaning=pairs.get(phrase);
      if(meaning)return {phrase,meaning};
    }
    return null;
  }
  function phrase(value){
    const key=clean(value).trim().replace(/\s+/g,' ').toLowerCase();
    return pairs.has(key)?{phrase:key,meaning:pairs.get(key)}:null;
  }
  function example(word){
    const key=word.toLowerCase();
    for(const [phrase,meaning] of pairs){
      if(phrase.startsWith(key+' '))return {phrase,meaning,example:true};
    }
    return null;
  }
  return Object.freeze({clean,single,expand,context,hint,example,phrase});
})();
