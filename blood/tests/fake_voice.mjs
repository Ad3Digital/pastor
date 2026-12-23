import assert from 'node:assert/strict'
import {createServer} from 'node:http'

const {WebSocketServer} = await import(process.env.WS_MODULE||'ws')
const demo='v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=fingerprint:sha-256 EXAMPLE\r\n'
const check=r=>{
  assert.equal(r.headers.authorization,'Bearer voice-provider-unit-test-only')
  assert.equal(r.headers['chatgpt-account-id'],'fixture')
  assert.equal(r.headers['openai-alpha'],'quicksilver=v2')
}
export const makeServer=async(answer=async()=>demo)=>{
  let reply=''
  const server=createServer(async(req,res)=>{
    assert.equal(req.url,'/offer')
    assert.equal(req.method,'POST')
    check(req)
    let payload=''
    for await(const chunk of req)payload+=chunk
    const body=JSON.parse(payload)
    assert.equal(body.session.model,'gpt-live-1-codex')
    const sdp=await answer(body.sdp)
    res.writeHead(201,{location:'/v1/live/rtc_demo-id?auth=must-not-forward','content-type':'application/sdp','content-length':Buffer.byteLength(sdp)})
    res.end(sdp)
  })
  const sock=new WebSocketServer({server,perMessageDeflate:false})
  sock.on('connection',(ws,req)=>{
    check(req)
    assert.equal(req.url,'/live/rtc_demo-id')
    ws.send(JSON.stringify({type:'turn.done',turn:{role:'user',transcript:'Pode conferir o arquivo?'}}))
    const question={type:'delegation.created',item:{id:'del_example',type:'delegation',target:'client',content:[{type:'input_text',text:'Confira o arquivo de teste'}]}}
    ws.send(JSON.stringify(question))
    ws.send(JSON.stringify(question))
    ws.on('message',raw=>{
      const event=JSON.parse(raw)
      assert.equal(event.type,'delegation.context.append')
      assert.equal(event.delegation_item_id,'del_example')
      assert(Buffer.byteLength(event.content[0].text)<=500)
      reply+=event.content[0].text
      assert(!reply.includes('DO_NOT_REPORT'))
      if(reply.endsWith('Resultado certificado 🌿')){
        ws.send(JSON.stringify({type:'turn.done',turn:{role:'assistant',transcript:'Arquivo conferido.'}}))
        process.stdout.write('reply-ok\n')
      }
    })
  })
  await new Promise(resolve=>server.listen(19467,'127.0.0.1',resolve))
  return {stop(){for(const ws of sock.clients)ws.terminate();sock.close();server.close()},reply:()=>reply}
}
if (process.argv[1]?.endsWith('fake_voice.mjs')){
  await makeServer()
  console.log('ready')
}
