// Load the old *real* offline worker, then rotate only the server behind the
// same origin. Uses a random temporary browser, local assets and a dummy HC.
import {createServer} from 'node:http'
import {readFileSync,realpathSync} from 'node:fs'
import {extname,join,resolve as resolvePath,sep} from 'node:path'
import assert from 'node:assert/strict'
const {webkit,chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright')
const {url,token}=JSON.parse(readFileSync(0,'utf8'))
assert(process.env.PASTOR_PREVIOUS_WEB,'Set the local PASTOR_PREVIOUS_WEB directory to exercise a prior app')
const root=realpathSync(resolvePath(process.env.PASTOR_PREVIOUS_WEB))
const legacy=process.env.TEST_OLD_SESSION ? await import(join(root,'..','phone-handlers.mjs')) : null
const legacyId=JSON.parse(readFileSync(join(root,'build-info.json'),'utf8')).id
const types={'.js':'text/javascript','.css':'text/css','.wasm':'application/wasm','.html':'text/html','.png':'image/png','.json':'application/json','.svg':'image/svg+xml','.ico':'image/x-icon','.woff2':'font/woff2','.webmanifest':'application/manifest+json'}
let changed=false
const count=[0,0],missed=new Set()
const server=createServer(async (req,res)=>{
  const path=new URL(req.url,'http://127.0.0.1')
  if(req.method!=='GET'||!/^\/[A-Za-z0-9_./-]*$/.test(path.pathname)){res.writeHead(405).end();return}
  if(path.pathname==='/sw.js')count[changed?1:0]++
  if(!changed){
    if(path.pathname.startsWith('/api/')){
      if(legacy){
        const fixtures={'/api/snapshot':legacy.fixtureSnapshot,'/api/workspaces':legacy.fixtureWorkspaces,
            '/api/devices':{enforced:true,devices:[],current:'Teste'},'/api/health':{ok:true},'/api/servers':{servers:legacy.fixtureServers}}
        res.writeHead(200,{'content-type':'application/json','x-pastor-build':legacyId})
          .end(JSON.stringify(fixtures[path.pathname]||(path.pathname.endsWith('/history')?{available:false,entries:[],total:0,hasMore:false}:{})))
        return
      }
      res.writeHead(403,{'content-type':'application/json'}).end('{"error":"device not paired"}')
      return
    }
    try{
      let local=path.pathname==='/'?'index.html':path.pathname==='/blood/mobile.wasm'?'surface.wasm':path.pathname.slice(1)
      const asset=realpathSync(join(root,local))
      if(!asset.startsWith(root+sep))throw Error()
      let body=readFileSync(asset)
      if(local==='index.html')body=body.toString().replace('<head>','<head><meta name="pastor-native" content="/blood/mobile.wasm">')
      res.writeHead(200,{'content-type':types[extname(asset)]||'application/octet-stream','cache-control':'no-store'}).end(body)
    }catch{
      missed.add(path.pathname)
      res.writeHead(404).end()
    }
    return
  }
  try{
    const headers={'accept-encoding':'identity'}
    if(req.headers['x-pastor-meters'])headers['x-pastor-meters']=req.headers['x-pastor-meters']
    if(req.headers.authorization&&path.pathname.startsWith('/api/'))headers.authorization=req.headers.authorization
    const reply=await fetch(url+path.pathname+path.search,{redirect:'error',headers})
    for(const k of ['cache-control','content-type','content-security-policy','x-pastor-build'])if(reply.headers.get(k))res.setHeader(k,reply.headers.get(k))
    res.writeHead(reply.status).end(Buffer.from(await reply.arrayBuffer()))
  }catch{res.writeHead(503).end()}
})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const which=process.argv[2]
const browser=await (which==='wk'?webkit:chromium).launch({executablePath:which==='wk'?process.env.WEBKIT_BIN:process.env.CHROMIUM_BIN||'/usr/bin/chromium'})
try {
  const page=await browser.newPage({hasTouch:true,isMobile:true,viewport:{width:390,height:844},locale:'pt-BR'})
  page.setDefaultTimeout(19000)
  const errors=[]
  page.on('pageerror',err=>errors.push(String(err).slice(0,105)))
  if(legacy)await page.addInitScript(t=>{
    if(sessionStorage.getItem('fixture-booted'))return
    sessionStorage.setItem('fixture-booted','1')
    localStorage.setItem('pastor:device-token',t)
  },token)
  await page.goto('http://127.0.0.1:'+server.address().port)
  await page.waitForFunction(()=>!!navigator.serviceWorker?.controller)
  await page.locator('#root').waitFor()
  if(legacy)await page.locator('.blood-room').first().waitFor()
  await page.evaluate(t=>{
    localStorage.setItem('pastor:device-token',t)
    localStorage.setItem('pastor-blood:theme:v1','blue')
    localStorage.setItem('pastor:draft:default:t9',JSON.stringify({text:'Mensagem ainda em edição',at:Date.now()}))
  },token)
  const start=Date.now()
  changed=true
  console.log(which,'Previous PWA running. Awaiting background upgrade.')
  await page.locator('#surface .room').first().waitFor({timeout:99000})
  assert.equal(await page.evaluate(()=>localStorage.getItem('pastor:device-token')),token)
  assert.equal(await page.evaluate(()=>localStorage.getItem('pastor-blood:theme:v1')),'blue')
  await page.locator('[data-action=open][data-value=t9]').first().tap()
  await page.locator('.bubble').first().waitFor()
  await page.waitForFunction(()=>document.querySelector('textarea')?.value==='Mensagem ainda em edição')
  assert.deepEqual(errors,[])
  console.log(which,'Upgrade without a tap after',Math.round((Date.now()-start)/1000),'s. Device, theme and draft retained. Worker checks',count)
} catch(e){
  console.error('Previous worker misses',Array.from(missed).slice(0,5),count)
  throw e
} finally{await browser.close();server.closeAllConnections();server.close()}
