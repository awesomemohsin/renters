const CACHE_NAME = 'renters-v6'
const API_CACHE = 'renters-api-v1'
const OFFLINE_DB_NAME = 'renters_offline_db'
const OFFLINE_STORE_NAME = 'pending_mutations'
const OFFLINE_DB_VERSION = 1
const OFFLINE_SYNC_TAG = 'renters-offline-sync'
const NETWORK_TIMEOUT_MS = 3500

const STATIC_ASSETS = [
  '/logo.png',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-512.png',
  '/favicon.ico',
  '/manifest.webmanifest',
]

const CORE_PAGES = [
  '/',
  '/monthly-records',
  '/utilities',
  '/wifi',
  '/residents',
  '/rooms',
  '/reports',
]

async function cacheUrlsIndividually(cacheName, urls) {
  const cache = await caches.open(cacheName)
  await Promise.allSettled(
    urls.map(async (url) => {
      try {
        const res = await fetch(url, { credentials: 'same-origin' })
        if (res.ok && !res.redirected) {
          await cache.put(url, res.clone())
        }
      } catch {
        // Ignore individual precache failures (e.g. offline or not yet logged in)
      }
    }),
  )
}

function fetchWithTimeout(req, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Network timeout')), timeoutMs)
    fetch(req)
      .then((res) => {
        clearTimeout(timer)
        resolve(res)
      })
      .catch((err) => {
        clearTimeout(timer)
        reject(err)
      })
  })
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([
      cacheUrlsIndividually(CACHE_NAME, STATIC_ASSETS),
      cacheUrlsIndividually(CACHE_NAME, CORE_PAGES),
    ]),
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

// Allow the app to warm core pages + current-month API snapshots once logged in
self.addEventListener('message', (event) => {
  const data = event.data
  if (!data || typeof data !== 'object') return

  if (data.type === 'WARM_OFFLINE_CACHE') {
    const apiUrls = Array.isArray(data.apiUrls) ? data.apiUrls : []
    event.waitUntil(
      Promise.all([
        cacheUrlsIndividually(CACHE_NAME, CORE_PAGES),
        apiUrls.length > 0 ? cacheUrlsIndividually(API_CACHE, apiUrls) : Promise.resolve(),
      ]),
    )
  }

  if (data.type === 'TRIGGER_OFFLINE_SYNC') {
    event.waitUntil(replayOfflineMutationsSequentially().catch(() => {}))
  }

  if (data.type === 'ENSURE_SYNC_REGISTERED') {
    if (self.registration && self.registration.sync) {
      event.waitUntil(self.registration.sync.register(OFFLINE_SYNC_TAG).catch(() => {}))
    }
  }
})

// Cache-first for immutable Next.js static chunks; fast network-first with timeout for pages & GET APIs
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
    url.pathname.startsWith('/api/backup') ||
    url.pathname.startsWith('/api/push/')
  ) {
    return
  }

  // 1. Immutable Next.js static chunks & icons -> Cache First (instant offline launch, 0 bandwidth)
  if (
    url.pathname.startsWith('/_next/static/') ||
    STATIC_ASSETS.includes(url.pathname)
  ) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached
        return fetch(req)
          .then((res) => {
            if (res.ok) {
              const copy = res.clone()
              caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {})
            }
            return res
          })
          .catch(() => new Response('Offline', { status: 503 }))
      }),
    )
    return
  }

  // 2. GET /api/* -> Network-first with 3.5s timeout, fallback to cached JSON when offline
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetchWithTimeout(req, NETWORK_TIMEOUT_MS)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone()
            caches.open(API_CACHE).then((cache) => cache.put(req, copy)).catch(() => {})
          }
          return res
        })
        .catch(async () => {
          const cached = await caches.match(req)
          if (cached) return cached
          return new Response(
            JSON.stringify({ error: 'Offline — no cached data available yet.' }),
            { status: 503, headers: { 'Content-Type': 'application/json' } },
          )
        }),
    )
    return
  }

  // 3. App pages & Next.js RSC client navigations -> Network-first with timeout, fallback to cached page
  const isRsc = req.headers.get('RSC') === '1' || url.searchParams.has('_rsc')
  if (req.mode === 'navigate' || isRsc) {
    event.respondWith(
      fetchWithTimeout(req, NETWORK_TIMEOUT_MS)
        .then((res) => {
          if (res.ok && !res.redirected) {
            const copy = res.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {})
          }
          return res
        })
        .catch(async () => {
          const exact = await caches.match(req)
          if (exact) return exact
          if (req.mode === 'navigate') {
            const byPath = await caches.match(url.pathname)
            if (byPath) return byPath
            const home = await caches.match('/')
            if (home) return home
          }
          return new Response('Offline', { status: 503 })
        }),
    )
  }
})

