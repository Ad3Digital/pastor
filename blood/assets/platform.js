// Browser bindings for a zero-import Blood component. The module owns the
// entire document, application state, routes, actions, requests and timing.
import {bindAudio} from './media.js'
const audio=bindAudio(emit)
const root = document.getElementById('surface')
const decoder = new TextDecoder('utf-8',{fatal:true})
const encoder = new TextEncoder()
const viewport = window.visualViewport
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const fileHandles = new Map()
let api, handle, seq = 0, dead = false, composing = false, postponed = null
const seed = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), x=>x.toString(16).padStart(2,'0')).join('')

function fail() {
  if (dead) return
  dead = true
  audio.close()
  const box = document.createElement('section')
  box.className = 'launch'
  const notice = document.createElement('p')
  notice.textContent = 'Não foi possível carregar a tela.'
  const retry = document.createElement('button')
  retry.className = 'primary'
  retry.textContent = 'Tentar novamente'
  retry.addEventListener('click', () => location.reload())
  box.append(notice,retry)
  root.replaceChildren(box)
}

function invoke(input) {
  const bytes = encoder.encode(JSON.stringify(input))
  const ptr = api.blood_alloc(bytes.length,16) >>> 0
  if (!ptr) throw new Error('allocation')
  let size
  try {
    new Uint8Array(api.memory.buffer,ptr,bytes.length).set(bytes)
    size = api.pastor_dispatch(handle,ptr,bytes.length) >>> 0
  } finally { api.blood_free(ptr,bytes.length) }
  if (!size || size > 24000000) throw new Error('invalid frame')
  const dest = api.blood_alloc(size,16) >>> 0
  if (!dest) throw new Error('output')
  try {
    if ((api.pastor_read(handle,dest,size) >>> 0) !== size) throw new Error('read')
    return JSON.parse(decoder.decode(new Uint8Array(api.memory.buffer,dest,size)))
  } finally { api.blood_free(dest,size) }
}

function bottomAnchor() {
  const node=root.querySelector('[data-follow]')
  return node && node.scrollTop+node.clientHeight>=node.scrollHeight-44 ? node : null
}
function autosize(field) {
  if (!field?.hasAttribute('data-grow')) return
  const anchor=bottomAnchor()
  field.style.height = 'auto'
  field.style.height = Math.min(Math.max(field.scrollHeight + 2,42),152)+'px'
  if(anchor)anchor.scrollTop=anchor.scrollHeight
}
function resize() {
  const anchor=bottomAnchor()
  const height = Math.floor(viewport?.height || innerHeight)
  const top = Math.floor(viewport?.offsetTop || 0)
  document.documentElement.style.setProperty('--height',height+'px')
  document.documentElement.style.setProperty('--top',top+'px')
  document.documentElement.classList.toggle('keyboard',innerHeight - height > 105)
  if(anchor)anchor.scrollTop=anchor.scrollHeight
}

