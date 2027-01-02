'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Banknote,
  CheckCircle2,
  Gauge,
  Home,
  Search,
  Sparkles,
  Wallet,
  Wifi,
  X,
  Zap,
} from 'lucide-react'
import { useLanguage } from '@/components/language-provider'
import { RoomRenterPicker } from '@/components/room-renter-picker'
import { UnsavedChangesDialog } from '@/components/unsaved-changes-dialog'
import { getResidentName, getResidentNickname, type ResidentEnFields } from '@/lib/resident-i18n'
import { useModalBackHandler } from '@/lib/use-modal-back-handler'
import { formatRoomNumber } from '@/lib/utils'

export type QuickActionMode = 'rent' | 'electricity' | 'wifi' | 'all' | 'advance' | 'reading'

export type QuickRoomItem = {
  _id: string
  roomNumber: number
  floor: number
  status: 'occupied' | 'vacant'
  monthlyRent: number | null
  resident: {
    _id: string
    fullName: string
    nickname?: string
    en?: ResidentEnFields | null
    phone: string
    rentPaymentType?: 'running' | 'postpaid'
    advanceBalance?: number
  } | null
  subMeter: {
    _id: string
    meterNumber: string
    initialReading: number
  } | null
  reading: {
    _id: string
    previousReading: number
    currentReading: number
    consumption: number
    readingDate: string
  } | null
  baselinePreviousReading: number
  electricityAllocation: {
    finalElectricityAmount: number
  } | null
  wifi: {
    subscriberId?: string | null
    monthlyCharge: number
    remainingDue?: number
  } | null
  bill: {
    _id: string
    billingMonth: string
    status: 'paid' | 'partially_paid' | 'unpaid'
    monthlyRent: number
    rentPaymentType?: 'running' | 'postpaid'
    rentForMonth?: string
    rentPaid?: number
    electricityUnits?: number
    totalElectricity: number
    electricityPaid?: number
    wifiCharge: number
    wifiPaid?: number
    totalPayable: number
    totalPaid: number
    remainingDue: number
    previousOutstanding: number
    previousOutstandingPaid?: number
  } | null
}

const ceilTaka = (v: unknown) => {
  const n = Number(v ?? 0)
  return !Number.isFinite(n) || n <= 0 ? 0 : Math.ceil(n - 1e-9)
}

function getCategoryDue(room: QuickRoomItem, mode: QuickActionMode): number {
  if (mode === 'advance' || mode === 'reading') return 0
  const bill = room.bill
  if (bill) {
    if (mode === 'rent') return ceilTaka(Math.max(0, bill.monthlyRent - (bill.rentPaid ?? 0)))
    if (mode === 'electricity') return ceilTaka(Math.max(0, bill.totalElectricity - (bill.electricityPaid ?? 0)))
    if (mode === 'wifi') return ceilTaka(Math.max(0, bill.wifiCharge - (bill.wifiPaid ?? 0)))
    return ceilTaka(Math.max(0, bill.remainingDue))
  }
  // Fallback estimate if monthly bill is not generated yet (Rent + Electricity only; WiFi is separate)
  if (mode === 'rent') return ceilTaka(room.monthlyRent)
  if (mode === 'electricity') return ceilTaka(room.electricityAllocation?.finalElectricityAmount)
  if (mode === 'wifi') return 0
  return (
    ceilTaka(room.monthlyRent) +
    ceilTaka(room.electricityAllocation?.finalElectricityAmount)
  )
}

