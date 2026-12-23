// Browser services only. The WebAssembly module owns state, rendering,
// interaction, endpoint selection, request bodies and polling policy.
import { EV } from './abi.js'

const utf8 = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true })
const viewport = window.visualViewport

export function unavailable() {
  document.getElementById('startup').hidden = true
  document.getElementById('failure').hidden = false
}

function resize() {
  const css = document.documentElement.style
  css.setProperty('--viewport-top', (viewport?.offsetTop || 0) + 'px')
  css.setProperty('--viewport-h', Math.floor(viewport?.height || innerHeight) + 'px')
}
resize()

function transfer(api, length, work) {
  if (length <= 0 || length > 24_000_000) throw Error('Invalid transfer')
  const ptr = api.blood_alloc(length, 16) >>> 0
  if (!ptr) throw Error('No transfer buffer')
  try { return work(ptr) }
  finally { api.blood_free(ptr, length) }
}

export function mount(api, id, surface, send, readPoint, scroll, releasePointer) {
  let closed = false
  let selection = null
  let serial = 0
  const pending = new Set()
  const events = new AbortController()
  const listen = (target, type, callback, capture = false) =>
    target?.addEventListener(type, callback, { capture, signal: events.signal })
  const emit = signal => {
    if (closed) return
    try {
      const bytes = utf8.encode(JSON.stringify({ ...signal, now:Date.now() }))
      const result = transfer(api, bytes.length, ptr => {
        new Uint8Array(api.memory.buffer, ptr, bytes.length).set(bytes)
        return api.pastor_dispatch(id, ptr, bytes.length)
      })
      if (result === 1) send()
      else if (result !== 2) throw Error('Service result rejected')
    } catch {
      dispose()
      unavailable()
    }
  }
  const defer = signal => queueMicrotask(() => emit(signal))

  async function request(task) {
    const controller = new AbortController()
    const upload = task.kind === 'upload'
    const timer = setTimeout(() => controller.abort(), upload ? 45000 : 18000)
    pending.add(controller)
    let value = '', status = 0, build = ''
    try {
      const url = new URL(task.path, location.origin)
      if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) throw Error('Invalid URL')
      const method = upload ? 'POST' : task.name
      if (method !== 'GET' && method !== 'POST') throw Error('Invalid method')
      const headers = new Headers()
      if (task.token) headers.set('Authorization', 'Bearer ' + task.token)
      let body
      if (upload) {
        if (!selection || task.name !== selection.handle) throw Error('Invalid selection')
        body = selection.file
        selection = null
        headers.set('Content-Type', 'application/octet-stream')
        headers.set('X-Pane', task.value)
        headers.set('X-Session', task.extra)
      } else if (method === 'POST') {
        headers.set('Content-Type', 'application/json')
        body = task.body
      }
      const response = await fetch(url, {
        method, body, headers, signal:controller.signal, cache:'no-store', redirect:'error', credentials:'omit'
      })
      build = response.headers.get('X-Pastor-Build') || ''
      value = await response.text()
      status = response.status
    } catch { status = 0 }
    finally { pending.delete(controller); clearTimeout(timer) }
    emit({kind:'response', id:task.id, status, value, build})
  }

  function chooseFile() {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*,text/*,application/pdf'
    input.addEventListener('change', () => {
      const file = input.files?.[0]
      if (!file || closed) return
      selection = { handle:String(++serial), file }
      emit({kind:'selected', name:selection.handle, value:file.name})
    }, {once:true})
    input.click()
  }

  async function copy(value) {
    try { await navigator.clipboard.writeText(value); emit({kind:'copied'}) }
    catch { emit({kind:'error',value:'Não foi possível copiar.'}) }
  }

  function perform(e) {
    switch (e.kind) {
      case 'http': case 'upload': void request(e); break
      case 'file': chooseFile(); break
      case 'copy': void copy(e.value); break
      case 'read': {
        let value = ''
        try { value = localStorage.getItem(e.name) || '' } catch {}
        defer({kind:'stored',name:e.name,value})
        break
      }
      case 'remove': case 'save':
        try {
          if (e.kind === 'remove') localStorage.removeItem(e.name)
          else localStorage.setItem(e.name,e.value)
        } catch { defer({kind:'error',value:'O armazenamento local não está disponível.'}) }
        break
      case 'open':
        if (e.path.startsWith('/') && new URL(e.path,location.origin).origin===location.origin) location.assign(e.path)
        break
      case 'navigate':
        if (e.path.startsWith('/')) history.replaceState(null,'',e.path === '/' ? location.pathname : '#' + e.path)
        break
      case 'reload': location.reload(); break
    }
  }

  function flush() {
    if (closed) return
    const n = api.pastor_pending(id) >>> 0
    if (!n) return
    const tasks = transfer(api, n, ptr => {
      if ((api.pastor_read(id,ptr,n) >>> 0) !== n) throw Error('Invalid effect batch')
      return JSON.parse(decoder.decode(new Uint8Array(api.memory.buffer,ptr,n)))
    })
    for (const task of tasks) perform(task)
  }

  // Native fields own composition, selection and paste. Let the controller
  // decide whether the focused widget accepts an unmodified Return key.
  listen(surface, 'keydown', event => {
    if (event.defaultPrevented || event.isComposing || event.target?.isComposing?.() || event.repeat || event.altKey || event.metaKey) return
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement && !event.ctrlKey && !event.shiftKey) {
      event.preventDefault()
      send(EV.key, 0, 13)
    }
  }, true)

  // The SDK supplies wheel and keyboard scrolling. Dragging a touch pointer
  // moves the same scroll region and cancels the pending button activation.
  let gesture = null
  listen(surface,'pointerdown', e => {
    if (!e.isPrimary || e.pointerType !== 'touch' || e.target instanceof HTMLInputElement) return
    const p = readPoint(e)
    if (p) gesture = { id:e.pointerId, p, y:p[1], moved:false }
  }, true)
  listen(surface,'pointermove', e => {
    if (!gesture || gesture.id !== e.pointerId) return
    const point = readPoint(e)
    if (!point) return
    const dy = point[1] - gesture.y
    if (!gesture.moved) {
      if (Math.abs(dy) < 96) return
      gesture.moved = true
      send(EV.blur)
    }
    e.stopImmediatePropagation()
    gesture.y = point[1]
    if (dy) scroll(gesture.p, 0, dy)
  }, true)
  const finishTouch = e => {
    if (!gesture || gesture.id !== e.pointerId) return
    const moved = gesture.moved
    gesture = null
    if (moved) { e.stopImmediatePropagation(); releasePointer() }
  }
  for (const type of ['pointerup','pointercancel','lostpointercapture']) listen(surface,type,finishTouch,true)

  listen(window,'resize',resize)
  listen(viewport,'resize',resize)
  listen(viewport,'scroll',resize)
  listen(document,'visibilitychange', () => emit({kind:document.hidden ? 'hidden' : 'visible'}))
  listen(window,'online', () => emit({kind:'visible'}))
  listen(window,'pageshow', e => { if (e.persisted) emit({kind:'visible'}) })
  const timer = setInterval(() => { if (!document.hidden) emit({kind:'tick'}) }, 500)
  const seed = Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2,'0')).join('')
  const value = location.hash.startsWith('#/') ? location.hash.slice(1) : '/'
  const name = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'reduced' : ''
  queueMicrotask(async () => {
    const info=await fetch('/build-info.json',{cache:'no-store'}).then(r=>r.ok?r.json():{}).catch(()=>({}))
    if(closed)return
    emit({kind:'boot',value,seed,name,scope:info.scope||'',build:info.id||'',features:['semantic'],offset:-new Date().getTimezoneOffset()})
    document.getElementById('startup').hidden = true
  })

  function dispose() {
    closed = true
    selection = null
    events.abort()
    clearInterval(timer)
    for (const controller of pending) controller.abort()
  }
  return { flush, dispose }
}
