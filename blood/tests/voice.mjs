import assert from 'node:assert/strict'
import {readFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {makeServer} from './fake_voice.mjs'
const {url,token,out:screenDir}=JSON.parse(readFileSync(0,'utf8'))
const {webkit,chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright')
const engine=process.argv[2]||'cr'
const options={executablePath:process.env.CHROMIUM_BIN,args:['--disable-dev-shm-usage','--disable-background-networking',
  '--allow-loopback-in-peer-connection','--disable-features=WebRtcHideLocalIpsWithMdns','--use-fake-device-for-media-stream',
  '--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required','--mute-audio']}
const browser=await (engine==='cr'?chromium:webkit).launch(engine==='cr'?options:{executablePath:process.env.WEBKIT_BIN})
const receiver=await chromium.launch(options)
const remote=await receiver.newPage()
const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'pt-BR',serviceWorkers:'block'})
await context.addInitScript(()=>{
  // Synthetic oscillator only. No call to navigator.mediaDevices.getUserMedia.
  window.__stage=[]
  for(const method of ['createDataChannel','addTrack','createOffer','setLocalDescription','setRemoteDescription']) {
    const original=RTCPeerConnection.prototype[method]
    RTCPeerConnection.prototype[method]=function(...args){
      window.__stage.push(method)
      try{
        const v=original.apply(this,args)
        if (v?.catch) v.catch(err=>window.__stage.push(String(err).slice(0,130)))
        return v
      }catch(err){window.__stage.push(String(err).slice(0,130));throw err}
    }
  }
  const devices={}
  Object.defineProperty(navigator,'mediaDevices',{value:devices})
  Object.defineProperty(devices,'getUserMedia',{value:async()=>{
    window.__stage.push(window.__deny?'denied':'audio')
    if(window.__deny)throw new DOMException('Denied','NotAllowedError')
    const audio=new AudioContext()
    const out=audio.createMediaStreamDestination()
    const osc=audio.createOscillator()
    const gain=audio.createGain();gain.gain.value=.015
    osc.connect(gain).connect(out);osc.start();await audio.resume()
    window.__stage.push('granted')
    window.__local={audio,track:out.stream.getAudioTracks()[0]}
    return out.stream
  }})
  window.__fakeAudio=devices.getUserMedia
  HTMLMediaElement.prototype.play=async function(){
    this.muted=true
    if(this.srcObject)window.__remoteTrack=this.srcObject.getAudioTracks()[0]
  }
})
await remote.goto(url+'/api/health')
const provider=await makeServer(async sdp=>{
  assert(!sdp.includes('m=video'))
  return remote.evaluate(async description=>{
    const conn=window.__remote=new RTCPeerConnection({iceServers:[]})
    conn.ondatachannel=e=>{window.__gotChannel=e.channel.label}
    conn.ontrack=e=>{window.__audio=e.track.kind}
    const audio=new AudioContext()
    const out=audio.createMediaStreamDestination()
    const osc=audio.createOscillator()
    const gain=audio.createGain();gain.gain.value=.01
    osc.connect(gain).connect(out);osc.start();await audio.resume()
    for(const track of out.stream.getAudioTracks())conn.addTrack(track,out.stream)
    await conn.setRemoteDescription({type:'offer',sdp:description})
    await conn.setLocalDescription(await conn.createAnswer())
    if(conn.iceGatheringState!=='complete')await new Promise(resolve=>{
      conn.onicegatheringstatechange=()=>{if(conn.iceGatheringState==='complete')resolve()}
      setTimeout(resolve,1800)
    })
    return conn.localDescription.sdp
  },sdp)
})
const page=await context.newPage()
page.setDefaultTimeout(13500)
let capture=false
const errors=[]
page.on('pageerror',e=>errors.push(e.name))
page.on('console',msg=>{if(msg.type()==='error'&&!(capture&&msg.text().startsWith('Refused to apply a stylesheet')))errors.push(msg.text().slice(0,140))})
const by=s=>page.locator(s).first()
const tap=(name,value)=>by('[data-action="'+name+'"]'+(value?'[data-value="'+value+'"]':'')).tap()
const shot=async name=>{
  if(!process.env.SHOTS)return
  mkdirSync(screenDir,{recursive:true})
  await page.waitForTimeout(260)
  capture=true
  try{await page.screenshot({path:join(screenDir,engine+'-voice-'+name+'.png'),caret:'initial'})}finally{capture=false}
}
const liveOps=[]
page.on('request',req=>{
  if(req.url().endsWith('/api/live'))liveOps.push(req.postDataJSON().op)
})
try{
  await page.goto(url)
  await by('.login').waitFor()
  await page.evaluate(t=>localStorage.setItem('pastor:device-token',t),token)
  await page.reload()
  assert(await page.evaluate(()=>Boolean(window.__fakeAudio&&navigator.mediaDevices?.getUserMedia===window.__fakeAudio)),'Synthetic microphone was not installed')
  await tap('open','t9')
  await by('.bubble').waitFor()
  await by('textarea').fill('Outra mensagem em preparação')
  await tap('command','voice')
  await shot('choose')
  await page.evaluate(()=>{window.__deny=true})
  await tap('call','start')
  await by('aside.error').waitFor()
  assert((await by('aside.error').innerText()).includes('microfone'))
  await tap('clear_error')
  await page.evaluate(()=>{window.__deny=false})
  await tap('command','voice')
  assert.equal(liveOps.length,0)
  await tap('call','start')
  await Promise.race([by('[data-action=call][data-value=send]').waitFor(), by('aside.error').waitFor().then(()=>{throw Error('Call failed')})])
  assert.equal(await page.evaluate(()=>window.__local.track.enabled),true)
  assert.equal(await remote.evaluate(()=>window.__gotChannel),'oai-events')
  assert.equal(await remote.evaluate(()=>window.__audio),'audio')
  assert.equal(await page.evaluate(()=>window.__remoteTrack?.kind),'audio')
  assert(!liveOps.includes('send'))
  await tap('call','toggle')
  assert.equal(await page.evaluate(()=>window.__local.track.enabled),false)
  await shot('pending')
  await tap('call','toggle')
  assert.equal(await page.evaluate(()=>window.__local.track.enabled),true)
  await tap('call','send')
  await page.getByText('Arquivo conferido.').waitFor()
  assert.equal(liveOps.filter(v=>v==='send').length,1)
  await shot('reply')
  await tap('call','stop')
  await by('[data-action=call]').waitFor({state:'detached'})
  assert.equal(await page.evaluate(()=>window.__local.track.readyState),'ended')
  assert.equal(await page.locator('audio').count(),0)
  assert.equal(await by('textarea').inputValue(),'Outra mensagem em preparação')
  assert.deepEqual(errors,[])
  console.log(engine,'local two-peer WebRTC with synthetic audio: denied mic, consent, mute, call, confirmation, reply, hangup, draft OK')
} catch(e) {
  console.error(String(e.stack).slice(0,700),errors,liveOps.slice(-14))
  console.error('media',await page.evaluate(()=>window.__stage))
  console.error((await by('body').innerText().catch(()=>'' )).slice(-260))
  console.error(await remote.evaluate(()=>window.__remote?.connectionState||'not started').catch(()=>'-'))
  await shot('fail').catch(()=>{})
  process.exitCode=1
} finally{
  provider.stop()
  await browser.close()
  await receiver.close()
}
