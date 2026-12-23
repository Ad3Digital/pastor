// Disposable OpenCode and three real tabs. No outside network or provider.
import assert from 'node:assert/strict'
import {readFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
const {webkit,chromium,devices}=await import(process.env.PLAYWRIGHT_MODULE||'playwright')
const [origin,token,id]=JSON.parse(readFileSync(0,'utf8'))
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
const wk=!process.env.TEST_CHROMIUM
const browser=await (wk?webkit:chromium).launch({executablePath:wk?process.env.WEBKIT_BIN:process.env.CHROMIUM_BIN||'/usr/bin/chromium'})
const page=await browser.newPage({...devices['iPhone 14'],colorScheme:'dark',deviceScaleFactor:1,locale:'pt-BR',serviceWorkers:'block'})
page.setDefaultTimeout(9000)
const actions=[],err=[]
await page.addInitScript(auth=>{
  localStorage.setItem('pastor:device-token',auth)
  Object.defineProperty(navigator,'standalone',{value:true})
},token)
await page.route('**/*',r=>{
  const request=r.request(),url=new URL(request.url())
  if(url.origin!==origin)return r.abort()
  if(request.method()==='POST'){
    if(url.pathname!=='/api/action')return r.abort()
    const a=request.postDataJSON()
    if(a.id!==id||!['tab','send','control'].includes(a.op))return r.abort()
    if(a.op==='send'&&a.value!=='conferir envio local')return r.abort()
    actions.push(a.op==='control'?a.control.action:a.op)
  }
  return r.continue()
})
page.on('pageerror',e=>err.push(e.name))
page.on('response',async r=>{
  if(r.status()>=400)console.log('HTTP',r.status(),new URL(r.url()).pathname,await r.json().then(d=>d.error).catch(()=>''))
})
const shoot=async name=>{
  if(!process.env.SHOTS&&name!=='error')return
  mkdirSync('.build/screens',{recursive:true})
  await page.waitForTimeout(270)
  await page.screenshot({path:join('.build/screens','oc-real-'+name+'.png'),caret:'initial'})
}
const field=page.locator('[data-field=draft]')
const wait=(s)=>page.locator(s).first().waitFor({state:'visible'})
const models=page.locator('.sheet [data-action=option]')
const item=(label)=>page.locator('.sheet .line').filter({hasText:label}).first()
const tap=async(k,v)=>page.locator('[data-action="'+k+'"]'+(v?'[data-value="'+v+'"]':'')).first().tap()
const expectText=(s)=>page.locator('.bubble').filter({hasText:s}).first().waitFor()
const waitClosed=async()=>{
  await page.locator('.modal').waitFor({state:'detached'})
  await page.locator('.pending[data-action=models],.activity').first().waitFor({state:'detached'})
  if(process.env.OC_HOST_DRAFT==='1') {
    await page.locator('.pending[data-action=terminal]').filter({hasText:'Rascunho no computador'}).waitFor()
  } else assert.equal(await page.locator('.pending').count(),0)
  await page.waitForTimeout(230)
  assert.equal(await page.locator('aside.error').count(),0)
}
const quick=async(key)=>{await tap('quick');await page.locator('.sheet [data-value="'+key+'"]').tap()}
const swap=async(title)=>{await tap('tabs');await item(title).tap();await expectText(title)}
const cancel=async()=>{await tap('cancel_menu');await waitClosed()}
try{
  await page.goto(origin)
  await tap('open',id)
  await expectText('gamma test')
  assert.equal(await page.locator('.bubble').count(),2)
  assert.equal(await page.locator('.tab-count b').innerText(),'3')
  await shoot('bubbles')
  await field.fill('Ideia para a terceira aba')
  if(process.env.OC_HOST_DRAFT==='1'){
    await quick('models')
    await item('Test 2').waitFor()
    await cancel()
    assert.equal(await field.inputValue(),'Ideia para a terceira aba')
    for (const alias of ['/models','/model']){
      await field.fill(alias)
      await tap('send')
      await item('Test 2').waitFor()
      await cancel()
      assert.equal(await field.inputValue(),'')
    }
    assert.deepEqual(actions,['models','cancel','models','cancel','models','cancel'])
  }else{
    await swap('Alpha Test')
    assert.equal(await field.inputValue(),'')
    await field.fill('Outra ideia')
    await swap('Gamma Test')
    assert.equal(await field.inputValue(),'Ideia para a terceira aba')
    await field.fill('/models')
    await tap('send')
    await item('Test 2').waitFor()
    await shoot('models')
    const query=page.locator('[data-field=picker_query]')
    await query.fill('zzzzzz')
    await tap('query')
    await wait('[data-action=reset]')
    assert.equal(await models.count(),0)
    await shoot('empty-filter')
    await tap('reset')
    await item('Test 2').waitFor()
    await query.fill('test2')
    await tap('query')
    await wait('[data-action=reset]')
    assert.equal(await models.count(),1)
    await shoot('filtered')
    await item('Test 2').tap()
    await item('medium').waitFor()
    await shoot('variant')
    await item('medium').tap()
    await waitClosed()
    await quick('status')
    await wait('.sheet .review')
    await shoot('status')
    await cancel()
    await quick('sessions')
    await item('Beta Test').waitFor()
    await shoot('sessions')
    await cancel()
    await field.fill('conferir envio local')
    await tap('send')
    await expectText('conferir envio local')
    await page.waitForFunction(()=>[...document.querySelectorAll('.bubble')].filter(n=>n.textContent.includes('Gamma Test')).length===2)
    await quick('clear')
    await tap('yes')
    await page.locator('.empty h2').filter({hasText:'Nova conversa'}).waitFor()
    assert.equal(await page.locator('.tab-count b').innerText(),'3')
    assert.equal(await page.locator('.bubble').count(),0)
    await shoot('clear')
    await swap('Alpha Test')
    assert.equal(await field.inputValue(),'Outra ideia')
    assert.deepEqual(actions,['tab','tab','models','query','reset','query','choose','choose','status','cancel','sessions','cancel','send','clear','tab'])
  }
  assert.deepEqual(err,[])
  console.log('OK',wk?'WebKit':'Chromium',actions.join(' '))
}catch(e){
  console.error(String(e).slice(0,280),actions,err,(await page.locator('body').innerText()).slice(-460))
  await shoot('error')
  process.exitCode=1
}finally{await browser.close()}
