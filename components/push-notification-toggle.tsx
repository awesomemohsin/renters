'use client'

import { useEffect, useState } from 'react'
import { Bell, BellOff, BellRing } from 'lucide-react'
import { useLanguage } from '@/components/language-provider'
import { urlBase64ToUint8Array } from '@/lib/offline-sync'

export function PushNotificationToggle({ compact = false }: { compact?: boolean }) {
  const { lang } = useLanguage()
  const isBn = lang === 'bn'
  const [supported, setSupported] = useState(false)
  const [subscribed, setSubscribed] = useState(false)
  const [endpoint, setEndpoint] = useState('')
  const [publicKey, setPublicKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [statusMsg, setStatusMsg] = useState('')

  useEffect(() => {
    const canPush =
      typeof window !== 'undefined' &&
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window
    setSupported(canPush)
    if (!canPush) return

    void (async () => {
      try {
        setPublicKey(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '')
        const reg = await navigator.serviceWorker.ready
        const existing = await reg.pushManager.getSubscription()
        const ep = existing?.endpoint || ''
        setEndpoint(ep)
        setSubscribed(Boolean(existing && Notification.permission === 'granted'))
      } catch {
        // ignore
      }
    })()
  }, [])

  const handleToggle = async () => {
    if (!supported || busy) return
    setBusy(true)
    setStatusMsg('')

    try {
      await navigator.serviceWorker.register('/sw.js').catch(() => {})
      const reg = await navigator.serviceWorker.ready
      if (subscribed) {
        const existing = await reg.pushManager.getSubscription()
        if (existing) {
          await fetch('/api/push/subscribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'unsubscribe', endpoint: existing.endpoint }),
          })
          await existing.unsubscribe()
        }
        setSubscribed(false)
        setEndpoint('')
        setStatusMsg(isBn ? 'রিমাইন্ডার বন্ধ করা হয়েছে।' : 'Reminders turned off.')
      } else {
        const perm = await Notification.requestPermission()
        if (perm !== 'granted') {
          setStatusMsg(
            isBn
              ? 'নোটিফিকেশন অনুমতি দেওয়া হয়নি। ফোনের সেটিংস থেকে Allow করুন।'
              : 'Notification permission denied. Please allow it in settings.',
          )
          return
        }
        let key = (publicKey || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '').trim()
        if (!key) {
          const cfgRes = await fetch('/api/push/subscribe', { cache: 'no-store' })
          if (cfgRes.ok) {
            const cfg = await cfgRes.json()
            key = String(cfg.publicKey || '').trim()
            if (key) setPublicKey(key)
          }
        }
        if (!key) {
          setStatusMsg(isBn ? 'VAPID কী সেট করা নেই।' : 'Push keys not configured.')
          return
        }

        // Clear any stale browser subscription (avoids InvalidStateError if VAPID key changed)
        const staleSub = await reg.pushManager.getSubscription()
        if (staleSub) {
          await staleSub.unsubscribe().catch(() => {})
        }

        const sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(key) as BufferSource,
        })
        const json = sub.toJSON()
        const res = await fetch('/api/push/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'subscribe', subscription: json }),
        })
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}))
          throw new Error(errJson.error || `Server error (${res.status})`)
        }
        setSubscribed(true)
        setEndpoint(sub.endpoint)
        setStatusMsg(isBn ? 'রিমাইন্ডার চালু হয়েছে!' : 'Reminders enabled!')
      }
    } catch (err: unknown) {
      const detail = err instanceof Error ? err.message : ''
      setStatusMsg(
        isBn
          ? `চালু করতে সমস্যা হয়েছে${detail ? `: ${detail}` : '। আবার চেষ্টা করুন।'}`
          : `Unable to update notifications${detail ? `: ${detail}` : '.'}`,
      )
    } finally {
      setBusy(false)
    }
  }

  const handleTest = async () => {
    if (busy || !subscribed) return
    setBusy(true)
    setStatusMsg('')
    try {
      const res = await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'test', endpoint }),
      })
      if (res.ok) {
        setStatusMsg(isBn ? 'টেস্ট নোটিফিকেশন পাঠানো হয়েছে!' : 'Test notification sent!')
      } else {
        setStatusMsg(isBn ? 'টেস্ট পাঠানো যায়নি।' : 'Failed to send test.')
      }
    } catch {
      setStatusMsg(isBn ? 'নেটওয়ার্ক সমস্যা।' : 'Network error.')
    } finally {
      setBusy(false)
    }
  }

  if (!supported) return null

  return (
    <div
      className={`rounded-2xl border ${
        subscribed
          ? 'border-emerald-200/80 bg-emerald-50/60'
          : 'border-indigo-200/80 bg-indigo-50/50'
      } ${compact ? 'p-2.5' : 'p-3'}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={`flex size-8 items-center justify-center rounded-xl shrink-0 ${
              subscribed ? 'bg-emerald-100 text-emerald-700' : 'bg-indigo-100 text-indigo-700'
            }`}
          >
            {subscribed ? <BellRing className="size-4" /> : <Bell className="size-4" />}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900 truncate">
              {isBn ? 'মাসিক রিমাইন্ডার নোটিফিকেশন' : 'Monthly Reminder Alerts'}
            </p>
            <p className="text-[10px] text-slate-500 truncate">
              {isBn
                ? '১২-১৫ ওয়াইফাই • ২০-২২ মেইন বিল • ৩০/৩১ রিডিং'
                : '12-15 WiFi • 20-22 Main Bill • 30/31 Readings'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {subscribed && (
            <button
              type="button"
              disabled={busy}
              onClick={handleTest}
              className="rounded-xl border border-emerald-200 bg-white px-2 py-1 text-[10px] font-bold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
            >
              {isBn ? 'টেস্ট' : 'Test'}
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={handleToggle}
            className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-[11px] font-bold transition disabled:opacity-50 ${
              subscribed
                ? 'border border-rose-200 bg-white text-rose-700 hover:bg-rose-50'
                : 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-xs hover:opacity-95'
            }`}
          >
            {subscribed ? <BellOff className="size-3" /> : <Bell className="size-3" />}
            {subscribed
              ? isBn
                ? 'বন্ধ'
                : 'Off'
              : isBn
                ? 'চালু'
                : 'Enable'}
          </button>
        </div>
      </div>

      {statusMsg && (
        <p className="mt-1.5 text-[10px] font-semibold text-slate-600">{statusMsg}</p>
      )}
    </div>
  )
}
