// Only display slices of the source. The model supplies labels and boundaries.
function alignedParts(source,parts,complete){
  if(!Array.isArray(parts)||!parts.length||parts.length>100)return null;
  const out=[];
  let cursor=0;
  for(const pair of parts){
    if(!Array.isArray(pair)||pair.length!==2||typeof pair[0]!=='string'||typeof pair[1]!=='string')return null;
    const label=pair[0].trim(),value=pair[1].trim();
    if(!/^[\u4e00-\u9fff]{1,10}$/.test(label)||!value)return null;
    const start=source.indexOf(value,cursor);
    if(start<cursor||/[a-zA-Z0-9]/.test(source.slice(cursor,start)))return null;
    const end=start+value.length;
    if(start&&/\w/.test(source[start-1])&&/\w/.test(value[0]))return null;
    if(end<source.length&&/\w/.test(source[end-1])&&/\w/.test(source[end]))return null;
    if(start>cursor&&out.length)out.at(-1).value+=source.slice(cursor,start).trimEnd();
    const prefix=!out.length?source.slice(0,start):'';
    out.push({label,value:prefix+source.slice(start,end)});
    cursor=end;
  }
  const tail=source.slice(cursor).trimStart();
  if(complete){
    if(/[a-zA-Z0-9]/.test(tail))return null;
    out.at(-1).value+=source.slice(cursor);
  }
  if((out.map(p=>p.value).join('')+(complete?'':tail)).replace(/\s/g,'')!==source.replace(/\s/g,''))return null;
  return {parts:out,tail:complete?'':tail};
}
function matchParts(source,answer){
  let parts;
  try{parts=JSON.parse(answer).parts}catch{return null}
  return alignedParts(source,parts,true)?.parts||null;
}
// Parse complete pairs only, even when a chunk ends within a string or escape.
// The final response still has to pass JSON.parse and full-source alignment.
function progressiveParts(source){
  let cursor=0,invalid=false,done=false;
  const parts=[];
  const pair=/\[\s*"(?:[^"\\]|\\.)*"\s*,\s*"(?:[^"\\]|\\.)*"\s*\]/y;
  return text=>{
    if(invalid||done)return null;
    if(!cursor){
      const start=/^\s*\{\s*"parts"\s*:\s*\[/.exec(text);
      if(!start)return null;
      cursor=start[0].length;
    }
    let changed=false;
    while(cursor<text.length){
      while(cursor<text.length&&/\s/.test(text[cursor]))cursor++;
      if(cursor>=text.length)break;
      if(text[cursor]===']'){done=true;break}
      let offset=cursor;
      if(parts.length){
        if(text[offset]!==','){invalid=true;return null}
        offset++;
        while(offset<text.length&&/\s/.test(text[offset]))offset++;
      }
      pair.lastIndex=offset;
      const hit=pair.exec(text);
      if(!hit)break;
      if(parts.length>=100){invalid=true;return null}
      try{parts.push(JSON.parse(hit[0]))}catch{invalid=true;return null}
      cursor=pair.lastIndex;changed=true;
    }
    if(!changed)return null;
    const preview=alignedParts(source,parts,false);
    if(!preview)invalid=true;
    return preview;
  };
}
