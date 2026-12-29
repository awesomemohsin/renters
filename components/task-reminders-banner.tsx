'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { Check, Clock, WifiOff, Zap } from 'lucide-react'
import { useLanguage } from '@/components/language-provider'
import { formatBillingMonth, formatRoomNumber } from '@/lib/utils'

type WifiDisconnectTask = {
  subscriberId: string
  roomNumber: number
  personName: string
  macRefs: string[]
}

type SubMeterTask = {
  billingMonth: string
  missing: number
  totalOccupied: number
}

const REMINDERS_CACHE_KEY = 'renters:task-reminders-cache'
const REMINDERS_CACHE_TTL_MS = 5 * 60 * 1000 // 5 minutes

export function TaskRemindersBanner() {
  const { lang } = useLanguage()
  const isBn = lang === 'bn'
  const [wifiTasks, setWifiTasks] = useState<WifiDisconnectTask[]>([])
  const [subMeterTask, setSubMeterTask] = useState<SubMeterTask | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const loadTasks = useCallback(async (force = false) => {
    try {
      if (!force && typeof sessionStorage !== 'undefined') {
        const raw = sessionStorage.getItem(REMINDERS_CACHE_KEY)
        if (raw) {
          const parsed = JSON.parse(raw) as {
            ts: number
            wifiDisconnectTasks?: WifiDisconnectTask[]
            subMeterTask?: SubMeterTask | null
          }
          if (Date.now() - parsed.ts < REMINDERS_CACHE_TTL_MS) {
            setWifiTasks(Array.isArray(parsed.wifiDisconnectTasks) ? parsed.wifiDisconnectTasks : [])
            setSubMeterTask(parsed.subMeterTask ?? null)
            return
          }
        }
      }
      const res = await fetch('/api/tasks/reminders')
      if (!res.ok) return
      const data = await res.json()
      const nextWifi = Array.isArray(data.wifiDisconnectTasks) ? data.wifiDisconnectTasks : []
      const nextMeter = data.subMeterTask ?? null
      setWifiTasks(nextWifi)
      setSubMeterTask(nextMeter)
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(
          REMINDERS_CACHE_KEY,
          JSON.stringify({ ts: Date.now(), wifiDisconnectTasks: nextWifi, subMeterTask: nextMeter }),
        )
      }
    } catch {
      // Ignore transient network errors
    }
  }, [])

  useEffect(() => {
    loadTasks(false)
    const onRefresh = () => {
      loadTasks(true)
    }
    window.addEventListener('renters:refresh-reminders', onRefresh)
    return () => window.removeEventListener('renters:refresh-reminders', onRefresh)
  }, [loadTasks])

  const handleWifiAction = async (
    subscriberId: string,
    action: 'confirm_wifi_disabled' | 'snooze_wifi_disabled',
  ) => {
    setBusyId(subscriberId)
    try {
      const res = await fetch('/api/tasks/reminders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, subscriberId }),
      })
      if (res.ok) {
        setWifiTasks((prev) => {
          const next = prev.filter((t) => t.subscriberId !== subscriberId)
          if (typeof sessionStorage !== 'undefined') {
            sessionStorage.setItem(
              REMINDERS_CACHE_KEY,
              JSON.stringify({ ts: Date.now(), wifiDisconnectTasks: next, subMeterTask }),
            )
          }
          return next
        })
      }
    } finally {
      setBusyId(null)
    }
  }

  if (wifiTasks.length === 0 && !subMeterTask) return null

  return (
    <div className="mx-auto max-w-7xl px-2.5 pt-2.5 sm:px-6 lg:px-8 space-y-2">
      {wifiTasks.map((task) => (
        <div
          key={task.subscriberId}
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-2xl border border-amber-300/90 bg-gradient-to-r from-amber-50 via-white to-orange-50/70 px-3 py-2.5 shadow-2xs"
        >
          <div className="flex items-start gap-2 min-w-0">
            <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <WifiOff className="size-3.5" />
            </span>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold text-slate-900 leading-snug">
                {isBn
                  ? `রুম ${formatRoomNumber(task.roomNumber)} · ${task.personName} — রাউটার থেকে ওয়াইফাই বন্ধ করেছেন কি?`
                  : `Room ${formatRoomNumber(task.roomNumber)} · ${task.personName} — Did you disable WiFi on the router?`}
              </p>
              {task.macRefs.length > 0 && (
                <p className="mt-0.5 text-[10.5px] font-mono font-semibold text-amber-800">
                  MAC: {task.macRefs.join(', ')}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={busyId === task.subscriberId}
              onClick={() => handleWifiAction(task.subscriberId, 'confirm_wifi_disabled')}
              className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <Check className="size-3" />
              {isBn ? 'বন্ধ করেছি' : 'Disabled'}
            </button>
            <button
              type="button"
              disabled={busyId === task.subscriberId}
              onClick={() => handleWifiAction(task.subscriberId, 'snooze_wifi_disabled')}
              className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-amber-900 hover:bg-amber-50 disabled:opacity-50"
            >
              <Clock className="size-3" />
              {isBn ? 'পরে মনে করান' : 'Remind Later'}
            </button>
          </div>
        </div>
      ))}

      {subMeterTask && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-50 via-white to-sky-50 px-3 py-2.5 shadow-2xs">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
              <Zap className="size-3.5" />
            </span>
            <p className="text-xs sm:text-sm font-bold text-slate-900 leading-snug">
              {isBn
                ? `${formatBillingMonth(subMeterTask.billingMonth)}-এর ${subMeterTask.missing}টি রুমের সাব-মিটার ইউনিট এখনো এন্ট্রি বাকি`
                : `${subMeterTask.missing} room sub-meter readings still pending for ${formatBillingMonth(subMeterTask.billingMonth)}`}
            </p>
          </div>
          <Link
            href="/utilities"
            scroll={false}
            className="shrink-0 rounded-xl bg-indigo-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-indigo-700"
          >
            {isBn ? 'ইউনিট দিন →' : 'Log Units →'}
          </Link>
        </div>
      )}
    </div>
  )
}