const keyOf = n => n.nodeType === 1 ? n.dataset.key || n.dataset.field || n.dataset.scroll || '' : ''
function patch(node, fresh) {
  if (node.nodeType !== fresh.nodeType || node.nodeName !== fresh.nodeName || keyOf(node) !== keyOf(fresh)) {
    node.replaceWith(fresh)
    return
  }
  if (node.nodeType !== 1) {
    if (node.nodeValue !== fresh.nodeValue) node.nodeValue = fresh.nodeValue
    return
  }
  for (const name of node.getAttributeNames()) {
    if (name !== 'style' && !fresh.hasAttribute(name)) node.removeAttribute(name)
  }
  for (const attr of fresh.attributes) {
    if (node.getAttribute(attr.name)!==attr.value) node.setAttribute(attr.name,attr.value)
  }
  if (node.matches('textarea,input')) {
    if (node !== document.activeElement && node.value !== fresh.value) node.value = fresh.value
    return
  }
  const desired = [...fresh.childNodes]
  // Keyed fields and scrolling regions retain their identity across inserted
  // notices, additional rows and iOS keyboard changes.
  let cursor = node.firstChild
  for (const next of desired) {
    if (!cursor) { node.append(next); continue }
    const key = keyOf(next)
    if (key && key !== keyOf(cursor)) {
      let found = cursor.nextSibling
      while (found && keyOf(found) !== key) found = found.nextSibling
      if (found) { node.insertBefore(found,cursor); cursor = found }
    } else if (!key && keyOf(cursor) && desired.some(n=>keyOf(n)===keyOf(cursor))) {
      node.insertBefore(next,cursor)
      continue
    }
    const after = cursor.nextSibling
    patch(cursor,next)
    cursor = after
  }
  while (cursor) { const after = cursor.nextSibling; cursor.remove(); cursor = after }
}
const scrollers = () => Array.from(root.querySelectorAll('[data-scroll]'))
function positions() {
  return new Map(scrollers().map(node=>[node.dataset.scroll,{
    top:node.scrollTop, height:node.scrollHeight,
    follow:node.scrollTop + node.clientHeight >= node.scrollHeight-64
  }]))
}
function paint(markup) {
  if (composing) { postponed = markup; return }
  const template = document.createElement('template')
  // Only the compiled view generator supplies this string. The HTML data
  // contract excludes inline handlers, scripts, URLs from transcripts as src.
  template.innerHTML = markup
  const next = template.content.firstElementChild
  if (!next) throw new Error('empty document')
  patch(root.firstElementChild,next)
  root.querySelectorAll('[data-grow]').forEach(autosize)
  const reader = root.querySelector('[role=dialog]')
  if (reader && !reader.contains(document.activeElement) && document.activeElement!==document.body) document.activeElement.blur()
}

async function send(task) {
  const controller = new AbortController()
  const timer = setTimeout(()=>controller.abort(),task.kind==='upload'?45000:18000)
  let status=0,value='',build=''
  try {
    const url = new URL(task.path,location.origin)
    if (url.origin !== location.origin || !task.path.startsWith('/api/')) throw new Error('invalid route')
    const upload = task.kind === 'upload'
    const headers = new Headers()
    if (task.token) headers.set('Authorization','Bearer '+task.token)
    const method = upload?'POST':task.name
    let body
    if (upload) {
      body = fileHandles.get(task.name)
      if (!(body instanceof File)) throw new Error('invalid handle')
      fileHandles.delete(task.name)
      headers.set('Content-Type','application/octet-stream')
      headers.set('X-Pane',task.value)
      headers.set('X-Session',task.extra)
    } else if (method === 'POST') {
      headers.set('Content-Type','application/json')
      body=task.body
    }
    const r = await fetch(url,{method,headers,body,keepalive:task.keepalive===true,signal:controller.signal,cache:'no-store',redirect:'error',credentials:'omit'})
    build = r.headers.get('X-Pastor-Build') || ''
    value = await r.text()
    status = r.status
  } catch { status = 0 }
  finally { clearTimeout(timer) }
  emit({kind:'response',id:task.id,status,value,build})
}

const from64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))
const as64=b=>b?btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''):''
async function credential(e){
  let value=''
  try{
    const publicKey=JSON.parse(e.value)
    publicKey.challenge=from64(publicKey.challenge)
    if(publicKey.user)publicKey.user.id=from64(publicKey.user.id)
    for(const item of publicKey.excludeCredentials||[])item.id=from64(item.id)
    const c=publicKey.user?await navigator.credentials.create({publicKey}):await navigator.credentials.get({publicKey})
    const r=c.response
    value=JSON.stringify({id:as64(c.rawId),auth:as64(r.authenticatorData||r.getAuthenticatorData()),client:as64(r.clientDataJSON),signature:as64(r.signature)})
  }catch{}
  emit({kind:'credential',name:e.name,value,id:e.id})
}

