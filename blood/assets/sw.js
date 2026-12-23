// No offline cache of documents, bearer requests, uploads or transcripts.
self.addEventListener('install', e => e.waitUntil(self.skipWaiting()))
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))
// Parse only the fields used here. A malformed JSON value, non-text field
// or invalid URL drops the notification before we ask the OS to display it.
function notification(data) {
  try {
    const m = data.json()
    const title = m.title.trim().slice(0,120)
    const dest = new URL((m.path ?? m.url ?? '/').trim(), self.location.origin)
    if (!title || dest.origin !== self.location.origin) return
    return {title, options:{
      body: (m.body ?? '').trim().slice(0,300), data:dest.pathname, icon:'/icon-192.png',
      tag: m.tag?.trim().slice(0,120)
    }}
  } catch { return }
}
self.addEventListener('push', e => {
  const message = notification(e.data)
  if (message) e.waitUntil(self.registration.showNotification(message.title, message.options))
})
self.addEventListener('notificationclick', e => {
  e.notification.close()
  const dest = new URL(e.notification.data || '/',self.location.origin)
  if (dest.origin === self.location.origin) e.waitUntil(self.clients.openWindow(dest.href))
})
