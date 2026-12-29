const CACHE_NAME = 'renters-v4'
const API_CACHE = 'renters-api-v1'

const PRECACHE_URLS = [
  '/',
  '/logo.png',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-512.png',
  '/favicon.ico',
  '/manifest.webmanifest',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS).catch(() => {})),
  )
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME && k !== API_CACHE)
          .map((k) => caches.delete(k)),
      ),
    ),
  )
  self.clients.claim()
})

// Network-first with offline cache fallback for pages & read-only GET APIs
self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return

  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  if (
    url.pathname.startsWith('/api/auth/') ||
    url.pathname.startsWith('/api/cron/') ||
    url.pathname.startsWith('/api/users') ||
    url.pathname.startsWith('/api/upload') ||
    url.pathname.startsWith('/api/backup')
  ) {
    return
  }

  // GET /api/* -> network first, fallback to cached JSON when offline
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone()
            caches.open(API_CACHE).then((cache) => cache.put(req, copy)).catch(() => {})
          }
          return res
        })
        .catch(() => caches.match(req)),
    )
    return
  }

  // App pages & static assets -> network first, fallback to cache when offline
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && (req.mode === 'navigate' || url.pathname.startsWith('/_next/static/'))) {
          const copy = res.clone()
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {})
        }
        return res
      })
      .catch(async () => {
        const cached = await caches.match(req)
        if (cached) return cached
        if (req.mode === 'navigate') {
          return caches.match('/')
        }
        return new Response('Offline', { status: 503 })
      }),
  )
})

// Web Push Notification handler (shows native Android lock-screen notification)
self.addEventListener('push', (event) => {
  let data = {
    title: 'Renters রিমাইন্ডার',
    body: 'নতুন রিমাইন্ডার রয়েছে।',
    url: '/',
    tag: 'renters-reminder',
    icon: '/logo.png',
    badge: '/logo.png',
    actions: undefined,
    meta: undefined,
  }
  try {
    if (event.data) {
      data = { ...data, ...event.data.json() }
    }
  } catch {
    if (event.data) {
      data.body = event.data.text()
    }
  }

  const options = {
    body: data.body,
    icon: data.icon || '/logo.png',
    badge: data.badge || '/logo.png',
    tag: data.tag || 'renters-reminder',
    vibrate: [200, 100, 200],
    data: { url: data.url || '/', meta: data.meta || {} },
  }
  if (Array.isArray(data.actions) && data.actions.length > 0) {
    options.actions = data.actions
    options.requireInteraction = true
  }

  event.waitUntil(self.registration.showNotification(data.title, options))
})

// Handle interactive notification actions or open the exact app page on tap
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const notifData = event.notification.data || {}
  const meta = notifData.meta || {}
  const targetUrl = notifData.url || '/'

  if (event.action === 'wifi_confirmed' && meta.subscriberId) {
    event.waitUntil(
      fetch('/api/tasks/reminders', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'confirm_wifi_disabled',
          subscriberId: meta.subscriberId,
        }),
      })
        .then((res) => {
          if (res.status === 401 && self.clients.openWindow) {
            return self.clients.openWindow('/wifi')
          }
          return undefined
        })
        .catch(() => {}),
    )
    return
  }

  if (event.action === 'wifi_later' && meta.subscriberId) {
    event.waitUntil(
      fetch('/api/tasks/reminders', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'snooze_wifi_disabled',
          subscriberId: meta.subscriberId,
        }),
      })
        .then((res) => {
          if (res.status === 401 && self.clients.openWindow) {
            return self.clients.openWindow('/wifi')
          }
          return undefined
        })
        .catch(() => {}),
    )
    return
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.navigate(targetUrl).catch(() => {})
          return client.focus()
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl)
      }
      return undefined
    }),
  )
})
