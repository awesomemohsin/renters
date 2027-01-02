'use client'

export type QueuedOfflineMutation = {
  id: string
  url: string
  method: string
  body: string
  createdAt: number
}

const DB_NAME = 'renters_offline_db'
const STORE_NAME = 'pending_mutations'
const DB_VERSION = 1

const OFFLINE_QUEUEABLE_PATHS = [
  '/api/utilities/readings',
  '/api/utilities/bills',
  '/api/monthly-bills/payments',
  '/api/wifi/subscribers',
  '/api/rooms',
]

export function isOfflineQueueableRequest(url: string, method: string): boolean {
  const upper = method.toUpperCase()
  if (upper !== 'POST' && upper !== 'PATCH') return false
  try {
    const parsed = new URL(url, window.location.origin)
    if (parsed.origin !== window.location.origin) return false
    return OFFLINE_QUEUEABLE_PATHS.some((p) => parsed.pathname === p)
  } catch {
    return false
  }
}

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export async function enqueueOfflineMutation(
  item: Omit<QueuedOfflineMutation, 'id' | 'createdAt'>,
): Promise<QueuedOfflineMutation> {
  const db = await openOfflineDb()
  const record: QueuedOfflineMutation = {
    ...item,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    createdAt: Date.now(),
  }
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    tx.objectStore(STORE_NAME).put(record)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  db.close()
  return record
}

export async function getAllOfflineMutations(): Promise<QueuedOfflineMutation[]> {
  if (typeof indexedDB === 'undefined') return []
  const db = await openOfflineDb()
  const items = await new Promise<QueuedOfflineMutation[]>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly')
    const req = tx.objectStore(STORE_NAME).getAll()
    req.onsuccess = () => resolve((req.result as QueuedOfflineMutation[]) || [])
    req.onerror = () => reject(req.error)
  })
  db.close()
  return items.sort((a, b) => a.createdAt - b.createdAt)
}

export async function removeOfflineMutation(id: string): Promise<void> {
  const db = await openOfflineDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    tx.objectStore(STORE_NAME).delete(id)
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
