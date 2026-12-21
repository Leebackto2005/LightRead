// Decode consecutive SSE records without assuming that network chunks align to
// lines, JSON objects or UTF-8 characters. A stream is never retried as a new call.
async function* streamEvents(response,maxSize){
  const reader=response.body.getReader(),decoder=new TextDecoder();
  let rest='',size=0,finished=false,scanned=0;
  const lines=[];
  function parse(line){
    if(line.startsWith('data:'))lines.push(line.slice(5).trimStart());
    if(line!==''||!lines.length)return;
    const message=lines.join('\n').trim();lines.length=0;
    if(message==='[DONE]')return null;
    if(message)return JSON.parse(message);
  }
  try{
    while(!finished){
      const {done,value}=await reader.read();
      finished=done;
      size+=value?.byteLength||0;
      if(size>maxSize)throw Error('Response exceeds limit');
      rest+=decoder.decode(value,{stream:!done});
      if(done)rest+='\n\n';
      let offset=0,end;
      while((end=rest.indexOf('\n',Math.max(scanned,offset)))!==-1){
        const line=rest.slice(offset,end).replace(/\r$/,'');
        offset=end+1;
        const event=parse(line);
        if(event===null)return;
        if(event!==undefined)yield event;
      }
      rest=rest.slice(offset);
      scanned=rest.length;
    }
  }finally{
    if(!finished)reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
}
function eventStream(response){
  return !!response.body?.getReader&&/text\/event-stream/i.test(response.headers?.get('content-type')||'');
}