export function QuickCollectModal({
  mode,
  selectedMonth,
  rooms,
  onClose,
  onCompleted,
}: {
  mode: QuickActionMode
  selectedMonth: string
  rooms: QuickRoomItem[]
  onClose: () => void
  onCompleted: () => Promise<void>
}) {
  const { t, lang } = useLanguage()

  const eligibleRooms = useMemo(() => {
    if (mode === 'reading') {
      // Occupied rooms first, then vacant rooms that have a subMeter
      return [...rooms].sort((a, b) => {
        if (a.status !== b.status) return a.status === 'occupied' ? -1 : 1
        return a.roomNumber - b.roomNumber
      })
    }
    return rooms.filter((r) => r.status === 'occupied' && r.resident)
  }, [rooms, mode])

  const [search, setSearch] = useState('')
  const [floorFilter, setFloorFilter] = useState<number>(0)
  const [onlyDue, setOnlyDue] = useState<boolean>(() => {
    if (mode === 'advance') return false
    if (mode === 'reading') return eligibleRooms.some((r) => !r.reading)
    return true
  })
  const [selectedRoomId, setSelectedRoomId] = useState<string>(() => {
    if (mode === 'reading') {
      const firstMissing = eligibleRooms.find((r) => !r.reading)
      if (firstMissing) return firstMissing._id
    } else if (mode !== 'advance') {
      const firstDue = eligibleRooms.find((r) => getCategoryDue(r, mode) > 0)
      if (firstDue) return firstDue._id
    }
    return eligibleRooms[0]?._id ?? ''
  })
  const [amount, setAmount] = useState<string>('')
  const [remainingAction, setRemainingAction] = useState<'due' | 'adjustment'>('due')
  const [includeWifiInAll, setIncludeWifiInAll] = useState(false)
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null)
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'bkash' | 'nagad' | 'bank_transfer'>('cash')
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [note, setNote] = useState('')

  // Meter reading state
  const [currReading, setCurrReading] = useState<string>(() => {
    const first = eligibleRooms[0]
    return first?.reading ? String(first.reading.currentReading) : ''
  })

  const [saving, setSaving] = useState(false)
  const [applyingAdvance, setApplyingAdvance] = useState(false)
  const [advanceApplyAmt, setAdvanceApplyAmt] = useState('')
  const [feedback, setFeedback] = useState<{ text: string; isError: boolean } | null>(null)
  const [collectedThisSession, setCollectedThisSession] = useState<Set<string>>(() => new Set())

  useEffect(() => {
    if (!feedback || feedback.isError) return
    const timer = window.setTimeout(() => setFeedback(null), 2500)
    return () => window.clearTimeout(timer)
  }, [feedback])

  // Bulk Rent Collection mode (Fill All + Edit 2/3 + Save All at once)
  const [bulkMode, setBulkMode] = useState(false)
  const [bulkAmounts, setBulkAmounts] = useState<Record<string, string>>({})

  const readingInputRef = useRef<HTMLInputElement>(null)
  const amountInputRef = useRef<HTMLInputElement>(null)

  const filteredRooms = useMemo(() => {
    const q = search.trim().toLowerCase()
    return eligibleRooms.filter((r) => {
      if (floorFilter !== 0 && r.floor !== floorFilter) return false
      if (onlyDue && collectedThisSession.has(r._id)) return false
      if (onlyDue && mode === 'reading') {
        if (r.reading) return false
      } else if (onlyDue && mode !== 'advance') {
        if (getCategoryDue(r, mode) <= 0) return false
      }
      if (!q) return true
      const roomStr = `room ${r.roomNumber} ${formatRoomNumber(r.roomNumber)} ${t('roomPrefix')} ${r.roomNumber}`.toLowerCase()
      const nameStr = `${r.resident?.fullName ?? ''} ${r.resident?.nickname ?? ''} ${r.resident?.en?.fullName ?? ''} ${r.resident?.en?.nickname ?? ''} ${r.resident?.phone ?? ''}`.toLowerCase()
      return roomStr.includes(q) || nameStr.includes(q)
    })
  }, [eligibleRooms, search, floorFilter, onlyDue, collectedThisSession, mode, t])

  const selectedRoom = useMemo(() => {
    if (onlyDue && mode !== 'advance') {
      return (
        filteredRooms.find((r) => r._id === selectedRoomId) ??
        filteredRooms[0] ??
        null
      )
    }
    return eligibleRooms.find((r) => r._id === selectedRoomId) ?? eligibleRooms[0] ?? null
  }, [eligibleRooms, filteredRooms, selectedRoomId, onlyDue, mode])

  const bulkFilledEntries = useMemo(() => {
    if (!bulkMode) return []
    return eligibleRooms
      .map((r) => ({
        room: r,
        amount: Number(bulkAmounts[r._id] ?? 0),
        raw: (bulkAmounts[r._id] ?? '').trim(),
      }))
      .filter((x) => x.raw !== '' && Number.isFinite(x.amount) && x.amount > 0)
  }, [bulkMode, eligibleRooms, bulkAmounts])

  const bulkTotalAmount = useMemo(
    () => bulkFilledEntries.reduce((s, x) => s + x.amount, 0),
    [bulkFilledEntries],
  )

  const hasUnsavedAmount =
    !saving &&
    (bulkMode
      ? bulkFilledEntries.length > 0
      : mode !== 'reading' && amount.trim() !== '' && Number(amount) > 0)

  // Warn browser tab reload/back when unsaved collection amount is entered
  useEffect(() => {
    if (!hasUnsavedAmount) return
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [hasUnsavedAmount])

  const executeSelectRoom = (room: QuickRoomItem) => {
    setSelectedRoomId(room._id)
    setFeedback(null)
    if (mode === 'reading') {
      setCurrReading(room.reading ? String(room.reading.currentReading) : '')
      setTimeout(() => {
        readingInputRef.current?.focus()
        readingInputRef.current?.select()
      }, 30)
    } else {
      setAmount('')
      setRemainingAction('due')
      setIncludeWifiInAll(false)
      setAdvanceApplyAmt('')
      setTimeout(() => {
        amountInputRef.current?.focus()
      }, 30)
    }
  }

  const handleSelectRoom = (room: QuickRoomItem) => {
    if (room._id === selectedRoomId) return
    if (hasUnsavedAmount) {
      setPendingAction(() => () => executeSelectRoom(room))
      return
    }
    executeSelectRoom(room)
  }

  const requestClose = () => {
    if (hasUnsavedAmount) {
      setPendingAction(() => () => onClose())
      return false
    }
    onClose()
  }

  useModalBackHandler(true, requestClose)

  const handleApplyAdvanceHere = async () => {
    if (!selectedRoom?.resident) return
    const avail = Number(selectedRoom.resident.advanceBalance ?? 0)
    const due = getCategoryDue(selectedRoom, mode)
    const maxApply = Math.min(avail, due)
    const chosen = advanceApplyAmt ? Number(advanceApplyAmt) : maxApply

    if (!Number.isFinite(chosen) || chosen <= 0 || chosen > maxApply) {
      setFeedback({
        text:
          lang === 'bn'
            ? `সর্বোচ্চ ৳${maxApply.toLocaleString()} পর্যন্ত অ্যাডভান্স অ্যাডজাস্ট করা যাবে।`
            : `Enter an amount up to ৳${maxApply.toLocaleString()}.`,
        isError: true,
      })
      return
    }

    try {
      setApplyingAdvance(true)
      setFeedback(null)

      // Auto-generate monthly bill if not yet created for selectedMonth
      let targetBillId = selectedRoom.bill?._id ?? ''
      if (!targetBillId) {
        const genRes = await fetch('/api/monthly-bills', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            billingMonth: selectedMonth,
            residentId: selectedRoom.resident._id,
            allowUnfinalizedElectricity: true,
          }),
        })
        if (!genRes.ok) {
          const genJson = await genRes.json()
          setFeedback({ text: genJson.error || 'Unable to create bill.', isError: true })
          return
        }
        const listRes = await fetch(`/api/monthly-bills?month=${selectedMonth}`)
        const listJson = await listRes.json()
        const matched = (listJson.bills ?? []).find(
          (b: { residentId: string; _id: string }) =>
            String(b.residentId) === String(selectedRoom.resident?._id),
        )
        if (!matched?._id) {
          setFeedback({ text: 'Bill created but could not be loaded.', isError: true })
          return
        }
        targetBillId = String(matched._id)
      }

      const payload: Record<string, unknown> = {
        action: 'apply_advance',
        notes: `Adjusted ৳${chosen} from advance (${selectedMonth})`,
      }
      if (mode === 'rent') payload.rentAllocation = chosen
      else if (mode === 'electricity') payload.electricityAllocation = chosen
      else if (mode === 'wifi') payload.wifiAllocation = chosen
      else payload.amount = chosen

      const res = await fetch(`/api/monthly-bills/${targetBillId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const json = await res.json()
      if (!res.ok) {
        setFeedback({ text: json.error || 'Unable to apply advance.', isError: true })
        return
      }
      setFeedback({
        text:
          lang === 'bn'
            ? `অ্যাডভান্স থেকে ৳${chosen.toLocaleString()} অ্যাডজাস্ট হয়েছে!`
            : `Adjusted ৳${chosen.toLocaleString()} from advance balance!`,
        isError: false,
      })
      await onCompleted()
      setTimeout(() => onClose(), 700)
    } catch {
      setFeedback({ text: 'Unable to apply advance right now.', isError: true })
    } finally {
      setApplyingAdvance(false)
    }
  }

  const modeMeta: Record<
    QuickActionMode,
    { title: string; subtitle: string; icon: typeof Home; accent: string; btnClass: string }
  > = {
    rent: {
      title: t('collectRent'),
      subtitle: t('collectRentDesc'),
      icon: Home,
      accent: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      btnClass: 'bg-emerald-600 hover:bg-emerald-700 text-white',
    },
    electricity: {
      title: t('collectElectricity'),
      subtitle: t('collectElectricityDesc'),
      icon: Zap,
      accent: 'bg-amber-50 text-amber-700 border-amber-200',
      btnClass: 'bg-amber-600 hover:bg-amber-700 text-white',
    },
    wifi: {
      title: t('collectWifi'),
      subtitle: t('collectWifiDesc'),
      icon: Wifi,
      accent: 'bg-sky-50 text-sky-700 border-sky-200',
      btnClass: 'bg-sky-600 hover:bg-sky-700 text-white',
    },
    all: {
      title: t('collectAll'),
      subtitle: t('collectAllDesc'),
      icon: Banknote,
      accent: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      btnClass: 'bg-indigo-600 hover:bg-indigo-700 text-white',
    },
    advance: {
      title: t('quickAdvance'),
      subtitle: t('quickAdvanceDesc'),
      icon: Wallet,
      accent: 'bg-teal-50 text-teal-700 border-teal-200',
      btnClass: 'bg-teal-600 hover:bg-teal-700 text-white',
    },
    reading: {
      title: t('quickMeterReading'),
      subtitle: t('quickMeterReadingDesc'),
      icon: Gauge,
      accent: 'bg-orange-50 text-orange-700 border-orange-200',
      btnClass: 'bg-gradient-to-r from-orange-500 to-rose-500 hover:from-orange-600 hover:to-rose-600 text-white shadow-orange-500/25',
    },
  }

  const meta = modeMeta[mode]
  const HeaderIcon = meta.icon

  const prevReading = selectedRoom
    ? selectedRoom.reading
      ? selectedRoom.reading.previousReading
      : selectedRoom.baselinePreviousReading
    : 0
  const usedUnits = currReading !== '' ? Math.max(0, Number(currReading) - prevReading) : null

  const handleFillAllBulkRent = () => {
    const next: Record<string, string> = {}
    for (const r of eligibleRooms) {
      const due = getCategoryDue(r, 'rent')
      if (due > 0) {
        next[r._id] = String(due)
      }
    }
    setBulkAmounts(next)
    setFeedback(null)
  }

  const handleBulkRentSave = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (bulkFilledEntries.length === 0) {
      setFeedback({
        text: lang === 'bn' ? 'কমপক্ষে ১টি রুমের ভাড়া লিখুন।' : 'Enter rent for at least one room.',
        isError: true,
      })
      return
    }
    try {
      setSaving(true)
      setFeedback(null)
      const res = await fetch('/api/monthly-bills/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'batch_collect_rent',
          billingMonth: selectedMonth,
          paymentDate: date,
          paymentMethod,
          entries: bulkFilledEntries.map((x) => ({
            residentId: x.room.resident!._id,
            roomId: x.room._id,
            billId: x.room.bill?._id ?? '',
            amount: x.amount,
          })),
        }),
      })
      const json = await res.json()
      if (!res.ok) {
        setFeedback({ text: json.error || 'Failed to save bulk rent.', isError: true })
        return
      }
      setBulkAmounts({})
      setFeedback({
        text:
          lang === 'bn'
            ? `${json.savedCount}টি রুমের মোট ৳${Number(json.totalCollected ?? 0).toLocaleString()} ভাড়া একসাথে সেভ হয়েছে!`
            : `Saved rent for ${json.savedCount} room(s) — total ৳${Number(json.totalCollected ?? 0).toLocaleString()}!`,
        isError: false,
      })
      await onCompleted()
      setTimeout(() => onClose(), 700)
    } catch {
      setFeedback({ text: 'Network error while saving bulk rent.', isError: true })
    } finally {
      setSaving(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (bulkMode && mode === 'rent') {
      await handleBulkRentSave()
      return
    }
    if (!selectedRoom) return

    setFeedback(null)

    // Mode 1: Quick Meter Reading
    if (mode === 'reading') {
      const curr = Number(currReading)
      if (!currReading || Number.isNaN(curr) || curr < prevReading) {
        setFeedback({
          text:
            lang === 'bn'
              ? `বর্তমান রিডিং অবশ্যই ${prevReading} বা তার বেশি হতে হবে।`
              : `Current reading must be at least ${prevReading}.`,
          isError: true,
        })
        return
      }
      if (!selectedRoom.subMeter) {
        setFeedback({
          text: lang === 'bn' ? 'এই রুমের সাব-মিটার পাওয়া যায়নি।' : 'Sub-meter not found for this room.',
          isError: true,
        })
        return
      }
      try {
        setSaving(true)
        const res = await fetch('/api/utilities/readings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            subMeterId: selectedRoom.subMeter._id,
            billingMonth: selectedMonth,
            currentReading: curr,
            previousReading: prevReading,
            readingDate: date,
          }),
        })
        const json = await res.json()
        if (!res.ok) {
          setFeedback({ text: json.error || 'Failed to save reading.', isError: true })
        } else {
          const savedName =
            getResidentNickname(lang, selectedRoom.resident) ||
            getResidentName(lang, selectedRoom.resident) ||
            ''
          setFeedback({
            text:
              lang === 'bn'
                ? `রুম ${formatRoomNumber(selectedRoom.roomNumber)}${savedName ? ` · ${savedName}` : ''} — রিডিং সেভ হয়েছে!`
                : `Room ${formatRoomNumber(selectedRoom.roomNumber)}${savedName ? ` · ${savedName}` : ''} — reading saved!`,
            isError: false,
          })

          // Auto-advance to next unrecorded room on same floor -> next floor
          const nextDoneSet = new Set(collectedThisSession)
          nextDoneSet.add(selectedRoom._id)
          setCollectedThisSession(nextDoneSet)

          const remainingOnFloor = eligibleRooms
            .filter(
              (r) =>
                !nextDoneSet.has(r._id) &&
                (floorFilter === 0 || r.floor === floorFilter) &&
                !r.reading,
            )
            .sort((a, b) => a.roomNumber - b.roomNumber)
          const remainingAnywhere = eligibleRooms
            .filter((r) => !nextDoneSet.has(r._id) && !r.reading)
            .sort((a, b) => a.floor - b.floor || a.roomNumber - b.roomNumber)
          const nextRoom =
            remainingOnFloor.find((r) => r.roomNumber > selectedRoom.roomNumber) ??
            remainingOnFloor[0] ??
            remainingAnywhere.find((r) => r.floor > selectedRoom.floor) ??
            remainingAnywhere[0] ??
            null

          await onCompleted()

          if (nextRoom) {
            if (floorFilter !== 0 && nextRoom.floor !== floorFilter) {
              setFloorFilter(nextRoom.floor)
            }
            setSelectedRoomId(nextRoom._id)
            setCurrReading(nextRoom.reading ? String(nextRoom.reading.currentReading) : '')
            setTimeout(() => {
              readingInputRef.current?.focus()
              readingInputRef.current?.select()
            }, 60)
          }
        }
      } catch {
        setFeedback({ text: 'Error saving reading.', isError: true })
      } finally {
        setSaving(false)
      }
      return
    }

    // Mode 2: Payment Collection
    if (!selectedRoom.resident) return
    const numAmount = Number(amount)
    if (!amount || Number.isNaN(numAmount) || numAmount <= 0) {
      setFeedback({
        text: lang === 'bn' ? 'সঠিক টাকার পরিমাণ লিখুন।' : 'Please enter a valid amount.',
        isError: true,
      })
      return
    }

    try {
      setSaving(true)

      if (mode === 'advance') {
        const res = await fetch('/api/monthly-bills/payments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'record_advance',
            residentId: selectedRoom.resident._id,
            roomId: selectedRoom._id,
            amount: numAmount,
            paymentMethod,
            paymentDate: date,
            notes: note.trim() || 'Advance payment deposit',
          }),
        })
        const json = await res.json()
        if (!res.ok) {
          setFeedback({ text: json.error || 'Failed to record advance.', isError: true })
          return
        }
        setFeedback({ text: t('qcSuccess'), isError: false })
        await onCompleted()
        setTimeout(() => onClose(), 700)
        return
      }

      const selectedWifiDue =
        mode === 'all' && includeWifiInAll && selectedRoom.wifi?.subscriberId
          ? ceilTaka(selectedRoom.wifi?.remainingDue ?? 0)
          : 0
      let remainingToBill = numAmount

      if (selectedWifiDue > 0 && selectedRoom.wifi?.subscriberId) {
        const wifiPayAmt = Math.min(remainingToBill, selectedWifiDue)
        if (wifiPayAmt > 0) {
          const wifiMethod =
            paymentMethod === 'bkash'
              ? 'bKash'
              : paymentMethod === 'nagad'
                ? 'Nagad'
                : paymentMethod === 'bank_transfer'
                  ? 'Bank'
                  : 'Cash'
          const wifiRes = await fetch('/api/wifi/subscribers', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'collect_payment',
              id: selectedRoom.wifi.subscriberId,
              billingMonth: selectedMonth,
              amount: wifiPayAmt,
              method: wifiMethod,
              paidDate: date,
              notes: note.trim() || (lang === 'bn' ? 'একসাথে আদায়' : 'Unified collection'),
            }),
          })
          if (!wifiRes.ok) {
            const wJson = await wifiRes.json().catch(() => ({}))
            setFeedback({
              text: wJson.error || 'Unable to record WiFi portion of payment.',
              isError: true,
            })
            return
          }
          remainingToBill = Math.max(0, remainingToBill - wifiPayAmt)
        }
      }

      const advanceToNextDueRoom = (paidRoom: QuickRoomItem, paidAmt: number) => {
        const displayName =
          getResidentNickname(lang, paidRoom.resident) ||
          getResidentName(lang, paidRoom.resident) ||
          ''
        const savedText =
          lang === 'bn'
            ? `রুম ${formatRoomNumber(paidRoom.roomNumber)}${displayName ? ` · ${displayName}` : ''} — ৳${paidAmt.toLocaleString()} জমা হয়েছে!`
            : `Room ${formatRoomNumber(paidRoom.roomNumber)}${displayName ? ` · ${displayName}` : ''} — ৳${paidAmt.toLocaleString()} collected!`
        setFeedback({ text: savedText, isError: false })
        setAmount('')
        setNote('')
        setRemainingAction('due')
        setIncludeWifiInAll(false)

        const nextCollectedSet = new Set(collectedThisSession)
        nextCollectedSet.add(paidRoom._id)
        setCollectedThisSession(nextCollectedSet)

        const otherDueOnFloor = eligibleRooms
          .filter(
            (r) =>
              !nextCollectedSet.has(r._id) &&
              (floorFilter === 0 || r.floor === floorFilter) &&
              getCategoryDue(r, mode) > 0,
          )
          .sort((a, b) => a.roomNumber - b.roomNumber)
        const otherDueAnywhere = eligibleRooms
          .filter((r) => !nextCollectedSet.has(r._id) && getCategoryDue(r, mode) > 0)
          .sort((a, b) => a.floor - b.floor || a.roomNumber - b.roomNumber)
        const nextRoom =
          otherDueOnFloor.find((r) => r.roomNumber > paidRoom.roomNumber) ??
          otherDueOnFloor[0] ??
          otherDueAnywhere.find((r) => r.floor > paidRoom.floor) ??
          otherDueAnywhere[0] ??
          null

        if (nextRoom) {
          if (floorFilter !== 0 && nextRoom.floor !== floorFilter) {
            setFloorFilter(nextRoom.floor)
          }
          setSelectedRoomId(nextRoom._id)
          setTimeout(() => amountInputRef.current?.focus(), 60)
        }
      }

      if (remainingToBill <= 0) {
        advanceToNextDueRoom(selectedRoom, numAmount)
        await onCompleted()
        return
      }

      // Ensure a monthly bill exists for this resident/month; auto-generate if missing
      let targetBillId = selectedRoom.bill?._id ?? ''
      if (!targetBillId) {
        const genRes = await fetch('/api/monthly-bills', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            billingMonth: selectedMonth,
            residentId: selectedRoom.resident._id,
            allowUnfinalizedElectricity: true,
          }),
        })
        const genJson = await genRes.json()
        if (!genRes.ok) {
          setFeedback({
            text: genJson.error || 'Unable to generate bill for this room.',
            isError: true,
          })
          return
        }
        // Fetch the newly created bill ID
        const listRes = await fetch(`/api/monthly-bills?month=${selectedMonth}`)
        const listJson = await listRes.json()
        const matched = (listJson.bills ?? []).find(
          (b: { residentId: string; _id: string }) => String(b.residentId) === String(selectedRoom.resident?._id),
        )
        if (!matched?._id) {
          setFeedback({ text: 'Bill created but could not be loaded. Please retry.', isError: true })
          return
        }
        targetBillId = String(matched._id)
      }

      const payload: Record<string, unknown> = {
        billId: targetBillId,
        amount: remainingToBill,
        paymentMethod,
        paymentDate: date,
        notes: note.trim() || `${meta.title} (${selectedMonth})`,
        recordExcessAsAdvance: true,
        remainingAction,
        adjustmentCategory:
          mode === 'electricity' ? 'electricity' : mode === 'rent' ? 'rent' : 'all',
      }

      // Category-specific allocation when user chose Rent, Electricity, or WiFi
      if (mode === 'rent') {
        payload.rentAllocation = numAmount
      } else if (mode === 'electricity') {
        payload.electricityAllocation = numAmount
      } else if (mode === 'wifi') {
        payload.wifiAllocation = numAmount
      }

      const payRes = await fetch('/api/monthly-bills/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const payJson = await payRes.json()
      if (!payRes.ok) {
        setFeedback({ text: payJson.error || 'Failed to record payment.', isError: true })
        return
      }

      advanceToNextDueRoom(selectedRoom, numAmount)
      await onCompleted()
    } catch {
      setFeedback({ text: 'Unable to save right now. Please try again.', isError: true })
    } finally {
      setSaving(false)
    }
  }

  const methods: { value: typeof paymentMethod; label: string }[] = [
    { value: 'cash', label: t('qcMethodCash') },
    { value: 'bkash', label: t('qcMethodBkash') },
    { value: 'nagad', label: t('qcMethodNagad') },
    { value: 'bank_transfer', label: t('qcMethodBank') },
  ]

  const categoryDue = selectedRoom ? getCategoryDue(selectedRoom, mode) : 0

  return (
    <div
      role="presentation"
      data-custom-unsaved-guard="true"
      onClick={requestClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 backdrop-blur-xs p-2 sm:p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl border border-slate-200/80 max-h-[96vh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 sm:px-5 sm:py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className={`flex size-10 items-center justify-center rounded-2xl border shrink-0 ${meta.accent}`}>
              <HeaderIcon className="size-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-bold text-slate-950 truncate">{meta.title}</h3>
              <p className="text-xs text-slate-500 truncate">
                {meta.subtitle} · {selectedMonth}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label={t('qcClose')}
            className="rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition shrink-0"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Single vs Bulk All-Rooms Toggle for Rent Collection */}
        {mode === 'rent' && (
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-3.5 py-2 sm:px-5">
            <div className="grid grid-cols-2 w-full rounded-xl border border-indigo-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setBulkMode(false)}
                className={`rounded-lg py-1.5 text-xs font-bold transition ${
                  !bulkMode
                    ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-indigo-700'
                }`}
              >
                {lang === 'bn' ? 'একটি রুম' : 'Single Room'}
              </button>
              <button
                type="button"
                onClick={() => setBulkMode(true)}
                className={`rounded-lg py-1.5 text-xs font-bold transition ${
                  bulkMode
                    ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-emerald-700'
                }`}
              >
                {lang === 'bn' ? 'সব রুম একসাথে (লিস্ট)' : 'All Rooms (Bulk List)'}
              </button>
            </div>
          </div>
        )}

        {/* BULK RENT LIST VIEW */}
        {mode === 'rent' && bulkMode ? (
          <form onSubmit={handleBulkRentSave} className="flex-1 flex flex-col overflow-hidden">
            <div className="flex-1 overflow-y-auto px-3.5 py-3 sm:px-5 space-y-2.5">
              {/* 1-Tap Fill All + Clear + Method/Date */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={handleFillAllBulkRent}
                  className="rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 px-3 py-2 text-xs font-bold text-white shadow-xs transition active:scale-[0.98]"
                >
                  {lang === 'bn' ? '⚡ সব পূর্ণ ভাড়া বসান' : '⚡ Fill All Full Rent'}
                </button>
                <button
                  type="button"
                  onClick={() => setBulkAmounts({})}
                  className="rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 transition"
                >
                  {lang === 'bn' ? 'সব খালি করুন (0)' : 'Clear All (0)'}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="Payment method"
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as 'cash' | 'bkash' | 'nagad' | 'bank_transfer')}
                  className="h-8 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-800 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="cash">{lang === 'bn' ? 'নগদ (Cash)' : 'Cash'}</option>
                  <option value="bkash">bKash</option>
                  <option value="nagad">Nagad</option>
                  <option value="bank_transfer">{lang === 'bn' ? 'ব্যাংক' : 'Bank'}</option>
                </select>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="h-8 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              {/* Compact 2-Column All-Rooms Rent Grid */}
              <div className="grid grid-cols-2 gap-1.5">
                {eligibleRooms.map((r) => {
                  const due = getCategoryDue(r, 'rent')
                  const val = bulkAmounts[r._id] ?? ''
                  const numVal = val === '' ? 0 : Number(val)
                  const willRemain = Math.max(0, due - (Number.isFinite(numVal) ? numVal : 0))
                  const isPaidAlready = due <= 0

                  return (
                    <div
                      key={r._id}
                      className={`rounded-xl border p-2 space-y-1 ${
                        isPaidAlready
                          ? 'border-emerald-200 bg-emerald-50/40 opacity-75'
                          : numVal > 0
                            ? 'border-indigo-300 bg-indigo-50/30'
                            : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-extrabold text-slate-950 truncate">
                          R{formatRoomNumber(r.roomNumber)} · {getResidentNickname(lang, r.resident) || getResidentName(lang, r.resident)}
                        </span>
                        <span className={`text-[10px] font-bold shrink-0 ${isPaidAlready ? 'text-emerald-700' : 'text-slate-500'}`}>
                          {isPaidAlready ? (lang === 'bn' ? 'পরিশোধ' : 'Paid') : `৳${due.toLocaleString()}`}
                        </span>
                      </div>

                      {!isPaidAlready && (
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            inputMode="numeric"
                            min="0"
                            step="1"
                            placeholder="0"
                            value={val}
                            onChange={(e) =>
                              setBulkAmounts((prev) => ({ ...prev, [r._id]: e.target.value }))
                            }
                            className="h-7 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs font-extrabold font-mono text-slate-950 focus:border-indigo-500 focus:outline-none"
                          />
                          {val !== '' && (
                            <button
                              type="button"
                              onClick={() =>
                                setBulkAmounts((prev) => {
                                  const next = { ...prev }
                                  delete next[r._id]
                                  return next
                                })
                              }
                              title="Set 0"
                              className="h-7 px-1.5 rounded-lg border border-slate-200 bg-slate-50 text-[10px] font-bold text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                            >
                              0
                            </button>
                          )}
                        </div>
                      )}

                      {!isPaidAlready && numVal > 0 && willRemain > 0 && (
                        <p className="text-[9.5px] font-bold text-amber-700">
                          {lang === 'bn' ? `বাকি থাকবে: ৳${willRemain.toLocaleString()}` : `Due left: ৳${willRemain.toLocaleString()}`}
                        </p>
                      )}
                    </div>
                  )
                })}
              </div>

              {feedback && (
                <p
                  className={`rounded-xl px-3 py-2 text-xs font-semibold ${
                    feedback.isError
                      ? 'border border-rose-200 bg-rose-50 text-rose-700'
                      : 'border border-emerald-200 bg-emerald-50 text-emerald-700'
                  }`}
                >
                  {feedback.text}
                </p>
              )}
            </div>

            {/* Pinned Bulk Save Footer */}
            <div className="border-t border-slate-100 bg-white px-3.5 py-3 sm:px-5">
              <button
                type="submit"
                disabled={saving || bulkFilledEntries.length === 0}
                className="w-full rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 py-3 text-xs sm:text-sm font-bold text-white shadow-lg shadow-emerald-500/25 transition active:scale-[0.99] disabled:opacity-50"
              >
                {saving
                  ? lang === 'bn'
                    ? 'সেভ হচ্ছে...'
                    : 'Saving...'
                  : lang === 'bn'
                    ? `সব সেভ করুন (${bulkFilledEntries.length}টি রুম • ৳${bulkTotalAmount.toLocaleString()})`
                    : `Save All (${bulkFilledEntries.length} rooms • ৳${bulkTotalAmount.toLocaleString()})`}
              </button>
            </div>
          </form>
        ) : (
        /* Body */
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-3.5 py-3 sm:px-5 sm:py-4 space-y-3">
          {/* Step 1: Shared Unified Room / Renter Picker */}
          <RoomRenterPicker
            label={t('qcSelectRoom')}
            items={filteredRooms.map((r) => {
              const due = getCategoryDue(r, mode)
              const isPaid = mode !== 'reading' && mode !== 'advance' && due <= 0
              const displayName =
                getResidentNickname(lang, r.resident) ||
                getResidentName(lang, r.resident) ||
                '—'
              const dropdownLabel =
                mode === 'reading'
                  ? r.reading
                    ? `(${r.reading.consumption}u)`
                    : undefined
                  : mode === 'advance'
                    ? `(Adv ৳${(r.resident?.advanceBalance ?? 0).toLocaleString()})`
                    : due > 0
                      ? `— ৳${due.toLocaleString()}`
                      : `— ${t('paidBadge')}`
              return {
                id: r._id,
                roomNumber: r.roomNumber,
                floor: r.floor,
                name: displayName,
                dropdownLabel,
                tone: isPaid ? 'paid' : 'default',
              }
            })}
            selectedId={selectedRoom?._id ?? ''}
            onSelect={(id) => {
              const found = eligibleRooms.find((r) => r._id === id)
              if (found) handleSelectRoom(found)
            }}
            floorFilter={floorFilter}
            onFloorChange={setFloorFilter}
            search={search}
            onSearchChange={eligibleRooms.length > 5 ? setSearch : undefined}
            onlyDue={onlyDue}
            onToggleOnlyDue={
              mode !== 'advance'
                ? () => setOnlyDue((v) => !v)
                : undefined
            }
            emptyText={t('qcNoOccupiedRooms')}
          />

          {/* Selected Room Breakdown / Reading Inputs */}
          {selectedRoom && mode === 'reading' && (
            <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    {t('qcPrevReading')}
                  </label>
                  <input
                    type="number"
                    disabled
                    value={prevReading}
                    className="w-full rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 text-sm font-bold text-slate-600 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-800 mb-1">
                    {t('qcCurrReading')} *
                  </label>
                  <input
                    ref={readingInputRef}
                    type="number"
                    inputMode="decimal"
                    enterKeyHint="done"
                    required
                    min={prevReading}
                    step="0.01"
                    value={currReading}
                    onChange={(e) => setCurrReading(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !saving) {
                        e.preventDefault()
                        e.currentTarget.form?.requestSubmit()
                      }
                    }}
                    placeholder={String(prevReading)}
                    className="w-full rounded-xl border-2 border-indigo-200 bg-white px-3 py-2 text-sm font-bold text-slate-950 font-mono focus:border-indigo-600 focus:outline-none"
                  />
                </div>
              </div>

              {usedUnits !== null && (
                <div className="flex items-center justify-between rounded-xl bg-amber-50 border border-amber-200 px-3 py-2">
                  <span className="text-xs font-medium text-amber-800">{t('qcUsedUnits')}</span>
                  <span className="text-sm font-bold text-amber-900">
                    {usedUnits.toFixed(1)} kWh
                  </span>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">{t('qcDateLabel')}</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-slate-950 focus:outline-none"
                />
              </div>
            </div>
          )}

          {selectedRoom && mode !== 'reading' && (
            <>
              {/* Quick Due Summary Strip */}
              {mode !== 'advance' && (
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-2">
                  {/* Rent Cycle Pill + Auto-bill Notice on Same Row */}
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold border shrink-0 ${
                        selectedRoom.resident?.rentPaymentType === 'postpaid'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                      }`}
                    >
                      {selectedRoom.resident?.rentPaymentType === 'postpaid'
                        ? lang === 'bn'
                          ? 'মাস শেষে ভাড়া'
                          : 'Postpaid Rent'
                        : lang === 'bn'
                          ? 'চলতি মাসের ভাড়া'
                          : 'Running Rent'}
                    </span>
                    {!selectedRoom.bill ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-indigo-700 truncate">
                        <Sparkles className="size-3 shrink-0" />
                        {lang === 'bn' ? 'অটো বিল তৈরি হবে' : 'Auto-creates bill'}
                      </span>
                    ) : selectedRoom.bill?.rentForMonth ? (
                      <span className="text-[10px] font-semibold text-slate-500">
                        {lang === 'bn' ? 'ভাড়ার মাস:' : 'Rent for:'} {selectedRoom.bill.rentForMonth}
                      </span>
                    ) : null}
                  </div>

                  {/* Adjust from Resident Advance Balance (Any custom amount, e.g., 500 or 1000) */}
                  {(selectedRoom.resident?.advanceBalance ?? 0) > 0 && categoryDue > 0 && (
                    <div className="mb-2.5 flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/90 px-2.5 py-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold text-emerald-900">
                          {lang === 'bn'
                            ? `অ্যাডভান্স জমা আছে: ৳${(selectedRoom.resident?.advanceBalance ?? 0).toLocaleString()}`
                            : `Advance Available: ৳${(selectedRoom.resident?.advanceBalance ?? 0).toLocaleString()}`}
                        </p>
                        <p className="text-[10px] text-emerald-700">
                          {lang === 'bn' ? 'যেকোনো টাকা এই মাসে অ্যাডজাস্ট করুন' : 'Adjust any amount to this month'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <input
                          type="number"
                          min="1"
                          max={Math.min(selectedRoom.resident?.advanceBalance ?? 0, categoryDue)}
                          value={advanceApplyAmt}
                          placeholder={String(Math.min(selectedRoom.resident?.advanceBalance ?? 0, categoryDue))}
                          onChange={(e) => setAdvanceApplyAmt(e.target.value)}
                          className="h-7 w-18 rounded-lg border border-emerald-300 bg-white px-2 text-xs font-bold text-emerald-900 placeholder:text-emerald-400 focus:border-emerald-600 focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={applyingAdvance}
                          onClick={handleApplyAdvanceHere}
                          className="h-7 rounded-lg bg-emerald-600 px-2.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          {applyingAdvance
                            ? '...'
                            : lang === 'bn'
                              ? 'অ্যাডজাস্ট'
                              : 'Apply'}
                        </button>
                      </div>
                    </div>
                  )}
                  {mode === 'rent' ? (
                    <div className="grid grid-cols-3 gap-1 text-center">
                      <div className="rounded-lg bg-white px-1.5 py-1 border border-slate-100">
                        <p className="text-[9.5px] text-slate-400">{lang === 'bn' ? 'মাসিক ভাড়া' : 'Monthly Rent'}</p>
                        <p className="text-xs font-bold text-slate-900">
                          ৳{(selectedRoom.bill?.monthlyRent ?? selectedRoom.monthlyRent ?? 0).toLocaleString()}
                        </p>
                      </div>
                      <div className="rounded-lg bg-white px-1.5 py-1 border border-slate-100">
                        <p className="text-[9.5px] text-slate-400">{lang === 'bn' ? 'জমা হয়েছে' : 'Paid'}</p>
                        <p className="text-xs font-bold text-emerald-700">
                          ৳{(selectedRoom.bill?.rentPaid ?? 0).toLocaleString()}
                        </p>
                      </div>
                      <div className="rounded-lg bg-white px-1.5 py-1 border border-rose-100">
                        <p className="text-[9.5px] text-slate-400">{lang === 'bn' ? 'ভাড়া বাকি' : 'Rent Due'}</p>
                        <p className="text-xs font-bold text-rose-600">
                          ৳{getCategoryDue(selectedRoom, 'rent').toLocaleString()}
                        </p>
                      </div>
                    </div>
                  ) : mode === 'electricity' ? (
                    <div className="grid grid-cols-3 gap-1 text-center">
                      <div className="rounded-lg bg-white px-1.5 py-1 border border-slate-100">
                        <p className="text-[9.5px] text-slate-400">{lang === 'bn' ? 'ইউনিট' : 'Units'}</p>
                        <p className="text-xs font-bold text-slate-900">
                          {selectedRoom.bill?.electricityUnits ?? selectedRoom.reading?.consumption ?? 0}u
                        </p>
                      </div>
                      <div className="rounded-lg bg-white px-1.5 py-1 border border-slate-100">
                        <p className="text-[9.5px] text-slate-400">{lang === 'bn' ? 'জমা হয়েছে' : 'Paid'}</p>
                        <p className="text-xs font-bold text-emerald-700">
                          ৳{(selectedRoom.bill?.electricityPaid ?? 0).toLocaleString()}
                        </p>
                      </div>
                      <div className="rounded-lg bg-white px-1.5 py-1 border border-amber-100">
                        <p className="text-[9.5px] text-slate-400">{lang === 'bn' ? 'বিদ্যুৎ বাকি' : 'Elec Due'}</p>
                        <p className="text-xs font-bold text-amber-700">
                          ৳{getCategoryDue(selectedRoom, 'electricity').toLocaleString()}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-1 text-center">
                      <div className="rounded-lg bg-white px-1.5 py-1 border border-slate-100">
                        <p className="text-[9.5px] text-slate-400">{t('qcRentDue')}</p>
                        <p className="text-xs font-bold text-slate-900">
                          ৳{getCategoryDue(selectedRoom, 'rent').toLocaleString()}
                        </p>
                      </div>
                      <div className="rounded-lg bg-white px-1.5 py-1 border border-slate-100">
                        <p className="text-[9.5px] text-slate-400">{t('qcElecDue')}</p>
                        <p className="text-xs font-bold text-amber-700">
                          ৳{getCategoryDue(selectedRoom, 'electricity').toLocaleString()}
                        </p>
                      </div>
                      <div className="rounded-lg bg-white px-1.5 py-1 border border-slate-100">
                        <p className="text-[9.5px] text-slate-400">{t('qcFullDue')}</p>
                        <p className="text-xs font-bold text-rose-600">
                          ৳{(
                            getCategoryDue(selectedRoom, 'all') +
                            (includeWifiInAll ? ceilTaka(selectedRoom.wifi?.remainingDue ?? 0) : 0)
                          ).toLocaleString()}
                        </p>
                      </div>
                    </div>
                  )}

                  {mode === 'all' &&
                    selectedRoom.wifi?.subscriberId &&
                    ceilTaka(selectedRoom.wifi?.remainingDue ?? 0) > 0 && (
                      <label className="mt-1.5 flex items-center justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50/80 px-2 py-1 text-[10.5px] font-bold text-sky-900 cursor-pointer">
                        <span className="inline-flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={includeWifiInAll}
                            onChange={(e) => setIncludeWifiInAll(e.target.checked)}
                            className="size-3.5 rounded border-sky-300 text-sky-600"
                          />
                          {lang === 'bn'
                            ? 'ওয়াইফাই বাকি সহ একসাথে নিন'
                            : 'Include WiFi due together'}
                        </span>
                        <span className="text-sky-700 font-extrabold">
                          +৳{ceilTaka(selectedRoom.wifi?.remainingDue ?? 0).toLocaleString()}
                        </span>
                      </label>
                    )}
                </div>
              )}

              {/* Step 2: Amount + Payment Method on Same Row */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-slate-800">{t('qcAmountLabel')}</label>
                  {mode !== 'advance' &&
                    (categoryDue +
                      (mode === 'all' && includeWifiInAll
                        ? ceilTaka(selectedRoom.wifi?.remainingDue ?? 0)
                        : 0)) > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setAmount(
                          String(
                            categoryDue +
                              (mode === 'all' && includeWifiInAll
                                ? ceilTaka(selectedRoom.wifi?.remainingDue ?? 0)
                                : 0),
                          ),
                        )
                      }
                      className="text-[11px] font-semibold text-indigo-600 hover:underline"
                    >
                      {mode === 'rent'
                        ? lang === 'bn'
                          ? `ভাড়া বাকি: ৳${categoryDue.toLocaleString()}`
                          : `Rent Due: ৳${categoryDue.toLocaleString()}`
                        : mode === 'electricity'
                          ? lang === 'bn'
                            ? `বিদ্যুৎ বাকি: ৳${categoryDue.toLocaleString()}`
                            : `Elec Due: ৳${categoryDue.toLocaleString()}`
                          : `${t('qcFullDue')}: ৳${(
                              categoryDue +
                              (includeWifiInAll ? ceilTaka(selectedRoom.wifi?.remainingDue ?? 0) : 0)
                            ).toLocaleString()}`}
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-[1fr_118px] gap-2">
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-base font-bold text-slate-400">
                      ৳
                    </span>
                    <input
                      ref={amountInputRef}
                      type="number"
                      inputMode="numeric"
                      enterKeyHint="done"
                      required
                      min="1"
                      step="1"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !saving) {
                          e.preventDefault()
                          e.currentTarget.form?.requestSubmit()
                        }
                      }}
                      placeholder="0"
                      className="h-10 w-full rounded-xl border-2 border-indigo-200 bg-white pl-7 pr-3 text-base font-bold text-slate-950 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                  <select
                    aria-label={t('qcMethodLabel')}
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)}
                    className="h-10 rounded-xl border border-indigo-200 bg-white px-2 text-xs font-bold text-slate-800 focus:border-indigo-600 focus:outline-none"
                  >
                    {methods.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Partial Payment Handler: Compact Option 1 Due (Default) vs Option 2 Adjustment (Discount) */}
                {(() => {
                  const effectiveDue =
                    categoryDue +
                    (mode === 'all' && includeWifiInAll
                      ? ceilTaka(selectedRoom?.wifi?.remainingDue ?? 0)
                      : 0)
                  if (
                    mode === 'advance' ||
                    effectiveDue <= 0 ||
                    Number(amount) <= 0 ||
                    Number(amount) >= effectiveDue
                  ) {
                    return null
                  }
                  return (
                    <div className="mt-1.5 rounded-xl border border-amber-200 bg-amber-50/70 px-2 py-1.5 space-y-1">
                      <p className="text-[10.5px] font-bold text-amber-950">
                        {lang === 'bn'
                          ? `অবশিষ্ট ৳${(effectiveDue - Number(amount)).toLocaleString()} কীভাবে রাখবেন?`
                          : `Remaining ৳${(effectiveDue - Number(amount)).toLocaleString()}:`}
                      </p>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setRemainingAction('due')}
                          className={`rounded-lg border px-2 py-1 text-left transition ${
                            remainingAction === 'due'
                              ? 'border-indigo-600 bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-xs'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300'
                          }`}
                        >
                          <span className="block text-[11px] font-extrabold leading-tight">
                            {lang === 'bn' ? 'বকেয়া (Due)' : 'Due (Default)'}
                          </span>
                          <span
                            className={`block text-[9.5px] leading-tight ${
                              remainingAction === 'due' ? 'text-indigo-100' : 'text-slate-500'
                            }`}
                          >
                            {lang === 'bn' ? 'পরের মাসে যোগ হবে' : 'Carry next month'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setRemainingAction('adjustment')}
                          className={`rounded-lg border px-2 py-1 text-left transition ${
                            remainingAction === 'adjustment'
                              ? 'border-emerald-600 bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-xs'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-300'
                          }`}
                        >
                          <span className="block text-[11px] font-extrabold leading-tight">
                            {lang === 'bn' ? 'অ্যাডজাস্টমেন্ট' : 'Adjustment'}
                          </span>
                          <span
                            className={`block text-[9.5px] leading-tight ${
                              remainingAction === 'adjustment' ? 'text-emerald-100' : 'text-slate-500'
                            }`}
                          >
                            {lang === 'bn' ? 'ডিসকাউন্ট (৳0 বাকি)' : 'Discount (৳0 due)'}
                          </span>
                        </button>
                      </div>
                    </div>
                  )
                })()}
              </div>

              {/* Date & Optional Note */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">
                    {t('qcDateLabel')}
                  </label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="h-8.5 w-full rounded-xl border border-slate-200 bg-white px-2 text-xs text-slate-800 focus:border-slate-950 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">
                    {t('qcNoteLabel')}
                  </label>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder={t('qcNotePlaceholder')}
                    className="h-8.5 w-full rounded-xl border border-slate-200 bg-white px-2 text-xs text-slate-800 focus:border-slate-950 focus:outline-none"
                  />
                </div>
              </div>
            </>
          )}

          {/* Feedback Message */}
          {feedback && (
            <div
              className={`flex items-center gap-2 rounded-2xl border px-3.5 py-2.5 text-xs font-semibold ${
                feedback.isError
                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-700'
              }`}
            >
              {!feedback.isError && <CheckCircle2 className="size-4 shrink-0" />}
              <span>{feedback.text}</span>
            </div>
          )}

          {/* Submit */}
          <div className="pt-1 pb-[max(env(safe-area-inset-bottom),0.5rem)]">
            <button
              type="submit"
              disabled={saving || !selectedRoom}
              className={`w-full rounded-2xl py-3 text-sm font-bold shadow-sm transition active:scale-[0.99] disabled:opacity-50 ${meta.btnClass}`}
            >
              {saving
                ? t('qcSaving')
                : mode === 'reading'
                  ? t('qcSaveReading')
                  : `${t('qcSubmitBtn')}${amount ? ` · ৳${Number(amount).toLocaleString()}` : ''}`}
            </button>
          </div>
        </form>
        )}
      </div>

      <UnsavedChangesDialog
        open={Boolean(pendingAction)}
        amountLabel={bulkMode ? String(bulkTotalAmount) : amount}
        saving={saving}
        onSave={async () => {
          const fakeEvent = { preventDefault: () => {} } as React.FormEvent
          setPendingAction(null)
          await handleSubmit(fakeEvent)
        }}
        onDiscard={() => {
          const action = pendingAction
          setPendingAction(null)
          setAmount('')
          setBulkAmounts({})
          action?.()
        }}
        onCancel={() => setPendingAction(null)}
      />
    </div>
  )
}
