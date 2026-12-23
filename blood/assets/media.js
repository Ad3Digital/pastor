// WebRTC audio bindings. The Blood controller owns the dialog, user consent,
// signaling requests, heartbeats, timeout, hangup and individual confirmations.
async function waitForIce(pc){
  if(pc.iceGatheringState==='complete')return
  let timer, onChange
  try{
    await new Promise(resolve=>{
      onChange=()=>{if(pc.iceGatheringState==='complete')resolve()}
      timer=setTimeout(resolve,950)
      pc.addEventListener('icegatheringstatechange',onChange)
    })
  }finally{
    clearTimeout(timer)
    pc.removeEventListener('icegatheringstatechange',onChange)
  }
}

export function bindAudio(emit) {
  let line=null
  const close=()=>{
    const call=line
    if (!call) return
    line=null
    clearTimeout(call.timer)
    call.stream?.getTracks().forEach(track=>track.stop())
    call.channel?.close()
    call.pc?.close()
    if (call.output) {
      call.output.pause()
      call.output.srcObject=null
      call.output.remove()
    }
  }
  const available=!!(isSecureContext&&window.RTCPeerConnection&&navigator.mediaDevices?.getUserMedia)
  const event=(call,name,value='')=>{
    if(call===line)emit({kind:'media',seed:call.id,name,value})
  }
  const fail=call=>{
    if(call!==line)return
    event(call,'failed')
    close()
  }
  function sound(call){
    if(!call.output?.srcObject)return
    call.output.play().catch(()=>event(call,'sound'))
  }
  async function start(id){
    close()
    const call={id}
    line=call
    try{
      const pending=navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false})
      const stream=await pending
      if(line!==call){stream.getTracks().forEach(t=>t.stop());return}
      call.stream=stream
      const pc=call.pc=new RTCPeerConnection({iceServers:[]})
      const audio=call.output=document.createElement('audio')
      audio.autoplay=true
      audio.setAttribute('playsinline','')
      audio.hidden=true
      document.body.append(audio)
      pc.ontrack=e=>{
        if(call!==line||e.track.kind!=='audio')return
        audio.srcObject=e.streams[0]||new MediaStream([e.track])
        sound(call)
      }
      pc.onconnectionstatechange=()=>{
        if(line!==call)return
        clearTimeout(call.timer)
        if(['failed','closed'].includes(pc.connectionState))fail(call)
        if(pc.connectionState==='disconnected')call.timer=setTimeout(()=>fail(call),5000)
      }
      for(const track of stream.getAudioTracks()){
        track.enabled=false
        track.addEventListener('ended',()=>fail(call))
        pc.addTrack(track,stream)
      }
      const channel=call.channel=pc.createDataChannel('oai-events')
      channel.addEventListener('close',()=>fail(call))
      channel.addEventListener('error',()=>fail(call))
      channel.addEventListener('open',()=>event(call,'connected'))
      const offer=await pc.createOffer()
      await pc.setLocalDescription(offer)
      await waitForIce(pc)
      event(call,'offer',pc.localDescription.sdp)
    }catch(e){
      if(line!==call)return
      event(call,e?.name==='NotAllowedError'?'denied':'failed')
      close()
    }
  }
  function perform(e){
    if(e.name==='start'){void start(e.extra);return}
    const call=line
    if(!call||call.id!==e.extra)return
    if(e.name==='stop')close()
    else if(e.name==='answer')call.pc.setRemoteDescription({type:'answer',sdp:e.value}).catch(()=>fail(call))
    else if(e.name==='mute'||e.name==='unmute'){
      for(const track of call.stream.getAudioTracks())track.enabled=e.name==='unmute'
    }else if(e.name==='sound')sound(call)
  }
  window.addEventListener('pagehide',close)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)close()})
  return {perform,close,available}
}
