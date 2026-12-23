// Same loopback server, mobile viewport, paired browser, project and 40 turns.
// Measures two releases of Pastor. It is not a language or engine benchmark.
import {createServer} from 'node:http'
import {once} from 'node:events'
import {readFileSync,realpathSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {extname,join,sep} from 'node:path'
import assert from 'node:assert/strict'
import {networkInterfaces} from 'node:os'
const {webkit,chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright')
assert.deepEqual(Object.keys(networkInterfaces()),['lo'],'run in an isolated network namespace')
assert(process.env.PASTOR_PREVIOUS_WEB)
const trials=Number(process.env.SAMPLES||9)
assert(Number.isInteger(trials)&&trials>=1&&trials<=31)
const older=realpathSync(process.env.PASTOR_PREVIOUS_WEB)
const newer=realpathSync('dist/www')
const legacy=await import(join(older,'..','phone-handlers.mjs'))
const types={'.js':'text/javascript','.css':'text/css','.wasm':'application/wasm','.html':'text/html','.png':'image/png','.json':'application/json','.svg':'image/svg+xml','.ico':'image/x-icon','.woff2':'font/woff2','.webmanifest':'application/manifest+json'}
const title='Conferir a busca no celular'
const channel={id:'t7',key:'example',agent:'opencode',project:'webapp',title,group:'Trabalho',space:'s1',tab:'t1',status:'idle'}
const pane=legacy.fixtureSnapshot.agents[0],paneId=pane.paneId
const events=Array.from({length:40},(_,i)=>({role:i%2?'assistant':'user',ts:new Date(1797900000000+i*10000).toISOString(),
  text:i%2?'Revisei o arquivo **da conversa**. A busca encontrou o trecho '+(i+1)+'.':'Como ficou a atualização '+(i+1)+'?'}))
const upserts=events.map(({role,ts,text},i)=>({role,ts,uuid:'message-'+i,seq:100000+i,parts:[{kind:'text',text}]}))
const oldData={
  '/api/folders':{recent:[],favourites:[],home:'/home/you'},
  '/api/launchers':{launchers:[],home:''},
  '/api/update/check':{current:'1.25.0',latest:'1.25.0',latestUrl:null,releaseAvailable:false,majorAvailable:null,majorUrl:null,bridgeStale:false,checkedAt:Date.now()},
  '/api/config':{push:false,vapidPublicKey:'',mux:{name:'Herdr App',capabilities:{typeText:true,sendKeys:true,paneGrid:true,agentSessionRef:true}}},
  '/api/snapshot':{...legacy.fixtureSnapshot,agents:[{...pane,agent:'opencode',kind:'agent',status:'done',hasSession:true,paneLabel:title,sessionName:title}],shellPanes:[]},
  '/api/workspaces':legacy.fixtureWorkspaces,'/api/servers':{servers:legacy.fixtureServers},
  '/api/devices':{enforced:true,devices:[],current:'Teste'},
  ['/api/pane/'+paneId]:{paneId,text:'',truncated:false,revision:1}
}
function api(old,path){
  if(!old){
    if(path==='/api/snapshot')return {writable:true,device:'Teste',station:'Local',channels:[channel],launchers:[{key:'opencode',title:'OpenCode'}]}
    if(path==='/api/pane/t7')return {id:channel.id,key:channel.key,ready:true,writable:true,history:{events},status:'idle',expected:'g',stamp:'s'}
  }
  if(path.endsWith('/chat'))return {paneId,available:true,page:'live',gen:6,rev:1,head:upserts.at(-1).seq,oldest:upserts[0].seq,hasOlder:false,upserts}
  if(path.endsWith('/history'))return {paneId,available:true,total:40,hasMore:false,entries:[upserts[0]]}
  return oldData[path]??{ok:true}
}
function station(old){
  const cache=new Map(),dir=old?older:newer,build=JSON.parse(readFileSync(join(dir,'build-info.json'),'utf8')).id
  return createServer((req,res)=>{
    if(!['GET','HEAD'].includes(req.method)){res.writeHead(405).end();return}
    try{
      const path=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname)
      const data=path.startsWith('/api/')
      const file=path==='/'?'index.html':path==='/blood/mobile.wasm'?'surface.wasm':path.slice(1)
      if(!cache.has(path)){
        let body
        if(data)body=Buffer.from(JSON.stringify(api(old,path)))
        else{
          const f=realpathSync(join(dir,file))
          assert(f.startsWith(dir+sep))
          body=readFileSync(f)
          if(old&&file==='index.html')body=Buffer.from(body.toString().replace('<head>','<head><meta name="pastor-native" content="/blood/mobile.wasm">'))
        }
        cache.set(path,gzipSync(body,{level:9}))
      }
      const zipped=cache.get(path)
      res.writeHead(200,{'content-type':data?'application/json':types[extname(file)]||'application/octet-stream',
        'content-encoding':'gzip','content-length':zipped.length,'cache-control':'no-store','x-pastor-build':build}).end(zipped)
    }catch{res.writeHead(404).end()}
  })
}
const servers={hybrid:station(true),blood:station(false)}
for(const server of Object.values(servers)){server.listen(0,'127.0.0.1');await once(server,'listening')}
async function sample(browser,release) {
  const old=release==='hybrid'
  const base='http://127.0.0.1:'+servers[release].address().port
  const context=await browser.newContext({isMobile:true,hasTouch:true,viewport:{width:390,height:844},deviceScaleFactor:1,locale:'pt-BR',serviceWorkers:'block'})
  const page=await context.newPage()
  page.setDefaultTimeout(7500)
  const failures=[]
  let bytes=0
  page.on('pageerror',e=>failures.push(e.name))
  page.on('response',r=>{if(r.status()>=400)failures.push(r.status()+' '+new URL(r.url()).pathname);bytes+=Number(r.headers()['content-length']||0)})
  const card=old?'.blood-room > button':'.room .row-body'
  const bubble=old?'[data-blood-chat=wasm] .blood-bubble':'.bubble'
  try{
    await page.addInitScript(({card:rowSelector,bubble:messageSelector,title:subject,id})=>{
      Object.defineProperty(navigator,'standalone',{value:true})
      localStorage.setItem('pastor:device-token','fake-benchmark-only')
      localStorage.setItem('pastor:tour:v1','2')
      localStorage.setItem('pastor-blood:release-seen:v1',id)
      window.result={}
      let touched=0
      document.addEventListener('click',e=>{if(e.target.closest(rowSelector))touched=performance.now()},{capture:true})
      const frame=()=>{
        if(!result.list){
          const row=document.querySelector(rowSelector)
          if(row?.innerText.includes(subject)&&row.getBoundingClientRect().width>1){
            requestAnimationFrame(()=>{result.list=Math.round(performance.now());requestAnimationFrame(frame)})
            return
          }
        }else if(touched){
          const rows=document.querySelectorAll(messageSelector),last=rows[39]
          if(rows.length===40&&last.innerText.includes('trecho 40.')&&last.getBoundingClientRect().height>1){
            requestAnimationFrame(()=>{result.chat=Math.round(performance.now()-touched)})
            return
          }
        }
        requestAnimationFrame(frame)
      }
      requestAnimationFrame(frame)
    },{card,bubble,title,id:JSON.parse(readFileSync(join(newer,'build-info.json'))).id})
    await page.goto(base,{waitUntil:'domcontentloaded'})
    await page.waitForFunction(()=>!!window.result.list)
    await page.locator(card).first().tap()
    await page.waitForFunction(()=>!!window.result.chat)
    assert.equal(await page.locator(bubble).count(),40)
    await page.waitForTimeout(200)
    assert.deepEqual(failures,[])
    return {...await page.evaluate(()=>window.result),bytes}
  }catch(e){
    console.error(release,failures,(await page.locator('body').innerText()).slice(0,240))
    throw e
  }finally{await context.close()}
}
const median=rows=>rows.toSorted((a,b)=>a-b)[Math.floor(rows.length/2)]
try{
  const results={release:JSON.parse(readFileSync(join(newer,'build-info.json'))).id,trials}
  for(const engine of ['wk','cr']){
    const browser=await (engine==='wk'?webkit:chromium).launch({executablePath:engine==='wk'?process.env.WEBKIT_BIN:process.env.CHROMIUM_BIN||'/usr/bin/chromium'})
    try{
      const data={blood:[],hybrid:[]}
      for(let i=0;i<=trials;i++){
        for(const key of i%2?['blood','hybrid']:['hybrid','blood']){
          const r=await sample(browser,key)
          if(i)data[key].push(r)
        }
      }
      const stats={version:browser.version(),data}
      for(const [key,rows] of Object.entries(data)){
        stats[key]=Object.fromEntries(['list','chat','bytes'].map(k=>[k,median(rows.map(v=>v[k]))]))
        console.error(engine,key,stats[key])
      }
      results[engine]=stats
    }finally{await browser.close()}
  }
  console.log(JSON.stringify(results,null,2))
}finally{for(const server of Object.values(servers)){server.closeAllConnections();server.close()}}
