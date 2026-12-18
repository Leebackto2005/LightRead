// Never render a model's substitute for source text. Return exact slices or nothing.
function matchParts(source,answer){
  let parts;
  try{parts=JSON.parse(answer).parts}catch{return null}
  if(!Array.isArray(parts)||!parts.length||parts.length>100)return null;
  const out=[];
  let cursor=0;
  for(const pair of parts){
    if(!Array.isArray(pair)||pair.length!==2||typeof pair[0]!=='string'||typeof pair[1]!=='string')return null;
    const label=pair[0].trim(),value=pair[1].trim();
    if(!/^[\u4e00-\u9fff]{1,10}$/.test(label)||!value)return null;
    const start=source.indexOf(value,cursor);
    if(start<cursor||/[a-zA-Z0-9]/.test(source.slice(cursor,start)))return null;
    if(start>cursor&&out.length)out.at(-1).value+=source.slice(cursor,start).trimEnd();
    if(start&&/[\w]/.test(source[start-1])&&/[\w]/.test(value[0]))return null;
    const prefix=!out.length?source.slice(0,start):'';
    out.push({label,value:prefix+source.slice(start,start+value.length)});
    cursor=start+value.length;
  }
  if(/[a-zA-Z0-9]/.test(source.slice(cursor)))return null;
  out.at(-1).value+=source.slice(cursor);
  return out.map(p=>p.value).join('').replace(/\s/g,'')===source.replace(/\s/g,'')?out:null;
}