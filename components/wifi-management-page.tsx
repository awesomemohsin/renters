'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Calendar,
  CheckCircle2,
  Cpu,
  CreditCard,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react'
import { useLanguage } from '@/components/language-provider'
import { PageLoadingOverlay } from '@/components/page-loading-overlay'
import { UnsavedChangesDialog } from '@/components/unsaved-changes-dialog'
import { Button } from '@/components/ui/button'
import { formatBillingMonth, formatCurrency, formatRoomNumber } from '@/lib/utils'

type DeviceRef = {
  label: string
  macRef: string
}

type WiFiSubscriberItem = {
  _id: string
  roomNumber: number
  floor: number
  personName: string
  phone: string
  monthlyCharge: number
  currentPlanCharge?: number
  initialDue?: number
  deviceCount: number
  devices: DeviceRef[]
  status: 'active' | 'inactive'
  notes: string
  previousDue?: number
  previousAdvance?: number
  monthCharge?: number
  totalPayable?: number
  paidForMonth: number
  adjustedForMonth?: number
  dueForMonth: number
  paymentStatus: 'paid' | 'partial' | 'unpaid'
}

type WiFiWorkspaceResponse = {
  month: string
  summary: {
    totalActiveUsers: number
    totalDevices: number
    totalMonthlyBilled: number
    totalCollected: number
    totalDue: number
  }
  subscribers: WiFiSubscriberItem[]
  roomResidents?: Record<string, { fullName: string; nickname: string; phone: string }>
}

const ALL_ROOMS = Array.from({ length: 26 }, (_, i) => i + 1)

