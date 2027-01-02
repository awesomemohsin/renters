'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  Banknote,
  CalendarDays,
  CheckCircle2,
  CreditCard,
  FileSpreadsheet,
  Home,
  Lock,
  MessageCircle,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Unlock,
  Wallet,
  X,
  Zap,
} from 'lucide-react'
import { AutoDismissBanner } from '@/components/auto-dismiss-banner'
import { CollectPaymentModal, type CollectibleBillTarget } from '@/components/collect-payment-modal'
import { useLanguage } from '@/components/language-provider'
import { MonthPicker } from '@/components/month-picker'
import { MonthlyPaymentHistory, type PaymentHistoryRow } from '@/components/monthly-payment-history'
import { PageLoadingOverlay } from '@/components/page-loading-overlay'
import { QuickCollectBar } from '@/components/quick-collect-bar'
import { QuickCollectModal, type QuickActionMode, type QuickRoomItem } from '@/components/quick-collect-modal'
import { Button } from '@/components/ui/button'
import { useModalBackHandler } from '@/lib/use-modal-back-handler'
import { formatCurrency, formatRoomNumber } from '@/lib/utils'
import { buildWhatsAppBillUrl } from '@/lib/whatsapp-bill'

type AdditionalChargeItem = {
  _id: string
  description: string
  amount: number
  date: string
  notes?: string
}

type AdjustmentItem = {
  _id: string
  type: 'discount' | 'positive' | 'negative'
  description: string
  amount: number
  date: string
  notes?: string
}

type PreviousOutstandingItem = {
  billId: string
  billingMonth: string
  unpaidRent: number
  unpaidElectricity: number
  unpaidWifi: number
  unpaidOther: number
  unpaidTotal: number
}

type CategoryState = {
  totalAdditionalCharges: number
  totalPositiveAdjustments: number
  totalDiscounts: number
  totalNegativeAdjustments: number
  currentMonthTotal: number
  rentCap: number
  electricityCap: number
  wifiCap: number
  otherCap: number
  unpaidRent: number
  unpaidElectricity: number
  unpaidWifi: number
  unpaidOther: number
  currentMonthPaid: number
  currentMonthUnpaid: number
}

type MonthlyBillRecord = {
  _id: string
  billingMonth: string
  residentId: string
  roomId: string
  residentName: string
  residentPhone: string
  roomNumber: number
  floor: number
  residentAdvanceBalance: number
  monthlyRent: number
  electricityMainMeterShare: number
  electricityAdditionalCharge: number
  totalElectricity: number
  electricityUnits: number
  wifiCharge: number
  additionalCharges: AdditionalChargeItem[]
  adjustments: AdjustmentItem[]
  totalAdditionalCharges: number
  totalDiscounts: number
  totalPositiveAdjustments: number
  totalNegativeAdjustments: number
  currentMonthTotal: number
  previousOutstandingBreakdown: PreviousOutstandingItem[]
  previousOutstanding: number
  totalPayable: number
  rentPaid: number
  electricityPaid: number
  wifiPaid: number
  otherChargesPaid: number
  previousOutstandingPaid: number
  advanceApplied: number
  currentMonthPaid: number
  totalPaid: number
  currentMonthUnpaid: number
  remainingDue: number
  status: 'paid' | 'partially_paid' | 'unpaid'
  isLocked: boolean
  categoryState: CategoryState
  categoryDue: {
    rentDue: number
    electricityDue: number
    wifiDue: number
    otherDue: number
    previousDue: number
  }
}

type GenerationPreviewItem = {
  residentId: string
  fullName: string
  phone: string
  roomId: string
  roomNumber: number
  floor: number
  monthlyRent: number
  wifiCharge: number
  advanceBalance: number
  electricity: {
    hasAllocation: boolean
    hasFinalizedAllocation: boolean
    units: number
    mainMeterShare: number
    additionalCharge: number
    totalElectricity: number
  }
  previousOutstanding: number
  estimatedTotalPayable: number
  alreadyGenerated: boolean
  missingDataWarnings: string[]
}

type WorkspaceResponse = {
  billingMonth: string
  availableMonths: string[]
  summary: {
    totalMonthlyBills: number
    totalPayable: number
    totalCollected: number
    totalOutstanding: number
    fullyPaidResidents: number
    partiallyPaidResidents: number
    unpaidResidents: number
  }
  bills: MonthlyBillRecord[]
  generationPreview: {
    activeResidentsCount: number
    existingBillsCount: number
    toGenerateCount: number
    isElectricityFinalized: boolean
    warnings: string[]
    residents: GenerationPreviewItem[]
  }
}

type BillPaymentRecord = {
  _id: string
  billingMonth: string
  paymentDate: string
  amountReceived: number
  paymentMethod: string
  transactionReference?: string
  notes?: string
  rentAllocation: number
  electricityAllocation: number
  wifiAllocation: number
  otherAllocation: number
  previousDueAllocation: number
  advanceAllocation: number
  status: 'completed' | 'reversed'
  reversedAt?: string | null
  reversalReason?: string
}

const PRESET_MONTHS = [
  { value: '2026-10', label: 'October 2026' },
  { value: '2026-11', label: 'November 2026' },
  { value: '2026-12', label: 'December 2026' },
]

function formatMonthLabel(yyyyMm: string): string {
  const [yearStr, monthStr] = yyyyMm.split('-')
  const year = Number(yearStr)
  const month = Number(monthStr)
  if (!year || !month) return yyyyMm
  const date = new Date(Date.UTC(year, month - 1, 1))
  return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date)
}

function getStatusBadgeClass(status: 'paid' | 'partially_paid' | 'unpaid'): string {
  if (status === 'paid') {
    return 'border-emerald-200 bg-emerald-50 text-emerald-700'
  }
  if (status === 'partially_paid') {
    return 'border-amber-200 bg-amber-50 text-amber-800'
  }
  return 'border-rose-200 bg-rose-50 text-rose-700'
}

function formatStatusLabel(status: 'paid' | 'partially_paid' | 'unpaid', isBn = false): string {
  if (status === 'paid') return isBn ? 'পরিশোধিত' : 'Paid'
  if (status === 'partially_paid') return isBn ? 'আংশিক' : 'Partially Paid'
  return isBn ? 'বাকি' : 'Unpaid'
}

