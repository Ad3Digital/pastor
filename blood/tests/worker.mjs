// Browser -> Blood -> isolated HC -> OpenCode. The prompt only reaches a
// mobile draft. Do not send any chat content or contact a model.
import assert from 'node:assert/strict'
import {readFileSync,mkdirSync} from 'node:fs'
const {webkit,chromium,devices}=await import(process.env.PLAYWRIGHT_MODULE||'playwright')
const [origin,token,id]=JSON.parse(readFileSync(0,'utf8'))
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const wk=!process.env.TEST_CHROMIUM
const browser=await (wk?webkit:chromium).launch({executablePath:wk?process.env.WEBKIT_BIN:process.env.CHROMIUM_BIN||'/usr/bin/chromium'})
const page=await browser.newPage({...devices['iPhone 14'],colorScheme:'dark',deviceScaleFactor:1,locale:'pt-BR',serviceWorkers:'block'})
page.setDefaultTimeout(12400)
const actions=[],errors=[]
const prompt='Teste apenas para o rascunho. Confira as cores do chat.'
await page.addInitScript(auth=>localStorage.setItem('pastor:device-token',auth),token)
await page.route('**/*',r=>{
  const request=r.request(),url=new URL(request.url())
  if(url.origin!==origin || request.url().includes('rascunho') || request.postData()?.includes('rascunho')) {
    errors.push('unexpected request')
    return r.abort()
  }
  if(request.method()==='POST'){
    if(url.pathname!=='/api/action')return r.abort()
    const a=request.postDataJSON()
    if(a.id!==id||a.op!=='launch'||a.launcher!=='opencode'||!a.profile||a.value!=='Tarefa'||actions.length){
      errors.push('unexpected action')
      return r.abort()
    }
    actions.push(a.op)
  }
  return r.continue()
})
page.on('pageerror',e=>errors.push(e.name))
page.on('response',r=>{if(r.status()>=400)errors.push([r.status(),new URL(r.url()).pathname])})
const tap=(k,v)=>page.locator('[data-action="'+k+'"]'+(v?'[data-value="'+v+'"]':'')).first().tap()
const shot=async name=>{
  if(!process.env.SHOTS&&name!=='failed')return
  mkdirSync('.build/screens',{recursive:true})
  await page.waitForTimeout(170)
  await page.screenshot({path:'.build/screens/worker-'+(wk?'wk':'cr')+'-'+name+'.png',caret:'initial'})
}
const draft=page.locator('textarea[data-field=draft]')
try{
  await page.goto(origin)
  await tap('open',id)
  await page.locator('.bubble').first().waitFor()
  await draft.fill(prompt)
  await tap('menu')
  await tap('delegate')
  assert.equal(await page.locator('.excerpt').innerText(),prompt)
  const fresh=page.locator('[data-action=review_new]')
  assert.equal(await fresh.count(),1)
  assert.match(await fresh.innerText(),/Worker local/)
  await shot('pick')
  assert.deepEqual(actions,[])
  await fresh.tap()
  await page.locator('[data-action=review_insert]:enabled').waitFor()
  assert.equal(await page.locator('.excerpt').innerText(),prompt)
  await shot('target')
  await tap('review_insert')
  await page.waitForFunction(p=>document.querySelector('textarea')?.value===p,prompt)
  await page.locator('.agent-model').filter({hasText:'Test 2 Local'}).first().waitFor()
  await page.waitForTimeout(300)
  assert.equal(await draft.inputValue(),prompt)
  assert(!(await page.locator('body').innerText()).includes('Não foi possível confirmar o histórico'))
  await shot('staged')
  await tap('send')
  const verify=page.locator('[role=dialog]')
  await verify.waitFor()
  const note=await verify.innerText()
  assert(note.includes('local/model2') && /Test 2 local/i.test(note) && note.includes('Enviar com este modelo?'))
  await shot('compare')
  await verify.getByRole('button',{name:'Cancelar',exact:true}).tap()
  assert.equal(await draft.inputValue(),prompt)
  await tap('back')
  await tap('open',id)
  await page.waitForFunction(p=>document.querySelector('textarea')?.value===p,prompt)
  assert.deepEqual(actions,['launch'])
  assert.deepEqual(errors,[])
  console.log('Worker profile, confirmed draft, retained source, single launch and no prompt sent')
} catch(e){
  console.log('worker fixture',errors,(await page.locator('body').innerText()).slice(-470))
  await shot('failed')
  throw e
}finally{await browser.close()}
