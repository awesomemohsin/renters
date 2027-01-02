'use client'

export type QueuedOfflineMutation = {
  id: string
  url: string
  method: string
  body: string
  createdAt: number
}

export const OFFLINE_DB_NAME = 'renters_offline_db'
export const OFFLINE_STORE_NAME = 'pending_mutations'
export const OFFLINE_DB_VERSION = 1
export const OFFLINE_SYNC_TAG = 'renters-offline-sync'

const OFFLINE_EXACT_PATHS = [
  '/api/utilities/readings',
  '/api/utilities/bills',
  '/api/monthly-bills',
  '/api/monthly-bills/payments',
  '/api/wifi/subscribers',
  '/api/rooms',
  '/api/residents',
  '/api/tasks/reminders',
]

const OFFLINE_PREFIX_PATHS = [
  '/api/monthly-bills/',
  '/api/residents/',
  '/api/utilities/main-meters/',
  '/api/utilities/sub-meters/',
]

export function isOfflineQueueableRequest(url: string, method: string): boolean {
  const upper = method.toUpperCase()
  if (upper !== 'POST' && upper !== 'PATCH') return false
  try {
    const parsed = new URL(url, window.location.origin)
    if (parsed.origin !== window.location.origin) return false
    const path = parsed.pathname
    if (
      path.startsWith('/api/auth/') ||
      path.startsWith('/api/upload') ||
      path.startsWith('/api/nid-ocr') ||
      path.startsWith('/api/backup') ||
      path.startsWith('/api/users') ||
      path.startsWith('/api/push/') ||
      path.startsWith('/api/cron/')
    ) {
      return false
    }
    return (
      OFFLINE_EXACT_PATHS.includes(path) ||
      OFFLINE_PREFIX_PATHS.some((prefix) => path.startsWith(prefix))
    )
  } catch {
    return false
  }
}

function openOfflineDb(): Promise<IDBDatabase> {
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

export async function registerBackgroundSync(): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
  try {
    const reg = (await navigator.serviceWorker.ready) as ServiceWorkerRegistration & {
      sync?: { register: (tag: string) => Promise<void> }
    }
    if (reg.sync && typeof reg.sync.register === 'function') {
      await reg.sync.register(OFFLINE_SYNC_TAG)
    } else if (reg.active) {
      reg.active.postMessage({ type: 'ENSURE_SYNC_REGISTERED' })
    }
  } catch {
    // Background Sync not supported on this browser; foreground online listener will still sync
  }
}

export async function enqueueOfflineMutation(
  item: Omit<QueuedOfflineMutation, 'id' | 'createdAt'>,
): Promise<QueuedOfflineMutation> {
  const db = await openOfflineDb()
  const now = Date.now()
  const record: QueuedOfflineMutation = {
    ...item,
    id: `${now}-${Math.random().toString(36).slice(2, 9)}`,
    createdAt: now,
  }
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(OFFLINE_STORE_NAME, 'readwrite')
    tx.objectStore(OFFLINE_STORE_NAME).put(record)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  db.close()
  void registerBackgroundSync()
  return record
}

export async function getAllOfflineMutations(): Promise<QueuedOfflineMutation[]> {
  if (typeof indexedDB === 'undefined') return []
  const db = await openOfflineDb()
  const items = await new Promise<QueuedOfflineMutation[]>((resolve, reject) => {
    const tx = db.transaction(OFFLINE_STORE_NAME, 'readonly')
    const req = tx.objectStore(OFFLINE_STORE_NAME).getAll()
    req.onsuccess = () => resolve((req.result as QueuedOfflineMutation[]) || [])
    req.onerror = () => reject(req.error)
  })
  db.close()
  return items.sort((a, b) => a.createdAt - b.createdAt)
}

export async function removeOfflineMutation(id: string): Promise<void> {
  const db = await openOfflineDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(OFFLINE_STORE_NAME, 'readwrite')
    tx.objectStore(OFFLINE_STORE_NAME).delete(id)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  db.close()
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const cleaned = base64String.trim().replace(/^['"]|['"]$/g, '')
  const padding = '='.repeat((4 - (cleaned.length % 4)) % 4)
  const base64 = (cleaned + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const outputArray = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}