export function MonthlyRecordsPage() {
  const { lang } = useLanguage()
  const isBn = lang === 'bn'
  const [selectedMonth, setSelectedMonth] = useState('')
  const lastLoadedMonthRef = useRef('')
  const [workspace, setWorkspace] = useState<WorkspaceResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  // Filters
  const [search, setSearch] = useState('')
  const [floorFilter, setFloorFilter] = useState('0')
  const [statusFilter, setStatusFilter] = useState('all')

  // Generation modal state
  const [generateOpen, setGenerateOpen] = useState(false)
  const [wifiOverrides, setWifiOverrides] = useState<Record<string, string>>({})
  const [allowUnfinalizedElectricity, setAllowUnfinalizedElectricity] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [generateError, setGenerateError] = useState('')

  // Payment modal state
  const [collectTarget, setCollectTarget] = useState<CollectibleBillTarget | null>(null)

  // Detailed bill modal state
  const [activeBillId, setActiveBillId] = useState<string | null>(null)
  const [billPayments, setBillPayments] = useState<BillPaymentRecord[]>([])
  const [billDetailError, setBillDetailError] = useState('')
  const [billActionBusy, setBillActionBusy] = useState(false)

  useModalBackHandler(generateOpen, () => setGenerateOpen(false))
  useModalBackHandler(Boolean(activeBillId), () => setActiveBillId(null))

  // Detailed bill forms
  const [wifiEditValue, setWifiEditValue] = useState('')
  const [newChargeDesc, setNewChargeDesc] = useState('')
  const [newChargeAmount, setNewChargeAmount] = useState('')
  const [newChargeDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [newChargeNotes, setNewChargeNotes] = useState('')

  const [newAdjType, setNewAdjType] = useState<'discount' | 'positive' | 'negative'>('discount')
  const [newAdjDesc, setNewAdjDesc] = useState('')
  const [newAdjAmount, setNewAdjAmount] = useState('')
  const [newAdjDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [newAdjNotes, setNewAdjNotes] = useState('')

  const [advanceToApply, setAdvanceToApply] = useState('')
  const [reversingPaymentId, setReversingPaymentId] = useState<string | null>(null)
  const [reversalReason, setReversalReason] = useState('')

  // Overview-style 1-Tap Quick Collect Modal state
  const [quickRooms, setQuickRooms] = useState<QuickRoomItem[]>([])
  const [quickActionMode, setQuickActionMode] = useState<QuickActionMode | null>(null)

  // Lazy-loaded monthly collection history dropdown
  const [historyOpen, setHistoryOpen] = useState(false)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyRows, setHistoryRows] = useState<PaymentHistoryRow[]>([])
  const historyLoadedMonthRef = useRef('')

  const loadMonthPaymentHistory = useCallback(
    async (month: string, bills: WorkspaceResponse['bills']) => {
      if (!month) return
      setHistoryLoading(true)
      try {
        const res = await fetch(`/api/monthly-bills/payments?month=${encodeURIComponent(month)}`)
        const json = await res.json()
        if (res.ok && Array.isArray(json.payments)) {
          const billById = new Map(bills.map((b) => [b._id, b]))
          const rows: PaymentHistoryRow[] = json.payments
            .filter((p: { status?: string }) => p.status !== 'reversed')
            .map((p: {
              _id: string
              billId?: string
              roomNumber?: number
              residentName?: string
              paymentDate?: string
              createdAt?: string
              amountReceived?: number
              paymentMethod?: string
              notes?: string
              rentAllocation?: number
              electricityAllocation?: number
              wifiAllocation?: number
              advanceAllocation?: number
            }) => {
              const matchedBill = p.billId ? billById.get(String(p.billId)) : undefined
              const rAlloc = Number(p.rentAllocation ?? 0)
              const eAlloc = Number(p.electricityAllocation ?? 0)
              const aAlloc = Number(p.advanceAllocation ?? 0)
              let category: PaymentHistoryRow['category'] = 'all'
              if (aAlloc > 0 && rAlloc === 0 && eAlloc === 0) {
                category = 'advance'
              } else if (eAlloc > 0 && rAlloc === 0) {
                category = 'electricity'
              } else if (rAlloc > 0 && eAlloc === 0) {
                category = 'rent'
              }
              return {
                id: String(p._id),
                roomNumber: Number(p.roomNumber ?? matchedBill?.roomNumber ?? 0),
                personName: p.residentName || matchedBill?.residentName || '—',
                date: p.paymentDate || (p.createdAt ? String(p.createdAt).slice(0, 10) : ''),
                recordedAt: p.createdAt ? String(p.createdAt) : undefined,
                sortTime: p.createdAt ? Date.parse(p.createdAt) : Date.parse(p.paymentDate || '') || 0,
                billAmount: Number(matchedBill?.totalPayable ?? 0),
                paidAmount: Number(p.amountReceived ?? 0),
                dueAmount: Number(matchedBill?.remainingDue ?? 0),
                method: p.paymentMethod,
                notes: p.notes,
                category,
                onClick: matchedBill ? () => setActiveBillId(matchedBill._id) : undefined,
              }
            })
          setHistoryRows(rows)
          historyLoadedMonthRef.current = month
        }
      } catch {
        // ignore
      } finally {
        setHistoryLoading(false)
      }
    },
    [],
  )

  useEffect(() => {
    if (!historyOpen || !selectedMonth) return
    if (historyLoadedMonthRef.current === selectedMonth && historyRows.length > 0) return
    void loadMonthPaymentHistory(selectedMonth, workspace?.bills ?? [])
  }, [historyOpen, selectedMonth, workspace?.bills, historyRows.length, loadMonthPaymentHistory])

  useEffect(() => {
    historyLoadedMonthRef.current = ''
    setHistoryRows([])
  }, [selectedMonth, workspace])

  const loadWorkspace = useCallback(async (month: string, silent = false) => {
    if (!silent) setLoading(true)
    setError('')
    try {
      const query = month ? `?month=${encodeURIComponent(month)}` : '?month=auto'
      const response = await fetch(`/api/monthly-bills${query}`, {
        cache: 'no-store',
      })
      const data = await response.json()
      if (!response.ok) {
        setError(data.error ?? 'Failed to load monthly billing workspace.')
      } else {
        setWorkspace(data)
        if (data.billingMonth) {
          lastLoadedMonthRef.current = data.billingMonth
          if (!month) setSelectedMonth(data.billingMonth)
        }
        const initialOverrides: Record<string, string> = {}
        for (const item of data.generationPreview?.residents ?? []) {
          initialOverrides[item.residentId] = String(item.wifiCharge ?? 0)
        }
        setWifiOverrides(initialOverrides)
      }
    } catch {
      setError('Unable to load monthly billing workspace.')
    } finally {
      if (!silent) setLoading(false)
    }
  }, [])

  const refreshQuickRooms = useCallback(async (month: string) => {
    try {
      const roomsRes = await fetch(`/api/dashboard/rooms?month=${encodeURIComponent(month)}`, {
        cache: 'no-store',
      })
      if (roomsRes.ok) {
        const roomsData = await roomsRes.json()
        setQuickRooms(roomsData.rooms ?? [])
      }
    } catch {
      // ignore
    }
  }, [])

  const openQuickCollect = useCallback(async (mode: QuickActionMode) => {
    await refreshQuickRooms(selectedMonth)
    setQuickActionMode(mode)
  }, [refreshQuickRooms, selectedMonth])

  useEffect(() => {
    if (selectedMonth && selectedMonth === lastLoadedMonthRef.current) return
    setQuickRooms([])
    loadWorkspace(selectedMonth)
  }, [selectedMonth, loadWorkspace])

  const loadBillPayments = useCallback(async (billId: string) => {
    try {
      const res = await fetch(`/api/monthly-bills/payments?billId=${encodeURIComponent(billId)}`)
      const data = await res.json()
      if (res.ok) {
        setBillPayments(data.payments ?? [])
      }
    } catch {
      // ignore
    }
  }, [])

  const activeBill = useMemo(
    () => workspace?.bills.find((b) => b._id === activeBillId) ?? null,
    [workspace, activeBillId],
  )

  useEffect(() => {
    if (activeBill) {
      setWifiEditValue(String(activeBill.wifiCharge))
      setAdvanceToApply(
        String(Math.min(activeBill.residentAdvanceBalance || 0, activeBill.currentMonthUnpaid || 0)),
      )
      loadBillPayments(activeBill._id)
    }
  }, [activeBill, loadBillPayments])

  const filteredBills = useMemo(() => {
    const list = workspace?.bills ?? []
    const q = search.trim().toLowerCase()
    const floorNum = Number(floorFilter || 0)

    return list.filter((bill) => {
      if (floorNum && bill.floor !== floorNum) return false
      if (statusFilter !== 'all' && bill.status !== statusFilter) return false
      if (q) {
        const roomStr = formatRoomNumber(bill.roomNumber).toLowerCase()
        const matchName = bill.residentName.toLowerCase().includes(q)
        const matchPhone = bill.residentPhone.toLowerCase().includes(q)
        const matchRoom =
          roomStr.includes(q) || `room ${roomStr}`.includes(q) || String(bill.roomNumber).includes(q)
        if (!matchName && !matchPhone && !matchRoom) return false
      }
      return true
    })
  }, [workspace?.bills, search, floorFilter, statusFilter])

  const handleGenerateBills = async (event: React.FormEvent) => {
    event.preventDefault()
    setGenerating(true)
    setGenerateError('')
    setNotice('')
    try {
      const numericOverrides: Record<string, number> = {}
      for (const [resId, val] of Object.entries(wifiOverrides)) {
        const num = Number(val)
        if (Number.isFinite(num) && num >= 0) {
          numericOverrides[resId] = num
        }
      }
      const response = await fetch('/api/monthly-bills', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          billingMonth: selectedMonth,
          allowUnfinalizedElectricity,
          wifiCharges: numericOverrides,
        }),
      })
      const data = await response.json()
      if (!response.ok) {
        setGenerateError(data.error ?? 'Failed to generate monthly bills.')
      } else {
        setWorkspace(data)
        setGenerateOpen(false)
        setNotice(
          isBn
            ? `${formatMonthLabel(selectedMonth)}-এর ${data.generatedCount}টি মাসিক বিল তৈরি হয়েছে${
                data.skippedCount ? ` (${data.skippedCount}টি আগে থেকেই ছিল)` : ''
              }।`
            : `Generated ${data.generatedCount} monthly bill(s) for ${formatMonthLabel(selectedMonth)}${
                data.skippedCount ? ` (${data.skippedCount} already existed)` : ''
              }.`,
        )
      }
    } catch {
      setGenerateError('Network error while generating monthly bills.')
    } finally {
      setGenerating(false)
    }
  }

  const openCollectModalForBill = (bill: MonthlyBillRecord) => {
    setCollectTarget({
      billId: bill._id,
      billingMonth: bill.billingMonth,
      residentId: bill.residentId,
      residentName: bill.residentName,
      roomNumber: bill.roomNumber,
      floor: bill.floor,
      rentDue: bill.categoryDue.rentDue,
      electricityDue: bill.categoryDue.electricityDue,
      wifiDue: bill.categoryDue.wifiDue,
      otherDue: bill.categoryDue.otherDue,
      previousDueRemaining: bill.categoryDue.previousDue,
      totalPayable: bill.totalPayable,
      totalPaid: bill.totalPaid,
      remainingDue: bill.remainingDue,
    })
  }

  const mutateBill = async (payload: Record<string, unknown>) => {
    if (!activeBill) return false
    setBillActionBusy(true)
    setBillDetailError('')
    try {
      const response = await fetch(`/api/monthly-bills/${activeBill._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await response.json()
      if (!response.ok) {
        setBillDetailError(data.error ?? 'Failed to update bill.')
        return false
      }
      await loadWorkspace(selectedMonth)
      await loadBillPayments(activeBill._id)
      return true
    } catch {
      setBillDetailError('Network error while updating bill.')
      return false
    } finally {
      setBillActionBusy(false)
    }
  }

  const handleReversePayment = async (paymentId: string) => {
    if (!reversalReason.trim()) {
      setBillDetailError('Please enter a reason for reversing the payment.')
      return
    }
    setBillActionBusy(true)
    setBillDetailError('')
    try {
      const response = await fetch('/api/monthly-bills/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reverse',
          paymentId,
          reason: reversalReason.trim(),
        }),
      })
      const data = await response.json()
      if (!response.ok) {
        setBillDetailError(data.error ?? 'Failed to reverse payment.')
      } else {
        setReversingPaymentId(null)
        setReversalReason('')
        await loadWorkspace(selectedMonth)
        if (activeBill) {
          await loadBillPayments(activeBill._id)
        }
      }
    } catch {
      setBillDetailError('Network error while reversing payment.')
    } finally {
      setBillActionBusy(false)
    }
  }

  const summary = workspace?.summary ?? {
    totalMonthlyBills: 0,
    totalPayable: 0,
    totalCollected: 0,
    totalOutstanding: 0,
    fullyPaidResidents: 0,
    partiallyPaidResidents: 0,
    unpaidResidents: 0,
  }

  if (loading && !workspace) {
    return <PageLoadingOverlay />
  }

  return (
    <main className="mx-auto max-w-7xl px-2.5 py-3 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
      {loading && <PageLoadingOverlay />}
      {/* Compact Header & Month Selector */}
      <div className="flex flex-col justify-between gap-2 sm:gap-4 lg:flex-row lg:items-end">
        <div className="hidden sm:block">
          <div className="inline-flex mb-2 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600">
            <CalendarDays aria-hidden="true" className="size-3 text-slate-700" />
            {isBn ? 'মাসিক বিল ও বকেয়া ব্যবস্থাপনা' : 'Monthly billing & due management'}
          </div>
          <h2 className="text-2xl lg:text-3xl font-bold tracking-tight text-slate-950">
            {isBn ? `${formatMonthLabel(selectedMonth)} বিলিং` : `${formatMonthLabel(selectedMonth)} Billing`}
          </h2>
          <p className="mt-1 max-w-2xl text-xs sm:text-sm leading-relaxed text-slate-500">
            {isBn
              ? 'প্রতি মাসের ভাড়া ও বিদ্যুৎ বিল তৈরি করুন এবং আংশিক বা পূর্ণ পেমেন্ট আদায় করুন।'
              : 'Generate monthly bills from rent and finalized electricity shares. Collect partial or full payments with automatic carry-forward.'}
          </p>
        </div>

        <div className="flex items-center justify-between gap-1.5 sm:gap-3 w-full lg:w-auto">
          <MonthPicker
            value={selectedMonth}
            onChange={setSelectedMonth}
            tone="indigo"
            className="flex-1 sm:flex-initial min-w-0"
          />

          <Button
            size="sm"
            className="shrink-0 text-[11px] sm:text-sm h-8 sm:h-9 px-2.5 sm:px-4"
            onClick={() => {
              setGenerateError('')
              setGenerateOpen(true)
            }}
          >
            <FileSpreadsheet data-icon="inline-start" className="size-3.5" />
            {isBn ? 'বিল তৈরি' : 'Generate'}
          </Button>
        </div>
      </div>

      {/* Fast 1-Tap Quick Collect Bar (Shared with Home!) */}
      <section aria-label="Quick bill collection" className="mt-2.5 sm:mt-4">
        <QuickCollectBar onSelect={(mode) => void openQuickCollect(mode)} />
      </section>

      {/* Electricity cycle status banner */}
      {workspace && !workspace.generationPreview.isElectricityFinalized && (
        <div className="mt-2.5 sm:mt-5 flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-2 text-[11px] sm:text-xs text-amber-900">
          <div className="flex items-center gap-1.5 min-w-0">
            <AlertTriangle className="size-3.5 shrink-0 text-amber-600" />
            <span className="truncate sm:whitespace-normal">
              {isBn
                ? `${formatMonthLabel(selectedMonth)}-এর বিদ্যুৎ বিল এখনো ফাইনাল হয়নি।`
                : `Electricity not finalized for ${formatMonthLabel(selectedMonth)}.`}
            </span>
          </div>
          <Link href="/utilities" className="font-semibold underline hover:text-amber-950 shrink-0">
            {isBn ? 'বিদ্যুৎ →' : 'Utilities →'}
          </Link>
        </div>
      )}

      <AutoDismissBanner message={notice} onClear={() => setNotice('')} className="mt-2.5" />

      {error && (
        <div className="mt-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      {/* Compact Colorful Summary Strip (2x2 on Mobile so Zero Text Clips + 3 Status Pills) */}
      <section aria-label="Monthly billing summary" className="mt-2.5 sm:mt-6 space-y-2 sm:space-y-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3.5">
          <article className="flex items-center justify-between sm:block rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-white to-indigo-50/60 px-3 py-2 sm:p-4 shadow-2xs">
            <p className="text-xs font-semibold text-indigo-800/80">{isBn ? 'মোট বিল' : 'Monthly Bills'}</p>
            <p className="sm:mt-1 text-base sm:text-2xl font-extrabold tracking-tight text-slate-950">{summary.totalMonthlyBills}</p>
            <p className="hidden sm:block mt-0.5 text-[11px] text-slate-400">{selectedMonth}</p>
          </article>

          <article className="flex items-center justify-between sm:block rounded-2xl border border-violet-200/80 bg-gradient-to-br from-white to-violet-50/60 px-3 py-2 sm:p-4 shadow-2xs">
            <p className="text-xs font-semibold text-violet-800/80">{isBn ? 'মোট প্রদেয়' : 'Payable'}</p>
            <p className="sm:mt-1 text-base sm:text-2xl font-extrabold tracking-tight text-slate-950">
              {formatCurrency(summary.totalPayable)}
            </p>
            <p className="hidden sm:block mt-0.5 text-[11px] text-slate-400">{isBn ? 'আগের বকেয়াসহ' : 'Includes prior dues'}</p>
          </article>

          <article className="flex items-center justify-between sm:block rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-white to-emerald-50/60 px-3 py-2 sm:p-4 shadow-2xs">
            <p className="text-xs font-semibold text-emerald-800/80">{isBn ? 'মোট আদায়' : 'Collected'}</p>
            <p className="sm:mt-1 text-base sm:text-2xl font-extrabold tracking-tight text-emerald-700">
              {formatCurrency(summary.totalCollected)}
            </p>
            <p className="hidden sm:block mt-0.5 text-[11px] text-slate-400">{isBn ? 'পেমেন্ট ও অ্যাডভান্স' : 'Payments & credits'}</p>
          </article>

          <article className="flex items-center justify-between sm:block rounded-2xl border border-rose-200/80 bg-gradient-to-br from-white to-rose-50/60 px-3 py-2 sm:p-4 shadow-2xs">
            <p className="text-xs font-semibold text-rose-800/80">{isBn ? 'মোট বকেয়া' : 'Due'}</p>
            <p className="sm:mt-1 text-base sm:text-2xl font-extrabold tracking-tight text-rose-600">
              {formatCurrency(summary.totalOutstanding)}
            </p>
            <p className="hidden sm:block mt-0.5 text-[11px] text-slate-400">{isBn ? 'অপরিশোধিত' : 'Remaining unpaid'}</p>
          </article>
        </div>

        <div className="grid grid-cols-3 gap-2 sm:gap-3.5">
          <article className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/80 px-2.5 py-1.5 sm:p-3.5">
            <p className="text-xs font-semibold text-emerald-800">{isBn ? 'পরিশোধিত' : 'Paid'}</p>
            <p className="text-sm sm:text-xl font-extrabold text-emerald-700">{summary.fullyPaidResidents}</p>
          </article>

          <article className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50/80 px-2.5 py-1.5 sm:p-3.5">
            <p className="text-xs font-semibold text-amber-900">{isBn ? 'আংশিক' : 'Partial'}</p>
            <p className="text-sm sm:text-xl font-extrabold text-amber-700">{summary.partiallyPaidResidents}</p>
          </article>

          <article className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50/80 px-2.5 py-1.5 sm:p-3.5">
            <p className="text-xs font-semibold text-rose-800">{isBn ? 'বাকি' : 'Unpaid'}</p>
            <p className="text-sm sm:text-xl font-extrabold text-rose-700">{summary.unpaidResidents}</p>
          </article>
        </div>
      </section>

      {/* Search and Filters in 1 Row on Mobile */}
      <div className="mt-2.5 sm:mt-5 flex items-center gap-1.5 sm:gap-2.5">
        <label className="relative flex-1 min-w-0">
          <Search aria-hidden="true" className="absolute left-2.5 top-2 sm:top-2.5 size-3.5 sm:size-4 text-slate-400" />
          <input
            aria-label="Search monthly bills"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isBn ? 'রুম বা নাম খুঁজুন...' : 'Search room or name...'}
            className="h-8 sm:h-9 w-full rounded-xl border border-slate-200 bg-white pl-7 sm:pl-9 pr-2 text-[11px] sm:text-sm outline-none focus:border-slate-400"
          />
        </label>
        <select
          aria-label="Filter bills by floor"
          value={floorFilter}
          onChange={(e) => setFloorFilter(e.target.value)}
          className="h-8 sm:h-9 rounded-xl border border-slate-200 bg-white px-1.5 sm:px-3 text-[11px] sm:text-sm shrink-0"
        >
          <option value="0">{isBn ? 'সব তলা' : 'Floors'}</option>
          {[1, 2, 3, 4, 5].map((f) => (
            <option key={f} value={f}>
              {isBn ? `${f} তলা` : `F${f}`}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter bills by payment status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-8 sm:h-9 rounded-xl border border-slate-200 bg-white px-1.5 sm:px-3 text-[11px] sm:text-sm shrink-0"
        >
          <option value="all">{isBn ? 'সব' : 'All'}</option>
          <option value="paid">{isBn ? 'পরিশোধিত' : 'Paid'}</option>
          <option value="partially_paid">{isBn ? 'আংশিক' : 'Partial'}</option>
          <option value="unpaid">{isBn ? 'বাকি' : 'Unpaid'}</option>
        </select>
      </div>

      {/* Mobile & Tablet Compact Card View (No Side-Scrolling!) */}
      <div className="mt-2.5 space-y-2 lg:hidden">
        {filteredBills.map((bill) => {
          return (
            <article
              key={bill._id}
              className="rounded-xl border border-slate-200 bg-white p-2.5 shadow-2xs transition hover:border-slate-300"
            >
              {/* Card Header: Room + Resident & Status */}
              <div className="flex items-start justify-between gap-2 pb-1.5 border-b border-slate-100">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-slate-950 text-xs">
                      {isBn ? `রুম ${formatRoomNumber(bill.roomNumber)}` : `Room ${formatRoomNumber(bill.roomNumber)}`}
                    </span>
                    <span className="text-[10px] font-medium text-slate-400">
                      {isBn ? `${bill.floor} তলা` : `F${bill.floor}`}
                    </span>
                    <span className="text-slate-300">·</span>
                    <Link
                      href={`/residents/${bill.residentId}`}
                      className="font-medium text-xs text-slate-800 hover:underline truncate"
                    >
                      {bill.residentName}
                    </Link>
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-medium shrink-0 ${getStatusBadgeClass(
                    bill.status,
                  )}`}
                >
                  {bill.isLocked && <Lock className="size-2.5" />}
                  {formatStatusLabel(bill.status, isBn)}
                </span>
              </div>

              {/* Compact 4-Column Bill Breakdown */}
              <div className="grid grid-cols-4 gap-1 py-1.5 text-center bg-slate-50/70 rounded-lg my-1.5 px-1">
                <div>
                  <p className="text-[9px] text-slate-400">{isBn ? 'ভাড়া' : 'Rent'}</p>
                  <p className="text-[11px] font-semibold text-slate-800">{formatCurrency(bill.monthlyRent)}</p>
                </div>
                <div>
                  <p className="text-[9px] text-slate-400">{isBn ? 'বিদ্যুৎ' : 'Elec'}</p>
                  <p className="text-[11px] font-semibold text-slate-800">{formatCurrency(bill.totalElectricity)}</p>
                </div>
                <div>
                  <p className="text-[9px] text-slate-400">{isBn ? 'ওয়াইফাই' : 'WiFi'}</p>
                  <p className="text-[11px] font-semibold text-slate-800">{formatCurrency(bill.wifiCharge)}</p>
                </div>
                <div>
                  <p className="text-[9px] text-slate-400">{isBn ? 'পূর্বের' : 'Prev'}</p>
                  <p
                    className={`text-[11px] font-semibold ${
                      bill.previousOutstanding > 0 ? 'text-amber-700' : 'text-slate-500'
                    }`}
                  >
                    {formatCurrency(bill.previousOutstanding)}
                  </p>
                </div>
              </div>

              {/* Card Footer: Total, Paid, Due & Action Buttons */}
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[10.5px] text-slate-500 truncate">
                    {isBn ? 'মোট:' : 'Total:'}{' '}
                    <span className="font-semibold text-slate-900">{formatCurrency(bill.totalPayable)}</span>
                    {' · '}
                    {isBn ? 'বাকি:' : 'Due:'}{' '}
                    <span className="font-bold text-rose-600">{formatCurrency(bill.remainingDue)}</span>
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {bill.remainingDue > 0 && (() => {
                    const waUrl = buildWhatsAppBillUrl({
                      phone: bill.residentPhone,
                      name: bill.residentName,
                      roomNumber: bill.roomNumber,
                      billingMonth: bill.billingMonth,
                      rentDue: bill.categoryDue?.rentDue ?? bill.monthlyRent,
                      electricityDue: bill.categoryDue?.electricityDue ?? bill.totalElectricity,
                      electricityUnits: bill.electricityUnits,
                      wifiDue: bill.categoryDue?.wifiDue ?? bill.wifiCharge,
                      previousDue: bill.previousOutstanding,
                      totalDue: bill.remainingDue,
                      lang,
                    })
                    return waUrl ? (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="Send bill on WhatsApp"
                        title={isBn ? 'হোয়াটসঅ্যাপে বিল পাঠান' : 'Send bill on WhatsApp'}
                        className="inline-flex h-6.5 w-6.5 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                      >
                        <MessageCircle className="size-3.5" />
                      </a>
                    ) : null
                  })()}
                  {!bill.isLocked && (
                    <Button size="xs" className="h-6.5 px-2 text-[11px]" onClick={() => openCollectModalForBill(bill)}>
                      <CreditCard className="size-3" /> {isBn ? 'আদায়' : 'Collect'}
                    </Button>
                  )}
                  <Button
                    size="xs"
                    variant="outline"
                    className="h-6.5 px-2 text-[11px]"
                    onClick={() => {
                      setBillDetailError('')
                      setActiveBillId(bill._id)
                    }}
                  >
                    {isBn ? 'বিস্তারিত' : 'Details'}
                  </Button>
                </div>
              </div>
            </article>
          )
        })}

        {!loading && filteredBills.length === 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
            {workspace?.bills.length === 0
              ? isBn
                ? `${formatMonthLabel(selectedMonth)}-এর কোনো মাসিক বিল এখনো তৈরি হয়নি। উপরের "বিল তৈরি" বাটনে ক্লিক করুন।`
                : `No monthly bills generated for ${formatMonthLabel(selectedMonth)} yet. Click "Generate" above to start.`
              : isBn
                ? 'এই ফিল্টারে কোনো বিল পাওয়া যায়নি।'
                : 'No monthly bills match the current filters.'}
          </div>
        )}
      </div>

      {/* Desktop Monthly Bills Table */}
      <div className="mt-5 hidden lg:block overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1080px] text-left text-sm">
            <thead className="border-b border-slate-100 bg-slate-50 text-xs uppercase tracking-wide text-slate-400">
              <tr>
                <th className="px-4 py-3.5">{isBn ? 'রুম' : 'Room'}</th>
                <th className="px-4 py-3.5">{isBn ? 'ভাড়াটিয়া' : 'Resident'}</th>
                <th className="px-4 py-3.5">{isBn ? 'ভাড়া' : 'Rent'}</th>
                <th className="px-4 py-3.5">{isBn ? 'বিদ্যুৎ' : 'Electricity'}</th>
                <th className="px-4 py-3.5">{isBn ? 'ওয়াইফাই' : 'WiFi'}</th>
                <th className="px-4 py-3.5">{isBn ? 'অন্যান্য' : 'Other'}</th>
                <th className="px-4 py-3.5">{isBn ? 'আগের বকেয়া' : 'Prev. Due'}</th>
                <th className="px-4 py-3.5">{isBn ? 'মোট বিল' : 'Total Payable'}</th>
                <th className="px-4 py-3.5">{isBn ? 'জমা' : 'Paid'}</th>
                <th className="px-4 py-3.5">{isBn ? 'বকেয়া' : 'Due'}</th>
                <th className="px-4 py-3.5">{isBn ? 'অবস্থা' : 'Status'}</th>
                <th className="px-4 py-3.5 text-right">{isBn ? 'অ্যাকশন' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredBills.map((bill) => {
                const netOther =
                  bill.totalAdditionalCharges +
                  bill.totalPositiveAdjustments -
                  bill.totalDiscounts -
                  bill.totalNegativeAdjustments
                return (
                  <tr key={bill._id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3.5 font-medium text-slate-900">
                      Room {formatRoomNumber(bill.roomNumber)}
                      <p className="text-[11px] font-normal text-slate-400">Floor {bill.floor}</p>
                    </td>
                    <td className="px-4 py-3.5">
                      <Link
                        href={`/residents/${bill.residentId}`}
                        className="font-medium text-slate-900 hover:underline"
                      >
                        {bill.residentName}
                      </Link>
                      <p className="text-xs text-slate-400">{bill.residentPhone}</p>
                    </td>
                    <td className="px-4 py-3.5 text-slate-700">{formatCurrency(bill.monthlyRent)}</td>
                    <td className="px-4 py-3.5 text-slate-700">
                      {formatCurrency(bill.totalElectricity)}
                      <p className="text-[11px] text-slate-400">
                        {formatCurrency(bill.electricityMainMeterShare)} + {formatCurrency(bill.electricityAdditionalCharge)}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-slate-700">{formatCurrency(bill.wifiCharge)}</td>
                    <td className="px-4 py-3.5 text-slate-700">
                      {formatCurrency(netOther)}
                      {(bill.totalDiscounts > 0 || bill.totalNegativeAdjustments > 0) && (
                        <p className="text-[11px] text-emerald-600">
                          -{formatCurrency(bill.totalDiscounts + bill.totalNegativeAdjustments)} adj
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-slate-700">
                      {bill.previousOutstanding > 0 ? (
                        <span className="font-medium text-amber-700">{formatCurrency(bill.previousOutstanding)}</span>
                      ) : (
                        <span className="text-slate-400">{formatCurrency(0)}</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 font-semibold text-slate-950">{formatCurrency(bill.totalPayable)}</td>
                    <td className="px-4 py-3.5 font-medium text-emerald-700">{formatCurrency(bill.totalPaid)}</td>
                    <td className="px-4 py-3.5 font-semibold text-rose-600">{formatCurrency(bill.remainingDue)}</td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${getStatusBadgeClass(
                          bill.status,
                        )}`}
                      >
                        {bill.isLocked && <Lock className="size-3" />}
                        {formatStatusLabel(bill.status)}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {!bill.isLocked && (
                          <Button size="xs" onClick={() => openCollectModalForBill(bill)}>
                            <CreditCard className="size-3" /> Collect
                          </Button>
                        )}
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() => {
                            setBillDetailError('')
                            setActiveBillId(bill._id)
                          }}
                        >
                          Details
                        </Button>
                      </div>
                    </td>
                  </tr>
                )
              })}
              {!loading && filteredBills.length === 0 && (
                <tr>
                  <td colSpan={12} className="px-5 py-14 text-center text-sm text-slate-500">
                    {workspace?.bills.length === 0
                      ? `No monthly bills generated for ${formatMonthLabel(selectedMonth)} yet. Click "Generate Monthly Bills" above to start.`
                      : 'No monthly bills match the current filters.'}
                  </td>
                </tr>
              )}
              {loading && (
                <tr>
                  <td colSpan={12} className="px-5 py-14 text-center text-sm text-slate-400">
                    Loading monthly billing records...
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Collapsible Monthly Collection History (Rent / Electricity / Advance, Latest on top) */}
      <MonthlyPaymentHistory
        id="bills-payment-history"
        month={selectedMonth}
        title={isBn ? 'এই মাসের আদায় হিস্ট্রি (ভাড়া ও বিদ্যুৎ)' : 'Monthly Collection History (Rent & Electricity)'}
        accent="indigo"
        showCategoryTabs
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        loading={historyLoading}
        items={historyRows}
        totalCollectedSummary={summary.totalCollected}
        className="mt-4"
      />

      {/* Generate Monthly Bills Modal */}
      {generateOpen && workspace && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/45 backdrop-blur-xs p-3 sm:p-4"
          onClick={() => setGenerateOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="generate-bills-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl border border-indigo-100"
          >
            {/* Pinned Header */}
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:px-6 sm:py-4 shrink-0">
              <div className="min-w-0">
                <p className="text-[10.5px] font-bold uppercase tracking-wide text-indigo-600">
                  {isBn ? 'বিল তৈরির প্রিভিউ' : 'Pre-generation Preview'} · {formatMonthLabel(selectedMonth)}
                </p>
                <h3 id="generate-bills-title" className="mt-0.5 text-base sm:text-xl font-bold text-slate-950">
                  {isBn ? 'মাসিক বিল তৈরি করুন' : 'Generate Monthly Bills'}
                </h3>
                <p className="mt-0.5 text-[11px] sm:text-xs text-slate-500">
                  {isBn
                    ? `চালু ভাড়াটিয়া: ${workspace.generationPreview.activeResidentsCount} · তৈরি আছে: ${workspace.generationPreview.existingBillsCount} · নতুন তৈরি হবে: ${workspace.generationPreview.toGenerateCount}`
                    : `Active: ${workspace.generationPreview.activeResidentsCount} · Generated: ${workspace.generationPreview.existingBillsCount} · Ready: ${workspace.generationPreview.toGenerateCount}`}
                </p>
              </div>
              <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={() => setGenerateOpen(false)}>
                <X className="size-4" />
              </Button>
            </div>

            <form onSubmit={handleGenerateBills} className="flex-1 flex flex-col overflow-hidden">
              <div className="flex-1 overflow-y-auto px-4 py-3 sm:px-6 sm:py-4 space-y-3">
                {!workspace.generationPreview.isElectricityFinalized && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    <p className="font-bold">
                      {isBn
                        ? `সতর্কতা: ${formatMonthLabel(selectedMonth)}-এর বিদ্যুৎ বিল এখনো ফাইনাল হয়নি।`
                        : `Warning: Electricity for ${formatMonthLabel(selectedMonth)} is not finalized.`}
                    </p>
                    <p className="mt-1 text-[11px] text-amber-800">
                      {isBn
                        ? 'বিদ্যুৎ ফাইনাল করার পর বিল তৈরি করলে হিসাব একদম ঠিক থাকবে।'
                        : 'Finalizing electricity first ensures complete accuracy.'}
                    </p>
                    <label className="mt-2 flex items-center gap-2 font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allowUnfinalizedElectricity}
                        onChange={(e) => setAllowUnfinalizedElectricity(e.target.checked)}
                        className="size-4 rounded border-amber-300 accent-amber-600"
                      />
                      <span>
                        {isBn
                          ? 'বিদ্যুৎ ফাইনাল ছাড়াই বিল তৈরি করুন'
                          : 'Allow generating bills before electricity is finalized'}
                      </span>
                    </label>
                  </div>
                )}

                {/* Mobile Zero-Scroll Preview Cards */}
                <div className="space-y-2 lg:hidden">
                  {workspace.generationPreview.residents.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">
                      {isBn
                        ? 'কোনো ভাড়াটিয়া পাওয়া যায়নি। প্রথমে রুমে ভাড়াটিয়া যোগ করুন।'
                        : 'No active residents found. Assign active residents to rooms first.'}
                    </div>
                  ) : (
                    workspace.generationPreview.residents.map((item) => {
                      const estPayable =
                        Math.round(
                          (item.monthlyRent +
                            item.electricity.totalElectricity +
                            item.previousOutstanding +
                            Number.EPSILON) *
                            100,
                        ) / 100
                      return (
                        <div
                          key={item.residentId}
                          className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-900 truncate">
                              {isBn ? 'রুম' : 'R'} {formatRoomNumber(item.roomNumber)} · {item.fullName}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0 ${
                                item.alreadyGenerated
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-indigo-50 text-indigo-700'
                              }`}
                            >
                              {item.alreadyGenerated
                                ? isBn
                                  ? 'তৈরি আছে'
                                  : 'Generated'
                                : isBn
                                  ? 'প্রস্তুত'
                                  : 'Ready'}
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-1.5 text-[10.5px]">
                            <div className="rounded-lg bg-slate-50 px-2 py-1">
                              <span className="block text-slate-400">{isBn ? 'ভাড়া' : 'Rent'}</span>
                              <span className="font-bold text-slate-900">{formatCurrency(item.monthlyRent)}</span>
                            </div>
                            <div className="rounded-lg bg-amber-50/70 px-2 py-1">
                              <span className="block text-amber-700/80">{isBn ? 'বিদ্যুৎ' : 'Elec'}</span>
                              <span className="font-bold text-amber-800">
                                {formatCurrency(item.electricity.totalElectricity)}
                              </span>
                            </div>
                            <div className="rounded-lg bg-indigo-50/70 px-2 py-1">
                              <span className="block text-indigo-700/80">{isBn ? 'মোট' : 'Total'}</span>
                              <span className="font-extrabold text-indigo-700">{formatCurrency(estPayable)}</span>
                            </div>
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>

                {/* Desktop Table Preview */}
                <div className="hidden lg:block max-h-96 overflow-y-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500">
                      <tr>
                        <th className="px-3 py-2.5">{isBn ? 'রুম' : 'Room'}</th>
                        <th className="px-3 py-2.5">{isBn ? 'ভাড়াটিয়া' : 'Resident'}</th>
                        <th className="px-3 py-2.5">{isBn ? 'ভাড়া' : 'Rent'}</th>
                        <th className="px-3 py-2.5">{isBn ? 'বিদ্যুৎ' : 'Electricity'}</th>
                        <th className="px-3 py-2.5">{isBn ? 'আগের বাকি' : 'Prev. Due'}</th>
                        <th className="px-3 py-2.5">{isBn ? 'মোট বিল' : 'Est. Payable'}</th>
                        <th className="px-3 py-2.5">{isBn ? 'অবস্থা' : 'Status'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {workspace.generationPreview.residents.map((item) => {
                        const estPayable =
                          Math.round(
                            (item.monthlyRent +
                              item.electricity.totalElectricity +
                              item.previousOutstanding +
                              Number.EPSILON) *
                              100,
                          ) / 100
                        return (
                          <tr key={item.residentId}>
                            <td className="px-3 py-2.5 font-medium">
                              {isBn ? 'রুম' : 'Room'} {formatRoomNumber(item.roomNumber)}
                            </td>
                            <td className="px-3 py-2.5">{item.fullName}</td>
                            <td className="px-3 py-2.5">{formatCurrency(item.monthlyRent)}</td>
                            <td className="px-3 py-2.5">
                              {formatCurrency(item.electricity.totalElectricity)}
                              {!item.electricity.hasFinalizedAllocation && (
                                <span className="ml-1 text-[10px] text-amber-600">
                                  ({isBn ? 'খসড়া' : 'Draft'})
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2.5">{formatCurrency(item.previousOutstanding)}</td>
                            <td className="px-3 py-2.5 font-semibold">{formatCurrency(estPayable)}</td>
                            <td className="px-3 py-2.5">
                              {item.alreadyGenerated ? (
                                <span className="text-emerald-600">{isBn ? 'তৈরি আছে' : 'Already generated'}</span>
                              ) : (
                                <span className="text-slate-600">{isBn ? 'প্রস্তুত' : 'Ready'}</span>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                      {workspace.generationPreview.residents.length === 0 && (
                        <tr>
                          <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                            {isBn
                              ? 'কোনো ভাড়াটিয়া পাওয়া যায়নি। প্রথমে রুমে ভাড়াটিয়া যোগ করুন।'
                              : 'No active residents found. Assign active residents to rooms first.'}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {generateError && (
                  <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{generateError}</p>
                )}
              </div>

              {/* Pinned Footer */}
              <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-4 py-3 sm:px-6 shrink-0">
                <Button type="button" variant="outline" size="sm" onClick={() => setGenerateOpen(false)}>
                  {isBn ? 'বাতিল' : 'Cancel'}
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={generating || workspace.generationPreview.toGenerateCount === 0}
                >
                  {generating
                    ? isBn
                      ? 'তৈরি হচ্ছে...'
                      : 'Generating...'
                    : isBn
                      ? `${workspace.generationPreview.toGenerateCount}টি বিল তৈরি করুন`
                      : `Generate ${workspace.generationPreview.toGenerateCount} Bill(s)`}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Detailed Bill View Modal */}
      {activeBill && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/40 p-3 sm:p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="bill-detail-title"
            className="my-4 sm:my-8 max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white p-3.5 sm:p-6 shadow-xl"
          >
            <div className="flex flex-wrap items-start justify-between gap-2.5 sm:gap-4 border-b border-slate-100 pb-3 sm:pb-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    {isBn ? 'মাসিক বিল' : 'Monthly Bill'} · {formatMonthLabel(activeBill.billingMonth)}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${getStatusBadgeClass(
                      activeBill.status,
                    )}`}
                  >
                    {formatStatusLabel(activeBill.status, isBn)}
                  </span>
                </div>
                <h3 id="bill-detail-title" className="mt-1 text-lg sm:text-2xl font-bold text-slate-950 truncate">
                  {activeBill.residentName} · {isBn ? `রুম ${formatRoomNumber(activeBill.roomNumber)}` : `Room ${formatRoomNumber(activeBill.roomNumber)}`}
                </h3>
                <p className="text-[11px] sm:text-xs text-slate-500">
                  {isBn ? `${activeBill.floor} তলা` : `Floor ${activeBill.floor}`} · {isBn ? 'ফোন:' : 'Phone:'} {activeBill.residentPhone}
                </p>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2">
                {!activeBill.isLocked && (
                  <Button size="sm" className="h-8 px-2.5 text-xs" onClick={() => openCollectModalForBill(activeBill)}>
                    <CreditCard data-icon="inline-start" className="size-3.5" /> {isBn ? 'পেমেন্ট নিন' : 'Collect Payment'}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 px-2.5 text-xs"
                  disabled={billActionBusy}
                  onClick={() =>
                    mutateBill({
                      action: activeBill.isLocked ? 'unlock' : 'lock',
                      reason: 'Owner manual toggle',
                    })
                  }
                >
                  {activeBill.isLocked ? (
                    <>
                      <Unlock data-icon="inline-start" className="size-3.5" /> {isBn ? 'আনলক' : 'Unlock Bill'}
                    </>
                  ) : (
                    <>
                      <Lock data-icon="inline-start" className="size-3.5" /> {isBn ? 'লক করুন' : 'Lock Bill'}
                    </>
                  )}
                </Button>
                <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={() => setActiveBillId(null)}>
                  <X className="size-4" />
                </Button>
              </div>
            </div>

            {billDetailError && (
              <div className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{billDetailError}</div>
            )}

            {/* Formula Summary Breakdown (Compact 2x2 on Mobile) */}
            <div className="mt-3 sm:mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 sm:p-3.5">
                <p className="text-[11px] sm:text-xs font-medium text-slate-500">
                  {isBn ? 'এই মাসের মোট বিল' : 'Current Month Total'}
                </p>
                <p className="mt-0.5 sm:mt-1 text-base sm:text-lg font-bold text-slate-900">
                  {formatCurrency(activeBill.currentMonthTotal)}
                </p>
                <p className="text-[10px] sm:text-[11px] text-slate-400">
                  {isBn ? 'বাকি:' : 'Unpaid:'} {formatCurrency(activeBill.currentMonthUnpaid)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 sm:p-3.5">
                <p className="text-[11px] sm:text-xs font-medium text-slate-500">
                  {isBn ? 'পূর্বের বকেয়া' : 'Previous Outstanding'}
                </p>
                <p className="mt-0.5 sm:mt-1 text-base sm:text-lg font-bold text-amber-700">
                  {formatCurrency(activeBill.previousOutstanding)}
                </p>
                <p className="text-[10px] sm:text-[11px] text-slate-400">
                  {isBn ? 'আগের জমা:' : 'Paid prior:'} {formatCurrency(activeBill.previousOutstandingPaid)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 sm:p-3.5">
                <p className="text-[11px] sm:text-xs font-medium text-slate-500">
                  {isBn ? 'মোট প্রদেয় / জমা' : 'Total Payable / Paid'}
                </p>
                <p className="mt-0.5 sm:mt-1 text-base sm:text-lg font-bold text-slate-950">
                  {formatCurrency(activeBill.totalPayable)}
                </p>
                <p className="text-[10px] sm:text-[11px] font-semibold text-emerald-700">
                  {isBn ? 'জমা:' : 'Paid:'} {formatCurrency(activeBill.totalPaid)}
                  {activeBill.advanceApplied > 0 && ` (+${formatCurrency(activeBill.advanceApplied)} ${isBn ? 'অগ্রিম' : 'adv'})`}
                </p>
              </div>
              <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-2.5 sm:p-3.5">
                <p className="text-[11px] sm:text-xs font-medium text-rose-700">
                  {isBn ? 'অবশিষ্ট বাকি' : 'Remaining Due'}
                </p>
                <p className="mt-0.5 sm:mt-1 text-base sm:text-lg font-bold text-rose-700">
                  {formatCurrency(activeBill.remainingDue)}
                </p>
                <p className="text-[10px] sm:text-[11px] text-rose-600">
                  {isBn ? 'পরের মাসে যোগ হবে' : 'Carries forward if unpaid'}
                </p>
              </div>
            </div>

            {/* Category Breakdown & WiFi edit */}
            <div className="mt-3.5 sm:mt-5 grid gap-3 sm:gap-5 lg:grid-cols-2">
              <div className="rounded-xl border border-slate-200 p-3 sm:p-4">
                <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                  {isBn ? 'মূল বিল ও খাতভিত্তিক বকেয়া' : 'Core Charges & Category Balances'}
                </h4>
                <dl className="mt-2 divide-y divide-slate-100 text-xs">
                  <div className="flex items-center justify-between py-2">
                    <div>
                      <dt className="font-semibold text-slate-800">{isBn ? '১. মাসিক ভাড়া' : 'A. Monthly Rent'}</dt>
                      <dd className="text-[11px] text-slate-400">
                        {isBn ? 'জমা:' : 'Paid:'} {formatCurrency(activeBill.rentPaid)}
                      </dd>
                    </div>
                    <div className="text-right">
                      <p className="font-bold text-slate-900">{formatCurrency(activeBill.monthlyRent)}</p>
                      <p className="text-[11px] font-semibold text-rose-600">
                        {isBn ? 'বাকি:' : 'Due:'} {formatCurrency(activeBill.categoryDue.rentDue)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between py-2">
                    <div className="min-w-0 pr-2">
                      <dt className="font-semibold text-slate-800">
                        {isBn
                          ? `২. বিদ্যুৎ বিল (${activeBill.electricityUnits} ইউনিট)`
                          : `B. Electricity (${activeBill.electricityUnits} units)`}
                      </dt>
                      <dd className="text-[10.5px] text-slate-400">
                        {isBn ? 'মেইন শেয়ার' : 'Main'} {formatCurrency(activeBill.electricityMainMeterShare)} +{' '}
                        {isBn ? 'অতিরিক্ত' : 'Extra'} {formatCurrency(activeBill.electricityAdditionalCharge)} ·{' '}
                        {isBn ? 'জমা:' : 'Paid:'} {formatCurrency(activeBill.electricityPaid)}
                      </dd>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-bold text-slate-900">{formatCurrency(activeBill.totalElectricity)}</p>
                      <p className="text-[11px] font-semibold text-rose-600">
                        {isBn ? 'বাকি:' : 'Due:'} {formatCurrency(activeBill.categoryDue.electricityDue)}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <div>
                      <dt className="font-semibold text-slate-800">{isBn ? '৩. ওয়াইফাই বিল' : 'C. WiFi Charge'}</dt>
                      <dd className="text-[11px] text-slate-400">
                        {isBn ? 'জমা:' : 'Paid:'} {formatCurrency(activeBill.wifiPaid)}
                      </dd>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {!activeBill.isLocked ? (
                        <>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={wifiEditValue}
                            onChange={(e) => setWifiEditValue(e.target.value)}
                            className="h-7 w-20 rounded border border-slate-200 px-2 text-xs"
                          />
                          <Button
                            size="xs"
                            variant="outline"
                            disabled={billActionBusy}
                            onClick={() =>
                              mutateBill({
                                action: 'update_wifi',
                                wifiCharge: Number(wifiEditValue),
                                saveAsResidentDefault: true,
                              })
                            }
                          >
                            {isBn ? 'সেভ' : 'Save'}
                          </Button>
                        </>
                      ) : (
                        <span className="font-bold text-slate-900">{formatCurrency(activeBill.wifiCharge)}</span>
                      )}
                      <span className="text-[11px] font-semibold text-rose-600">
                        {isBn ? 'বাকি:' : 'Due:'} {formatCurrency(activeBill.categoryDue.wifiDue)}
                      </span>
                    </div>
                  </div>
                </dl>

                {/* Advance Balance Application */}
                {activeBill.residentAdvanceBalance > 0 && !activeBill.isLocked && activeBill.currentMonthUnpaid > 0 && (
                  <div className="mt-2.5 rounded-lg border border-emerald-200 bg-emerald-50/70 p-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-900">
                        <Wallet className="size-3.5" />{' '}
                        {isBn ? 'উপলব্ধ অ্যাডভান্স ব্যালেন্স:' : 'Advance Credit Available:'}{' '}
                        {formatCurrency(activeBill.residentAdvanceBalance)}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        max={Math.min(activeBill.residentAdvanceBalance, activeBill.currentMonthUnpaid)}
                        value={advanceToApply}
                        onChange={(e) => setAdvanceToApply(e.target.value)}
                        className="h-7 w-24 rounded border border-emerald-300 bg-white px-2 text-xs"
                      />
                      <Button
                        size="xs"
                        disabled={billActionBusy}
                        onClick={() =>
                          mutateBill({
                            action: 'apply_advance',
                            amount: Number(advanceToApply),
                          })
                        }
                      >
                        {isBn ? 'অ্যাডভান্স সমন্বয় করুন' : 'Apply Advance'}
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              {/* Previous Outstanding Breakdown */}
              <div className="rounded-xl border border-slate-200 p-3 sm:p-4">
                <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                  {isBn
                    ? `পূর্বের বকেয়ার বিবরণ (${formatCurrency(activeBill.previousOutstanding)})`
                    : `Carried-Forward Previous Outstanding (${formatCurrency(activeBill.previousOutstanding)})`}
                </h4>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {isBn
                    ? 'আগের মাসগুলোর অপরিশোধিত ভাড়া ও বিলের হিসাব।'
                    : 'Preserves original billing month and charge categories without overwriting prior bills.'}
                </p>
                {activeBill.previousOutstandingBreakdown.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-400">
                    {isBn ? 'আগের মাসের কোনো বকেয়া নেই।' : 'No unpaid balances carried forward from previous months.'}
                  </p>
                ) : (
                  <div className="mt-2.5 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-100 text-[10.5px] uppercase text-slate-400">
                        <tr>
                          <th className="py-1.5">{isBn ? 'আগের মাস' : 'Origin Month'}</th>
                          <th className="py-1.5">{isBn ? 'ভাড়া' : 'Rent'}</th>
                          <th className="py-1.5">{isBn ? 'বিদ্যুৎ' : 'Elec.'}</th>
                          <th className="py-1.5">{isBn ? 'ওয়াইফাই' : 'WiFi'}</th>
                          <th className="py-1.5">{isBn ? 'অন্যান্য' : 'Other'}</th>
                          <th className="py-1.5 text-right">{isBn ? 'মোট বাকি' : 'Unpaid Total'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {activeBill.previousOutstandingBreakdown.map((item) => (
                          <tr key={item.billId || item.billingMonth}>
                            <td className="py-1.5 font-medium">{item.billingMonth}</td>
                            <td className="py-1.5">{formatCurrency(item.unpaidRent)}</td>
                            <td className="py-1.5">{formatCurrency(item.unpaidElectricity)}</td>
                            <td className="py-1.5">{formatCurrency(item.unpaidWifi)}</td>
                            <td className="py-1.5">{formatCurrency(item.unpaidOther)}</td>
                            <td className="py-1.5 text-right font-semibold text-amber-700">
                              {formatCurrency(item.unpaidTotal)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            {/* Additional Charges & Discounts/Adjustments */}
            <div className="mt-3.5 sm:mt-5 grid gap-3 sm:gap-5 lg:grid-cols-2">
              {/* D. Additional Charges */}
              <div className="rounded-xl border border-slate-200 p-3 sm:p-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                    {isBn
                      ? `অতিরিক্ত চার্জ (${formatCurrency(activeBill.totalAdditionalCharges)})`
                      : `D. Additional Charges (${formatCurrency(activeBill.totalAdditionalCharges)})`}
                  </h4>
                </div>
                <div className="mt-2.5 space-y-2">
                  {activeBill.additionalCharges.map((charge) => (
                    <div
                      key={charge._id}
                      className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-2 text-xs"
                    >
                      <div>
                        <p className="font-medium text-slate-800">{charge.description}</p>
                        <p className="text-[10.5px] text-slate-400">
                          {charge.date}
                          {charge.notes ? ` · ${charge.notes}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900">{formatCurrency(charge.amount)}</span>
                        {!activeBill.isLocked && (
                          <button
                            type="button"
                            aria-label="Remove charge"
                            onClick={() => mutateBill({ action: 'remove_charge', chargeId: charge._id })}
                            className="text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  {activeBill.additionalCharges.length === 0 && (
                    <p className="text-xs text-slate-400">
                      {isBn ? 'কোনো অতিরিক্ত চার্জ নেই।' : 'No additional charges recorded.'}
                    </p>
                  )}
                </div>

                {!activeBill.isLocked && (
                  <div className="mt-2.5 grid grid-cols-2 gap-1.5 border-t border-slate-100 pt-2.5 sm:grid-cols-3">
                    <input
                      type="text"
                      placeholder={isBn ? 'বিবরণ (যেমন: মেরামত)' : 'Description (e.g. Repair)'}
                      value={newChargeDesc}
                      onChange={(e) => setNewChargeDesc(e.target.value)}
                      className="col-span-2 sm:col-span-1 h-8 rounded border border-slate-200 px-2 text-xs"
                    />
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      placeholder={isBn ? 'টাকা (৳)' : 'Amount (৳)'}
                      value={newChargeAmount}
                      onChange={(e) => setNewChargeAmount(e.target.value)}
                      className="h-8 rounded border border-slate-200 px-2 text-xs"
                    />
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={billActionBusy}
                      onClick={async () => {
                        const ok = await mutateBill({
                          action: 'add_charge',
                          description: newChargeDesc,
                          amount: Number(newChargeAmount),
                          date: newChargeDate,
                          notes: newChargeNotes,
                        })
                        if (ok) {
                          setNewChargeDesc('')
                          setNewChargeAmount('')
                          setNewChargeNotes('')
                        }
                      }}
                    >
                      <Plus className="size-3" /> {isBn ? 'যোগ করুন' : 'Add Charge'}
                    </Button>
                  </div>
                )}
              </div>

              {/* E. Discounts & Adjustments */}
              <div className="rounded-xl border border-slate-200 p-3 sm:p-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                    {isBn ? 'ডিসকাউন্ট ও অ্যাডজাস্টমেন্ট' : 'Discounts & Adjustments'}
                  </h4>
                  <span className="text-[11px] text-slate-500">
                    +{formatCurrency(activeBill.totalPositiveAdjustments)} / -
                    {formatCurrency(activeBill.totalDiscounts + activeBill.totalNegativeAdjustments)}
                  </span>
                </div>
                <div className="mt-2.5 space-y-2">
                  {activeBill.adjustments.map((adj) => (
                    <div
                      key={adj._id}
                      className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-2 text-xs"
                    >
                      <div>
                        <p className="font-medium text-slate-800">
                          <span className="mr-1.5 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] uppercase">
                            {adj.type === 'discount'
                              ? isBn ? 'ডিসকাউন্ট' : 'Discount'
                              : adj.type === 'positive'
                                ? isBn ? 'যোগ' : 'Plus'
                                : isBn ? 'বিয়োগ' : 'Minus'}
                          </span>
                          {adj.description}
                        </p>
                        <p className="text-[10.5px] text-slate-400">
                          {adj.date}
                          {adj.notes ? ` · ${adj.notes}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`font-semibold ${
                            adj.type === 'positive' ? 'text-slate-900' : 'text-emerald-700'
                          }`}
                        >
                          {adj.type === 'positive' ? '+' : '-'}
                          {formatCurrency(adj.amount)}
                        </span>
                        {!activeBill.isLocked && (
                          <button
                            type="button"
                            aria-label="Remove adjustment"
                            onClick={() => mutateBill({ action: 'remove_adjustment', adjustmentId: adj._id })}
                            className="text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  {activeBill.adjustments.length === 0 && (
                    <p className="text-xs text-slate-400">
                      {isBn ? 'কোনো ডিসকাউন্ট বা অ্যাডজাস্টমেন্ট নেই।' : 'No discounts or adjustments applied.'}
                    </p>
                  )}
                </div>

                {!activeBill.isLocked && (
                  <div className="mt-2.5 grid grid-cols-2 gap-1.5 border-t border-slate-100 pt-2.5 sm:grid-cols-4">
                    <select
                      value={newAdjType}
                      onChange={(e) => setNewAdjType(e.target.value as typeof newAdjType)}
                      className="h-8 rounded border border-slate-200 bg-white px-2 text-xs"
                    >
                      <option value="discount">{isBn ? 'ডিসকাউন্ট (-)' : 'Discount (-)'}</option>
                      <option value="negative">{isBn ? 'মাইনাস (-)' : 'Negative Adj (-)'}</option>
                      <option value="positive">{isBn ? 'প্লাস (+)' : 'Positive Adj (+)'}</option>
                    </select>
                    <input
                      type="text"
                      placeholder={isBn ? 'কারণ / বিবরণ' : 'Reason / Description'}
                      value={newAdjDesc}
                      onChange={(e) => setNewAdjDesc(e.target.value)}
                      className="h-8 rounded border border-slate-200 px-2 text-xs"
                    />
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      placeholder={isBn ? 'টাকা (৳)' : 'Amount (৳)'}
                      value={newAdjAmount}
                      onChange={(e) => setNewAdjAmount(e.target.value)}
                      className="h-8 rounded border border-slate-200 px-2 text-xs"
                    />
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={billActionBusy}
                      onClick={async () => {
                        const ok = await mutateBill({
                          action: 'add_adjustment',
                          type: newAdjType,
                          description: newAdjDesc,
                          amount: Number(newAdjAmount),
                          date: newAdjDate,
                          notes: newAdjNotes,
                        })
                        if (ok) {
                          setNewAdjDesc('')
                          setNewAdjAmount('')
                          setNewAdjNotes('')
                        }
                      }}
                    >
                      <Plus className="size-3" /> {isBn ? 'প্রয়োগ' : 'Apply'}
                    </Button>
                  </div>
                )}
              </div>
            </div>

            {/* Payments History for this Bill */}
            <div className="mt-3.5 sm:mt-5 rounded-xl border border-slate-200 p-3 sm:p-4">
              <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                {isBn ? 'এই বিলে জমা হওয়া পেমেন্ট' : 'Payments Recorded on This Bill'}
              </h4>
              {billPayments.length === 0 ? (
                <p className="mt-2 text-xs text-slate-400">
                  {isBn ? 'এই বিলে এখনো কোনো পেমেন্ট জমা হয়নি।' : 'No payments recorded for this bill yet.'}
                </p>
              ) : (
                <>
                  {/* Mobile Compact Payment Cards */}
                  <div className="mt-2.5 space-y-2 sm:hidden">
                    {billPayments.map((pmt) => (
                      <div
                        key={pmt._id}
                        className={`rounded-xl border border-slate-100 bg-slate-50/80 p-2.5 text-xs ${
                          pmt.status === 'reversed' ? 'opacity-50' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <span className="font-bold text-emerald-700">
                              +{formatCurrency(pmt.amountReceived)}
                            </span>
                            <span className="ml-1.5 text-[11px] text-slate-500">
                              {pmt.paymentDate} · {pmt.paymentMethod}
                            </span>
                          </div>
                          {pmt.status === 'reversed' ? (
                            <span className="text-[10.5px] font-semibold text-rose-600">
                              {isBn ? 'বাতিল' : 'Reversed'}
                            </span>
                          ) : !activeBill.isLocked ? (
                            <button
                              type="button"
                              onClick={() => {
                                setReversingPaymentId(pmt._id)
                                setReversalReason('')
                              }}
                              className="inline-flex items-center gap-0.5 rounded-md border border-rose-200 bg-white px-1.5 py-0.5 text-[10px] font-bold text-rose-600"
                            >
                              <RotateCcw className="size-2.5" /> {isBn ? 'বাতিল' : 'Undo'}
                            </button>
                          ) : null}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-x-2.5 gap-y-0.5 text-[10.5px] text-slate-500">
                          {pmt.rentAllocation > 0 && <span>{isBn ? 'ভাড়া' : 'Rent'}: {formatCurrency(pmt.rentAllocation)}</span>}
                          {pmt.electricityAllocation > 0 && <span>{isBn ? 'বিদ্যুৎ' : 'Elec'}: {formatCurrency(pmt.electricityAllocation)}</span>}
                          {pmt.wifiAllocation > 0 && <span>{isBn ? 'ওয়াইফাই' : 'WiFi'}: {formatCurrency(pmt.wifiAllocation)}</span>}
                          {pmt.previousDueAllocation > 0 && <span>{isBn ? 'পূর্বের' : 'Prev'}: {formatCurrency(pmt.previousDueAllocation)}</span>}
                          {pmt.advanceAllocation > 0 && <span>{isBn ? 'অগ্রিম' : 'Adv'}: {formatCurrency(pmt.advanceAllocation)}</span>}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop Table */}
                  <div className="hidden sm:block mt-3 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-100 text-[11px] uppercase text-slate-400">
                        <tr>
                          <th className="py-2">{isBn ? 'তারিখ' : 'Date'}</th>
                          <th className="py-2">{isBn ? 'টাকা' : 'Amount'}</th>
                          <th className="py-2">{isBn ? 'মাধ্যম / নোট' : 'Method / Ref'}</th>
                          <th className="py-2">{isBn ? 'ভাড়া' : 'Rent'}</th>
                          <th className="py-2">{isBn ? 'বিদ্যুৎ' : 'Elec.'}</th>
                          <th className="py-2">{isBn ? 'ওয়াইফাই' : 'WiFi'}</th>
                          <th className="py-2">{isBn ? 'অন্যান্য' : 'Other'}</th>
                          <th className="py-2">{isBn ? 'আগের বকেয়া' : 'Prev. Due'}</th>
                          <th className="py-2">{isBn ? 'অগ্রিম' : 'Advance'}</th>
                          <th className="py-2">{isBn ? 'অবস্থা' : 'Status'}</th>
                          <th className="py-2 text-right">{isBn ? 'অ্যাকশন' : 'Action'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {billPayments.map((pmt) => (
                          <tr key={pmt._id} className={pmt.status === 'reversed' ? 'opacity-50' : ''}>
                            <td className="py-2">{pmt.paymentDate}</td>
                            <td className="py-2 font-semibold">{formatCurrency(pmt.amountReceived)}</td>
                            <td className="py-2">
                              {pmt.paymentMethod}
                              {pmt.transactionReference ? ` · ${pmt.transactionReference}` : ''}
                            </td>
                            <td className="py-2">{formatCurrency(pmt.rentAllocation)}</td>
                            <td className="py-2">{formatCurrency(pmt.electricityAllocation)}</td>
                            <td className="py-2">{formatCurrency(pmt.wifiAllocation)}</td>
                            <td className="py-2">{formatCurrency(pmt.otherAllocation)}</td>
                            <td className="py-2">{formatCurrency(pmt.previousDueAllocation)}</td>
                            <td className="py-2">{formatCurrency(pmt.advanceAllocation)}</td>
                            <td className="py-2">
                              {pmt.status === 'reversed' ? (
                                <span className="text-rose-600" title={pmt.reversalReason}>
                                  {isBn ? 'বাতিল' : 'Reversed'}
                                </span>
                              ) : (
                                <span className="text-emerald-700">{isBn ? 'সম্পন্ন' : 'Completed'}</span>
                              )}
                            </td>
                            <td className="py-2 text-right">
                              {pmt.status === 'completed' && !activeBill.isLocked && (
                                <Button
                                  size="xs"
                                  variant="ghost"
                                  onClick={() => {
                                    setReversingPaymentId(pmt._id)
                                    setReversalReason('')
                                  }}
                                >
                                  <RotateCcw className="size-3" /> {isBn ? 'বাতিল' : 'Reverse'}
                                </Button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              {reversingPaymentId && (
                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs">
                  <span className="font-semibold text-rose-800">
                    {isBn ? 'পেমেন্ট বাতিলের কারণ:' : 'Reverse payment (preserves audit record):'}
                  </span>
                  <input
                    type="text"
                    placeholder={isBn ? 'বাতিলের কারণ লিখুন *' : 'Reason for reversal *'}
                    value={reversalReason}
                    onChange={(e) => setReversalReason(e.target.value)}
                    className="h-7 flex-1 rounded border border-rose-300 bg-white px-2.5 text-xs"
                  />
                  <Button
                    size="xs"
                    variant="destructive"
                    disabled={billActionBusy}
                    onClick={() => handleReversePayment(reversingPaymentId)}
                  >
                    Confirm Reversal
                  </Button>
                  <Button size="xs" variant="outline" onClick={() => setReversingPaymentId(null)}>
                    Cancel
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Overview-Style 1-Tap Quick Collect Modal */}
      {quickActionMode && (
        <QuickCollectModal
          mode={quickActionMode}
          rooms={quickRooms}
          selectedMonth={selectedMonth}
          onClose={() => setQuickActionMode(null)}
          onCompleted={async () => {
            await Promise.all([
              loadWorkspace(selectedMonth, true),
              refreshQuickRooms(selectedMonth),
            ])
          }}
        />
      )}

      {/* Shared Collect Payment Modal */}
      <CollectPaymentModal
        target={collectTarget}
        onClose={() => setCollectTarget(null)}
        onSuccess={() => {
          loadWorkspace(selectedMonth)
          if (activeBillId) {
            loadBillPayments(activeBillId)
          }
          setNotice('Payment recorded and bill balances updated.')
        }}
      />
    </main>
  )
}
