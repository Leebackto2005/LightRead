// Shared between trusted extension pages and the service worker.
const VoiceConfig=(()=>{
  const models=Object.freeze(['2.8','2.6','02','01'].flatMap(v=>['turbo','hd'].map(q=>'speech-'+v+'-'+q)));
  const defaults=Object.freeze({
    model:models[0],voiceId:'Chinese_patitent_teacher',voiceName:'温柔女教师',speed:1,vol:1,pitch:0
  });
  function validId(id){
    return typeof id==='string' && id.length<=160 && !/^(?:sk[-_]|bearer\b)/i.test(id) &&
      /^[\p{L}\p{N}_][\p{L}\p{N}\p{M}_.()（） +:-]*$/u.test(id) && id===id.trim();
  }
  function label(name,id){
    return typeof name==='string'&&name.trim()&&!/[\x00-\x1f\u202a-\u202e\u2066-\u2069]|^sk[-_]/i.test(name)
      ? name.trim().slice(0,80) : id;
  }
  function check(profile){
    if(!profile)return null;
    const {model,voiceId,voiceName,speed,vol,pitch}=profile;
    if(!models.includes(model)||!validId(voiceId)||!Number.isFinite(speed)||speed<0.5||speed>2||
       !Number.isFinite(vol)||vol<=0||vol>10||!Number.isInteger(pitch)||Math.abs(pitch)>12)return null;
    return {model,voiceId,voiceName:voiceId===defaults.voiceId?defaults.voiceName:label(voiceName,voiceId),speed,vol,pitch};
  }
  async function load(){
    const {speechProfile}=await chrome.storage.local.get({speechProfile:null});
    return check(speechProfile)||{...defaults};
  }
  function voices(raw){
    const map=new Map();
    for(const v of raw){
      if(!validId(v?.voice_id))continue;
      map.set(v.voice_id,{voice_id:v.voice_id,voice_name:label(v.voice_name,v.voice_id)});
    }
    return [...map.values()];
  }
  return Object.freeze({defaults,models,load,check,validId,voices});
})();