export function WiFiManagementPage() {
  const { lang } = useLanguage()
  const [selectedMonth, setSelectedMonth] = useState(() => new Date().toISOString().slice(0, 7))
  const [data, setData] = useState<WiFiWorkspaceResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  // Filters
  const [floorFilter, setFloorFilter] = useState(0)
  const [statusFilter, setStatusFilter] = useState<'all' | 'due' | 'paid'>('all')
  const [search, setSearch] = useState('')

  // Add / Edit WiFi User Modal
  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [roomNumber, setRoomNumber] = useState('1')
  const [personName, setPersonName] = useState('')
  const [phone, setPhone] = useState('')
  const [monthlyCharge, setMonthlyCharge] = useState('')
  const [initialDue, setInitialDue] = useState('')
  const [phoneDevices, setPhoneDevices] = useState(1)
  const [tvDevices, setTvDevices] = useState(0)
  const [devices, setDevices] = useState<DeviceRef[]>([{ label: 'Phone 1', macRef: '' }])
  const [userStatus, setUserStatus] = useState<'active' | 'inactive'>('active')
  const [notes, setNotes] = useState('')
  const [savingUser, setSavingUser] = useState(false)
  const [formError, setFormError] = useState('')

  // Disable / Re-enable WiFi Modal
  const [disableTarget, setDisableTarget] = useState<WiFiSubscriberItem | null>(null)
  const [disabling, setDisabling] = useState(false)

  // Standalone WiFi Bill Collection Modal (per card)
  const [payTarget, setPayTarget] = useState<WiFiSubscriberItem | null>(null)
  const [payAmount, setPayAmount] = useState('')
  const [payRemainingAction, setPayRemainingAction] = useState<'due' | 'adjustment'>('due')
  const [payMethod, setPayMethod] = useState<'Cash' | 'bKash' | 'Nagad' | 'Bank'>('Cash')
  const [payDate, setPayDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [payNotes, setPayNotes] = useState('')
  const [savingPay, setSavingPay] = useState(false)
  const [payError, setPayError] = useState('')

  // Fast Top Quick Collect WiFi Bill Modal (room/user chips like Dashboard)
  const [quickCollectOpen, setQuickCollectOpen] = useState(false)
  const [qcFloor, setQcFloor] = useState(0)
  const [qcDueOnly, setQcDueOnly] = useState(true)
  const [qcSelectedId, setQcSelectedId] = useState('')
  const [qcAmount, setQcAmount] = useState('')
  const [qcRemainingAction, setQcRemainingAction] = useState<'due' | 'adjustment'>('due')
  const [qcMethod, setQcMethod] = useState<'Cash' | 'bKash' | 'Nagad' | 'Bank'>('Cash')
  const [qcDate, setQcDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [qcNotes, setQcNotes] = useState('')
  const [qcSaving, setQcSaving] = useState(false)
  const [qcError, setQcError] = useState('')
  const qcAmountRef = useRef<HTMLInputElement>(null)
  const [wifiUnsavedAction, setWifiUnsavedAction] = useState<{
    source: 'quick' | 'card'
    amount: string
    proceed: () => void
  } | null>(null)

  const hasUnsavedWifi =
    (quickCollectOpen && qcAmount.trim() !== '' && Number(qcAmount) > 0 && !qcSaving) ||
    (Boolean(payTarget) && payAmount.trim() !== '' && Number(payAmount) > 0 && !savingPay)

  useEffect(() => {
    if (!hasUnsavedWifi) return
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [hasUnsavedWifi])

  const requestCloseQuickCollect = () => {
    if (qcAmount.trim() !== '' && Number(qcAmount) > 0 && !qcSaving) {
      setWifiUnsavedAction({
        source: 'quick',
        amount: qcAmount,
        proceed: () => {
          setQcAmount('')
          setQuickCollectOpen(false)
        },
      })
      return
    }
    setQuickCollectOpen(false)
  }

  const requestClosePayCard = () => {
    if (payAmount.trim() !== '' && Number(payAmount) > 0 && !savingPay) {
      setWifiUnsavedAction({
        source: 'card',
        amount: payAmount,
        proceed: () => {
          setPayAmount('')
          setPayTarget(null)
        },
      })
      return
    }
    setPayTarget(null)
  }

  const openQuickCollectModal = () => {
    // Include active users AND discontinued users who still have unpaid dues
    const subs = (data?.subscribers ?? []).filter(
      (s) => s.status === 'active' || s.dueForMonth > 0,
    )
    const dueSubs = subs.filter((s) => s.dueForMonth > 0)
    const initialList = dueSubs.length > 0 ? dueSubs : subs
    setQcFloor(0)
    setQcDueOnly(dueSubs.length > 0)
    setQcSelectedId(initialList[0]?._id ?? '')
    setQcAmount('') // Always blank for easy partial payments
    setQcRemainingAction('due')
    setQcMethod('Cash')
    setQcDate(new Date().toISOString().slice(0, 10))
    setQcNotes('')
    setQcError('')
    setQuickCollectOpen(true)
    if (initialList[0]) {
      setTimeout(() => qcAmountRef.current?.focus(), 80)
    }
  }

  const selectQcSubscriber = (sub: WiFiSubscriberItem) => {
    if (sub._id === qcSelectedId) return
    if (qcAmount.trim() !== '' && Number(qcAmount) > 0 && !qcSaving) {
      setWifiUnsavedAction({
        source: 'quick',
        amount: qcAmount,
        proceed: () => {
          setQcSelectedId(sub._id)
          setQcAmount('')
          setQcError('')
          setTimeout(() => qcAmountRef.current?.focus(), 60)
        },
      })
      return
    }
    setQcSelectedId(sub._id)
    setQcAmount('')
    setQcError('')
    setTimeout(() => qcAmountRef.current?.focus(), 60)
  }

  const handleQuickCollectSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const target = (data?.subscribers ?? []).find((s) => s._id === qcSelectedId)
    if (!target) return
    const amt = Number(qcAmount)
    if (!qcAmount || Number.isNaN(amt) || amt <= 0) {
      setQcError(lang === 'bn' ? 'সঠিক টাকার পরিমাণ লিখুন।' : 'Enter a valid amount.')
      return
    }
    setQcSaving(true)
    setQcError('')
    try {
      const res = await fetch('/api/wifi/subscribers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'collect_payment',
          id: target._id,
          billingMonth: selectedMonth,
          amount: amt,
          method: qcMethod,
          paidDate: qcDate,
          notes: qcNotes.trim(),
          remainingAction: qcRemainingAction,
        }),
      })
      const json = await res.json()
      if (!res.ok) {
        setQcError(json.error || 'Failed to record WiFi payment.')
      } else {
        setNotice(
          lang === 'bn'
            ? `${target.personName} (রুম ${formatRoomNumber(target.roomNumber)})-এর ৳${amt.toLocaleString()} ওয়াইফাই বিল জমা হয়েছে!`
            : `Collected ৳${amt.toLocaleString()} WiFi bill from ${target.personName}!`,
        )
        setQuickCollectOpen(false)
        await loadData(selectedMonth)
      }
    } finally {
      setQcSaving(false)
    }
  }

  const loadData = useCallback(async (month = selectedMonth) => {
    try {
      setLoading(true)
      setError('')
      const res = await fetch(`/api/wifi/subscribers?month=${encodeURIComponent(month)}`)
      const json = await res.json()
      if (!res.ok) {
        setError(json.error || 'Unable to load WiFi records.')
      } else {
        setData(json)
      }
    } catch {
      setError('Unable to load WiFi records.')
    } finally {
      setLoading(false)
    }
  }, [selectedMonth])

  useEffect(() => {
    loadData(selectedMonth)
  }, [selectedMonth, loadData])

  const syncPhoneTvDevices = (nextPhone: number, nextTv: number) => {
    const p = Math.max(0, Math.min(10, nextPhone))
    const t = Math.max(0, Math.min(5, nextTv))
    // Keep at least 1 total device
    if (p + t < 1) return
    setPhoneDevices(p)
    setTvDevices(t)
    setDevices((prev) => {
      const prevPhones = prev.filter((d) => !d.label.toLowerCase().startsWith('tv'))
      const prevTvs = prev.filter((d) => d.label.toLowerCase().startsWith('tv'))
      const next: DeviceRef[] = []
      for (let i = 0; i < p; i++) {
        next.push({ label: `Phone ${i + 1}`, macRef: prevPhones[i]?.macRef ?? '' })
      }
      for (let i = 0; i < t; i++) {
        next.push({ label: `TV ${i + 1}`, macRef: prevTvs[i]?.macRef ?? '' })
      }
      return next
    })
  }

  const applyRoomAutoFill = (nextRoom: string, isAdding: boolean) => {
    setRoomNumber(nextRoom)
    if (!isAdding) return
    const res = data?.roomResidents?.[nextRoom]
    if (res) {
      setPersonName(res.nickname || res.fullName)
      setPhone(res.phone || '')
    } else {
      setPersonName('')
      setPhone('')
    }
  }

  const openAddModal = () => {
    setEditingId(null)
    const firstOccupied =
      ALL_ROOMS.find((rn) => Boolean(data?.roomResidents?.[String(rn)])) ?? 1
    const initRoom = String(firstOccupied)
    setRoomNumber(initRoom)
    const res = data?.roomResidents?.[initRoom]
    setPersonName(res ? res.nickname || res.fullName : '')
    setPhone(res?.phone || '')
    setMonthlyCharge('')
    setInitialDue('')
    setPhoneDevices(1)
    setTvDevices(0)
    setDevices([{ label: 'Phone 1', macRef: '' }])
    setUserStatus('active')
    setNotes('')
    setFormError('')
    setFormOpen(true)
  }

  const openEditModal = (sub: WiFiSubscriberItem) => {
    setEditingId(sub._id)
    setRoomNumber(String(sub.roomNumber))
    setPersonName(sub.personName)
    setPhone(sub.phone || '')
    setMonthlyCharge(String(sub.currentPlanCharge ?? sub.monthlyCharge))
    setInitialDue(sub.initialDue ? String(sub.initialDue) : '')
    const existingDevs = sub.devices ?? []
    const existingTvs = existingDevs.filter((d) => d.label.toLowerCase().startsWith('tv'))
    const existingPhones = existingDevs.filter((d) => !d.label.toLowerCase().startsWith('tv'))
    const tCnt = existingTvs.length
    const pCnt = Math.max(tCnt === 0 ? 1 : 0, existingPhones.length || (sub.deviceCount || 1) - tCnt)
    setPhoneDevices(pCnt)
    setTvDevices(tCnt)
    const list: DeviceRef[] = []
    for (let i = 0; i < pCnt; i++) {
      list.push({ label: `Phone ${i + 1}`, macRef: existingPhones[i]?.macRef ?? '' })
    }
    for (let i = 0; i < tCnt; i++) {
      list.push({ label: `TV ${i + 1}`, macRef: existingTvs[i]?.macRef ?? '' })
    }
    setDevices(list)
    setUserStatus(sub.status)
    setNotes(sub.notes || '')
    setFormError('')
    setFormOpen(true)
  }

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError('')
    setSavingUser(true)
    try {
      const res = await fetch('/api/wifi/subscribers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: editingId ? 'update' : 'add',
          id: editingId ?? undefined,
          roomNumber: Number(roomNumber),
          personName: personName.trim(),
          phone: phone.trim(),
          monthlyCharge: Number(monthlyCharge || 0),
          initialDue: Math.max(0, Number(initialDue || 0)),
          deviceCount: Math.max(1, phoneDevices + tvDevices),
          devices,
          status: userStatus,
          notes: notes.trim(),
          effectiveMonth: selectedMonth,
        }),
      })
      const json = await res.json()
      if (!res.ok) {
        setFormError(json.error || 'Failed to save WiFi user.')
      } else {
        setFormOpen(false)
        setNotice(
          editingId
            ? lang === 'bn'
              ? 'ওয়াইফাই তথ্য আপডেট হয়েছে।'
              : 'WiFi user updated.'
            : lang === 'bn'
              ? 'নতুন ওয়াইফাই ইউজার যোগ হয়েছে!'
              : 'New WiFi user added!',
        )
        await loadData(selectedMonth)
      }
    } finally {
      setSavingUser(false)
    }
  }

  const handleDeleteUser = async (sub: WiFiSubscriberItem) => {
    const ok = window.confirm(
      lang === 'bn'
        ? `${sub.personName} (রুম ${formatRoomNumber(sub.roomNumber)}) কে ওয়াইফাই তালিকা থেকে মুছে ফেলবেন?`
        : `Remove ${sub.personName} (Room ${formatRoomNumber(sub.roomNumber)}) from WiFi list?`,
    )
    if (!ok) return
    const res = await fetch('/api/wifi/subscribers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete', id: sub._id }),
    })
    if (res.ok) {
      await loadData(selectedMonth)
    }
  }

  const handleDisableUser = async (includeCurrentMonth: boolean) => {
    if (!disableTarget || disabling) return
    setDisabling(true)
    setError('')
    try {
      const res = await fetch('/api/wifi/subscribers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'disable',
          id: disableTarget._id,
          billingMonth: selectedMonth,
          includeCurrentMonth,
        }),
      })
      const json = await res.json()
      if (!res.ok) {
        setError(json.error || (lang === 'bn' ? 'ওয়াইফাই বন্ধ করা যায়নি।' : 'Failed to disable WiFi.'))
      } else {
        setNotice(
          lang === 'bn'
            ? `${disableTarget.personName}-এর ওয়াইফাই বন্ধ করা হয়েছে (${includeCurrentMonth ? 'এই মাসের বিলসহ' : 'এই মাসের বিল বাদ দিয়ে'})। পূর্বের বকেয়া পরিশোধ না হওয়া পর্যন্ত থাকবে।`
            : `Disabled WiFi for ${disableTarget.personName} (${includeCurrentMonth ? 'with this month bill' : 'skipping this month bill'}).`,
        )
        setDisableTarget(null)
        await loadData(selectedMonth)
        window.dispatchEvent(new Event('renters:refresh-reminders'))
      }
    } finally {
      setDisabling(false)
    }
  }

  const handleEnableUser = async (sub: WiFiSubscriberItem) => {
    const ok = window.confirm(
      lang === 'bn'
        ? `${sub.personName} (রুম ${formatRoomNumber(sub.roomNumber)})-এর ওয়াইফাই আবার চালু করবেন (${formatBillingMonth(selectedMonth)} থেকে)?`
        : `Re-enable WiFi for ${sub.personName} (Room ${formatRoomNumber(sub.roomNumber)}) from ${formatBillingMonth(selectedMonth)}?`,
    )
    if (!ok) return
    const res = await fetch('/api/wifi/subscribers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'enable',
        id: sub._id,
        billingMonth: selectedMonth,
      }),
    })
    if (res.ok) {
      setNotice(
        lang === 'bn'
          ? `${sub.personName}-এর ওয়াইফাই আবার চালু হয়েছে!`
          : `Re-enabled WiFi for ${sub.personName}!`,
      )
      await loadData(selectedMonth)
      window.dispatchEvent(new Event('renters:refresh-reminders'))
    }
  }

  const openPayModal = (sub: WiFiSubscriberItem) => {
    setPayTarget(sub)
    setPayAmount('') // Always blank so partial payments are effortless
    setPayRemainingAction('due')
    setPayMethod('Cash')
    setPayDate(new Date().toISOString().slice(0, 10))
    setPayNotes('')
    setPayError('')
  }

  const handleCollectPayment = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!payTarget) return
    const amt = Number(payAmount)
    if (!payAmount || Number.isNaN(amt) || amt <= 0) {
      setPayError(lang === 'bn' ? 'সঠিক টাকার পরিমাণ লিখুন।' : 'Enter a valid amount.')
      return
    }
    setSavingPay(true)
    setPayError('')
    try {
      const res = await fetch('/api/wifi/subscribers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'collect_payment',
          id: payTarget._id,
          billingMonth: selectedMonth,
          amount: amt,
          method: payMethod,
          paidDate: payDate,
          notes: payNotes.trim(),
          remainingAction: payRemainingAction,
        }),
      })
      const json = await res.json()
      if (!res.ok) {
        setPayError(json.error || 'Failed to record WiFi payment.')
      } else {
        setPayTarget(null)
        setNotice(
          lang === 'bn'
            ? `${payTarget.personName}-এর ৳${amt.toLocaleString()} ওয়াইফাই বিল জমা হয়েছে!`
            : `Collected ৳${amt.toLocaleString()} WiFi bill from ${payTarget.personName}!`,
        )
        await loadData(selectedMonth)
      }
    } finally {
      setSavingPay(false)
    }
  }

  const filtered = useMemo(() => {
    const list = data?.subscribers ?? []
    const q = search.trim().toLowerCase()
    return list.filter((sub) => {
      if (floorFilter !== 0 && sub.floor !== floorFilter) return false
      if (statusFilter === 'due' && sub.dueForMonth <= 0) return false
      if (statusFilter === 'paid' && sub.dueForMonth > 0) return false
      if (!q) return true
      const macs = sub.devices.map((d) => d.macRef.toLowerCase()).join(' ')
      return (
        sub.personName.toLowerCase().includes(q) ||
        sub.phone.includes(q) ||
        `room ${sub.roomNumber} ${formatRoomNumber(sub.roomNumber)}`.includes(q) ||
        macs.includes(q)
      )
    })
  }, [data, floorFilter, statusFilter, search])

  const summary = data?.summary ?? {
    totalActiveUsers: 0,
    totalDevices: 0,
    totalMonthlyBilled: 0,
    totalCollected: 0,
    totalDue: 0,
  }

  if (loading && !data) {
    return <PageLoadingOverlay />
  }

  return (
    <main className="mx-auto max-w-7xl px-2.5 py-3 sm:px-6 sm:py-8 lg:px-8">
      {loading && <PageLoadingOverlay />}
      {/* Header + Month Picker + Add WiFi User Button */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div>
          <h2 className="text-base sm:text-2xl lg:text-3xl font-extrabold tracking-tight bg-gradient-to-r from-sky-700 via-indigo-700 to-violet-700 bg-clip-text text-transparent">
            {lang === 'bn' ? 'ওয়াইফাই ও ডিভাইস' : 'WiFi & Devices'}
          </h2>
          <p className="hidden sm:block text-xs sm:text-sm text-slate-500 mt-0.5">
            {lang === 'bn'
              ? 'রুম অনুযায়ী ওয়াইফাই ইউজার, ডিভাইস, MAC রেফারেন্স ও মাসিক বিল পরিচালনা করুন।'
              : 'Manage WiFi users by room, device counts, MAC references, and monthly bills.'}
          </p>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <div className="flex items-center gap-1 rounded-xl border border-sky-200 bg-white px-2 py-1 shadow-2xs">
            <Calendar className="size-3.5 text-sky-600 shrink-0" />
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
              className="bg-transparent text-xs font-bold text-slate-800 focus:outline-none"
            />
          </div>
          <Button size="sm" onClick={openAddModal} className="hidden sm:inline-flex h-9 px-3 text-sm">
            <Plus className="size-3.5" />
            {lang === 'bn' ? 'নতুন ইউজার' : 'Add User'}
          </Button>
          <button
            type="button"
            onClick={() => loadData(selectedMonth)}
            aria-label="Refresh WiFi"
            className="flex size-8 sm:size-9 items-center justify-center rounded-xl border border-sky-200 bg-white text-sky-600 hover:bg-sky-50 shrink-0"
          >
            <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {notice && (
        <div className="mt-2.5 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="size-3.5" /> {notice}
          </span>
          <button type="button" onClick={() => setNotice('')} className="text-emerald-700 hover:text-emerald-950">
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div className="mt-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}

      {/* Fast 1-Tap Quick Actions for WiFi */}
      <section aria-label="Quick WiFi actions" className="mt-2.5 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={openQuickCollectModal}
          className="flex items-center justify-center gap-2 rounded-2xl border border-sky-200/90 bg-gradient-to-br from-sky-50 via-white to-indigo-50 px-3 py-2.5 shadow-2xs transition-all hover:shadow-md hover:-translate-y-0.5 active:scale-[0.99]"
        >
          <span className="flex size-8 sm:size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white shadow-sm shadow-sky-500/25">
            <CreditCard className="size-4" />
          </span>
          <span className="text-left min-w-0">
            <span className="block text-xs sm:text-sm font-bold text-slate-900 leading-tight">
              {lang === 'bn' ? 'ওয়াইফাই বিল নিন' : 'Collect WiFi Bill'}
            </span>
            <span className="block text-[10.5px] sm:text-xs font-medium text-sky-700/80">
              {lang === 'bn' ? `বকেয়া: ${formatCurrency(summary.totalDue)}` : `Due: ${formatCurrency(summary.totalDue)}`}
            </span>
          </span>
        </button>

        <button
          type="button"
          onClick={openAddModal}
          className="flex items-center justify-center gap-2 rounded-2xl border border-emerald-200/90 bg-gradient-to-br from-emerald-50 via-white to-teal-50 px-2.5 sm:px-3 py-2.5 shadow-2xs transition-all hover:shadow-md hover:-translate-y-0.5 active:scale-[0.99]"
        >
          <span className="flex size-8 sm:size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm shadow-emerald-500/25">
            <Plus className="size-4" />
          </span>
          <span className="text-left min-w-0">
            <span className="block text-xs sm:text-sm font-bold text-slate-900 leading-tight">
              {lang === 'bn' ? 'নতুন ইউজার' : 'Add User'}
            </span>
            <span className="block text-[10.5px] sm:text-xs font-medium text-emerald-700/80">
              {summary.totalActiveUsers} {lang === 'bn' ? 'জন চালু' : 'active'}
            </span>
          </span>
        </button>
      </section>

      {/* Colorful 2x2 KPI Strip */}
      <section className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3.5">
        <div className="flex items-center gap-2.5 sm:block rounded-2xl border border-sky-200/80 bg-gradient-to-br from-white to-sky-50/70 px-3 py-2 sm:p-4 shadow-2xs">
          <div className="flex size-8 items-center justify-center rounded-xl bg-sky-100 text-sky-700 shrink-0 sm:mb-1.5">
            <Users className="size-4" />
          </div>
          <div>
            <p className="text-[11px] sm:text-xs font-semibold text-sky-800/80">
              {lang === 'bn' ? 'ওয়াইফাই ইউজার' : 'WiFi Users'}
            </p>
            <p className="text-base sm:text-2xl font-extrabold text-slate-900">{summary.totalActiveUsers}</p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 sm:block rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-white to-indigo-50/70 px-3 py-2 sm:p-4 shadow-2xs">
          <div className="flex size-8 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700 shrink-0 sm:mb-1.5">
            <Cpu className="size-4" />
          </div>
          <div>
            <p className="text-[11px] sm:text-xs font-semibold text-indigo-800/80">
              {lang === 'bn' ? 'মোট ডিভাইস' : 'Total Devices'}
            </p>
            <p className="text-base sm:text-2xl font-extrabold text-slate-900">{summary.totalDevices}</p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 sm:block rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-white to-emerald-50/70 px-3 py-2 sm:p-4 shadow-2xs">
          <div className="flex size-8 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 shrink-0 sm:mb-1.5">
            <CheckCircle2 className="size-4" />
          </div>
          <div>
            <p className="text-[11px] sm:text-xs font-semibold text-emerald-800/80">
              {lang === 'bn' ? 'ওয়াইফাই আদায়' : 'Collected'}
            </p>
            <p className="text-base sm:text-2xl font-extrabold text-emerald-700">
              {formatCurrency(summary.totalCollected)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 sm:block rounded-2xl border border-rose-200/80 bg-gradient-to-br from-white to-rose-50/70 px-3 py-2 sm:p-4 shadow-2xs">
          <div className="flex size-8 items-center justify-center rounded-xl bg-rose-100 text-rose-600 shrink-0 sm:mb-1.5">
            <Wifi className="size-4" />
          </div>
          <div>
            <p className="text-[11px] sm:text-xs font-semibold text-rose-800/80">
              {lang === 'bn' ? 'ওয়াইফাই বকেয়া' : 'WiFi Due'}
            </p>
            <p className="text-base sm:text-2xl font-extrabold text-rose-600">
              {formatCurrency(summary.totalDue)}
            </p>
          </div>
        </div>
      </section>

      {/* Zero-Scroll Floor Pills + Search */}
      <div className="mt-3 space-y-2 sm:space-y-0 sm:flex sm:items-center sm:justify-between gap-2">
        <div className="grid grid-cols-6 sm:flex gap-1 sm:gap-1.5">
          {[0, 1, 2, 3, 4, 5].map((fl) => (
            <button
              key={fl}
              type="button"
              onClick={() => setFloorFilter(fl)}
              className={`rounded-full px-1 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-semibold text-center whitespace-nowrap transition ${
                floorFilter === fl
                  ? 'bg-gradient-to-r from-sky-500 to-indigo-600 text-white shadow-xs'
                  : 'bg-white border border-sky-100 text-slate-600 hover:bg-sky-50'
              }`}
            >
              {fl === 0 ? (lang === 'bn' ? 'সব' : 'All') : lang === 'bn' ? `${fl} তলা` : `F${fl}`}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <div className="relative flex-1 sm:w-56">
            <Search className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-sky-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={lang === 'bn' ? 'রুম, নাম বা MAC (fc-ed)...' : 'Room, name, or MAC (fc-ed)...'}
              className="h-8 w-full rounded-full border border-sky-100 bg-white pl-7 pr-3 text-xs focus:border-sky-500 focus:outline-none"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="h-8 rounded-full border border-sky-100 bg-white px-2.5 text-xs font-semibold text-slate-700 shrink-0"
          >
            <option value="all">{lang === 'bn' ? 'সব' : 'All'}</option>
            <option value="due">{lang === 'bn' ? 'বাকি' : 'Due'}</option>
            <option value="paid">{lang === 'bn' ? 'পরিশোধিত' : 'Paid'}</option>
          </select>
        </div>
      </div>

      {/* WiFi Subscriber Cards Grid (Zero Side-Scrolling) */}
      <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3.5">
        {filtered.map((sub) => (
          <article
            key={sub._id}
            className={`rounded-2xl border p-3 sm:p-4 shadow-2xs transition hover:shadow-md ${
              sub.status === 'inactive'
                ? 'border-slate-200 bg-slate-50/75'
                : sub.dueForMonth > 0
                  ? 'border-rose-200/80 bg-gradient-to-b from-white to-rose-50/25'
                  : 'border-sky-200/80 bg-gradient-to-b from-white to-sky-50/25'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`rounded-lg px-2 py-0.5 text-xs font-extrabold text-white ${
                    sub.status === 'inactive'
                      ? 'bg-slate-500'
                      : 'bg-gradient-to-br from-sky-500 to-indigo-600'
                  }`}>
                    {lang === 'bn' ? `রুম ${formatRoomNumber(sub.roomNumber)}` : `Room ${formatRoomNumber(sub.roomNumber)}`}
                  </span>
                  <span className="text-[11px] font-semibold text-slate-400">F{sub.floor}</span>
                  {sub.status === 'inactive' && (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-slate-200/90 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                      <WifiOff className="size-2.5" />
                      {lang === 'bn' ? 'বন্ধ' : 'Disabled'}
                    </span>
                  )}
                </div>
                <h3 className="mt-1 text-sm font-bold text-slate-900">{sub.personName}</h3>
                {sub.phone && <p className="text-[11px] font-mono text-slate-400">{sub.phone}</p>}
              </div>

              <span
                className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold border shrink-0 ${
                  sub.paymentStatus === 'paid'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : sub.paymentStatus === 'partial'
                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                      : 'bg-rose-50 text-rose-700 border-rose-200'
                }`}
              >
                {sub.paymentStatus === 'paid'
                  ? lang === 'bn'
                    ? 'পরিশোধিত'
                    : 'Paid'
                  : `${lang === 'bn' ? 'বাকি' : 'Due'} ${formatCurrency(sub.dueForMonth)}`}
              </span>
            </div>

            {/* Devices & Optional MAC References */}
            <div className="mt-2.5 rounded-xl bg-slate-50/80 border border-slate-100 p-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-600 flex items-center gap-1">
                  <Cpu className="size-3 text-sky-500" />
                  {sub.deviceCount} {lang === 'bn' ? 'টি ডিভাইস' : sub.deviceCount === 1 ? 'device' : 'devices'}
                </span>
                <span className="font-bold text-slate-900">
                  {sub.status === 'inactive' && (sub.monthCharge ?? 0) === 0
                    ? lang === 'bn'
                      ? 'এই মাসে ৳0'
                      : '৳0 this mo'
                    : `${formatCurrency(sub.monthCharge ?? sub.monthlyCharge)}/${lang === 'bn' ? 'মাস' : 'mo'}`}
                </span>
              </div>
              {(sub.previousDue ?? 0) > 0 && (
                <div className="mt-1 flex items-center justify-between text-[10.5px] font-semibold text-rose-600">
                  <span>{lang === 'bn' ? 'পূর্বের বকেয়া:' : 'Previous due:'}</span>
                  <span>{formatCurrency(sub.previousDue ?? 0)}</span>
                </div>
              )}
              {sub.devices.some((d) => d.macRef) && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {sub.devices
                    .filter((d) => d.macRef)
                    .map((d, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center rounded-md bg-white border border-sky-200 px-1.5 py-0.5 text-[10.5px] font-mono font-bold text-sky-800"
                      >
                        {d.macRef}
                      </span>
                    ))}
                </div>
              )}
            </div>

            {/* Action Row */}
            <div className="mt-2.5 flex items-center justify-between gap-1.5 pt-2 border-t border-slate-100">
              <div className="text-[11px] text-slate-500">
                {lang === 'bn' ? 'জমা:' : 'Paid:'}{' '}
                <span className="font-bold text-emerald-700">{formatCurrency(sub.paidForMonth)}</span>
              </div>
              <div className="flex items-center gap-1">
                {sub.dueForMonth > 0 && (
                  <Button size="xs" onClick={() => openPayModal(sub)} className="h-7 px-2.5 text-[11px]">
                    <CreditCard className="size-3" />
                    {lang === 'bn' ? 'বিল নিন' : 'Collect'}
                  </Button>
                )}
                {sub.status === 'active' ? (
                  <Button
                    size="icon-xs"
                    variant="outline"
                    onClick={() => setDisableTarget(sub)}
                    title={lang === 'bn' ? 'ওয়াইফাই বন্ধ করুন' : 'Disable WiFi'}
                    aria-label="Disable WiFi"
                    className="border-amber-200 text-amber-700 hover:bg-amber-50"
                  >
                    <WifiOff className="size-3" />
                  </Button>
                ) : (
                  <Button
                    size="icon-xs"
                    variant="outline"
                    onClick={() => handleEnableUser(sub)}
                    title={lang === 'bn' ? 'আবার চালু করুন' : 'Re-enable WiFi'}
                    aria-label="Re-enable WiFi"
                    className="border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                  >
                    <Wifi className="size-3" />
                  </Button>
                )}
                <Button size="icon-xs" variant="outline" onClick={() => openEditModal(sub)} aria-label="Edit">
                  <Pencil className="size-3" />
                </Button>
                <Button size="icon-xs" variant="destructive" onClick={() => handleDeleteUser(sub)} aria-label="Delete">
                  <Trash2 className="size-3" />
                </Button>
              </div>
            </div>
          </article>
        ))}

        {!loading && filtered.length === 0 && (
          <div className="col-span-full rounded-2xl border border-dashed border-sky-200 bg-white py-10 text-center">
            <Wifi className="mx-auto size-8 text-sky-300" />
            <p className="mt-2 text-xs sm:text-sm font-semibold text-slate-600">
              {lang === 'bn' ? 'কোনো ওয়াইফাই ইউজার যোগ করা হয়নি।' : 'No WiFi users yet.'}
            </p>
            <Button size="sm" onClick={openAddModal} className="mt-3">
              <Plus className="size-3.5" />
              {lang === 'bn' ? 'প্রথম ওয়াইফাই ইউজার যোগ করুন' : 'Add First WiFi User'}
            </Button>
          </div>
        )}
      </div>

      {/* ADD / EDIT WIFI USER MODAL (2-Column Compact on Mobile) */}
      {formOpen && (
        <div
          onClick={() => setFormOpen(false)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/45 backdrop-blur-xs p-2 sm:p-4"
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-4 sm:p-6 shadow-2xl border border-sky-100"
          >
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-950">
                {editingId
                  ? lang === 'bn'
                    ? 'ওয়াইফাই ইউজার এডিট করুন'
                    : 'Edit WiFi User'
                  : lang === 'bn'
                    ? 'নতুন ওয়াইফাই ইউজার যোগ করুন'
                    : 'Add WiFi User'}
              </h3>
              <Button variant="ghost" size="icon-sm" onClick={() => setFormOpen(false)}>
                <X className="size-4" />
              </Button>
            </div>

            <form onSubmit={handleSaveUser} className="mt-3 grid grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1 text-[11px] font-bold text-slate-700">
                {lang === 'bn' ? 'রুম নাম্বার *' : 'Room *'}
                <select
                  value={roomNumber}
                  onChange={(e) => applyRoomAutoFill(e.target.value, !editingId)}
                  className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold focus:border-sky-500 focus:outline-none"
                >
                  {ALL_ROOMS.map((rn) => {
                    const residentInfo = data?.roomResidents?.[String(rn)]
                    const resLabel = residentInfo
                      ? ` · ${residentInfo.nickname || residentInfo.fullName}`
                      : ''
                    return (
                      <option key={rn} value={rn}>
                        {lang === 'bn' ? 'রুম' : 'Room'} {formatRoomNumber(rn)}
                        {resLabel}
                      </option>
                    )
                  })}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-[11px] font-bold text-slate-700">
                {lang === 'bn' ? 'নাম *' : 'Person Name *'}
                <input
                  type="text"
                  required
                  value={personName}
                  onChange={(e) => setPersonName(e.target.value)}
                  placeholder="e.g. Nazrul"
                  className="h-9 rounded-xl border border-slate-200 px-2.5 text-xs font-semibold focus:border-sky-500 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1 text-[11px] font-bold text-slate-700">
                {lang === 'bn' ? 'মাসিক ওয়াইফাই বিল (৳) *' : 'Monthly Bill (৳) *'}
                <input
                  type="number"
                  required
                  min="0"
                  value={monthlyCharge}
                  onChange={(e) => setMonthlyCharge(e.target.value)}
                  placeholder="e.g. 500"
                  className="h-9 rounded-xl border border-slate-200 px-2.5 text-xs font-bold focus:border-sky-500 focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1 text-[11px] font-bold text-slate-700">
                {lang === 'bn' ? 'মোবাইল নাম্বার' : 'Phone Number'}
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="017XXXXXXXX"
                  className="h-9 rounded-xl border border-slate-200 px-2.5 text-xs font-semibold focus:border-sky-500 focus:outline-none"
                />
              </label>

              <label className="col-span-2 flex flex-col gap-1 text-[11px] font-bold text-rose-700">
                {lang === 'bn' ? 'পূর্বের বকেয়া (৳) — থাকলে দিন' : 'Previous Due (৳) — optional'}
                <input
                  type="number"
                  min="0"
                  value={initialDue}
                  onChange={(e) => setInitialDue(e.target.value)}
                  placeholder="0"
                  className="h-9 rounded-xl border border-rose-200 bg-rose-50/40 px-2.5 text-xs font-bold text-rose-900 placeholder:text-rose-300 focus:border-rose-500 focus:outline-none"
                />
              </label>

              {/* Row 3: Phone & TV Device Steppers (- 1 +) side by side */}
              <div className="flex flex-col gap-1">
                <span className="text-[11px] font-bold text-slate-700">
                  {lang === 'bn' ? 'ফোন ডিভাইস' : 'Phone'}
                </span>
                <div className="flex h-9 items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-1.5">
                  <button
                    type="button"
                    onClick={() => syncPhoneTvDevices(phoneDevices - 1, tvDevices)}
                    disabled={phoneDevices <= 0 || phoneDevices + tvDevices <= 1}
                    className="flex size-7 items-center justify-center rounded-lg bg-white border border-slate-200 text-sm font-extrabold text-slate-700 hover:bg-sky-50 disabled:opacity-40"
                  >
                    −
                  </button>
                  <span className="text-sm font-extrabold text-slate-900">{phoneDevices}</span>
                  <button
                    type="button"
                    onClick={() => syncPhoneTvDevices(phoneDevices + 1, tvDevices)}
                    disabled={phoneDevices >= 10}
                    className="flex size-7 items-center justify-center rounded-lg bg-white border border-slate-200 text-sm font-extrabold text-sky-700 hover:bg-sky-50 disabled:opacity-40"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-[11px] font-bold text-slate-700">
                  {lang === 'bn' ? 'টিভি (TV)' : 'TV'}
                </span>
                <div className="flex h-9 items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-1.5">
                  <button
                    type="button"
                    onClick={() => syncPhoneTvDevices(phoneDevices, tvDevices - 1)}
                    disabled={tvDevices <= 0 || phoneDevices + tvDevices <= 1}
                    className="flex size-7 items-center justify-center rounded-lg bg-white border border-slate-200 text-sm font-extrabold text-slate-700 hover:bg-indigo-50 disabled:opacity-40"
                  >
                    −
                  </button>
                  <span className="text-sm font-extrabold text-slate-900">{tvDevices}</span>
                  <button
                    type="button"
                    onClick={() => syncPhoneTvDevices(phoneDevices, tvDevices + 1)}
                    disabled={tvDevices >= 5}
                    className="flex size-7 items-center justify-center rounded-lg bg-white border border-slate-200 text-sm font-extrabold text-indigo-700 hover:bg-indigo-50 disabled:opacity-40"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Dynamic Short MAC Reference Inputs (e.g. fc-ed) */}
              <div className="col-span-2 rounded-xl border border-sky-100 bg-sky-50/50 p-2.5 space-y-2">
                <p className="text-[11px] font-bold text-sky-900">
                  {lang === 'bn'
                    ? 'ডিভাইস MAC রেফারেন্স (যেমন fc-ed)'
                    : 'Device MAC References (e.g. fc-ed)'}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {devices.map((dev, idx) => (
                    <div key={idx} className="flex items-center gap-1">
                      <span className="text-[10px] font-bold text-sky-700 shrink-0 min-w-[44px]">
                        {dev.label.startsWith('TV')
                          ? lang === 'bn'
                            ? `টিভি ${dev.label.split(' ')[1]}`
                            : dev.label
                          : lang === 'bn'
                            ? `ফোন ${dev.label.split(' ')[1] || idx + 1}`
                            : dev.label}
                      </span>
                      <input
                        type="text"
                        value={dev.macRef}
                        onChange={(e) =>
                          setDevices((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, macRef: e.target.value } : item,
                            ),
                          )
                        }
                        placeholder="e.g. fc-ed"
                        className="h-8 w-full rounded-lg border border-sky-200 bg-white px-2 text-xs font-mono uppercase placeholder:normal-case placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {formError && <p className="col-span-2 text-xs font-semibold text-rose-600">{formError}</p>}

              <div className="col-span-2 flex justify-end gap-2 pt-2 border-t border-slate-100">
                <Button type="button" variant="outline" size="sm" onClick={() => setFormOpen(false)}>
                  {lang === 'bn' ? 'বাতিল' : 'Cancel'}
                </Button>
                <Button type="submit" size="sm" disabled={savingUser}>
                  {savingUser ? 'Saving...' : lang === 'bn' ? 'সেভ করুন' : 'Save User'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* COLLECT STANDALONE WIFI BILL MODAL */}
      {payTarget && (
        <div
          data-custom-unsaved-guard="true"
          onClick={requestClosePayCard}
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-slate-950/45 backdrop-blur-xs p-2 sm:p-4"
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white p-4 sm:p-6 shadow-2xl border border-sky-100"
          >
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-950">
                  {lang === 'bn' ? 'ওয়াইফাই বিল জমা নিন' : 'Collect WiFi Bill'}
                </h3>
                <p className="text-xs text-slate-500">
                  Room {formatRoomNumber(payTarget.roomNumber)} · {payTarget.personName} · {formatBillingMonth(selectedMonth)}
                </p>
              </div>
              <Button variant="ghost" size="icon-sm" onClick={requestClosePayCard}>
                <X className="size-4" />
              </Button>
            </div>

            <form onSubmit={handleCollectPayment} className="mt-3 space-y-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-slate-800">
                    {lang === 'bn' ? 'টাকার পরিমাণ (৳)' : 'Amount (BDT)'}
                  </label>
                  <button
                    type="button"
                    onClick={() => setPayAmount(String(payTarget.dueForMonth))}
                    className="text-[11px] font-bold text-sky-600 hover:underline"
                  >
                    {lang === 'bn' ? 'বাকি:' : 'Due:'} {formatCurrency(payTarget.dueForMonth)}
                  </button>
                </div>
                <input
                  type="number"
                  required
                  min="1"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-xl border-2 border-sky-200 px-3 py-2 text-lg font-extrabold text-slate-950 focus:border-sky-600 focus:outline-none"
                />
                {payTarget.dueForMonth > 0 && Number(payAmount) > 0 && Number(payAmount) < payTarget.dueForMonth && (
                  <div className="mt-2 grid grid-cols-2 gap-1.5 rounded-xl border border-amber-200 bg-amber-50/70 p-2">
                    <button
                      type="button"
                      onClick={() => setPayRemainingAction('due')}
                      className={`rounded-lg border px-2 py-1.5 text-left text-[11px] font-bold transition ${
                        payRemainingAction === 'due'
                          ? 'border-indigo-600 bg-indigo-600 text-white'
                          : 'border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      {lang === 'bn' ? 'বকেয়া (Due)' : 'Due (Default)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPayRemainingAction('adjustment')}
                      className={`rounded-lg border px-2 py-1.5 text-left text-[11px] font-bold transition ${
                        payRemainingAction === 'adjustment'
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      {lang === 'bn' ? 'অ্যাডজাস্টমেন্ট' : 'Adjustment'}
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {(['Cash', 'bKash', 'Nagad', 'Bank'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPayMethod(m)}
                    className={`rounded-xl border py-1.5 text-xs font-bold transition ${
                      payMethod === m
                        ? 'border-sky-600 bg-gradient-to-r from-sky-500 to-indigo-600 text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-sky-50'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="h-9 rounded-xl border border-slate-200 px-2.5 text-xs"
                />
                <input
                  type="text"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder={lang === 'bn' ? 'নোট' : 'Note'}
                  className="h-9 rounded-xl border border-slate-200 px-2.5 text-xs"
                />
              </div>

              {payError && <p className="text-xs font-semibold text-rose-600">{payError}</p>}

              <Button type="submit" disabled={savingPay} className="w-full py-2.5">
                {savingPay
                  ? 'Saving...'
                  : `${lang === 'bn' ? 'জমা নিশ্চিত করুন' : 'Confirm Collection'}${payAmount ? ` · ৳${Number(payAmount).toLocaleString()}` : ''}`}
              </Button>
            </form>
          </div>
        </div>
      )}
      {/* Fast Top Quick Collect WiFi Bill Modal */}
      {quickCollectOpen && (() => {
        const activeSubs = (data?.subscribers ?? []).filter(
          (s) => s.status === 'active' || s.dueForMonth > 0,
        )
        const visibleSubs = activeSubs.filter((s) => {
          if (qcFloor !== 0 && s.floor !== qcFloor) return false
          if (qcDueOnly && s.dueForMonth <= 0) return false
          return true
        })
        const selectedSub = activeSubs.find((s) => s._id === qcSelectedId) ?? visibleSubs[0] ?? null

        return (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/45 backdrop-blur-xs p-0 sm:p-4 sm:items-center"
            onClick={requestCloseQuickCollect}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg max-h-[96vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white p-4 sm:p-5 shadow-2xl border border-sky-100"
            >
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <span className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white shadow-sm">
                    <Wifi className="size-4" />
                  </span>
                  <div>
                    <h3 className="text-sm sm:text-base font-extrabold text-slate-950">
                      {lang === 'bn' ? 'ওয়াইফাই বিল আদায়' : 'Collect WiFi Bill'}
                    </h3>
                    <p className="text-[11px] text-slate-500">{formatBillingMonth(selectedMonth)}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={requestCloseQuickCollect}
                  className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="size-4" />
                </button>
              </div>

              {/* Floor Filter + Due Only Toggle */}
              <div className="mt-3 space-y-2">
                <div className="grid grid-cols-6 gap-1">
                  {[0, 1, 2, 3, 4, 5].map((fl) => (
                    <button
                      key={fl}
                      type="button"
                      onClick={() => setQcFloor(fl)}
                      className={`rounded-lg py-1.5 text-[11px] font-bold transition-all ${
                        qcFloor === fl
                          ? 'bg-gradient-to-r from-sky-500 to-indigo-600 text-white shadow-xs'
                          : 'bg-slate-100 text-slate-600 hover:bg-sky-50'
                      }`}
                    >
                      {fl === 0 ? (lang === 'bn' ? 'সব' : 'All') : lang === 'bn' ? `${fl}ত` : `F${fl}`}
                    </button>
                  ))}
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-600">
                    {lang === 'bn' ? `ইউজার বাছুন (${visibleSubs.length})` : `Select User (${visibleSubs.length})`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQcDueOnly((v) => !v)}
                    className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-bold border transition-all ${
                      qcDueOnly
                        ? 'border-rose-300 bg-rose-50 text-rose-700'
                        : 'border-slate-200 bg-slate-50 text-slate-600'
                    }`}
                  >
                    {qcDueOnly ? (lang === 'bn' ? 'শুধু বাকি ✓' : 'Due Only ✓') : lang === 'bn' ? 'সব ইউজার' : 'All Users'}
                  </button>
                </div>
              </div>

              {/* Compact 4-Col Room / User Chips */}
              {visibleSubs.length === 0 ? (
                <div className="mt-3 rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center text-xs text-slate-500">
                  {activeSubs.length === 0
                    ? lang === 'bn'
                      ? 'এখনো কোনো ওয়াইফাই ইউজার যোগ করা হয়নি।'
                      : 'No WiFi users added yet.'
                    : lang === 'bn'
                      ? 'এই ফিল্টারে কোনো বকেয়া ইউজার নেই।'
                      : 'No matching users with due balance.'}
                </div>
              ) : (
                <div className="mt-2 grid grid-cols-4 gap-1.5 max-h-48 overflow-y-auto pr-0.5">
                  {visibleSubs.map((sub) => {
                    const active = selectedSub?._id === sub._id
                    return (
                      <button
                        key={sub._id}
                        type="button"
                        onClick={() => selectQcSubscriber(sub)}
                        className={`rounded-xl border px-1.5 py-1.5 text-center transition-all ${
                          active
                            ? 'border-sky-600 bg-gradient-to-br from-sky-500 to-indigo-600 text-white shadow-sm'
                            : sub.dueForMonth > 0
                              ? 'border-rose-200 bg-rose-50/50 text-slate-800 hover:border-sky-400'
                              : 'border-emerald-200 bg-emerald-50/50 text-emerald-900 hover:border-sky-400'
                        }`}
                      >
                        <span className="block text-[11px] font-extrabold leading-tight">
                          R{formatRoomNumber(sub.roomNumber)}
                        </span>
                        <span
                          className={`block text-[9.5px] font-semibold truncate ${
                            active ? 'text-white/90' : 'text-slate-600'
                          }`}
                        >
                          {sub.personName}
                        </span>
                        <span
                          className={`block text-[9.5px] font-bold ${
                            active ? 'text-amber-200' : sub.dueForMonth > 0 ? 'text-rose-600' : 'text-emerald-700'
                          }`}
                        >
                          {sub.dueForMonth > 0 ? `৳${sub.dueForMonth}` : lang === 'bn' ? 'পরিশোধ' : 'Paid'}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}

              {selectedSub && (
                <form onSubmit={handleQuickCollectSubmit} className="mt-3 space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-900 truncate">
                      {lang === 'bn' ? 'রুম' : 'Room'} {formatRoomNumber(selectedSub.roomNumber)} · {selectedSub.personName}
                    </span>
                    <button
                      type="button"
                      onClick={() => setQcAmount(String(selectedSub.dueForMonth))}
                      className="shrink-0 rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-extrabold text-sky-800 hover:bg-sky-200"
                    >
                      {lang === 'bn' ? 'বাকি:' : 'Due:'} {formatCurrency(selectedSub.dueForMonth)}
                    </button>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-slate-700">
                      {lang === 'bn' ? 'টাকার পরিমাণ (৳)' : 'Amount (BDT)'}
                    </label>
                    <input
                      ref={qcAmountRef}
                      type="number"
                      required
                      min="1"
                      inputMode="numeric"
                      value={qcAmount}
                      onChange={(e) => setQcAmount(e.target.value)}
                      placeholder={lang === 'bn' ? 'টাকা লিখুন...' : 'Enter amount...'}
                      className="mt-1 w-full rounded-xl border-2 border-sky-300 bg-white px-3 py-2 text-base font-extrabold text-slate-950 focus:border-sky-600 focus:outline-none"
                    />
                    {selectedSub.dueForMonth > 0 && Number(qcAmount) > 0 && Number(qcAmount) < selectedSub.dueForMonth && (
                      <div className="mt-2 space-y-1.5 rounded-xl border border-amber-200 bg-amber-50/70 p-2">
                        <p className="text-[10.5px] font-bold text-amber-950">
                          {lang === 'bn'
                            ? `অবশিষ্ট ৳${(selectedSub.dueForMonth - Number(qcAmount)).toLocaleString()} কীভাবে রাখবেন?`
                            : `Remaining ৳${(selectedSub.dueForMonth - Number(qcAmount)).toLocaleString()}:`}
                        </p>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => setQcRemainingAction('due')}
                            className={`rounded-lg border px-2 py-1.5 text-left transition ${
                              qcRemainingAction === 'due'
                                ? 'border-indigo-600 bg-indigo-600 text-white'
                                : 'border-slate-200 bg-white text-slate-700'
                            }`}
                          >
                            <span className="block text-[11px] font-bold">
                              {lang === 'bn' ? 'বকেয়া (Due)' : 'Due (Default)'}
                            </span>
                            <span className={`block text-[9.5px] ${qcRemainingAction === 'due' ? 'text-indigo-100' : 'text-slate-500'}`}>
                              {lang === 'bn' ? 'পরের মাসে যোগ হবে' : 'Carry next month'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setQcRemainingAction('adjustment')}
                            className={`rounded-lg border px-2 py-1.5 text-left transition ${
                              qcRemainingAction === 'adjustment'
                                ? 'border-emerald-600 bg-emerald-600 text-white'
                                : 'border-slate-200 bg-white text-slate-700'
                            }`}
                          >
                            <span className="block text-[11px] font-bold">
                              {lang === 'bn' ? 'অ্যাডজাস্টমেন্ট' : 'Adjustment'}
                            </span>
                            <span className={`block text-[9.5px] ${qcRemainingAction === 'adjustment' ? 'text-emerald-100' : 'text-slate-500'}`}>
                              {lang === 'bn' ? 'ডিসকাউন্ট (৳0 বাকি)' : 'Discount (৳0 due)'}
                            </span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-4 gap-1.5">
                    {(['Cash', 'bKash', 'Nagad', 'Bank'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setQcMethod(m)}
                        className={`rounded-xl border py-1.5 text-[11px] font-bold transition ${
                          qcMethod === m
                            ? 'border-sky-600 bg-gradient-to-r from-sky-500 to-indigo-600 text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-sky-50'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="date"
                      value={qcDate}
                      onChange={(e) => setQcDate(e.target.value)}
                      className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs"
                    />
                    <input
                      type="text"
                      value={qcNotes}
                      onChange={(e) => setQcNotes(e.target.value)}
                      placeholder={lang === 'bn' ? 'নোট' : 'Note'}
                      className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs"
                    />
                  </div>

                  {qcError && <p className="text-xs font-semibold text-rose-600">{qcError}</p>}

                  <Button type="submit" disabled={qcSaving} className="w-full py-2.5">
                    {qcSaving
                      ? lang === 'bn'
                        ? 'সেভ হচ্ছে...'
                        : 'Saving...'
                      : `${lang === 'bn' ? 'জমা নিশ্চিত করুন' : 'Confirm Collection'}${qcAmount ? ` · ৳${Number(qcAmount).toLocaleString()}` : ''}`}
                  </Button>
                </form>
              )}
            </div>
          </div>
        )
      })()}
      {/* Disable WiFi Confirmation Modal (Add vs Skip Current Month Bill) */}
      {disableTarget && (() => {
        const prevDue = Math.max(0, Number(disableTarget.previousDue ?? 0))
        const planCharge = Math.max(0, Number(disableTarget.currentPlanCharge ?? disableTarget.monthlyCharge ?? 0))
        const paidNow = Math.max(0, Number(disableTarget.paidForMonth ?? 0))
        const adjustedNow = Math.max(0, Number(disableTarget.adjustedForMonth ?? 0))
        const dueIfInclude = Math.max(0, prevDue + planCharge - paidNow - adjustedNow)
        const dueIfSkip = Math.max(0, prevDue - paidNow - adjustedNow)

        return (
          <div
            onClick={() => !disabling && setDisableTarget(null)}
            className="fixed inset-0 z-[65] flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-2 sm:p-4"
          >
            <div
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl bg-white p-4 sm:p-5 shadow-2xl border border-amber-200"
            >
              <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                    <WifiOff className="size-4" />
                  </span>
                  <div>
                    <h3 className="text-sm sm:text-base font-extrabold text-slate-950">
                      {lang === 'bn' ? 'ওয়াইফাই বন্ধ করুন' : 'Disable WiFi'}
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      {lang === 'bn' ? 'রুম' : 'Room'} {formatRoomNumber(disableTarget.roomNumber)} · {disableTarget.personName} · {formatBillingMonth(selectedMonth)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={disabling}
                  onClick={() => setDisableTarget(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                >
                  <X className="size-4" />
                </button>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-slate-100 bg-slate-50 p-2.5 text-center">
                <div>
                  <p className="text-[10.5px] font-semibold text-slate-500">
                    {lang === 'bn' ? 'পূর্বের বকেয়া' : 'Previous Due'}
                  </p>
                  <p className="text-sm font-extrabold text-rose-600">{formatCurrency(prevDue)}</p>
                </div>
                <div>
                  <p className="text-[10.5px] font-semibold text-slate-500">
                    {lang === 'bn' ? 'এই মাসের বিল' : 'This Month Bill'}
                  </p>
                  <p className="text-sm font-extrabold text-slate-900">{formatCurrency(planCharge)}</p>
                </div>
              </div>

              <p className="mt-3 text-xs text-slate-600 leading-relaxed">
                {lang === 'bn'
                  ? 'বন্ধ করার সময় এই মাসের ওয়াইফাই বিল কি যোগ করবেন নাকি বাদ দেবেন? পূর্বের বকেয়া পরিশোধ না হওয়া পর্যন্ত রেকর্ডে থাকবে।'
                  : 'Should this month’s WiFi bill be added or skipped? Any previous due will remain until paid.'}
              </p>

              <div className="mt-3.5 space-y-2">
                <button
                  type="button"
                  disabled={disabling}
                  onClick={() => handleDisableUser(true)}
                  className="w-full rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 px-3 py-2.5 text-left transition disabled:opacity-50"
                >
                  <span className="block text-xs sm:text-sm font-bold text-amber-950">
                    {lang === 'bn'
                      ? 'এই মাসের বিল যোগ করে বন্ধ করুন'
                      : "Add this month's bill & Disable"}
                  </span>
                  <span className="block text-[11px] font-medium text-amber-800/80 mt-0.5">
                    {lang === 'bn'
                      ? `মোট বকেয়া থাকবে: ${formatCurrency(dueIfInclude)} (পরের মাস থেকে আর বিল যোগ হবে না)`
                      : `Total due kept: ${formatCurrency(dueIfInclude)} (no future bills)`}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={disabling}
                  onClick={() => handleDisableUser(false)}
                  className="w-full rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 px-3 py-2.5 text-left transition disabled:opacity-50"
                >
                  <span className="block text-xs sm:text-sm font-bold text-rose-950">
                    {lang === 'bn'
                      ? 'এই মাসের বিল বাদ দিয়ে বন্ধ করুন'
                      : "Skip this month's bill & Disable"}
                  </span>
                  <span className="block text-[11px] font-medium text-rose-800/80 mt-0.5">
                    {lang === 'bn'
                      ? `শুধু পূর্বের বকেয়া থাকবে: ${formatCurrency(dueIfSkip)} (এই মাসের বিল ৳0)`
                      : `Only previous due kept: ${formatCurrency(dueIfSkip)} (this month ৳0)`}
                  </span>
                </button>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={disabling}
                  onClick={() => setDisableTarget(null)}
                  className="w-full"
                >
                  {lang === 'bn' ? 'বাতিল' : 'Cancel'}
                </Button>
              </div>
            </div>
          </div>
        )
      })()}

      {/* Unsaved WiFi Collection Protection Modal */}
      <UnsavedChangesDialog
        open={Boolean(wifiUnsavedAction)}
        amountLabel={wifiUnsavedAction?.amount}
        saving={qcSaving || savingPay}
        onSave={async () => {
          const src = wifiUnsavedAction?.source
          setWifiUnsavedAction(null)
          const fakeEvent = { preventDefault: () => {} } as React.FormEvent
          if (src === 'quick') {
            await handleQuickCollectSubmit(fakeEvent)
          } else if (src === 'card') {
            await handleCollectPayment(fakeEvent)
          }
        }}
        onDiscard={() => {
          const action = wifiUnsavedAction
          setWifiUnsavedAction(null)
          action?.proceed()
        }}
        onCancel={() => setWifiUnsavedAction(null)}
      />
    </main>
  )
}