function perform(e,old) {
  const field=()=>Array.from(root.querySelectorAll('[data-field]')).find(x=>x.dataset.field===e.name)
  switch(e.kind) {
    case 'media':audio.perform(e);break
    case 'open':
      if(e.path.startsWith('/')&&new URL(e.path,location.origin).origin===location.origin)location.assign(e.path)
      break
    case 'credential':void credential(e);break
    case 'http':case 'upload':void send(e);break
    case 'read':{
      let value=''
      try {value=localStorage.getItem(e.name) || ''} catch {}
      queueMicrotask(()=>emit({kind:'stored',name:e.name,value}))
      break
    }
    case 'prefix':case 'purge':{
      const data=Object.create(null)
      try {
        if(e.name?.length>=8)for(const key of Object.keys(localStorage)){
          if(!key.startsWith(e.name))continue
          if(e.kind==='purge'){localStorage.removeItem(key);continue}
          if(key.length>1024||Object.keys(data).length>=512)break
          const value=localStorage.getItem(key)
          if(value&&value.length<=300)data[key.slice(e.name.length)]=value
        }
      } catch {}
      if(e.kind==='prefix')queueMicrotask(()=>emit({kind:'stored',name:e.name,value:JSON.stringify(data)}))
      break
    }
    case 'remove':case 'save':
      try {
        if(e.kind==='remove')localStorage.removeItem(e.name)
        else localStorage.setItem(e.name,e.value)
      } catch { queueMicrotask(()=>emit({kind:'error',value:'O armazenamento local não está disponível.'})) }
      break
    case 'reset':{const el=field();if(el){el.value=e.value;autosize(el)};break}
    case 'focus':field()?.focus({preventScroll:true});break
    case 'copy':
      navigator.clipboard?.writeText(e.value)
        .then(()=>emit({kind:'copied'}),()=>emit({kind:'error',value:'Não foi possível copiar.'}))
      break
    case 'scroll':
      for(const el of root.querySelectorAll('[data-follow]')){
        const last=old.get(el.dataset.scroll)
        if(e.value==='end'||(e.value==='follow'&&last?.follow)) el.scrollTop=el.scrollHeight
        else if(e.value==='context'){
          const anchor=el.querySelector('[data-anchor="'+CSS.escape(e.name)+'"]')
          if(anchor)el.scrollTop+=anchor.getBoundingClientRect().top-el.getBoundingClientRect().top-Math.min(130,el.clientHeight*.28)
        }
        else if(e.value==='start') el.scrollTop=0
        else if(e.value==='anchor'&&last) el.scrollTop=last.top+el.scrollHeight-last.height
      }
      break
    case 'navigate':
      if(new URL(e.path,location.origin).origin===location.origin&&e.path!==location.pathname) {
        if(e.name!=='replace' && e.path.startsWith('/pane/') && location.pathname==='/') {
          history.pushState({pastor:true},'',e.path)
        } else if(e.name!=='replace' && e.path==='/' && history.state?.pastor && location.pathname.startsWith('/pane/')) {
          history.back()
        } else {
          history.replaceState(null,'',e.path)
        }
      }
      break
    case 'reload':
      if(e.value){
        try {
          if(sessionStorage.getItem('loaded-build')===e.value)break
          sessionStorage.setItem('loaded-build',e.value)
        } catch {break}
      }
      location.reload()
      break
    case 'file':{
      const input=document.createElement('input')
      input.type='file'
      input.accept='image/*,text/*,application/pdf'
      input.addEventListener('change',()=>{
        const file=input.files?.[0]
        if(!file)return
        const ref=String(++seq)
        fileHandles.clear()
        fileHandles.set(ref,file)
        emit({kind:'selected',name:ref,value:file.name})
      },{once:true})
      input.click()
      break
    }
  }
}

function emit(signal) {
  if(dead||!handle)return
  try {
    const frame=invoke({...signal,now:Date.now()})
    const old=frame.markup||frame.effects.some(e=>e.kind==='scroll')?positions():new Map()
    if(frame.markup)paint(frame.markup)
    for(const effect of frame.effects)perform(effect,old)
  } catch (error) { console.error('WebAssembly UI error',error?.name);fail() }
}

