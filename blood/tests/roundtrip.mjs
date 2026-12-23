// Real, isolated OpenCode terminals. Only the loopback test provider has
// matching models. Confirm each send and verify the handoff both ways.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const {webkit,chromium,devices}=await import(process.env.PLAYWRIGHT_MODULE||'playwright')
const [origin,token,source]=JSON.parse(readFileSync(0,'utf8'))
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const wk=!process.env.TEST_CHROMIUM
const browser=await (wk?webkit:chromium).launch({executablePath:wk?process.env.WEBKIT_BIN:process.env.CHROMIUM_BIN||'/usr/bin/chromium'})
const page=await browser.newPage({...devices['iPhone 14'],deviceScaleFactor:1,locale:'pt-BR',serviceWorkers:'block'})
page.setDefaultTimeout(13200)
const actions=[],errors=[]
const task='Confira este exemplo local CHECK-PLUM-731.'
let review='',allow='',worker=''
await page.addInitScript(auth=>localStorage.setItem('pastor:device-token',auth),token)
await page.route('**/*',r=>{
  const req=r.request(),url=new URL(req.url())
  try{
    assert.equal(url.origin,origin)
    if(req.method()==='GET')return r.continue()
    assert.equal(req.method(),'POST')
    assert.equal(url.pathname,'/api/action')
    const a=req.postDataJSON()
    assert.equal(a.op,allow)
    assert.equal(a.op,actions.length%2?'send':'launch')
    assert(actions.length<4)
    if(a.op==='launch'){
      assert(a.profile&&a.launcher==='opencode')
      assert.equal(a.id,actions.length?worker:source)
      assert.equal(a.value,actions.length?'Revisão':'Tarefa')
      assert(!req.postData().includes('PLUM-731'))
    }else{
      assert(a.id!==source&&a.id!==worker&&a.confirm)
      assert.equal(a.value,actions.length===1?task:review)
      if(!worker)worker=a.id
    }
    actions.push(a.op)
    allow=''
    return r.continue()
  }catch(e){
    errors.push(e.message.slice(0,160))
    return r.abort()
  }
})
page.on('pageerror',e=>errors.push(e.name))
page.on('response',r=>{if(r.status()>=400)errors.push([r.status(),new URL(r.url()).pathname])})
const tap=(k,v)=>page.locator('[data-action="'+k+'"]'+(v?'[data-value="'+v+'"]':'')).first().tap()
const draft=page.locator('textarea[data-field=draft]')
const waitText=p=>page.waitForFunction(t=>document.querySelector('textarea')?.value===t,p)
const forward=async(stage,number,label,result)=>{
  await tap('menu')
  await tap(stage)
  const excerpt=page.locator('.excerpt')
  await excerpt.waitFor()
  const preview=await excerpt.innerText()
  if(number===2)assert.equal(preview,task)
  else{
    assert(preview.includes('> Resultado OK-PLUM-731.'))
    assert(!preview.includes('CHECK-PLUM-731')&&!preview.includes('Gamma Test'))
    review=preview
  }
  const fresh=page.locator('[data-action=review_new]')
  assert.equal(await fresh.count(),1)
  assert((await fresh.innerText()).includes(label))
  allow='launch'
  await fresh.tap()
  await page.locator('[data-action=review_insert]:enabled').waitFor()
  assert.equal(await excerpt.innerText(),preview)
  await tap('review_insert')
  await waitText(preview)
  await page.locator('.agent-model').filter({hasText:'Test '+number+' Local'}).first().waitFor()
  await page.locator('[data-action=send]:enabled').first().waitFor()
  await tap('send')
  const verify=page.locator('[role=dialog]')
  await verify.waitFor()
  const note=await verify.innerText()
  assert(note.includes('local/model'+number)&&note.toLowerCase().includes('test '+number+' local'))
  assert.equal(actions.length,number===2?1:3)
  allow='send'
  await tap('yes')
  await page.locator('.bubble.assistant').filter({hasText:result}).first().waitFor()
  await waitText('')
}
try{
  await page.goto(origin)
  await tap('open',source)
  await page.locator('.bubble').first().waitFor()
  await draft.fill(task)
  await forward('delegate',2,'Worker local','Resultado OK-PLUM-731.')
  await forward('review',3,'Review local','Validei a resposta VALID-PLUM-731.')
  await tap('back')
  await tap('open',source)
  await waitText(task)
  assert.deepEqual(actions,['launch','send','launch','send'])
  assert.deepEqual(errors,[])
  console.log(wk?'WebKit':'Chromium','task, model 2, quoted reply, model 3, review and original draft OK')
}catch(e){
  console.error('Roundtrip fixture',errors,actions,(await page.locator('body').innerText()).slice(-540))
  throw e
}finally{await browser.close()}
