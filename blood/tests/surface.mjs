// The browser never reaches a live endpoint. All in-origin files and API replies
// are fulfilled from this process, with the application's CSP enabled.
import { readFileSync, mkdirSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join, extname } from 'node:path'
import assert from 'node:assert/strict'
import { gunzipSync } from 'node:zlib'

const { webkit, chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const root = process.env.SURFACE_OUT || fileURLToPath(new URL('../dist/www/native/',import.meta.url))
const wasm = readFileSync(join(root,'surface.wasm'))
assert.deepEqual(WebAssembly.Module.imports(new WebAssembly.Module(wasm)),[])
assert(wasm.equals(gunzipSync(readFileSync(join(root,'surface.wasm.gz')))))
const shots = process.env.SHOTS
if (shots) mkdirSync(shots, {recursive:true})
const [engine='chromium',w='1100'] = process.argv.slice(2)
const mobile = Number(w)<740
const csp = "default-src 'none'; connect-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; font-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'"
const origin = 'http://127.0.0.1:19767'
const mime = {'.wasm':'application/wasm','.html':'text/html','.css':'text/css','.js':'text/javascript','.wgsl':'text/plain'}
const usage = {five:73,weekly:62,tokens:20500,capacity:155000,speed:39.4}
const pane = {id:'t7',key:'test-session',agent:'agy',project:'pasta',title:'Revisar o projeto',group:'Trabalho',space:'s1',tab:'abc',status:'waiting',usage}
const inbox = {writable:true,device:'Janela de teste',station:'Casa',channels:[pane,{...pane,id:'t8',key:'other',title:'Arquivo de notas',agent:'codex',status:'working'}],launchers:[{key:'agy',title:'Antigravity'}]}
const item = (role,text) => ({role,text,ts:'2026-12-23T00:22:00Z'})
const events = [...Array.from({length:20},(_,ix)=>item(ix%2?'assistant':'user','Linha da conversa '+(ix+1))),
    item('user','Faça uma revisão dos arquivos do projeto.'),
    item('assistant','Vou conferir as alterações e os testes. Depois verifico o resultado no navegador para garantir que a interface continua legível em janelas pequenas.'),
    {...item('assistant','src/exemplo.blood'),tool:'read_file',result:'Arquivo de exemplo',status:'done'},
    item('assistant','A revisão está pronta.')]
const feed = {id:pane.id,key:pane.key,writable:true,ready:true,stamp:'s',expected:'g',status:'idle',usage}
const wait = loc => loc.waitFor({state:'visible'})
const gone = loc => loc.waitFor({state:'detached'})
let capturing = false
const errors = []
const actions = []
let uploaded = false
let paired = false
let previous = 0
const reads = []
let menu = null
let stamp = 'g'
const browser = await (engine === 'webkit' ? webkit : chromium).launch(
  engine==='webkit' ? {executablePath:process.env.WEBKIT_BIN} : {
    executablePath:process.env.CHROMIUM_BIN || '/usr/bin/chromium',
    args:['--disable-dev-shm-usage','--disable-background-networking','--disable-component-update','--disable-sync']
  }
)

try {
  const context = await browser.newContext({viewport:{width:Number(w),height:mobile?844:760},locale:'pt-BR',timezoneId:'America/Sao_Paulo',isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'})
  await context.route('**/*', async route => {
    const request=route.request()
    const url=new URL(request.url())
    const path=url.pathname
    const fail=()=>{errors.push('unexpected request');return route.abort()}
    if (url.origin!==origin) return fail()
    if(path==='/build-info.json')return route.fulfill({json:{id:'',native:true,scope:'next'}})
    if (path.startsWith('/native/')) {
      const name=path.slice(8)||'index.html'
      const file=join(root,name)
      if (!/^[A-Za-z_-]+\.[a-z]+$/.test(name)||!mime[extname(name)]||!existsSync(file)) return fail()
      return route.fulfill({body:readFileSync(file),contentType:mime[extname(name)],headers:{'Content-Security-Policy':csp,'X-Content-Type-Options':'nosniff'}})
    }
    const json=value=>route.fulfill({json:value,headers:{'X-Pastor-Build':'fixture'}})
    if (path==='/api/pair') {
      const data=request.postDataJSON()
      if (data.code!=='1234-5678'||data.label!=='Janela de teste') return fail()
      paired=true
      return json({label:data.label,token:'fixture'})
    }
    if (request.headers().authorization!=='Bearer fixture') return fail()
    if (path==='/api/snapshot') return json(inbox)
    if (path==='/api/pane/t7' && url.searchParams.get('key')===pane.key) {
      if (url.searchParams.has('before')) {previous++;return json({...feed,history:{events:[item('user','Mais antiga'),item('assistant','Anterior')]}})}
      if (url.searchParams.get('terminal')) return json({...feed, terminal:'Exemplo de terminal\nComando de teste'})
      const history=url.searchParams.has('stamp') ? null : {events,more:true,offset:80}
      const paneState={...feed,history,expected:stamp}
      return json(menu ? {...paneState,menu,ready:false} : paneState)
    }
    if (path==='/api/files'&&url.searchParams.get('id')===pane.id&&url.searchParams.get('key')===pane.key) {
      const mode=url.searchParams.get('kind')
      const file=url.searchParams.get('path')
      reads.push(mode)
      if(mode==='list'&&!file)return json({path:'',items:[{path:'notas.md',name:'notas.md',size:32}]})
      if(mode==='file'&&file==='notas.md')return json({path:file,text:'Linha um\nLinha dois',language:'markdown'})
      if(mode==='changes'&&!file)return json({path:'',items:[{path:'src/linha.blood',name:'linha.blood',status:'M'}]})
      if(mode==='diff'&&file==='src/linha.blood')return json({path:file,language:'diff',text:'@@ -1 +1 @@\n- Linha antiga\n+ Uma revisão de texto que precisa de mais de uma linha em janelas pequenas.'})
      return fail()
    }
    if (path==='/api/action' && request.method()==='POST') {
      const action=request.postDataJSON()
      actions.push(action)
      if(action.op==='control'){
        const op=action.control.action
        if(op==='models'){
          menu={kind:'models',title:'Selecionar modelo',options:[{key:'first',title:'Modelo atual',current:true},{key:'test',title:'Modelo de teste',selected:true}],efforts:[{key:'high',title:'Alto',selected:true},{key:'low',title:'Baixo'}]}
        }else if(op==='query'&&action.control.query==='teste'){
          menu={...menu,search:true,options:[menu.options[1]]}
        }else if(op==='choose'&&action.control.option==='test'){
          menu=null
        }else return fail()
        stamp='next'+actions.length
      }
      return json({ok:true})
    }
    if (path==='/api/upload' && request.method()==='POST') {
      const h=request.headers()
      // WebKit's Playwright protocol omits File bodies in routed requests.
      // Compare the browser's original File below and every exposed wire body.
      const body=request.postDataBuffer()
      if (h['content-type']!=='application/octet-stream'||(!body && engine!=='webkit')) return fail()
      if(h['x-session']!==pane.key||h['x-pane']!==pane.id||(body && body.toString()!=='fixture-file'))return fail()
      uploaded = true
      return json({ok:true,id:'attachment'})
    }
    return fail()
  })
  await context.addInitScript(()=>{
    const paint=CanvasRenderingContext2D.prototype.fillText
    const diff=window.__fixtureDiff={}
    CanvasRenderingContext2D.prototype.fillText=function(text,...args) {
      if(text==='- Linha antiga')diff.removed=this.fillStyle
      if(text.startsWith('+ Uma revisão'))diff.added=this.fillStyle
      return paint.call(this,text,...args)
    }
    const real=window.fetch
    window.fetch=async function(url,options) {
      if(options?.body instanceof File) {
        const bytes=await options.body.text()
        window.__fixtureFile=bytes==='fixture-file' && options.redirect==='error' && options.credentials==='omit'
      }
      return real.call(this,url,options)
    }
  })
  const page = await context.newPage()
  page.on('pageerror',err=>{errors.push(err.name); if(process.env.PROBE)console.log('page error',err.message.slice(0,110))})
  page.on('console',msg=>{if(msg.type()==='error'){if(capturing&&msg.text().startsWith('Refused to apply a stylesheet'))return;errors.push('console');if(process.env.PROBE)console.log('console',msg.text().slice(0,130))}})
  page.setDefaultTimeout(6000)
  const snap=async name=>{
    if(!shots)return
    await page.waitForTimeout(180)
    capturing = true
    try { await page.screenshot({path:join(shots,engine+'-'+w+'-'+name+'.png'),caret:'initial'}) } finally { capturing=false }
  }
  await page.goto(origin+'/native/')
  const byName=name=>page.locator('[aria-label="'+name+'"]').first()
  const click = async loc => {
    if(process.env.PROBE) console.log('click',String(loc).slice(0,70))
    await loc.waitFor({state:'visible'})
    const box = await loc.boundingBox()
    assert(box && box.width>2 && box.height>2)
    const x = box.x+box.width/2, y = box.y+box.height/2
    if(mobile)await page.touchscreen.tap(x,y)
    else await page.mouse.click(x,y)
    await page.waitForTimeout(90)
  }
  await byName('Nome do aparelho').waitFor({state:'visible'})
  await snap('pair')
  await byName('Nome do aparelho').fill('Janela de teste')
  await byName('Digite o código').fill('1234-5678')
  await click(byName('Parear aparelho'))
  await page.waitForTimeout(200)
  await snap('inbox')
  assert(paired)
  assert(!await page.locator('#failure').isVisible())
  const open = page.locator('button[aria-label^="Revisar o projeto"]').first()
  await click(open)
  await page.waitForTimeout(300)
  await snap('chat')
  const tool = byName('read_file · Concluída')
  const draft = byName('Digite uma resposta…')
  const latest = byName('Ir para o final')
  const older = byName('Carregar histórico anterior')
  await wait(tool)
  await wait(draft)
  assert.equal(new URL(page.url()).hash,'#/pane/t7')
  assert(await page.evaluate(()=>localStorage.getItem('pastor:device-token')==='fixture'))

  const scrollToTop = async () => {
    if(mobile){
      await page.evaluate(()=>{
        const surface=document.querySelector('#surface')
        const fire=(type,y)=>surface.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'touch',pointerId:91,isPrimary:true,button:0,clientX:150,clientY:y}))
        for(let i=0;i<6;i++){
          fire('pointerdown',220);fire('pointermove',400);fire('pointermove',730);fire('pointerup',730)
        }
      })
    } else {
      await page.mouse.move(610,375)
      await page.mouse.wheel(0,-3600)
    }
    await page.waitForTimeout(500)
    await wait(older)
    await gone(tool)
  }
  await scrollToTop()
  await snap('scroll')
  if(mobile){
    await page.setViewportSize({width:Number(w),height:465})
    await page.waitForTimeout(260)
    assert(await older.isVisible() && !await tool.isVisible(), 'reading early messages must not jump to the end on resize')
    await page.setViewportSize({width:Number(w),height:844})
    await page.waitForTimeout(220)
  }
  await click(older)
  await page.waitForTimeout(180)
  assert.equal(previous,1)
  assert(!await tool.isVisible(), 'prepending history must not jump to the end')
  await click(latest)
  await wait(tool)
  await click(byName('Buscar mensagens'))
  const query=byName('Buscar nesta conversa')
  await wait(query)
  await query.fill('Linha da conversa 11')
  await click(byName('Ver no contexto'))
  await gone(tool)
  await gone(query)
  await gone(older)
  await wait(byName('Copiar mensagem'))
  await snap('located')
  await click(latest)
  await wait(tool)
  await click(tool)
  await click(latest)
  await click(byName('Ler completo'))
  await wait(byName('Fechar'))
  await snap('document')
  await page.keyboard.press('Escape')
  await gone(byName('Fechar'))
  await click(byName('Atalhos do agente'))
  await click(byName('Limpar'))
  await click(byName('Cancelar'))
  await click(byName('Fechar'))
  assert.equal(actions.length,0)
  await click(draft)
  const text='Uma revisão 🌻 em ação'
  await draft.fill(text)
  await page.waitForFunction(t=>JSON.parse(localStorage.getItem('pastor-blood:draft:v2:test-session')||'{}').text===t,text)
  await page.reload()
  await wait(draft)
  await page.waitForFunction(t=>document.querySelector('input[aria-label="Digite uma resposta…"]')?.value===t,text)
  await snap('restored')
  if(mobile){
    await page.setViewportSize({width:Number(w),height:465})
    await page.waitForTimeout(260)
    const b=await draft.boundingBox()
    assert(b&&b.y+b.height<466)
    await snap('keyboard')
    assert(await tool.isVisible(), 'resizing the viewport must preserve the bottom of the conversation')
    await page.setViewportSize({width:Number(w),height:844})
    await page.waitForTimeout(220)
  }
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'),click(byName('Anexar arquivo'))])
  await chooser.setFiles({name:'amostra.txt',mimeType:'text/plain',buffer:Buffer.from('fixture-file')})
  await wait(byName('Remover anexo'))
  assert(await page.evaluate(()=>window.__fixtureFile))
  const hideToast=Date.now()+4000
  await snap('upload')
  assert(uploaded)
  await click(draft)
  await page.keyboard.press('Enter')
  await page.waitForFunction(()=>document.querySelector('input[aria-label="Digite uma resposta…"]')?.value==='')
  assert.equal(actions.length,1)
  const sent=actions[0]
  assert(sent.op==='send'&&sent.id===pane.id&&sent.key===pane.key&&sent.expected==='g'&&sent.file==='attachment'&&sent.value===text)
  await click(byName('Terminal'))
  await click(byName('Enviar tecla Enter'))
  await click(byName('Cancelar'))
  assert.equal(actions.length,1)
  await click(byName('Conversa'))
  await wait(draft)
  await click(byName('Atalhos do agente'))
  await click(byName('Modelos'))
  const search=page.locator('input[aria-label="Buscar modelo"]')
  await wait(search)
  if(shots&&Date.now()<hideToast)await page.waitForTimeout(hideToast-Date.now())
  await snap('models')
  await search.fill('teste')
  await click(page.locator('button[aria-label="Buscar modelo"]'))
  await wait(byName('Limpar filtro'))
  await click(byName('Usar Modelo de teste'))
  await gone(byName('Limpar filtro'))
  assert.deepEqual(actions.slice(1).map(a=>a.control.action),['models','query','choose'])
  await click(byName('Opções da conversa'))
  await click(byName('Arquivos e alterações'))
  await click(byName('notas.md'))
  await wait(byName('Fechar'))
  await page.keyboard.press('Escape')
  await click(byName('Alterações'))
  await click(byName('src/linha.blood'))
  await wait(byName('Fechar'))
  await page.waitForFunction(()=>window.__fixtureDiff.added && window.__fixtureDiff.removed)
  assert(await page.evaluate(()=>window.__fixtureDiff.added!==window.__fixtureDiff.removed))
  await snap('diff')
  await page.keyboard.press('Escape')
  await click(byName('Voltar'))
  assert.deepEqual(reads,['list','file','changes','diff'])
  await wait(draft)
  if(mobile)await click(byName('Voltar às conversas'))
  await click(byName('Opções'))
  await click(byName('Azul'))
  await click(byName('Fechar'))
  assert(await page.evaluate(()=>localStorage.getItem('pastor-blood:theme:v1')==='blue'))
  await snap('theme')
  assert.deepEqual(errors,[])
  console.log(engine,w,'pair chat scroll history tool document cancel reload upload send terminal models query selection files diff theme OK')
} finally { await browser.close() }