function motion() {
  if(!api.pastor_motion||!CSS.supports('transition-timing-function','linear(0,1)'))return
  const n=25,p=api.blood_alloc(n*4,16)>>>0
  if(!p)return
  try {
    for(let i=0;i<4;i++){
      const ms=api.pastor_motion(i,p,n)>>>0
      if(!ms)continue
      const profile=Array.from(new Float32Array(api.memory.buffer,p,n),v=>v.toFixed(4)).join(',')
      document.documentElement.style.setProperty('--curve-'+i,ms+'ms linear('+profile+')')
    }
  } finally { api.blood_free(p,n*4) }
}

async function start() {
  const r = await fetch(root.dataset.wasm,{cache:'no-cache',redirect:'error'})
  if(!r.ok)throw new Error('wasm')
  const {instance}=await WebAssembly.instantiateStreaming(r,{})
  api=instance.exports
  api.__wasm_call_ctors?.()
  handle=api.pastor_open()
  if(!handle)throw new Error('open')
  motion()
  resize()
  root.addEventListener('click',e=>{
    const button=e.target.closest('[data-action]')
    if(button&&!button.disabled)emit({kind:'click',name:button.dataset.action,value:button.dataset.value||''})
  })
  root.addEventListener('input',e=>{
    if(!e.target.dataset.field)return
    autosize(e.target)
    emit({kind:'input',name:e.target.dataset.field,value:e.target.value})
  })
  root.addEventListener('compositionstart',()=>{composing=true})
  root.addEventListener('compositionend',e=>{
    composing=false
    if(postponed){paint(postponed);postponed=null}
    if(e.target.dataset.field)emit({kind:'input',name:e.target.dataset.field,value:e.target.value})
  })
  document.addEventListener('keydown',e=>{
    if(e.isComposing)return
    if(e.key==='Escape')emit({kind:'back'})
    if(e.key==='Enter'&&e.target.dataset?.submit&&(e.metaKey||e.ctrlKey||e.target.tagName!=='TEXTAREA')){
      e.preventDefault()
      emit({kind:'click',name:e.target.dataset.submit})
    }
  })
  document.addEventListener('visibilitychange',()=>emit({kind:document.hidden?'hidden':'visible'}))
  window.addEventListener('pagehide',()=>emit({kind:'hidden'}))
  const tracking = new WeakMap()
  root.addEventListener('scroll',e=>{
    const el=e.target
    if(!el.hasAttribute?.('data-follow'))return
    const atEnd=el.scrollTop+el.clientHeight >= el.scrollHeight-68
    if(tracking.get(el)===atEnd)return
    tracking.set(el,atEnd)
    emit({kind:'following',name:el.dataset.scroll,value:atEnd?'end':'reading'})
  },true)
  window.addEventListener('popstate',()=>emit({kind:'route',value:location.pathname+location.search}))
  window.addEventListener('online',()=>emit({kind:'visible'}))
  window.addEventListener('pageshow',e=>{if(e.persisted)emit({kind:'visible'})})
  window.addEventListener('resize',resize)
  viewport?.addEventListener('resize',resize)
  viewport?.addEventListener('scroll',resize)
  const info=await fetch('/build-info.json',{cache:'no-store'}).then(response=>response.ok?response.json():{}).catch(()=>({}))
  const features=[]
  if(window.PublicKeyCredential&&location.protocol==='https:')features.push('credentials')
  if(audio.available)features.push('rtc')
  if(info.native)features.push('native')
  emit({kind:'boot',features,name:reduced.matches?'reduced':'',value:location.pathname+location.search,seed:seed(),scope:info.scope||'',build:r.headers.get('X-Pastor-Build')||info.id||'',offset:-new Date().getTimezoneOffset()})
  setInterval(()=>{if(!document.hidden)emit({kind:'tick'})},450)
  if('serviceWorker' in navigator&&isSecureContext)navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).catch(()=>{})
}
start().catch(error=>{console.error('WebAssembly startup',error?.name);fail()})
