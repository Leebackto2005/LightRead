'use strict';
// This file also runs in the public reader. It has no access to provider settings.
const LreadCore=(()=>{
  const normal=s=>String(s).trim().toLowerCase().replace(/[’‘]/g,"'").replace(/[‐‑–]/g,'-');
  const head=/^[a-z]+(?:[-'][a-z]+)*$/;
  const pieces=s=>s.split(/([a-z]+(?:['’‘‐‑–-][a-z]+)*)/ig);
  const tokens=s=>pieces(s).filter((_,n)=>n%2).map(normal);
  function words(raw) {
    if(!Array.isArray(raw)||!raw.length||raw.length>8)return null;
    const list=raw.map(normal);
    return !raw.every(w=>typeof w==='string')||!list.every(w=>w.length<=40&&head.test(w))||
      new Set(list).size!==list.length?null:list;
  }
  function plain(s,n) {
    if(typeof s!=='string'||!s.trim()||s.length>n||/[<>\u0000-\u0008\u000b-\u001f]|https?:\/\/|sk-[\w-]{14,}/i.test(s))
      throw Error('invalid');
    return s.trim();
  }
  function parse(raw,targets) {
    const list=words(targets);
    if(!list||!Array.isArray(raw?.paragraphs)||raw.paragraphs.length!==3||
      !Array.isArray(raw.gloss)||raw.gloss.length!==list.length)throw Error('format');
    const paragraphs=raw.paragraphs.map(p=>({en:plain(p.en,1050),zh:plain(p.zh,600)}));
    const gloss=raw.gloss.map(s=>plain(s,68)),question=plain(raw.question,210);
    const all=tokens(paragraphs.map(p=>p.en).join(' '));
    if(all.length<100||all.length>200)throw Error('length');
    if(![...paragraphs.map(p=>p.zh),...gloss,question].every(s=>/[\u3400-\u9fff]/.test(s))||
       paragraphs.some(p=>/[\u3400-\u9fff]/.test(p.en)||tokens(p.en).length<12))throw Error('language');
    if(!list.every(w=>all.includes(w)))throw Error('coverage');
    return {paragraphs,gloss,question};
  }
  // Keep offsets in the original paragraph so that two clicks on the same
  // headword can quote different sentences, even with apostrophes or hyphens.
  const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter('en',{granularity:'sentence'}):null;
  function sentenceAt(text,offset){
    if(segmenter)return segmenter.segment(text).containing(offset)?.segment.trim()||'';
    const before=text.slice(0,offset).split(/(?<=[.!?])\s+/).at(-1);
    return (before+text.slice(offset).split(/(?<=[.!?])\s+/)[0]).trim();
  }
  function cloze(item) {
    const order=[];
    for(const p of item.paragraphs)for(const word of tokens(p.en)){
      if(item.words.includes(word)&&!order.includes(word))order.push(word);
    }
    return order;
  }
  function grade(item,guesses){
    return cloze(item).map((word,index)=>({word,correct:normal(guesses[index]||'')===word}));
  }
  return Object.freeze({normal,words,parse,pieces,tokens,cloze,grade,sentenceAt});
})();
