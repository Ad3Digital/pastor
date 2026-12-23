// Full station, genuine controller and real page navigation. Only local test
// state and an isolated HC fixture are in scope, never a user browser profile.
import assert from 'node:assert/strict'
import {readFileSync, mkdirSync} from 'node:fs'
import {join} from 'node:path'
const {webkit,chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright')
const {url,token,out}=JSON.parse(readFileSync(0,'utf8'))
const [which='wk',,w='390']=process.argv.slice(2)
const width=Number(w)
const browser=await (which==='wk'?webkit:chromium).launch({
  executablePath:which==='wk'?process.env.WEBKIT_BIN:process.env.CHROMIUM_BIN||'/usr/bin/chromium',
  args:which==='wk'?[]:['--disable-dev-shm-usage','--disable-background-networking']
})
mkdirSync(out,{recursive:true})
const context=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',isMobile:true,hasTouch:true,locale:'pt-BR',timezoneId:'America/Sao_Paulo'})
const page=await context.newPage()
page.setDefaultTimeout(7800)
const errors=[]
let capture=false, fakeBuild='', loads=0
const by=s=>page.locator(s).first()
const tap=(name,value)=>by('[data-action="'+name+'"]'+(value?'[data-value="'+value+'"]':'')).tap()
const show=s=>by(s).waitFor({state:'visible'})
const gone=s=>by(s).waitFor({state:'detached'})
const field='textarea[data-field=draft]'
const canvasField='input[aria-label="Digite uma resposta…"]'
const waitDraft=(selector,value)=>page.waitForFunction(([s,t])=>document.querySelector(s)?.value===t,[selector,value])
const close=()=>by('.sheet [data-action=dismiss]').tap()
page.on('pageerror',err=>errors.push(err.message.slice(0,100)))
page.on('console',msg=>{if(msg.type()==='error'&&!(capture&&msg.text().startsWith('Refused to apply a stylesheet')))errors.push(msg.text().slice(0,140))})
page.on('response',r=>{if(r.status()>=400)errors.push(String(r.status())+new URL(r.url()).pathname)})
await context.route('**/*', async route=>{
  const request=route.request(), u=new URL(request.url())
  if(u.origin!==url){errors.push('external request');return route.abort()}
  if(u.pathname==='/pastor.wasm')loads++
  if(fakeBuild&&(u.pathname.startsWith('/api/')||u.pathname==='/pastor.wasm')){
    const response=await route.fetch()
    return route.fulfill({response,headers:{...response.headers(),'x-pastor-build':fakeBuild}})
  }
  if(fakeBuild&&u.pathname==='/build-info.json')return route.fulfill({json:{id:fakeBuild,native:true}})
  return route.continue()
})
const shot=async name=>{
  if(!process.env.SHOTS)return
  await page.waitForTimeout(250)
  capture=true
  try{await page.screenshot({path:join(out,which+'-'+w+'-'+name+'.png'),caret:'initial'})}
  finally{capture=false}
}
try{
  await page.goto(url)
  await show('.login')
  await page.evaluate(t=>{
    localStorage.setItem('pastor:device-token',t)
    localStorage.setItem('pastor-blood:name:v1:'+JSON.stringify([null,null,'projetos','abt9','t9','codex']),'Contrato original')
    localStorage.setItem('pastor:draft:default:t7',JSON.stringify({text:'Meu rascunho anterior',at:Date.now()-1000}))
  },token)
  await page.reload()
  await show('.room')
  assert.equal(await by('[data-action=open][data-value=t9] strong').innerText(),'Contrato original')
  await show('.installed')
  await tap('ack_news')
  await gone('.installed')
  await tap('station')
  await show('.line.station')
  assert.equal(await by('.line.station').getAttribute('href'),'https://other.example.test:8443/')
  assert.equal(await page.locator('.line.station').count(),1)
  await shot('stations')
  await close()
  await tap('new')
  await show('[data-action=profile]')
  assert.equal(await page.locator('[data-action=profile]').count(),2)
  await tap('profile')
  await show('[data-action=profile].choice')
  await shot('profiles')
  await close()
  await tap('open','t7')
  await show('.bubble')
  await waitDraft(field,'Meu rascunho anterior')
  await by(field).fill('Um rascunho com três acentos ó á é')
  await page.goBack()
  await show('.room')
  assert.equal(new URL(page.url()).pathname,'/')
  await page.goForward()
  await show('.bubble')
  await waitDraft(field,'Um rascunho com três acentos ó á é')
  await tap('menu')
  await tap('native')
  await page.waitForURL(url+'/native/#/pane/t7')
  await show(canvasField)
  await waitDraft(canvasField,'Um rascunho com três acentos ó á é')
  await shot('shared-native')
  await by(canvasField).tap()
  await page.waitForTimeout(200)
  await by(canvasField).selectText()
  await page.waitForTimeout(120)
  await page.keyboard.insertText('Na mesma conversa, pela janela Blood')
  await waitDraft(canvasField,'Na mesma conversa, pela janela Blood')
  await page.waitForTimeout(250)
  const nativeTap=async label=>{
    const b=by('button[aria-label="'+label+'"]')
    await b.waitFor({state:'visible'})
    const r=await b.boundingBox()
    assert(r&&r.width>5&&r.height>5)
    await page.touchscreen.tap(r.x+r.width/2,r.y+r.height/2)
    await page.waitForTimeout(160)
  }
  await nativeTap('Opções da conversa')
  await nativeTap('Interface para celular')
  await page.waitForURL(url+'/pane/t7')
  await show('.bubble')
  await waitDraft(field,'Na mesma conversa, pela janela Blood')
  assert.equal(await page.evaluate(()=>localStorage.getItem('pastor:device-token')),token)
  console.log(which,width,'paired session and drafts shared across two Blood renderers, old alias and history navigation ok')
  await tap('back')
  await tap('open','t9')
  await show('.bubble')
  await by('.messages').evaluate(n=>{n.scrollTop=180})
  await show('[data-action=latest]')
  await tap('latest')
  await gone('[data-action=latest]')
  assert(await by('.messages').evaluate(n=>n.scrollHeight-n.scrollTop-n.clientHeight<8))
  await by(field).fill('á'.repeat(33000))
  await tap('send')
  await show('aside.error')
  assert.equal((await by(field).inputValue()).length,33000)
  await tap('clear_error')
  await by(field).fill('Preservado durante a atualização')
  const was=loads
  fakeBuild='blood-update-fixture'
  await show('aside.update')
  await page.waitForTimeout(5100)
  assert.equal(loads,was)
  await waitDraft(field,'Preservado durante a atualização')
  await tap('back')
  await page.waitForFunction(()=>document.querySelector('.room')&&document.querySelector('aside.installed'))
  assert.equal(loads,was+1)
  await shot('updated')
  await tap('news')
  await show('.release')
  await shot('news')
  await close()
  await gone('aside.installed')
  assert.equal(await page.evaluate(()=>localStorage.getItem('pastor-blood:release-seen:v1')),fakeBuild)
  await page.reload()
  await show('.room')
  assert.equal(await page.locator('aside.update').count(),0)
  await tap('open','t9')
  await waitDraft(field,'Preservado durante a atualização')
  console.log(which,'long messages, jump to bottom, automatic update only in inbox, draft recovered')
  assert.deepEqual(errors,[])
} catch(err){
  console.error(String(err.stack).slice(0,800),errors)
  console.error('page',new URL(page.url()).pathname, (await page.locator('body').innerText().catch(()=>'')).slice(-155))
  await shot('integration-failed').catch(()=>{})
  process.exitCode=1
}finally{await browser.close()}
