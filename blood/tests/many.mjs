// A synthetic 300-tab OpenCode project with matching SQLite and tab records.
// Every switch goes through the real server and its verified key sequencing.
import assert from 'node:assert/strict'
import {readFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
const {webkit,chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright')
const {url,token,out}=JSON.parse(readFileSync(0,'utf8'))
const [which='wk',,w='390']=process.argv.slice(2)
const browser=await (which==='wk'?webkit:chromium).launch({executablePath:which==='wk'?process.env.WEBKIT_BIN:process.env.CHROMIUM_BIN||'/usr/bin/chromium'})
const page=await browser.newPage({viewport:{width:Number(w),height:844},isMobile:true,hasTouch:true,locale:'pt-BR',serviceWorkers:'block'})
const errors=[]
page.setDefaultTimeout(11000)
page.on('pageerror',e=>errors.push(e.name))
page.on('response',r=>{if(r.status()>=400)errors.push(r.status())})
const shot=async name=>{
  if(!process.env.SHOTS)return
  mkdirSync(out,{recursive:true})
  await page.waitForTimeout(160)
  await page.screenshot({path:join(out,which+'-'+w+'-many-'+name+'.png'),caret:'initial'})
}
const tap=(k,v)=>page.locator('[data-action="'+k+'"]'+(v?'[data-value="'+v+'"]':'')).first().tap()
const text=part=>page.locator('.bubble').filter({hasText:part}).first().waitFor()
const draft=page.locator('textarea[data-field=draft]')
const waitDraft=value=>page.waitForFunction(v=>document.querySelector('textarea[data-field=draft]')?.value===v,value)
const pick=async query=>{
  const at=performance.now()
  await tap('tabs')
  const search=page.locator('[data-field=tabs]')
  await search.waitFor()
  const visible=await page.locator('[data-action=tab]').count()
  const shown=performance.now()
  await search.fill(query)
  const only=page.locator('.sheet [data-action=tab]')
  assert.equal(await only.count(),1)
  console.log(which,'300 tabs, initial rows',visible,'tap to open',Math.round(shown-at),'ms, filter',Math.round(performance.now()-shown),'ms')
  if(query==='300')await shot('filtered')
  await only.tap()
}
try {
  await page.addInitScript(t=>localStorage.setItem('pastor:device-token',t),token)
  await page.goto(url)
  await tap('open','t8')
  await text('Ajustei a navegação')
  assert.equal(await page.locator('.tab-count b').innerText(),'300')
  await draft.fill('Primeiro registro')
  await pick('300')
  await text('projeto 300.')
  await waitDraft('')
  await draft.fill('Outro assunto')
  await pick('mobile 289')
  await text('projeto 289.')
  await waitDraft('')
  await pick('300')
  await text('projeto 300.')
  await waitDraft('Outro assunto')
  await pick('Melhorias')
  await text('Ajustei a navegação')
  await waitDraft('Primeiro registro')
  assert.deepEqual(errors,[])
  const size=await page.evaluate(()=>document.documentElement.scrollWidth)
  assert(size<=Number(w))
  await page.goto(url+'/native/#/pane/t8')
  const nativeTap=async selector=>{
    const button=page.locator(selector).first()
    await button.waitFor()
    const r=await button.boundingBox()
    assert(r&&r.width>3&&r.height>3)
    await page.touchscreen.tap(r.x+r.width/2,r.y+r.height/2)
    await page.waitForTimeout(190)
  }
  await nativeTap('button[aria-label="Ver 300 abas do OpenCode"]')
  const input=page.locator('[aria-label="Buscar por nome ou número"]')
  await input.waitFor()
  await input.fill('300')
  await page.locator('button[aria-label*="Projeto mobile 300"]').waitFor()
  await shot('native')
  assert.deepEqual(errors,[])
  console.log('Four verified changes, per-tab drafts, 300 native and browser tabs')
} catch(e) {
  console.error(errors,String(e.stack).slice(0,460),(await page.locator('body').innerText().catch(()=>'' )).slice(0,240))
  await shot('failed').catch(()=>{})
  process.exitCode=1
} finally {await browser.close()}
