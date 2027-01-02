'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { CheckCircle2, CloudOff, RefreshCw, WifiOff } from 'lucide-react'
import { useLanguage } from '@/components/language-provider'
import {
  enqueueOfflineMutation,
  getAllOfflineMutations,
  isOfflineQueueableRequest,
  registerBackgroundSync,
  removeOfflineMutation,
} from '@/lib/offline-sync'

export function PwaOfflineManager() {
  const { lang } = useLanguage()
  const isBn = lang === 'bn'
  const [isOffline, setIsOffline] = useState(false)
  const [pendingCount, setPendingCount] = useState(0)
  const [syncing, setSyncing] = useState(false)
  const [syncedNotice, setSyncedNotice] = useState(false)
  const nativeFetchRef = useRef<typeof window.fetch | null>(null)
  const getCacheRef = useRef(new Map<string, { ts: number; status: number; body: string }>())
  const syncingRef = useRef(false)

  const refreshPendingCount = useCallback(async () => {
    try {
      const items = await getAllOfflineMutations()
      setPendingCount(items.length)
      return items.length
    } catch {
      return 0
    }
  }, [])

  const syncPendingQueue = useCallback(async () => {
    if (syncingRef.current || !navigator.onLine) return
    const items = await getAllOfflineMutations().catch(() => [])
    if (items.length === 0) {
      setPendingCount(0)
      return
    }

    syncingRef.current = true
    setSyncing(true)
    const rawFetch = nativeFetchRef.current || window.fetch.bind(window)
    let syncedAny = false

    const runSync = async () => {
      const freshItems = await getAllOfflineMutations().catch(() => [])
      for (const item of freshItems) {
        if (!navigator.onLine) break
        try {
          const res = await rawFetch(item.url, {
            method: item.method,
            headers: {
              'Content-Type': 'application/json',
              'X-Offline-Sync-Id': item.id,
            },
            body: item.body,
          })
          // Remove from queue on success OR 4xx client validation conflict (don't block queue forever)
          if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 401)) {
            await removeOfflineMutation(item.id)
            syncedAny = true
          } else {
            break
          }
        } catch {
          // Network dropped again mid-sync; retry next time online
          break
        }
      }
    }

    try {
      if (typeof navigator !== 'undefined' && navigator.locks && typeof navigator.locks.request === 'function') {
        await navigator.locks.request('renters-offline-sync-lock', runSync)
      } else {
        await runSync()
      }
    } finally {
      syncingRef.current = false
      setSyncing(false)
      if (syncedAny) {
        getCacheRef.current.clear()
      }
      const remaining = await refreshPendingCount()
      if (syncedAny && remaining === 0) {
        setSyncedNotice(true)
        setTimeout(() => setSyncedNotice(false), 3500)
        // Reload fresh data once all offline entries finish syncing
        window.dispatchEvent(new CustomEvent('renters:offline-synced'))
      }
    }
  }, [refreshPendingCount])

  useEffect(() => {
    // 1. Register Service Worker for PWA install, offline cache, Background Sync & Web Push
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .then((reg) => {
          // Warm core pages & current-month API data once per 30 min when online & logged in
          if (navigator.onLine && window.location.pathname !== '/login') {
            const warmKey = 'renters_sw_warm_ts'
            const lastWarm = Number(sessionStorage.getItem(warmKey) || '0')
            if (Date.now() - lastWarm > 30 * 60 * 1000) {
              sessionStorage.setItem(warmKey, String(Date.now()))
              const d = new Date()
              d.setDate(1)
              d.setMonth(d.getMonth() - 1)
              const prevMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
              const warmPayload = {
                type: 'WARM_OFFLINE_CACHE',
                apiUrls: [
                  '/api/dashboard/rooms?month=auto',
                  '/api/monthly-bills?month=auto',
                  '/api/utilities/monthly?month=auto',
                  `/api/wifi/subscribers?month=${new Date().toISOString().slice(0, 7)}`,
                  '/api/residents',
                  '/api/rooms',
                ],
              }
              const worker = reg.active || navigator.serviceWorker.controller
              if (worker) {
                worker.postMessage(warmPayload)
              } else {
                navigator.serviceWorker.ready
                  .then((readyReg) => readyReg.active?.postMessage(warmPayload))
                  .catch(() => {})
              }
            }
          }
        })
        .catch(() => {})
    }

    // 2. Patch window.fetch once:
    //    (a) 30-second in-memory GET cache for tab switching (0 MongoDB queries, 0 bandwidth!)
    //    (b) Instant cache invalidation on any POST/PATCH/DELETE mutation
    //    (c) Transparent IndexedDB offline queue + Background Sync for daily mobile entries
    if (!nativeFetchRef.current) {
      const originalFetch = window.fetch.bind(window)
      nativeFetchRef.current = originalFetch
      const getCache = getCacheRef.current
      const GET_CACHE_TTL_MS = 30_000

      window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
        const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase()
        const isSameOriginApi =
          url.startsWith('/api/') ||
          (url.startsWith(window.location.origin + '/api/'))

        // Instant GET cache for read-only API calls (skip auth/push/cron)
        if (
          method === 'GET' &&
          isSameOriginApi &&
          !url.includes('/api/auth/') &&
          !url.includes('/api/push/') &&
          !url.includes('/api/cron/')
        ) {
          const cached = getCache.get(url)
          if (cached && Date.now() - cached.ts < GET_CACHE_TTL_MS) {
            return new Response(cached.body, {
              status: cached.status,
              headers: { 'Content-Type': 'application/json', 'X-Client-Cache': 'HIT' },
            })
          }
          const res = await originalFetch(input, init)
          if (res.ok) {
            const text = await res.clone().text()
            getCache.set(url, { ts: Date.now(), status: res.status, body: text })
          }
          return res
        }

        // Clear GET cache whenever any mutation happens so fresh data is always loaded
        if (method !== 'GET' && isSameOriginApi) {
          getCache.clear()
        }

        const isReplay =
          init?.headers &&
          ((init.headers instanceof Headers && init.headers.has('X-Offline-Sync-Id')) ||
            (typeof init.headers === 'object' && 'X-Offline-Sync-Id' in init.headers))

        if (isReplay || !isOfflineQueueableRequest(url, method)) {
          return originalFetch(input, init)
        }

        const bodyStr = typeof init?.body === 'string' ? init.body : ''

        if (!navigator.onLine) {
          await enqueueOfflineMutation({ url, method, body: bodyStr })
          await refreshPendingCount()
          return new Response(
            JSON.stringify({
              ok: true,
              offlineQueued: true,
              message: 'Saved offline. Will sync automatically when internet returns.',
            }),
            { status: 202, headers: { 'Content-Type': 'application/json' } },
          )
        }

        try {
          return await originalFetch(input, init)
        } catch (err) {
          // Network failed mid-request -> queue offline so user never loses entered data
          await enqueueOfflineMutation({ url, method, body: bodyStr })
          await refreshPendingCount()
          return new Response(
            JSON.stringify({
              ok: true,
              offlineQueued: true,
              message: 'Network unavailable. Saved offline and will auto-sync.',
            }),
            { status: 202, headers: { 'Content-Type': 'application/json' } },
          )
        }
      }
    }

    setIsOffline(!navigator.onLine)
    void refreshPendingCount().then((count) => {
      if (count > 0 && navigator.onLine) {
        void syncPendingQueue()
      }
    })

    const handleOnline = () => {
      setIsOffline(false)
      void syncPendingQueue()
    }
    const handleOffline = () => {
      setIsOffline(true)
    }
    const handleSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'OFFLINE_SYNC_COMPLETE') {
        getCacheRef.current.clear()
        void refreshPendingCount().then((remaining) => {
          if (remaining === 0) {
            setSyncedNotice(true)
            setTimeout(() => setSyncedNotice(false), 3500)
            window.dispatchEvent(new CustomEvent('renters:offline-synced'))
          }
        })
      }
    }

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void syncPendingQueue()
      }
    }

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    document.addEventListener('visibilitychange', handleVisibility)
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleSwMessage)
      void getAllOfflineMutations().then((items) => {
        if (items.length > 0) void registerBackgroundSync()
      })
    }

    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
      document.removeEventListener('visibilitychange', handleVisibility)
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage)
      }
    }
  }, [refreshPendingCount, syncPendingQueue])

  if (!isOffline && pendingCount === 0 && !syncedNotice) return null

  return (
    <div className="fixed top-2 left-1/2 -translate-x-1/2 z-[75] px-2 w-full max-w-md pointer-events-none">
      <div
        className={`pointer-events-auto flex items-center justify-between gap-2 rounded-2xl border px-3 py-2 text-xs font-bold shadow-lg backdrop-blur-md ${
          syncedNotice
            ? 'border-emerald-200 bg-emerald-50/95 text-emerald-800'
            : isOffline
              ? 'border-amber-200 bg-amber-50/95 text-amber-900'
              : 'border-indigo-200 bg-indigo-50/95 text-indigo-900'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {syncedNotice ? (
            <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
          ) : isOffline ? (
            <WifiOff className="size-4 shrink-0 text-amber-600" />
          ) : (
            <CloudOff className="size-4 shrink-0 text-indigo-600" />
          )}
          <span className="truncate">
            {syncedNotice
              ? isBn
                ? 'সব অফলাইন তথ্য সফলভাবে সিঙ্ক হয়েছে!'
                : 'All offline entries synced!'
              : isOffline
                ? isBn
                  ? pendingCount > 0
                    ? `অফলাইন মোড • ${pendingCount}টি এন্ট্রি সিঙ্কের অপেক্ষায়`
                    : 'অফলাইন মোড • এন্ট্রি ফোনে সেভ হবে'
                  : pendingCount > 0
                    ? `Offline • ${pendingCount} pending sync`
                    : 'Offline • Entries will save locally'
                : isBn
                  ? syncing
                    ? `সিঙ্ক হচ্ছে (${pendingCount}টি বাকি)...`
                    : `${pendingCount}টি অফলাইন এন্ট্রি সিঙ্কের অপেক্ষায়`
                  : syncing
                    ? `Syncing (${pendingCount} left)...`
                    : `${pendingCount} offline entries ready to sync`}
          </span>
        </div>

        {!isOffline && pendingCount > 0 && (
          <button
            type="button"
            disabled={syncing}
            onClick={() => void syncPendingQueue()}
            className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-indigo-700 disabled:opacity-60 shrink-0"
          >
            <RefreshCw className={`size-3 ${syncing ? 'animate-spin' : ''}`} />
            {isBn ? 'সিঙ্ক' : 'Sync'}
          </button>
        )}
      </div>
    </div>
  )
}
