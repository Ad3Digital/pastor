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
let capture=false
const by=s=>page.locator(s).first()
const tap=(name,value)=>by('[data-action="'+name+'"]'+(value?'[data-value="'+value+'"]':'')).tap()
const show=s=>by(s).waitFor({state:'visible'})
const field='textarea[data-field=draft]'
const waitDraft=(selector,value)=>page.waitForFunction(([s,t])=>document.querySelector(s)?.value===t,[selector,value])
const close=()=>by('.sheet [data-action=dismiss]').tap()
page.on('pageerror',err=>errors.push(err.message.slice(0,100)))
page.on('console',msg=>{if(msg.type()==='error'&&!(capture&&msg.text().startsWith('Refused to apply a stylesheet')))errors.push(msg.text().slice(0,140))})
page.on('response',r=>{if(r.status()>=400)errors.push(String(r.status())+new URL(r.url()).pathname)})
await context.route('**/*', async route=>{
  const request=route.request(), u=new URL(request.url())
  if(u.origin!==url){errors.push('external request');return route.abort()}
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
  const sent=[]
  page.on('request',r=>{if(r.url().endsWith('/api/action'))sent.push(r.postDataJSON())})
  await page.goto(url)
  await show('.login')
  await page.evaluate(t=>{localStorage.setItem('pastor:device-token',t)},token)
  await page.reload()
  const menu=async id=>{
    await tap('open',id)
    await show('.bubble.assistant')
    await tap('menu')
    await tap('review')
    await show('.excerpt')
    assert.equal(await page.locator('.excerpt script').count(),0)
  }
  await menu('t9')
  const body=await by('.excerpt').innerText()
  assert(body.includes('Pronto. Mantive o contexto'))
  assert(!body.includes('NEVER-EXPOSE')&&!body.includes('Mensagem 139'))
  assert.equal(await page.locator('[data-action=review_new]').count(),1)
  assert.equal(await page.locator('[data-action=review_target]').count(),2)
  await shot('review-pick')
  const agy=page.locator('[data-action=review_target]').filter({hasText:'Antigravity'}).first()
  await agy.tap()
  await by('[data-action=review_insert]:enabled').waitFor()
  await shot('review-stage')
  await tap('review_insert')
  await waitDraft(field,body)
  assert.equal(sent.length,0)
  await by(field).fill('Já escrevi aqui')
  await tap('back')
  await menu('t9')
  await agy.tap()
  await by('[data-action=review_insert]:disabled').waitFor()
  assert((await by('.sheet-body').innerText()).includes('Já existe um rascunho'))
  await close()
  assert.equal(await by(field).inputValue(),'Já escrevi aqui')
  await tap('back')
  await menu('t8')
  const text=await by('.excerpt').innerText()
  await tap('review_new')
  await by('[data-action=review_insert]:enabled').waitFor()
  await tap('review_insert')
  await waitDraft(field,text)
  assert.equal(sent.length,1)
  assert.equal(sent[0].op,'launch')
  assert(!JSON.stringify(sent[0]).includes(text.slice(0,40)))
  assert.deepEqual(errors,[])
  console.log(which,'review targets, origin, draft collision, OpenCode to new Codex profile, exactly one launch, no message sent')
} catch(e){
  console.error(String(e.stack).slice(0,800),errors)
  console.error('diagnostic',(await by('body').innerText().catch(()=>'' )).slice(-380))
  await shot('review-fail').catch(()=>{})
  process.exitCode=1
} finally{await browser.close()}
