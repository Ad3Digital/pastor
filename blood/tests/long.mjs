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
const close=()=>by('.sheet [data-action=dismiss]').tap()
page.on('pageerror',err=>errors.push(err.message.slice(0,100)))
page.on('console',msg=>{if(msg.type()==='error'&&!(capture&&msg.text().startsWith('Refused to apply a stylesheet')))errors.push(msg.text().slice(0,140))})
page.on('response',r=>{if(r.status()>=400)errors.push(String(r.status())+new URL(r.url()).pathname)})
await context.route('**/*', async route=>{
  const request=route.request(), u=new URL(request.url())
  if(u.origin!==url){errors.push('external request');return route.abort()}
  return route.continue()
})
const sample=()=>page.locator('.bubble .rich').allTextContents()
const waitRange=(index,start=true)=>page.waitForFunction(([i,s])=>{
  const all=document.querySelectorAll('.bubble .rich')
  if(!all.length)return false
  return all[s?0:all.length-1].textContent.startsWith('Histórico '+i+' ·')
},[index,start])
const check = async()=>{
  const messages=await sample()
  const ids=messages.map(t=>/^Histórico (\d+) ·/.exec(t)).filter(Boolean).map(z=>Number(z[1]))
  assert(messages.length<=160,'visible messages '+messages.length)
  for(let i=1;i<ids.length;i++)assert.equal(ids[i],ids[i-1]+1)
  assert(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth))
  assert.equal(await by(field).inputValue(),'Rascunho até o final')
  return ids
}
try{
  await page.goto(url)
  await show('.login')
  await page.evaluate(t=>localStorage.setItem('pastor:device-token',t),token)
  await page.reload()
  await tap('open','t9')
  await waitRange(1199,false)
  await by(field).fill('Rascunho até o final')
  const seen=new Set()
  const back=new Set()
  let older=0
  const times=[]
  while(true){
    const values=await check()
    values.forEach(k=>seen.add(k))
    if(!(await page.locator('[data-action=older]').count()))break
    const old=(await sample())[0]
    const a=Date.now()
    await tap('older')
    await page.waitForFunction(text=>document.querySelector('.bubble .rich')?.textContent!==text,old)
    times.push(Date.now()-a)
    if(++older>18)throw Error('pagination did not advance')
  }
  assert.equal(seen.size,1200)
  assert.equal((await sample())[0],'Mensagem 0 do projeto')
  let newer=0
  while(await page.locator('[data-action=newer]').count()){
    const old=(await sample()).at(-1)
    await tap('newer')
    await page.waitForFunction(text=>Array.from(document.querySelectorAll('.bubble .rich')).at(-1)?.textContent!==text,old)
    const values=await check()
    values.forEach(k=>back.add(k))
    if(++newer>18)throw Error('no forward progress')
  }
  assert.equal(back.size,1200)
  assert.equal((await sample()).at(-1).split(' ·')[0],'Histórico 1199')
  await tap('older')
  await waitRange(1040)
  await tap('older')
  await waitRange(960)
  await tap('latest')
  await waitRange(1199,false)
  await check()
  console.log(which,'1341 records',older,'older',newer,'newer. Return to latest + draft. Load median/max',times.toSorted((a,b)=>a-b)[8],Math.max(...times),'ms including tap/scroll')
  const revealing=[]
  page.on('request',r=>{if(decodeURIComponent(r.url()).includes('Histórico 105')||(r.postData()||'').includes('Histórico 105'))revealing.push('private query')})
  await tap('search')
  await by('[data-field=search]').fill('Histórico 105 ·')
  await page.locator('.sheet [data-action=find_past]').tap()
  await waitRange(105)
  assert.equal((await sample()).length,1)
  await tap('context')
  await show('.located')
  const target=by('.located')
  assert((await target.innerText()).includes('Histórico 105'))
  assert(await target.evaluate(el=>{
    const top=el.getBoundingClientRect().top,view=el.closest('.messages').getBoundingClientRect()
    return top>view.top+60&&top<view.bottom-60
  }),'selected message should be centered near its neighbours')
  assert((await sample()).some(t=>t.includes('Histórico 104 ·')))
  assert((await sample()).some(t=>t.includes('Histórico 106 ·')))
  assert.equal(await by(field).inputValue(),'Rascunho até o final')
  assert.deepEqual(revealing,[])
  if(process.env.SHOTS){
    await page.waitForTimeout(230)
    capture=true
    try{await page.screenshot({path:join(out,which+'-'+w+'-located.png'),caret:'initial'})}finally{capture=false}
  }
  await tap('latest')
  await waitRange(1199,false)
  console.log(which,'private search 14 pages back, context, neighbouring turns, draft and latest OK')
  await tap('back')
  await tap('open','t7')
  await page.getByText('Quero ver o contexto inteiro',{exact:false}).first().waitFor()
  await tap('search')
  await by('[data-field=search]').fill('Leitura concluída')
  await close()
  await tap('context')
  await show('.tool-set.expanded.located')
  assert((await by('.located').innerText()).includes('Leitura concluída'))
  await tap('back')
  await tap('open','t8')
  await page.getByText(/Rascunho no computador/).first().waitFor()
  await by(field).fill('Preciso manter essa mensagem')
  await tap('send')
  assert((await by('aside.error').innerText()).includes('computador'))
  assert.equal(await by(field).inputValue(),'Preciso manter essa mensagem')
  assert.deepEqual(errors,[])
  console.log(which,'agy/antigravity history + protected host draft OK')
} catch(e){
  console.error(String(e.stack).slice(0,800),errors)
  console.error((await sample()).length,(await sample())[0],(await sample()).at(-1), await page.locator('aside.error').allTextContents())
  process.exitCode=1
} finally {await browser.close()}