// ---------------- IndexedDB Sequential Background Sync ----------------
function openSwOfflineDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(OFFLINE_DB_NAME, OFFLINE_DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(OFFLINE_STORE_NAME)) {
        db.createObjectStore(OFFLINE_STORE_NAME, { keyPath: 'id' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function getSwQueuedMutations() {
  const db = await openSwOfflineDb()
  const items = await new Promise((resolve, reject) => {
    const tx = db.transaction(OFFLINE_STORE_NAME, 'readonly')
    const req = tx.objectStore(OFFLINE_STORE_NAME).getAll()
    req.onsuccess = () => resolve(req.result || [])
    req.onerror = () => reject(req.error)
  })
  db.close()
  return items.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
}

async function deleteSwQueuedMutation(id) {
  const db = await openSwOfflineDb()
  await new Promise((resolve, reject) => {
    const tx = db.transaction(OFFLINE_STORE_NAME, 'readwrite')
    tx.objectStore(OFFLINE_STORE_NAME).delete(id)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  db.close()
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function runWithSyncLock(fn) {
  if (typeof navigator !== 'undefined' && navigator.locks && typeof navigator.locks.request === 'function') {
    return navigator.locks.request('renters-offline-sync-lock', fn)
  }
  return fn()
}

async function replayOfflineMutationsSequentially() {
  return runWithSyncLock(async () => {
    let syncedCount = 0
    let stoppedEarly = false

    // Loop until IndexedDB queue is completely drained (catches items added while syncing)
    while (true) {
      const items = await getSwQueuedMutations()
      if (items.length === 0) break

      for (const item of items) {
        let res = null
        let lastErr = null

        // Retry transient reconnect hiccups up to 2 times inside this sync wake-up
        // so we don't fall into Chrome's 5-minute Background Sync backoff.
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            res = await fetch(item.url, {
              method: item.method,
              credentials: 'same-origin',
              headers: {
                'Content-Type': 'application/json',
                'X-Offline-Sync-Id': item.id,
              },
              body: item.body,
            })
            if (res.ok || (res.status >= 400 && res.status < 500)) {
              break
            }
          } catch (err) {
            lastErr = err
          }
          if (attempt < 2) {
            await sleep(2500)
          }
        }

        if (!res) {
          stoppedEarly = true
          break
        }

        if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 401)) {
          await deleteSwQueuedMutation(item.id)
          syncedCount += 1
        } else {
          // 5xx or 401 -> keep in queue and retry later
          stoppedEarly = true
          break
        }
      }

      if (stoppedEarly) break
    }

    if (syncedCount > 0) {
      // Clear cached GET API responses so next view fetches fresh post-sync balances
      await caches.delete(API_CACHE).catch(() => {})

      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      let anyVisible = false
      for (const client of clients) {
        if (client.visibilityState === 'visible') anyVisible = true
        client.postMessage({ type: 'OFFLINE_SYNC_COMPLETE', syncedCount, stoppedEarly })
      }

      // If synced in the background while the app was closed, notify the user
      if (!anyVisible && !stoppedEarly && self.Notification && self.Notification.permission === 'granted') {
        await self.registration.showNotification('Renters অফলাইন সিঙ্ক সম্পন্ন', {
          body: `${syncedCount}টি অফলাইন এন্ট্রি সফলভাবে সার্ভারে সেভ হয়েছে।`,
          icon: '/logo.png',
          badge: '/logo.png',
          tag: 'renters-offline-synced',
          data: { url: '/' },
        })
      }
    }

    // Throwing rejects event.waitUntil so the OS retries Background Sync automatically
    if (stoppedEarly) {
      throw new Error('Offline sync interrupted; will retry automatically')
    }
  })
}

// Chrome / Android Background Sync: runs even when the app is completely closed!
self.addEventListener('sync', (event) => {
  if (event.tag === OFFLINE_SYNC_TAG) {
    event.waitUntil(replayOfflineMutationsSequentially())
  }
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
