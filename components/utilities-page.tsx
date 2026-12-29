'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Calculator,
  CalendarDays,
  CheckCircle2,
  CircleAlert,
  CircleDollarSign,
  FileCheck2,
  Gauge,
  Lock,
  MapPin,
  Pencil,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  Unlock,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import { useLanguage } from '@/components/language-provider'
import { PageLoadingOverlay } from '@/components/page-loading-overlay'
import { Button } from '@/components/ui/button'
import { formatBillingMonth, formatCurrency, formatRoomNumber } from '@/lib/utils'

type RoomRef = {
  _id: string
  roomNumber: number
  floor: number
  status: 'occupied' | 'vacant'
  currentResident: string | null
}

type MainMeter = {
  _id: string
  slotNumber: number
  meterCategory?: 'tenant' | 'own_use'
  billingMode?: 'sub_meter' | 'percentage'
  roomSplitPercentages?: { roomId: string; percentage: number }[]
  name: string
  serialNumber?: string | null
  meterNumber: string | null
  location: string
  description: string
  assignedRooms: RoomRef[]
  status: 'active' | 'inactive'
  createdAt?: string
}

type SubMeter = {
  _id: string
  roomId: RoomRef
  roomNumber: number
  meterNumber: string | null
  location: string
  installationDate: string
  status: 'active' | 'inactive'
  description: string
  defaultAdjustmentType?: 'per_unit' | 'none' | 'fixed' | 'round_10'
  defaultAdjustmentValue?: number
  defaultRoundToTen?: boolean
}

type ConfigSummary = {
  totalMainMeters: number
  activeMainMeters: number
  totalSubMeters: number
  activeSubMeters: number
  assignedRooms: number
  unassignedRooms: number
}

type MainMeterForm = {
  name: string
  serialNumber: string
  meterNumber: string
  meterCategory: 'tenant' | 'own_use'
  billingMode: 'sub_meter' | 'percentage'
  roomSplits: Record<string, string>
  location: string
  description: string
  status: 'active' | 'inactive'
  assignedRooms: string[]
}

type SubMeterForm = {
  meterNumber: string
  location: string
  installationDate: string
  status: 'active' | 'inactive'
  description: string
  defaultAdjustmentType: 'per_unit' | 'none' | 'fixed' | 'round_10'
  defaultAdjustmentValue: string
  defaultRoundToTen: boolean
}

type SavedReading = {
  _id: string
  billingMonth: string
  roomId: string
  roomNumber: number
  previousReading: number
  currentReading: number
  consumption: number
  isOpeningReading: boolean
  readingDate: string
  status: 'draft' | 'finalized'
}

type AdjustmentType = 'per_unit' | 'none' | 'fixed' | 'round_10' | 'custom_final'

type RoomAdjustmentInput = {
  adjustmentType: AdjustmentType
  adjustmentValue: string
  roundToTen: boolean
}

type SavedAllocation = {
  _id: string
  billingMonth: string
  roomId: string
  roomNumber: number
  floor: number
  residentName: string | null
  isVacant: boolean
  mainMeterName: string
  consumption: number
  mainMeterTotalConsumption: number
  mainMeterBillAmount: number
  mainMeterShare: number
  additionalChargeRate: number
  adjustmentType?: AdjustmentType
  adjustmentValue?: number
  roundToTen?: boolean
  additionalCharge: number
  finalElectricityAmount: number
  status: 'draft' | 'finalized'
}

type MonthlyRoomRow = {
  roomId: string
  roomNumber: number
  floor: number
  roomStatus: 'occupied' | 'vacant'
  residentId: string | null
  residentName: string | null
  isVacant: boolean
  subMeterId: string | null
  subMeterNumber: string | null
  mainMeterId: string | null
  mainMeterName: string | null
  hasPriorReading: boolean
  priorReadingMonth: string | null
  autoPreviousReading: number | null
  reading: SavedReading | null
  allocation: SavedAllocation | null
}

type SavedBill = {
  _id: string
  billingMonth: string
  mainMeterId: string
  slotNumber: number
  mainMeterName: string
  totalConsumption: number
  billAmount: number
  billDate: string
  billReference: string
  status: 'draft' | 'finalized'
}

type MonthlyMainMeterRow = {
  mainMeterId: string
  slotNumber: number
  meterCategory?: 'tenant' | 'own_use'
  name: string
  serialNumber?: string | null
  meterNumber: string | null
  location: string
  status: 'active' | 'inactive'
  assignedRooms: {
    roomId: string
    roomNumber: number
    floor: number
    hasReading: boolean
    consumption: number | null
  }[]
  missingReadingRooms: number[]
  allReadingsComplete: boolean
  billingMode?: 'sub_meter' | 'percentage'
  roomSplitPercentages?: { roomId: string; percentage: number }[]
  totalConsumption: number
  bill: SavedBill | null
  distributionStatus:
  | 'distributed'
  | 'own_use'
  | 'missing_rooms'
  | 'missing_readings'
  | 'missing_bill'
  | 'zero_consumption'
  | 'inactive'
  distributionWarning: string
}

type AuditLogEntry = {
  action: 'finalized' | 'reopened_for_correction' | 'rate_updated'
  timestamp: string
  reason: string
  totalMainMeterBills: number
  totalConsumption: number
  totalAdditionalCharges: number
  totalFinalAmount: number
}

type MonthlyWorkspace = {
  billingMonth: string
  availableMonths: string[]
  cycle: {
    billingMonth: string
    additionalChargeRate: number
    status: 'draft' | 'finalized'
    finalizedAt: string | null
    lastCorrectionReason: string
    auditLog: AuditLogEntry[]
  }
  roomRows: MonthlyRoomRow[]
  mainMeterRows: MonthlyMainMeterRow[]
  allocations: SavedAllocation[]
  warnings: string[]
  canFinalize: boolean
  summary: {
    totalMainMeterBills: number
    totalSubMeterConsumption: number
    totalAdditionalCharges: number
    totalMainMeterShareDistributed: number
    totalElectricityAmountDistributed: number
    roomsWithCompletedReadings: number
    roomsWithMissingReadings: number
    mainMetersWithCompletedBills: number
    mainMetersPendingBills: number
    activeMainMetersWithRooms: number
    additionalChargeRate: number
  }
}

type ReadingInputState = {
  previousReading: string
  currentReading: string
  readingDate: string
}

type BillInputState = {
  billAmount: string
  billDate: string
  billReference: string
}

const floors = [
  { value: 0, label: 'All floors' },
  { value: 1, label: '1st floor' },
  { value: 2, label: '2nd floor' },
  { value: 3, label: '3rd floor' },
  { value: 4, label: '4th floor' },
  { value: 5, label: '5th floor' },
]

const formatDate = (iso?: string | null) => (iso ? iso.slice(0, 10) : '—')

export function UtilitiesPage() {
  // Section 1: Meter Configuration state
  const [mainMeters, setMainMeters] = useState<MainMeter[]>([])
  const [subMeters, setSubMeters] = useState<SubMeter[]>([])
  const [rooms, setRooms] = useState<RoomRef[]>([])
  const [configSummary, setConfigSummary] = useState<ConfigSummary>({
    totalMainMeters: 13,
    activeMainMeters: 13,
    totalSubMeters: 26,
    activeSubMeters: 26,
    assignedRooms: 0,
    unassignedRooms: 26,
  })
  const [loadingConfig, setLoadingConfig] = useState(true)
  const [pageError, setPageError] = useState('')

  // Sub-meter filters
  const { lang } = useLanguage()
  const isBn = lang === 'bn'
  const [activeTab, setActiveTab] = useState<'readings' | 'bills' | 'breakdown' | 'setup'>('readings')
  const [search, setSearch] = useState('')
  const [selectedFloor, setSelectedFloor] = useState(0)

  // Main meter modal state
  const [editingMainMeter, setEditingMainMeter] = useState<MainMeter | null>(null)
  const [mainMeterForm, setMainMeterForm] = useState<MainMeterForm | null>(null)
  const [mainMeterError, setMainMeterError] = useState('')
  const [savingMainMeter, setSavingMainMeter] = useState(false)
  const [busyMeterId, setBusyMeterId] = useState<string | null>(null)

  // Sub-meter modal state
  const [editingSubMeter, setEditingSubMeter] = useState<SubMeter | null>(null)
  const [subMeterForm, setSubMeterForm] = useState<SubMeterForm | null>(null)
  const [subMeterError, setSubMeterError] = useState('')
  const [savingSubMeter, setSavingSubMeter] = useState(false)

  // Monthly Electricity Workspace state (Sections 2 & 3)
  // Default to PREVIOUS month because electricity is calculated in the following month
  // (e.g. November electricity consumption is calculated & billed in December as "November Electricity Bill")
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const now = new Date()
    const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    return `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`
  })
  const [monthlyData, setMonthlyData] = useState<MonthlyWorkspace | null>(null)
  const [loadingMonthly, setLoadingMonthly] = useState(true)
  const [monthlyError, setMonthlyError] = useState('')
  const [monthlyNotice, setMonthlyNotice] = useState('')

  useEffect(() => {
    if (!monthlyNotice) return
    const timer = window.setTimeout(() => setMonthlyNotice(''), 3000)
    return () => window.clearTimeout(timer)
  }, [monthlyNotice])

  const [readingInputs, setReadingInputs] = useState<Record<string, ReadingInputState>>({})
  const [savingReadingRoomId, setSavingReadingRoomId] = useState<string | null>(null)
  const [savingAllReadings, setSavingAllReadings] = useState(false)
  const [showMissingReadingsOnly, setShowMissingReadingsOnly] = useState(false)
  const [readingFloorFilter, setReadingFloorFilter] = useState(0)

  const [billInputs, setBillInputs] = useState<Record<string, BillInputState>>({})
  const [savingBillMeterId, setSavingBillMeterId] = useState<string | null>(null)
  const [savingAllBills, setSavingAllBills] = useState(false)

  const [rateInput, setRateInput] = useState('1')
  const [savingRate, setSavingRate] = useState(false)

  const [finalizeConfirmOpen, setFinalizeConfirmOpen] = useState(false)
  const [autoGenerateBillsOnFinalize, setAutoGenerateBillsOnFinalize] = useState(true)
  const [finalizing, setFinalizing] = useState(false)

  const [reopenModalOpen, setReopenModalOpen] = useState(false)
  const [reopenReason, setReopenReason] = useState('')
  const [reopening, setReopening] = useState(false)

  // Quick Meter Reading Modal state
  const [quickReadingOpen, setQuickReadingOpen] = useState(false)
  const [qrFloor, setQrFloor] = useState(0)
  const [qrSearch, setQrSearch] = useState('')
  const [qrRoomId, setQrRoomId] = useState('')
  const [qrPrev, setQrPrev] = useState('')
  const [qrCurr, setQrCurr] = useState('')
  const [qrDate, setQrDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [qrSaving, setQrSaving] = useState(false)
  const [qrError, setQrError] = useState('')
  const [qrDrafts, setQrDrafts] = useState<
    Record<string, { previousReading: string; currentReading: string; readingDate: string }>
  >({})
  const qrCurrInputRef = useRef<HTMLInputElement>(null)

  // Quick Main Meter Bill Modal state
  const [quickBillOpen, setQuickBillOpen] = useState(false)
  const [qbSearch, setQbSearch] = useState('')
  const [qbMeterId, setQbMeterId] = useState('')
  const [qbAmount, setQbAmount] = useState('')
  const [qbDate, setQbDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [qbRef, setQbRef] = useState('')
  const [qbSaving, setQbSaving] = useState(false)
  const [qbError, setQbError] = useState('')
  const [qbDrafts, setQbDrafts] = useState<
    Record<string, { billAmount: string; billDate: string; billReference: string }>
  >({})
  const qbAmountInputRef = useRef<HTMLInputElement>(null)

  const selectQuickReadingRoom = (
    row: MonthlyRoomRow,
    shouldFocus = true,
    draftsOverride?: Record<string, { previousReading: string; currentReading: string; readingDate: string }>,
  ) => {
    const drafts = draftsOverride ?? qrDrafts
    const draft = drafts[row.roomId]
    const existing = readingInputs[row.roomId]
    setQrRoomId(row.roomId)
    setQrPrev(
      draft?.previousReading ??
        existing?.previousReading ??
        (row.autoPreviousReading != null ? String(row.autoPreviousReading) : '0'),
    )
    setQrCurr(
      draft?.currentReading ??
        existing?.currentReading ??
        (row.reading ? String(row.reading.currentReading) : ''),
    )
    setQrDate(draft?.readingDate ?? existing?.readingDate ?? new Date().toISOString().slice(0, 10))
    setQrError('')
    if (shouldFocus) {
      setTimeout(() => {
        qrCurrInputRef.current?.focus()
        qrCurrInputRef.current?.select()
        qrCurrInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }, 60)
      setTimeout(() => {
        qrCurrInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }, 320)
    }
  }

  const updateQrField = (field: 'previousReading' | 'currentReading' | 'readingDate', value: string) => {
    if (field === 'previousReading') setQrPrev(value)
    if (field === 'currentReading') setQrCurr(value)
    if (field === 'readingDate') setQrDate(value)
    if (!qrRoomId) return
    setQrDrafts((prev) => ({
      ...prev,
      [qrRoomId]: {
        previousReading: field === 'previousReading' ? value : qrPrev,
        currentReading: field === 'currentReading' ? value : qrCurr,
        readingDate: field === 'readingDate' ? value : qrDate,
      },
    }))
  }

  const openQuickReadingModal = () => {
    setQrFloor(0)
    setQrSearch('')
    setQrError('')
    setQrDrafts({})
    const rows = monthlyData?.roomRows ?? []
    const firstMissing = rows.find((r) => !r.reading) ?? rows[0]
    if (firstMissing) {
      selectQuickReadingRoom(firstMissing, true, {})
    }
    setQuickReadingOpen(true)
  }

  const goNextQuickReadingRoom = () => {
    if (!monthlyData) return
    const rows = monthlyData.roomRows
    const curIdx = rows.findIndex((r) => r.roomId === qrRoomId)
    const nextRoom =
      rows.slice(curIdx + 1).find((r) => !r.reading && !qrDrafts[r.roomId]?.currentReading) ??
      rows[(curIdx + 1) % rows.length]
    if (nextRoom) selectQuickReadingRoom(nextRoom, true)
  }

  const handleQuickReadingSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!monthlyData) return

    const mergedDrafts = { ...qrDrafts }
    if (qrRoomId && qrCurr !== '') {
      mergedDrafts[qrRoomId] = {
        previousReading: qrPrev,
        currentReading: qrCurr,
        readingDate: qrDate,
      }
    }

    const entries = Object.entries(mergedDrafts)
      .filter(([, d]) => d.currentReading !== '' && !Number.isNaN(Number(d.currentReading)))
      .map(([roomId, d]) => {
        const row = monthlyData.roomRows.find((r) => r.roomId === roomId)
        return {
          roomId,
          previousReading: row?.hasPriorReading ? undefined : d.previousReading,
          currentReading: d.currentReading,
          readingDate: d.readingDate || new Date().toISOString().slice(0, 10),
        }
      })

    if (entries.length === 0) {
      setQrError(isBn ? 'কমপক্ষে ১টি রুমের বর্তমান রিডিং লিখুন।' : 'Enter at least one room reading.')
      return
    }

    setQrSaving(true)
    setQrError('')
    try {
      const response = await fetch('/api/utilities/readings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          billingMonth: selectedMonth,
          entries,
        }),
      })
      const data = await response.json()
      if (!response.ok) {
        setQrError(data.error ?? (isBn ? 'রিডিং সেভ করা যায়নি।' : 'Unable to save readings.'))
      } else {
        setMonthlyData(data)
        syncMonthlyInputs(data)
        setQrDrafts({})
        setMonthlyNotice(
          isBn
            ? `${entries.length}টি রুমের মিটার রিডিং একসাথে সেভ হয়েছে!`
            : `Saved ${entries.length} room reading(s) at once.`,
        )
        setQuickReadingOpen(false)
      }
    } finally {
      setQrSaving(false)
    }
  }

  const selectQuickBillMeter = (
    mRow: MonthlyMainMeterRow,
    shouldFocus = true,
    draftsOverride?: Record<string, { billAmount: string; billDate: string; billReference: string }>,
  ) => {
    const drafts = draftsOverride ?? qbDrafts
    const draft = drafts[mRow.mainMeterId]
    const existing = billInputs[mRow.mainMeterId]
    setQbMeterId(mRow.mainMeterId)
    setQbAmount(
      draft?.billAmount ??
        existing?.billAmount ??
        (mRow.bill ? String(mRow.bill.billAmount) : ''),
    )
    setQbDate(draft?.billDate ?? existing?.billDate ?? new Date().toISOString().slice(0, 10))
    setQbRef(draft?.billReference ?? existing?.billReference ?? (mRow.bill?.billReference || ''))
    setQbError('')
    if (shouldFocus) {
      setTimeout(() => {
        qbAmountInputRef.current?.focus()
        qbAmountInputRef.current?.select()
        qbAmountInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }, 60)
      setTimeout(() => {
        qbAmountInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }, 320)
    }
  }

  const updateQbField = (field: 'billAmount' | 'billDate' | 'billReference', value: string) => {
    if (field === 'billAmount') setQbAmount(value)
    if (field === 'billDate') setQbDate(value)
    if (field === 'billReference') setQbRef(value)
    if (!qbMeterId) return
    setQbDrafts((prev) => ({
      ...prev,
      [qbMeterId]: {
        billAmount: field === 'billAmount' ? value : qbAmount,
        billDate: field === 'billDate' ? value : qbDate,
        billReference: field === 'billReference' ? value : qbRef,
      },
    }))
  }

  const sortBySerial = <T extends { serialNumber?: string | null; slotNumber: number }>(list: T[]) =>
    [...list].sort((a, b) =>
      (a.serialNumber || String(a.slotNumber)).localeCompare(
        b.serialNumber || String(b.slotNumber),
        undefined,
        { numeric: true },
      ),
    )

  const openQuickBillModal = () => {
    setQbSearch('')
    setQbError('')
    setQbDrafts({})
    const rows = sortBySerial(monthlyData?.mainMeterRows ?? [])
    const firstPending = rows.find((m) => !m.bill) ?? rows[0]
    if (firstPending) {
      selectQuickBillMeter(firstPending, true, {})
    }
    setQuickBillOpen(true)
  }

  const goNextQuickBillMeter = () => {
    if (!monthlyData) return
    const rows = sortBySerial(monthlyData.mainMeterRows)
    const curIdx = rows.findIndex((m) => m.mainMeterId === qbMeterId)
    const nextMeter =
      rows.slice(curIdx + 1).find((m) => !m.bill && !qbDrafts[m.mainMeterId]?.billAmount) ??
      rows[(curIdx + 1) % rows.length]
    if (nextMeter) selectQuickBillMeter(nextMeter, true)
  }

  const handleQuickBillSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!monthlyData) return

    const mergedDrafts = { ...qbDrafts }
    if (qbMeterId && qbAmount !== '') {
      mergedDrafts[qbMeterId] = {
        billAmount: qbAmount,
        billDate: qbDate,
        billReference: qbRef,
      }
    }

    const entries = Object.entries(mergedDrafts)
      .filter(([, d]) => d.billAmount !== '' && !Number.isNaN(Number(d.billAmount)) && Number(d.billAmount) >= 0)
      .map(([mainMeterId, d]) => ({
        mainMeterId,
        billAmount: d.billAmount,
        billDate: d.billDate || new Date().toISOString().slice(0, 10),
        billReference: (d.billReference || '').trim(),
      }))

    if (entries.length === 0) {
      setQbError(isBn ? 'কমপক্ষে ১টি মেইন মিটারের বিলের টাকা লিখুন।' : 'Enter at least one meter bill amount.')
      return
    }

    setQbSaving(true)
    setQbError('')
    try {
      const response = await fetch('/api/utilities/bills', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          billingMonth: selectedMonth,
          entries,
        }),
      })
      const data = await response.json()
      if (!response.ok) {
        setQbError(data.error ?? (isBn ? 'মেইন বিল সেভ করা যায়নি।' : 'Unable to save main meter bills.'))
      } else {
        setMonthlyData(data)
        syncMonthlyInputs(data)
        setQbDrafts({})
        setMonthlyNotice(
          isBn
            ? `${entries.length}টি মেইন মিটারের বিল একসাথে সেভ হয়েছে!`
            : `Saved & distributed ${entries.length} main meter bill(s) at once.`,
        )
        setQuickBillOpen(false)
      }
    } finally {
      setQbSaving(false)
    }
  }

  // Per-room manual electricity adjustment inputs
  const [roomAdjustments, setRoomAdjustments] = useState<Record<string, RoomAdjustmentInput>>({})
  const [savingAdjustments, setSavingAdjustments] = useState(false)

  const syncMonthlyInputs = (workspace: MonthlyWorkspace) => {
    const today = new Date().toISOString().slice(0, 10)
    const nextReadings: Record<string, ReadingInputState> = {}
    const nextAdj: Record<string, RoomAdjustmentInput> = {}
    for (const row of workspace.roomRows) {
      const prevVal = row.hasPriorReading
        ? String(row.autoPreviousReading ?? 0)
        : row.reading
          ? String(row.reading.previousReading)
          : ''
      const currVal = row.reading ? String(row.reading.currentReading) : ''
      const dateVal = row.reading?.readingDate || today
      nextReadings[row.roomId] = {
        previousReading: prevVal,
        currentReading: currVal,
        readingDate: dateVal,
      }
      if (row.allocation) {
        nextAdj[row.roomId] = {
          adjustmentType: row.allocation.adjustmentType ?? 'per_unit',
          adjustmentValue:
            row.allocation.adjustmentValue !== undefined && row.allocation.adjustmentValue !== 0
              ? String(row.allocation.adjustmentValue)
              : '',
          roundToTen: Boolean(row.allocation.roundToTen),
        }
      }
    }
    setReadingInputs(nextReadings)
    setRoomAdjustments(nextAdj)

    const nextBills: Record<string, BillInputState> = {}
    for (const mRow of workspace.mainMeterRows) {
      nextBills[mRow.mainMeterId] = {
        billAmount: mRow.bill ? String(mRow.bill.billAmount) : '',
        billDate: mRow.bill?.billDate || today,
        billReference: mRow.bill?.billReference ?? '',
      }
    }
    setBillInputs(nextBills)
    setRateInput(String(workspace.cycle.additionalChargeRate ?? 1))
  }

  const loadMonthlyWorkspace = async (month = selectedMonth) => {
    setLoadingMonthly(true)
    try {
      const response = await fetch(`/api/utilities/monthly?month=${encodeURIComponent(month)}`)
      const data = await response.json()
      if (!response.ok) {
        setMonthlyError(data.error ?? 'Unable to load monthly electricity workspace.')
      } else {
        setMonthlyData(data)
        syncMonthlyInputs(data)
        setMonthlyError('')
      }
    } catch {
      setMonthlyError('Unable to load monthly electricity workspace.')
    } finally {
      setLoadingMonthly(false)
    }
  }

  const loadUtilities = async () => {
    try {
      const response = await fetch('/api/utilities')
      const data = await response.json()
      if (!response.ok) {
        setPageError(data.error ?? 'Unable to load electricity meters.')
      } else {
        setMainMeters(data.mainMeters ?? [])
        setSubMeters(data.subMeters ?? [])
        setRooms(data.rooms ?? [])
        if (data.summary) setConfigSummary(data.summary)
        setPageError('')
      }
    } catch {
      setPageError('Unable to load electricity meters.')
    } finally {
      setLoadingConfig(false)
    }
  }

  useEffect(() => {
    loadUtilities()
  }, [])

  useEffect(() => {
    loadMonthlyWorkspace(selectedMonth)
  }, [selectedMonth])

  // Map room._id -> active MainMeter that owns it
  const roomToMainMeterMap = useMemo(() => {
    const map = new Map<string, MainMeter>()
    for (const meter of mainMeters) {
      if (meter.status === 'active') {
        for (const room of meter.assignedRooms) {
          map.set(room._id, meter)
        }
      }
    }
    return map
  }, [mainMeters])

  const unassignedRoomsList = useMemo(
    () => rooms.filter((room) => !roomToMainMeterMap.has(room._id)),
    [rooms, roomToMainMeterMap],
  )

  const filteredSubMeters = useMemo(() => {
    const q = search.trim().toLowerCase()
    return subMeters.filter((sub) => {
      const floor = sub.roomId?.floor ?? 0
      if (selectedFloor && floor !== selectedFloor) return false
      if (!q) return true

      const paddedRoom = formatRoomNumber(sub.roomNumber)
      const roomLabel = `room ${paddedRoom} রুম ${paddedRoom}`
      const meterNum = (sub.meterNumber ?? '').toLowerCase()
      const loc = (sub.location ?? '').toLowerCase()
      const ownerMeter = roomToMainMeterMap.get(sub.roomId?._id)
      const assignedMain = `${ownerMeter?.name ?? 'unassigned'} ${ownerMeter?.serialNumber ?? ''}`.toLowerCase()

      return (
        paddedRoom.includes(q) ||
        String(sub.roomNumber) === q ||
        roomLabel.includes(q) ||
        meterNum.includes(q) ||
        loc.includes(q) ||
        assignedMain.includes(q)
      )
    })
  }, [subMeters, selectedFloor, search, roomToMainMeterMap])

  const filteredReadingRows = useMemo(() => {
    if (!monthlyData) return []
    return monthlyData.roomRows.filter((row) => {
      if (readingFloorFilter && row.floor !== readingFloorFilter) return false
      if (showMissingReadingsOnly && row.reading) return false
      return true
    })
  }, [monthlyData, readingFloorFilter, showMissingReadingsOnly])

  const openMainMeterModal = (meter: MainMeter) => {
    setEditingMainMeter(meter)
    const splits: Record<string, string> = {}
    for (const s of meter.roomSplitPercentages ?? []) {
      splits[String(s.roomId)] = String(s.percentage)
    }
    setMainMeterForm({
      name: meter.name,
      serialNumber: meter.serialNumber ?? '',
      meterNumber: meter.meterNumber ?? '',
      meterCategory: meter.meterCategory === 'own_use' ? 'own_use' : 'tenant',
      billingMode: meter.billingMode === 'percentage' ? 'percentage' : 'sub_meter',
      roomSplits: splits,
      location: meter.location ?? '',
      description: meter.description ?? '',
      status: meter.status,
      assignedRooms: meter.assignedRooms.map((room) => room._id),
    })
    setMainMeterError('')
  }

  const toggleRoomInModal = (roomId: string) => {
    if (!mainMeterForm || mainMeterForm.status === 'inactive') return
    setMainMeterForm((current) => {
      if (!current) return current
      const exists = current.assignedRooms.includes(roomId)
      return {
        ...current,
        assignedRooms: exists
          ? current.assignedRooms.filter((id) => id !== roomId)
          : [...current.assignedRooms, roomId],
      }
    })
  }

  const saveMainMeter = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!editingMainMeter || !mainMeterForm) return
    setSavingMainMeter(true)
    setMainMeterError('')

    const response = await fetch(`/api/utilities/main-meters/${editingMainMeter._id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: mainMeterForm.name,
        serialNumber: mainMeterForm.serialNumber,
        meterNumber: mainMeterForm.meterNumber,
        meterCategory: mainMeterForm.meterCategory,
        billingMode:
          mainMeterForm.meterCategory === 'own_use' ? 'sub_meter' : mainMeterForm.billingMode,
        roomSplitPercentages:
          mainMeterForm.meterCategory === 'tenant' && mainMeterForm.billingMode === 'percentage'
            ? mainMeterForm.assignedRooms.map((rId) => ({
                roomId: rId,
                percentage: Number(mainMeterForm.roomSplits[rId] ?? 0),
              }))
            : [],
        location: mainMeterForm.location,
        description: mainMeterForm.description,
        status: mainMeterForm.status,
        assignedRooms:
          mainMeterForm.status === 'inactive' || mainMeterForm.meterCategory === 'own_use'
            ? []
            : mainMeterForm.assignedRooms,
      }),
    })
    const data = await response.json()
    if (!response.ok) {
      setMainMeterError(data.error ?? 'Unable to update main meter.')
    } else {
      setEditingMainMeter(null)
      setMainMeterForm(null)
      await Promise.all([loadUtilities(), loadMonthlyWorkspace(selectedMonth)])
    }
    setSavingMainMeter(false)
  }

  const quickUnassignRoom = async (meter: MainMeter, roomIdToRemove: string) => {
    setBusyMeterId(meter._id)
    setPageError('')
    const nextRoomIds = meter.assignedRooms.filter((r) => r._id !== roomIdToRemove).map((r) => r._id)
    const response = await fetch(`/api/utilities/main-meters/${meter._id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ assignedRooms: nextRoomIds }),
    })
    const data = await response.json()
    if (!response.ok) {
      setPageError(data.error ?? 'Unable to remove room assignment.')
    } else {
      await Promise.all([loadUtilities(), loadMonthlyWorkspace(selectedMonth)])
    }
    setBusyMeterId(null)
  }

  const openSubMeterModal = (subMeter: SubMeter) => {
    setEditingSubMeter(subMeter)
    setSubMeterForm({
      meterNumber: subMeter.meterNumber ?? '',
      location: subMeter.location ?? '',
      installationDate: subMeter.installationDate ?? '',
      status: subMeter.status,
      description: subMeter.description ?? '',
      defaultAdjustmentType: subMeter.defaultAdjustmentType ?? 'per_unit',
      defaultAdjustmentValue: String(subMeter.defaultAdjustmentValue ?? 1),
      defaultRoundToTen: Boolean(subMeter.defaultRoundToTen),
    })
    setSubMeterError('')
  }

  const saveSubMeter = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!editingSubMeter || !subMeterForm) return
    setSavingSubMeter(true)
    setSubMeterError('')

    const response = await fetch(`/api/utilities/sub-meters/${editingSubMeter._id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        meterNumber: subMeterForm.meterNumber,
        location: subMeterForm.location,
        installationDate: subMeterForm.installationDate,
        status: subMeterForm.status,
        description: subMeterForm.description,
        defaultAdjustmentType: subMeterForm.defaultAdjustmentType,
        defaultAdjustmentValue: Number(subMeterForm.defaultAdjustmentValue || 0),
        defaultRoundToTen: subMeterForm.defaultRoundToTen,
      }),
    })
    const data = await response.json()
    if (!response.ok) {
      setSubMeterError(data.error ?? 'Unable to update sub-meter.')
    } else {
      setEditingSubMeter(null)
      setSubMeterForm(null)
      await Promise.all([loadUtilities(), loadMonthlyWorkspace(selectedMonth)])
    }
    setSavingSubMeter(false)
  }

  // Monthly Reading Handlers
  const updateReadingInput = (roomId: string, field: keyof ReadingInputState, value: string) => {
    setReadingInputs((current) => ({
      ...current,
      [roomId]: {
        ...(current[roomId] ?? { previousReading: '', currentReading: '', readingDate: '' }),
        [field]: value,
      },
    }))
  }

  const saveSingleReading = async (row: MonthlyRoomRow) => {
    const input = readingInputs[row.roomId]
    if (!input) return
    setSavingReadingRoomId(row.roomId)
    setMonthlyError('')
    setMonthlyNotice('')

    const response = await fetch('/api/utilities/readings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        billingMonth: selectedMonth,
        roomId: row.roomId,
        previousReading: row.hasPriorReading ? undefined : input.previousReading,
        currentReading: input.currentReading,
        readingDate: input.readingDate,
      }),
    })
    const data = await response.json()
    if (!response.ok) {
      setMonthlyError(data.error ?? 'Unable to save reading.')
    } else {
      setMonthlyData(data)
      syncMonthlyInputs(data)
      setMonthlyNotice(`Saved reading for Room ${formatRoomNumber(row.roomNumber)}.`)
    }
    setSavingReadingRoomId(null)
  }

  const saveBatchReadings = async () => {
    if (!monthlyData) return
    const entries = monthlyData.roomRows
      .filter((row) => {
        const input = readingInputs[row.roomId]
        if (!input || input.currentReading === '') return false
        if (!row.hasPriorReading && input.previousReading === '') return false
        return true
      })
      .map((row) => {
        const input = readingInputs[row.roomId]!
        return {
          roomId: row.roomId,
          previousReading: row.hasPriorReading ? undefined : input.previousReading,
          currentReading: input.currentReading,
          readingDate: input.readingDate,
        }
      })

    if (entries.length === 0) {
      setMonthlyError('Enter at least one room reading before saving.')
      return
    }

    setSavingAllReadings(true)
    setMonthlyError('')
    setMonthlyNotice('')

    const response = await fetch('/api/utilities/readings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        billingMonth: selectedMonth,
        entries,
      }),
    })
    const data = await response.json()
    if (!response.ok) {
      setMonthlyError(data.error ?? 'Unable to save readings.')
    } else {
      setMonthlyData(data)
      syncMonthlyInputs(data)
      setMonthlyNotice(`Saved ${entries.length} room sub-meter reading(s) for ${formatBillingMonth(selectedMonth)}.`)
    }
    setSavingAllReadings(false)
  }

  // Main Meter Bill Handlers
  const updateBillInput = (mainMeterId: string, field: keyof BillInputState, value: string) => {
    setBillInputs((current) => ({
      ...current,
      [mainMeterId]: {
        ...(current[mainMeterId] ?? { billAmount: '', billDate: '', billReference: '' }),
        [field]: value,
      },
    }))
  }

  const saveSingleBill = async (mRow: MonthlyMainMeterRow) => {
    const input = billInputs[mRow.mainMeterId]
    if (!input) return
    setSavingBillMeterId(mRow.mainMeterId)
    setMonthlyError('')
    setMonthlyNotice('')

    const response = await fetch('/api/utilities/bills', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        billingMonth: selectedMonth,
        mainMeterId: mRow.mainMeterId,
        billAmount: input.billAmount,
        billDate: input.billDate,
        billReference: input.billReference,
      }),
    })
    const data = await response.json()
    if (!response.ok) {
      setMonthlyError(data.error ?? 'Unable to save main meter bill.')
    } else {
      setMonthlyData(data)
      syncMonthlyInputs(data)
      setMonthlyNotice(`Saved bill and distributed shares for ${mRow.name}.`)
    }
    setSavingBillMeterId(null)
  }

  const saveBatchBills = async () => {
    if (!monthlyData) return
    const entries = monthlyData.mainMeterRows
      .filter((mRow) => {
        const input = billInputs[mRow.mainMeterId]
        const isOwnUse = mRow.meterCategory === 'own_use'
        const isPctSplit = mRow.billingMode === 'percentage'
        return (
          mRow.status === 'active' &&
          (isOwnUse ||
            (isPctSplit && mRow.assignedRooms.length > 0) ||
            (mRow.assignedRooms.length > 0 &&
              mRow.allReadingsComplete &&
              mRow.totalConsumption > 0)) &&
          input &&
          input.billAmount !== ''
        )
      })
      .map((mRow) => {
        const input = billInputs[mRow.mainMeterId]!
        return {
          mainMeterId: mRow.mainMeterId,
          billAmount: input.billAmount,
          billDate: input.billDate,
          billReference: input.billReference,
        }
      })

    if (entries.length === 0) {
      setMonthlyError('Enter at least one eligible main meter bill before saving.')
      return
    }

    setSavingAllBills(true)
    setMonthlyError('')
    setMonthlyNotice('')

    const response = await fetch('/api/utilities/bills', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        billingMonth: selectedMonth,
        entries,
      }),
    })
    const data = await response.json()
    if (!response.ok) {
      setMonthlyError(data.error ?? 'Unable to save main meter bills.')
    } else {
      setMonthlyData(data)
      syncMonthlyInputs(data)
      setMonthlyNotice(`Saved ${entries.length} main meter bill(s) and updated room allocations.`)
    }
    setSavingAllBills(false)
  }

  const saveAdditionalRate = async (event: React.FormEvent) => {
    event.preventDefault()
    setSavingRate(true)
    setMonthlyError('')
    setMonthlyNotice('')

    const response = await fetch('/api/utilities/monthly', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'set_rate',
        billingMonth: selectedMonth,
        additionalChargeRate: Number(rateInput),
      }),
    })
    const data = await response.json()
    if (!response.ok) {
      setMonthlyError(data.error ?? 'Unable to update additional per-unit charge rate.')
    } else {
      setMonthlyData(data)
      syncMonthlyInputs(data)
      setMonthlyNotice(`Updated additional per-unit charge rate to ৳${data.cycle.additionalChargeRate}/unit.`)
    }
    setSavingRate(false)
  }

  const updateRoomAdjustment = (roomId: string, patch: Partial<RoomAdjustmentInput>) => {
    setRoomAdjustments((prev) => {
      const current = prev[roomId] ?? {
        adjustmentType: 'per_unit',
        adjustmentValue: '',
        roundToTen: false,
      }
      return {
        ...prev,
        [roomId]: { ...current, ...patch },
      }
    })
  }

  const applyAdjustmentPresetToAll = (preset: RoomAdjustmentInput) => {
    if (!monthlyData) return
    const next: Record<string, RoomAdjustmentInput> = {}
    for (const row of monthlyData.roomRows) {
      if (row.allocation) {
        next[row.roomId] = { ...preset }
      }
    }
    setRoomAdjustments(next)
  }

  const ceilTaka = (v: number) => (v >= 0 ? Math.ceil(v - 1e-9) : Math.floor(v + 1e-9))

  const previewAdjustedValues = (alloc: SavedAllocation, input: RoomAdjustmentInput | undefined, defaultRate: number) => {
    const adjType: AdjustmentType = input?.adjustmentType ?? alloc.adjustmentType ?? 'per_unit'
    const rawVal = input?.adjustmentValue !== undefined && input.adjustmentValue !== '' ? Number(input.adjustmentValue) : 0
    const safeVal = Number.isFinite(rawVal) ? rawVal : 0
    const roundToTen = input?.roundToTen ?? Boolean(alloc.roundToTen)
    const baseShare = ceilTaka(alloc.mainMeterShare)

    let rawFinal = baseShare
    if (adjType === 'none') {
      rawFinal = baseShare
    } else if (adjType === 'fixed') {
      rawFinal = Math.max(0, ceilTaka(baseShare + safeVal))
    } else if (adjType === 'round_10') {
      rawFinal = Math.ceil(baseShare / 10) * 10
    } else if (adjType === 'custom_final') {
      rawFinal = Math.max(0, ceilTaka(safeVal))
    } else {
      const effRate = safeVal > 0 ? safeVal : defaultRate
      rawFinal = ceilTaka(baseShare + alloc.consumption * effRate)
    }

    const finalAmount =
      roundToTen && adjType !== 'custom_final'
        ? Math.ceil(rawFinal / 10) * 10
        : ceilTaka(rawFinal)
    const extraCharge = ceilTaka(finalAmount - baseShare)
    return { extraCharge, finalAmount }
  }

  const saveRoomAdjustments = async () => {
    if (!monthlyData) return
    const adjustments = monthlyData.roomRows
      .filter((r) => Boolean(r.allocation))
      .map((r) => {
        const inp = roomAdjustments[r.roomId]
        return {
          roomId: r.roomId,
          adjustmentType: inp?.adjustmentType ?? r.allocation?.adjustmentType ?? 'per_unit',
          adjustmentValue: inp?.adjustmentValue ? Number(inp.adjustmentValue) : 0,
          roundToTen: Boolean(inp?.roundToTen),
        }
      })

    if (adjustments.length === 0) return
    setSavingAdjustments(true)
    setMonthlyError('')
    setMonthlyNotice('')

    try {
      const response = await fetch('/api/utilities/monthly', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'set_room_adjustments',
          billingMonth: selectedMonth,
          adjustments,
        }),
      })
      const data = await response.json()
      if (!response.ok) {
        setMonthlyError(data.error ?? 'Unable to save room electricity adjustments.')
      } else {
        setMonthlyData(data)
        syncMonthlyInputs(data)
        setMonthlyNotice('Saved per-room electricity adjustments successfully!')
      }
    } catch {
      setMonthlyError('Network error while saving room electricity adjustments.')
    } finally {
      setSavingAdjustments(false)
    }
  }

  const confirmFinalizeMonth = async () => {
    setFinalizing(true)
    setMonthlyError('')
    setMonthlyNotice('')

    const response = await fetch('/api/utilities/monthly', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'finalize',
        billingMonth: selectedMonth,
      }),
    })
    const data = await response.json()
    if (!response.ok) {
      setMonthlyError(data.error ?? 'Unable to finalize billing month.')
      setFinalizeConfirmOpen(false)
    } else {
      setMonthlyData(data)
      syncMonthlyInputs(data)
      setFinalizeConfirmOpen(false)

      let billMsg = ''
      if (autoGenerateBillsOnFinalize) {
        try {
          const billRes = await fetch('/api/monthly-bills', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              billingMonth: selectedMonth,
              allowUnfinalizedElectricity: false,
            }),
          })
          const billJson = await billRes.json()
          if (billRes.ok) {
            const genCount = Number(billJson.generatedCount ?? 0)
            if (genCount > 0) {
              billMsg = isBn
                ? ` এবং ${genCount}টি মাসিক বিল অটো তৈরি হয়েছে!`
                : ` and generated ${genCount} monthly bill(s)!`
            }
          }
        } catch {
          // Finalization already succeeded; ignore bill auto-gen network error
        }
      }

      setMonthlyNotice(
        isBn
          ? `${formatBillingMonth(selectedMonth)}-এর বিদ্যুৎ বিল ফাইনাল ও লক করা হয়েছে${billMsg}`
          : `${formatBillingMonth(selectedMonth)} electricity calculations finalized${billMsg}`,
      )
    }
    setFinalizing(false)
  }

  const confirmReopenMonth = async (event: React.FormEvent) => {
    event.preventDefault()
    setReopening(true)
    setMonthlyError('')
    setMonthlyNotice('')

    const response = await fetch('/api/utilities/monthly', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'reopen',
        billingMonth: selectedMonth,
        reason: reopenReason,
      }),
    })
    const data = await response.json()
    if (!response.ok) {
      setMonthlyError(data.error ?? 'Unable to reopen billing month.')
    } else {
      setMonthlyData(data)
      syncMonthlyInputs(data)
      setReopenModalOpen(false)
      setReopenReason('')
      setMonthlyNotice(
        isBn
          ? `${formatBillingMonth(selectedMonth)} সংশোধনের জন্য আনলক করা হয়েছে।`
          : `${formatBillingMonth(selectedMonth)} reopened for controlled correction. Audit log recorded.`,
      )
    }
    setReopening(false)
  }

  const configCards: { label: string; value: number; detail: string; icon: LucideIcon }[] = [
    {
      label: 'Total Main Meters',
      value: configSummary.totalMainMeters,
      detail: `${configSummary.activeMainMeters} active meters`,
      icon: Zap,
    },
    {
      label: 'Total Sub-Meters',
      value: configSummary.totalSubMeters,
      detail: `${configSummary.activeSubMeters} active across 5 floors`,
      icon: Gauge,
    },
    {
      label: 'Assigned Rooms',
      value: configSummary.assignedRooms,
      detail: 'Linked to active main meters',
      icon: CheckCircle2,
    },
    {
      label: 'Unassigned Rooms',
      value: configSummary.unassignedRooms,
      detail: 'Awaiting main meter assignment',
      icon: CircleAlert,
    },
  ]

  const isFinalized = monthlyData?.cycle.status === 'finalized'
  const appliedRate = monthlyData?.cycle.additionalChargeRate ?? 1

  const isInitialUtilitiesLoading = (loadingConfig || loadingMonthly) && (mainMeters.length === 0 || !monthlyData)
  if (isInitialUtilitiesLoading) {
    return <PageLoadingOverlay />
  }

  return (
    <main className="mx-auto max-w-7xl px-2.5 py-3 sm:px-6 sm:py-8 lg:px-8">
      {(loadingConfig || loadingMonthly) && <PageLoadingOverlay />}
      {/* Compact Header + Month Selector (Same Row on Mobile) */}
      <section className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base sm:text-2xl lg:text-3xl font-extrabold tracking-tight bg-gradient-to-r from-amber-600 via-orange-600 to-indigo-700 bg-clip-text text-transparent">
              {isBn ? 'বিদ্যুৎ মিটার ও বিল' : 'Electricity & Meters'}
            </h2>
            {monthlyData && (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${isFinalized
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800'
                  }`}
              >
                {isFinalized ? <Lock className="size-2.5" /> : <Unlock className="size-2.5" />}
                {isFinalized ? (isBn ? 'ফাইনাল' : 'Finalized') : isBn ? 'ড্রাফট' : 'Draft'}
              </span>
            )}
          </div>
          <p className="hidden sm:block mt-0.5 text-xs sm:text-sm text-slate-500">
            {isBn
              ? 'রুমের মিটার রিডিং, মেইন মিটার বিল, হিসাব ও মিটার সেটআপ পরিচালনা করুন।'
              : 'Log room readings, enter main meter bills, adjust per-room electricity, or configure meters.'}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex items-center gap-1 rounded-xl border border-amber-200 bg-white px-2.5 py-1 shadow-2xs">
            <CalendarDays className="size-3.5 text-amber-600 shrink-0" />
            <input
              aria-label="Billing month"
              type="month"
              value={selectedMonth}
              onChange={(e) => {
                if (e.target.value) setSelectedMonth(e.target.value)
              }}
              className="bg-transparent text-xs sm:text-sm font-bold text-slate-800 focus:outline-none"
            />
          </div>
        </div>
      </section>

      {/* Fast 1-Tap Quick Entry Actions for Electricity */}
      {!isFinalized && (
        <section aria-label="Quick electricity logging" className="mt-2.5 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={openQuickReadingModal}
            className="flex items-center justify-center gap-2 rounded-2xl border border-rose-200/90 bg-gradient-to-br from-rose-50 via-white to-orange-50 px-2.5 sm:px-3 py-2.5 shadow-2xs transition-all hover:shadow-md hover:-translate-y-0.5 active:scale-[0.99]"
          >
            <span className="flex size-8 sm:size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500 to-orange-500 text-white shadow-sm shadow-rose-500/25">
              <Gauge className="size-4" />
            </span>
            <span className="text-left min-w-0">
              <span className="block text-xs sm:text-sm font-bold text-slate-900 leading-tight">
                {isBn ? 'মিটার রিডিং' : 'Log Reading'}
              </span>
              <span className="block text-[10.5px] sm:text-xs font-medium text-rose-700/80">
                {monthlyData?.summary.roomsWithCompletedReadings ?? 0}/26 {isBn ? 'সম্পন্ন' : 'logged'}
              </span>
            </span>
          </button>

          <button
            type="button"
            onClick={openQuickBillModal}
            className="flex items-center justify-center gap-2 rounded-2xl border border-amber-200/90 bg-gradient-to-br from-amber-50 via-white to-yellow-50 px-2.5 sm:px-3 py-2.5 shadow-2xs transition-all hover:shadow-md hover:-translate-y-0.5 active:scale-[0.99]"
          >
            <span className="flex size-8 sm:size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-sm shadow-amber-500/25">
              <Zap className="size-4" />
            </span>
            <span className="text-left min-w-0">
              <span className="block text-xs sm:text-sm font-bold text-slate-900 leading-tight">
                {isBn ? 'মেইন মিটার বিল' : 'Log Main Bill'}
              </span>
              <span className="block text-[10.5px] sm:text-xs font-medium text-amber-700/80">
                {monthlyData?.summary.mainMetersWithCompletedBills ?? 0}/{monthlyData?.summary.activeMainMetersWithRooms ?? 13} {isBn ? 'সম্পন্ন' : 'logged'}
              </span>
            </span>
          </button>
        </section>
      )}

      {/* 4 Clean 1-Tap Workspace Tabs (Zero Scroll!) */}
      <nav aria-label="Utilities sections" className="mt-3 grid grid-cols-4 gap-1.5">
        {[
          { id: 'readings' as const, label: isBn ? 'রিডিং' : 'Readings', badge: `${monthlyData?.summary.roomsWithCompletedReadings ?? 0}/26`, icon: Gauge },
          { id: 'bills' as const, label: isBn ? 'মেইন বিল' : 'Main Bills', badge: `${monthlyData?.summary.mainMetersWithCompletedBills ?? 0}/${monthlyData?.summary.activeMainMetersWithRooms ?? 13}`, icon: Zap },
          { id: 'breakdown' as const, label: isBn ? 'হিসাব' : 'Breakdown', badge: `${monthlyData?.allocations.length ?? 0}/26`, icon: Calculator },
          { id: 'setup' as const, label: isBn ? 'সেটআপ' : 'Setup', badge: `${configSummary.assignedRooms}/26`, icon: SlidersHorizontal },
        ].map((tab) => {
          const Icon = tab.icon
          const active = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 rounded-xl border px-1.5 py-2 sm:py-2.5 text-center transition-all ${active
                  ? 'border-indigo-600 bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-500/25'
                  : 'border-indigo-100 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/60'
                }`}
            >
              <Icon className="size-3.5 sm:size-4 shrink-0" />
              <span className="text-[11px] sm:text-xs font-bold leading-tight">{tab.label}</span>
              <span
                className={`text-[9.5px] sm:text-[10px] font-bold rounded-full px-1.5 py-0.2 ${active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
                  }`}
              >
                {tab.badge}
              </span>
            </button>
          )
        })}
      </nav>

      {/* Compact Live 2x2 Summary Strip */}
      <section aria-label="Monthly electricity quick stats" className="mt-2.5 grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
        <div className="flex items-center justify-between sm:block rounded-2xl border border-amber-200/80 bg-gradient-to-br from-white to-amber-50/60 px-3 py-2 sm:p-3.5 shadow-2xs">
          <p className="text-[11px] sm:text-xs font-semibold text-amber-800/80">{isBn ? 'মোট ইউনিট' : 'Total Units'}</p>
          <p className="text-sm sm:text-xl font-extrabold text-slate-900">
            {monthlyData?.summary.totalSubMeterConsumption ?? 0} <span className="text-[10px] font-semibold text-amber-700">kWh</span>
          </p>
        </div>
        <div className="flex items-center justify-between sm:block rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-white to-indigo-50/60 px-3 py-2 sm:p-3.5 shadow-2xs">
          <p className="text-[11px] sm:text-xs font-semibold text-indigo-800/80">{isBn ? 'মেইন বিল' : 'Main Bills'}</p>
          <p className="text-sm sm:text-xl font-extrabold text-slate-900">
            {formatCurrency(monthlyData?.summary.totalMainMeterBills ?? 0)}
          </p>
        </div>
        <div className="flex items-center justify-between sm:block rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-white to-emerald-50/60 px-3 py-2 sm:p-3.5 shadow-2xs">
          <p className="text-[11px] sm:text-xs font-semibold text-emerald-800/80">{isBn ? 'অতিরিক্ত' : 'Extra Adj.'}</p>
          <p className="text-sm sm:text-xl font-extrabold text-emerald-700">
            {formatCurrency(monthlyData?.summary.totalAdditionalCharges ?? 0)}
          </p>
        </div>
        <div className="flex items-center justify-between sm:block rounded-2xl border border-violet-200/80 bg-gradient-to-br from-white to-violet-50/60 px-3 py-2 sm:p-3.5 shadow-2xs">
          <p className="text-[11px] sm:text-xs font-semibold text-violet-800/80">{isBn ? 'মোট হিসাব' : 'Distributed'}</p>
          <p className="text-sm sm:text-xl font-extrabold text-violet-700">
            {formatCurrency(monthlyData?.summary.totalElectricityAmountDistributed ?? 0)}
          </p>
        </div>
      </section>

      {pageError && <p className="mt-3 text-xs sm:text-sm text-rose-600">{pageError}</p>}
      {monthlyError && (
        <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
          {monthlyError}
        </div>
      )}
      {monthlyNotice && (
        <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
          {monthlyNotice}
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: METER SETUP (CONFIG)                                           */}
      {/* ===================================================================== */}
      <div id="section-meter-config" className={activeTab === 'setup' ? 'mt-3 space-y-4' : 'hidden'}>
        {/* Compact Unassigned Rooms Banner */}
        <section
          aria-label="Unassigned rooms"
          className="rounded-2xl border border-indigo-100 bg-white p-3 sm:p-4 shadow-2xs"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                {isBn
                  ? `অ্যাসাইন না হওয়া রুম (${unassignedRoomsList.length}/${rooms.length})`
                  : `Unassigned rooms (${unassignedRoomsList.length} of ${rooms.length})`}
              </h3>
              <p className="hidden sm:block mt-0.5 text-xs text-slate-500">
                {isBn
                  ? 'প্রতিটি রুম একটি চালু মেইন মিটারের সাথে থাকবে। রুম যোগ করতে "ম্যানেজ" চাপুন।'
                  : 'Every room belongs to one active main meter. Click "Manage" to assign rooms.'}
              </p>
            </div>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold shrink-0 ${unassignedRoomsList.length === 0
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border border-amber-200'
                }`}
            >
              {unassignedRoomsList.length === 0
                ? isBn
                  ? 'সব ২৬টি রুম অ্যাসাইনড'
                  : 'All 26 assigned'
                : isBn
                  ? `${unassignedRoomsList.length}টি বাকি`
                  : `${unassignedRoomsList.length} unassigned`}
            </span>
          </div>

          {unassignedRoomsList.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {unassignedRoomsList.map((room) => (
                <span
                  key={room._id}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50/70 px-2 py-0.5 text-[11px] font-semibold text-amber-900"
                >
                  {isBn ? `রুম ${formatRoomNumber(room.roomNumber)}` : `R${formatRoomNumber(room.roomNumber)}`}
                  <span className="text-amber-700/80">· F{room.floor}</span>
                </span>
              ))}
            </div>
          )}
        </section>

        {/* Main Meters (Compact 2-Column Mobile Grid, sorted by serial) */}
        <section aria-labelledby="main-meters-heading">
          <div className="flex items-center justify-between gap-2">
            <h3 id="main-meters-heading" className="text-sm sm:text-lg font-bold tracking-tight text-slate-950">
              {isBn ? `মেইন মিটারসমূহ (${mainMeters.length || 13}টি)` : `Main Meters (${mainMeters.length || 13})`}
            </h3>
            <span className="text-[10.5px] sm:text-xs font-semibold text-violet-700 bg-violet-50 border border-violet-200 rounded-full px-2 py-0.5">
              {isBn
                ? `${mainMeters.filter((m) => m.meterCategory !== 'own_use').length} রুম + ${mainMeters.filter((m) => m.meterCategory === 'own_use').length} নিজস্ব`
                : `${mainMeters.filter((m) => m.meterCategory !== 'own_use').length} Room + ${mainMeters.filter((m) => m.meterCategory === 'own_use').length} Own Use`}
            </span>
          </div>

          {loadingConfig ? (
            <p className="mt-3 text-xs text-slate-500">{isBn ? 'লোড হচ্ছে...' : 'Loading main meters...'}</p>
          ) : (
            <div className="mt-2.5 grid grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3.5">
              {[...mainMeters]
                .sort((a, b) =>
                  (a.serialNumber || String(a.slotNumber)).localeCompare(
                    b.serialNumber || String(b.slotNumber),
                    undefined,
                    { numeric: true },
                  ),
                )
                .map((meter) => {
                  const assignedCount = meter.assignedRooms.length
                  const isOwnUse = meter.meterCategory === 'own_use'
                  return (
                    <article
                      key={meter._id}
                      className={`flex flex-col justify-between rounded-2xl border p-2.5 sm:p-4 shadow-2xs ${isOwnUse
                          ? 'border-violet-200 bg-gradient-to-br from-white to-violet-50/40'
                          : 'border-slate-200 bg-white'
                        }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-1.5">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <h4 className="text-xs sm:text-base font-bold tracking-tight text-slate-950 truncate">
                                {meter.name}
                              </h4>
                              {isOwnUse && (
                                <span className="rounded-full bg-violet-100 px-1.5 py-0.5 text-[9px] font-extrabold text-violet-800 shrink-0">
                                  {isBn ? 'নিজস্ব' : 'Own'}
                                </span>
                              )}
                            </div>
                            <p className="text-[10px] sm:text-xs text-slate-500 truncate">
                              {meter.serialNumber ? `#${meter.serialNumber}` : isBn ? 'সিরিয়াল নেই' : 'No serial'}
                              {meter.meterNumber ? ` · ${meter.meterNumber}` : ''}
                            </p>
                          </div>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9.5px] sm:text-[11px] font-bold shrink-0 ${meter.status === 'active'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-slate-100 text-slate-500'
                              }`}
                          >
                            <span
                              className={`size-1.5 rounded-full ${meter.status === 'active' ? 'bg-emerald-500' : 'bg-slate-400'
                                }`}
                            />
                            <span className="hidden sm:inline">
                              {meter.status === 'active' ? (isBn ? 'চালু' : 'Active') : isBn ? 'বন্ধ' : 'Inactive'}
                            </span>
                          </span>
                        </div>

                        <div className="mt-2 flex flex-wrap gap-1">
                          {isOwnUse ? (
                            <span className="inline-flex items-center rounded-md border border-violet-200 bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-800">
                              {isBn ? 'নিজস্ব ব্যবহারের মিটার' : 'Owner-use meter'}
                            </span>
                          ) : assignedCount > 0 ? (
                            meter.assignedRooms.map((room) => (
                              <span
                                key={room._id}
                                className="inline-flex items-center gap-0.5 rounded-md border border-emerald-200 bg-emerald-50/70 px-1.5 py-0.5 text-[10px] font-bold text-emerald-900"
                              >
                                R{formatRoomNumber(room.roomNumber)}
                                <button
                                  type="button"
                                  disabled={busyMeterId === meter._id}
                                  onClick={() => quickUnassignRoom(meter, room._id)}
                                  aria-label={`Unassign Room ${formatRoomNumber(room.roomNumber)} from ${meter.name}`}
                                  className="rounded p-0.5 text-emerald-700 hover:bg-emerald-200/60 hover:text-emerald-950 disabled:opacity-50"
                                >
                                  <X className="size-2.5" />
                                </button>
                              </span>
                            ))
                          ) : (
                            <p className="text-[10.5px] text-slate-400">
                              {isBn ? 'কোনো রুম যুক্ত নেই' : 'No rooms assigned'}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2">
                        <span className="text-[10px] sm:text-xs font-semibold text-slate-500">
                          {isOwnUse ? (isBn ? 'নিজস্ব' : 'Own use') : `${assignedCount} ${isBn ? 'রুম' : 'rooms'}`}
                        </span>
                        <Button
                          variant="outline"
                          size="xs"
                          className="h-6.5 sm:h-7 px-2 text-[10.5px] sm:text-xs"
                          onClick={() => openMainMeterModal(meter)}
                        >
                          <SlidersHorizontal className="size-3 mr-1" />
                          {isBn ? 'সেটআপ' : 'Manage'}
                        </Button>
                      </div>
                    </article>
                  )
                })}
            </div>
          )}
        </section>

        {/* Room Sub-Meters */}
        <section aria-labelledby="sub-meters-heading" className="mt-6 sm:mt-10">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 id="sub-meters-heading" className="text-sm sm:text-lg font-bold tracking-tight text-slate-950">
                {isBn ? 'রুম সাব-মিটার তালিকা (২৬)' : 'Room Sub-Meters (26)'}
              </h3>
              <p className="hidden sm:block mt-0.5 text-xs sm:text-sm text-slate-500">
                {isBn
                  ? '৫ তলার ২৬টি রুমের আলাদা সাব-মিটার সেটিংস।'
                  : 'Individual sub-meter configurations for all 26 rooms across 5 floors.'}
              </p>
            </div>
          </div>

          <div className="mt-2.5 flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
            <div className="grid grid-cols-6 sm:flex gap-1 sm:gap-1.5" aria-label="Filter sub-meters by floor">
              {floors.map((floor) => (
                <Button
                  key={floor.value}
                  type="button"
                  variant={selectedFloor === floor.value ? 'default' : 'outline'}
                  size="xs"
                  className="h-7 sm:h-8 px-1 sm:px-3 text-[11px] sm:text-xs"
                  onClick={() => setSelectedFloor(floor.value)}
                >
                  <span className="sm:hidden">{floor.value === 0 ? (isBn ? 'সব' : 'All') : isBn ? `${floor.value}ত` : `F${floor.value}`}</span>
                  <span className="hidden sm:inline">{floor.value === 0 ? (isBn ? 'সব তলা' : 'All floors') : isBn ? `${floor.value} তলা` : floor.label}</span>
                </Button>
              ))}
            </div>

            <label className="relative w-full lg:w-72">
              <Search aria-hidden="true" className="absolute left-3 top-2.5 size-3.5 text-slate-400" />
              <input
                aria-label="Search sub-meters by room, number, or location"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={isBn ? 'রুম, মিটার বা সিরিয়াল খুঁজুন...' : 'Search room, meter, or serial...'}
                className="h-8.5 sm:h-9 w-full rounded-xl border border-slate-200 bg-white pl-8.5 pr-3 text-xs sm:text-sm outline-none focus:border-indigo-500"
              />
            </label>
          </div>

          {/* Mobile 2-Column Compact Sub-Meter Cards (Entire card clickable) */}
          <div className="mt-2.5 grid grid-cols-2 gap-2 lg:hidden">
            {filteredSubMeters.map((sub) => {
              const assignedMain = roomToMainMeterMap.get(sub.roomId?._id)
              return (
                <button
                  key={sub._id}
                  type="button"
                  onClick={() => openSubMeterModal(sub)}
                  className="rounded-xl border border-slate-200 bg-white p-2.5 shadow-2xs flex flex-col justify-between gap-2 text-left transition hover:border-indigo-300 hover:bg-indigo-50/30 active:scale-[0.98]"
                >
                  <div className="flex w-full items-start justify-between gap-1">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900">
                        {isBn ? 'রুম' : 'Room'} {formatRoomNumber(sub.roomNumber)}
                      </p>
                      <p className="text-[10px] text-slate-400 truncate">
                        {isBn ? `${sub.roomId?.floor ?? '—'} তলা` : `F${sub.roomId?.floor ?? '—'}`} · {sub.meterNumber || (isBn ? 'নাম্বার নেই' : 'No #')}
                      </p>
                    </div>
                    <span className="flex size-6 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 shrink-0">
                      <Pencil className="size-3" />
                    </span>
                  </div>
                  <div className="flex w-full items-center justify-between gap-1 pt-1.5 border-t border-slate-100">
                    {assignedMain ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 truncate">
                        <span className="size-1.5 rounded-full bg-emerald-500 shrink-0" />
                        {assignedMain.serialNumber ? `#${assignedMain.serialNumber}` : assignedMain.name}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                        {isBn ? 'যুক্ত নেই' : 'Unassigned'}
                      </span>
                    )}
                    <span className="rounded-full bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-800 shrink-0">
                      {sub.defaultAdjustmentType === 'none'
                        ? '৳0'
                        : sub.defaultAdjustmentType === 'fixed'
                          ? `+৳${sub.defaultAdjustmentValue ?? 0}`
                          : sub.defaultAdjustmentType === 'round_10'
                            ? 'R৳10'
                            : `+৳${sub.defaultAdjustmentValue ?? 1}/u`}
                    </span>
                  </div>
                </button>
              )
            })}
          </div>

          <div className="mt-5 hidden lg:block overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50 text-xs uppercase tracking-wide text-slate-400">
                  <tr>
                    <th className="px-5 py-4">Room</th>
                    <th className="px-5 py-4">Floor</th>
                    <th className="px-5 py-4">Sub-Meter Number</th>
                    <th className="px-5 py-4">Location</th>
                    <th className="px-5 py-4">Main Meter</th>
                    <th className="px-5 py-4">Status</th>
                    <th className="px-5 py-4 text-right">Edit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSubMeters.map((sub) => {
                    const assignedMain = roomToMainMeterMap.get(sub.roomId?._id)
                    return (
                      <tr key={sub._id} className="hover:bg-slate-50">
                        <td className="px-5 py-4 font-medium text-slate-900">
                          Room {formatRoomNumber(sub.roomNumber)}
                          {sub.installationDate && (
                            <p className="mt-0.5 text-xs font-normal text-slate-400">
                              Installed {sub.installationDate}
                            </p>
                          )}
                        </td>
                        <td className="px-5 py-4 text-slate-600">Floor {sub.roomId?.floor ?? '—'}</td>
                        <td className="px-5 py-4 text-slate-700">
                          {sub.meterNumber || <span className="text-slate-400">Not set</span>}
                        </td>
                        <td className="px-5 py-4 text-slate-600">
                          {sub.location || <span className="text-slate-400">Not set</span>}
                          {sub.description && (
                            <p className="mt-0.5 text-xs text-slate-400">{sub.description}</p>
                          )}
                        </td>
                        <td className="px-5 py-4">
                          {assignedMain ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                              <span className="size-1.5 rounded-full bg-emerald-500" />
                              {assignedMain.name}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                              <span className="size-1.5 rounded-full bg-amber-500" />
                              Unassigned
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-4">
                          <span
                            className={
                              sub.status === 'active'
                                ? 'font-medium text-emerald-600'
                                : 'text-slate-400'
                            }
                          >
                            {sub.status === 'active' ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="px-5 py-4 text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openSubMeterModal(sub)}
                            aria-label={`Edit sub-meter for Room ${formatRoomNumber(sub.roomNumber)}`}
                          >
                            <Pencil data-icon="inline-start" />
                            Edit
                          </Button>
                        </td>
                      </tr>
                    )
                  })}
                  {!loadingConfig && filteredSubMeters.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-5 py-12 text-center text-sm text-slate-500">
                        No sub-meters match the current filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

      {/* ===================================================================== */}
      {/* MONTHLY ELECTRICITY WORKSPACE (TABS: READINGS / MAIN BILLS / BREAKDOWN) */}
      {/* ===================================================================== */}
      <section
        id="section-monthly-readings"
        aria-labelledby="monthly-workspace-heading"
        className={activeTab === 'setup' ? 'hidden' : 'mt-3'}
      >
        <div className="hidden">
          <h3 id="monthly-workspace-heading">Monthly Electricity</h3>
        </div>

        {/* =================================================================== */}
        {/* TAB 1: MONTHLY SUB-METER READINGS                                   */}
        {/* =================================================================== */}
        <div className={activeTab === 'readings' ? 'mt-2' : 'hidden'}>
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-sm sm:text-lg font-bold tracking-tight text-slate-950">
                {isBn ? `রুমের মিটার রিডিং (${formatBillingMonth(selectedMonth)})` : `Room Sub-Meter Readings (${formatBillingMonth(selectedMonth)})`}
              </h4>
              <p className="hidden sm:block text-xs text-slate-500">
                {isBn ? 'বর্তমান মিটার রিডিং লিখুন। আগের মাসের রিডিং অটোমেটিক চলে আসবে।' : 'Enter current meter readings. Previous readings carry over automatically.'}
              </p>
            </div>

            {!isFinalized && (
              <Button size="sm" onClick={saveBatchReadings} disabled={savingAllReadings || loadingMonthly} className="shrink-0">
                <Save data-icon="inline-start" className="size-3.5" />
                {savingAllReadings ? (isBn ? 'সেভ হচ্ছে...' : 'Saving...') : isBn ? 'সব সেভ করুন' : 'Save All'}
              </Button>
            )}
          </div>

          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="grid grid-cols-6 sm:flex gap-1 sm:gap-1.5">
              {floors.map((f) => (
                <Button
                  key={f.value}
                  variant={readingFloorFilter === f.value ? 'default' : 'outline'}
                  size="xs"
                  className="h-7 sm:h-8 px-1 sm:px-3 text-[11px] sm:text-xs"
                  onClick={() => setReadingFloorFilter(f.value)}
                >
                  <span className="sm:hidden">{f.value === 0 ? (isBn ? 'সব' : 'All') : isBn ? `${f.value} তলা` : `F${f.value}`}</span>
                  <span className="hidden sm:inline">{f.value === 0 ? (isBn ? 'সব ফ্লোর' : 'All floors') : isBn ? `${f.value} তলা` : f.label}</span>
                </Button>
              ))}
            </div>

            <div className="flex items-center gap-2 text-xs">
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-600">
                <input
                  type="checkbox"
                  checked={showMissingReadingsOnly}
                  onChange={(e) => setShowMissingReadingsOnly(e.target.checked)}
                  className="rounded border-slate-300 accent-indigo-600"
                />
                {isBn ? `বাকি রিডিং (${monthlyData?.summary.roomsWithMissingReadings ?? 0})` : `Missing only (${monthlyData?.summary.roomsWithMissingReadings ?? 0})`}
              </label>
            </div>
          </div>

          {/* Mobile Compact 2-Column Readings Cards */}
          <div className="mt-2.5 grid grid-cols-2 gap-1.5 lg:hidden">
            {filteredReadingRows.map((row) => {
              const input = readingInputs[row.roomId] ?? {
                previousReading: '',
                currentReading: '',
                readingDate: '',
              }
              const prevNum = row.hasPriorReading
                ? (row.autoPreviousReading ?? 0)
                : input.previousReading === ''
                  ? NaN
                  : Number(input.previousReading)
              const currNum = input.currentReading === '' ? NaN : Number(input.currentReading)
              const hasBoth = Number.isFinite(prevNum) && Number.isFinite(currNum)
              const isLowerInvalid = hasBoth && currNum < prevNum
              const previewConsumption =
                hasBoth && currNum >= prevNum
                  ? Math.round((currNum - prevNum + Number.EPSILON) * 10000) / 10000
                  : null

              return (
                <div
                  key={row.roomId}
                  className="rounded-xl border border-slate-200 bg-white p-2 shadow-2xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-1">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <span className="text-[11px] font-extrabold text-slate-950">
                          R{formatRoomNumber(row.roomNumber)}
                        </span>
                        {previewConsumption !== null ? (
                          <span className="rounded-full bg-amber-50 border border-amber-200 px-1.5 py-0.2 text-[9.5px] font-bold text-amber-800">
                            {previewConsumption}u
                          </span>
                        ) : row.reading ? (
                          <span className="rounded-full bg-emerald-50 border border-emerald-200 px-1.5 py-0.2 text-[9.5px] font-bold text-emerald-700">
                            {row.reading.consumption}u
                          </span>
                        ) : null}
                      </div>
                      <p className="text-[9.5px] text-slate-400 truncate">
                        {row.residentName || (isBn ? 'খালি' : 'Vacant')}
                      </p>
                    </div>

                    {!isFinalized && (
                      <Button
                        size="xs"
                        variant={row.reading ? 'outline' : 'default'}
                        disabled={savingReadingRoomId === row.roomId || isLowerInvalid}
                        onClick={() => saveSingleReading(row)}
                        className="h-6 px-1.5 text-[10px] shrink-0"
                      >
                        {savingReadingRoomId === row.roomId ? '...' : row.reading ? (isBn ? 'আপডেট' : 'Upd') : (isBn ? 'সেভ' : 'Save')}
                      </Button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-1">
                    <div>
                      <label className="block text-[9px] font-semibold text-slate-400 mb-0.5 truncate">
                        {isBn ? 'আগের' : 'Prev'}
                      </label>
                      {row.hasPriorReading ? (
                        <div className="h-7 flex items-center rounded-lg bg-slate-50 border border-slate-200 px-1.5 text-[11px] font-bold text-slate-700 font-mono truncate">
                          {row.autoPreviousReading}
                        </div>
                      ) : (
                        <input
                          type="number"
                          min="0"
                          step="any"
                          disabled={isFinalized}
                          placeholder="0"
                          value={input.previousReading}
                          onChange={(e) => updateReadingInput(row.roomId, 'previousReading', e.target.value)}
                          className="h-7 w-full rounded-lg border border-slate-200 px-1.5 text-[11px] font-semibold font-mono focus:border-indigo-500 focus:outline-none disabled:bg-slate-50"
                        />
                      )}
                    </div>
                    <div>
                      <label className="block text-[9px] font-semibold text-slate-400 mb-0.5 truncate">
                        {isBn ? 'বর্তমান' : 'Curr'}
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        disabled={isFinalized}
                        placeholder="Curr"
                        data-submeter-input="mobile"
                        enterKeyHint="next"
                        value={input.currentReading}
                        onChange={(e) => updateReadingInput(row.roomId, 'currentReading', e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault()
                            const all = Array.from(
                              document.querySelectorAll<HTMLInputElement>('input[data-submeter-input="mobile"]:not(:disabled)'),
                            )
                            const idx = all.indexOf(e.currentTarget)
                            if (idx >= 0 && idx + 1 < all.length) {
                              all[idx + 1].focus()
                              all[idx + 1].select()
                            }
                          }
                        }}
                        className={`h-7 w-full rounded-lg border px-1.5 text-[11px] font-bold font-mono focus:border-indigo-500 focus:outline-none disabled:bg-slate-50 ${isLowerInvalid ? 'border-rose-400 bg-rose-50/40' : 'border-slate-200'
                          }`}
                      />
                    </div>
                  </div>
                  {isLowerInvalid && (
                    <p className="text-[10px] font-semibold text-rose-600">
                      Current cannot be less than {prevNum}
                    </p>
                  )}
                </div>
              )
            })}
          </div>

          <div className="mt-4 hidden lg:block overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50 text-xs uppercase tracking-wide text-slate-400">
                  <tr>
                    <th className="px-4 py-3.5">Room</th>
                    <th className="px-4 py-3.5">Floor</th>
                    <th className="px-4 py-3.5">Resident</th>
                    <th className="px-4 py-3.5">Previous Reading</th>
                    <th className="px-4 py-3.5">Current Reading</th>
                    <th className="px-4 py-3.5">Consumption</th>
                    <th className="px-4 py-3.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredReadingRows.map((row) => {
                    const input = readingInputs[row.roomId] ?? {
                      previousReading: '',
                      currentReading: '',
                      readingDate: '',
                    }
                    const prevNum = row.hasPriorReading
                      ? (row.autoPreviousReading ?? 0)
                      : input.previousReading === ''
                        ? NaN
                        : Number(input.previousReading)
                    const currNum = input.currentReading === '' ? NaN : Number(input.currentReading)
                    const hasBoth = Number.isFinite(prevNum) && Number.isFinite(currNum)
                    const isLowerInvalid = hasBoth && currNum < prevNum
                    const previewConsumption =
                      hasBoth && currNum >= prevNum
                        ? Math.round((currNum - prevNum + Number.EPSILON) * 10000) / 10000
                        : null

                    return (
                      <tr key={row.roomId} className="hover:bg-slate-50">
                        <td className="px-4 py-3.5 font-medium text-slate-900">
                          Room {formatRoomNumber(row.roomNumber)}
                          <p className="mt-0.5 text-xs font-normal text-slate-400">
                            {row.mainMeterName || 'Unassigned meter'}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 text-slate-600">Floor {row.floor}</td>
                        <td className="px-4 py-3.5">
                          {row.residentName ? (
                            <span className="font-medium text-slate-800">{row.residentName}</span>
                          ) : (
                            <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">
                              Vacant room
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          {row.hasPriorReading ? (
                            <div>
                              <span className="font-medium text-slate-900">{row.autoPreviousReading}</span>
                              <span className="ml-1.5 text-xs text-slate-400">
                                ({row.priorReadingMonth})
                              </span>
                            </div>
                          ) : (
                            <div>
                              <input
                                type="number"
                                min="0"
                                step="any"
                                disabled={isFinalized}
                                aria-label={`Opening reading for Room ${formatRoomNumber(row.roomNumber)}`}
                                placeholder="Opening reading"
                                value={input.previousReading}
                                onChange={(e) =>
                                  updateReadingInput(row.roomId, 'previousReading', e.target.value)
                                }
                                className="h-9 w-36 rounded-md border border-slate-200 px-2.5 text-sm disabled:bg-slate-50"
                              />
                              <p className="mt-0.5 text-[11px] text-slate-400">First-month opening</p>
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            disabled={isFinalized}
                            aria-label={`Current reading for Room ${formatRoomNumber(row.roomNumber)}`}
                            placeholder="Enter current"
                            data-submeter-input="desktop"
                            enterKeyHint="next"
                            value={input.currentReading}
                            onChange={(e) =>
                              updateReadingInput(row.roomId, 'currentReading', e.target.value)
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault()
                                const all = Array.from(
                                  document.querySelectorAll<HTMLInputElement>('input[data-submeter-input="desktop"]:not(:disabled)'),
                                )
                                const idx = all.indexOf(e.currentTarget)
                                if (idx >= 0 && idx + 1 < all.length) {
                                  all[idx + 1].focus()
                                  all[idx + 1].select()
                                }
                              }
                            }}
                            className={`h-9 w-36 rounded-md border px-2.5 text-sm disabled:bg-slate-50 ${isLowerInvalid ? 'border-red-400 bg-red-50/40' : 'border-slate-200'
                              }`}
                          />
                          {isLowerInvalid && (
                            <p className="mt-0.5 text-[11px] text-red-600">
                              Cannot be less than {prevNum}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          {previewConsumption !== null ? (
                            <span className="font-semibold text-slate-900">
                              {previewConsumption} units
                            </span>
                          ) : row.reading ? (
                            <span className="font-semibold text-slate-900">
                              {row.reading.consumption} units
                            </span>
                          ) : (
                            <span className="text-xs text-amber-700">Missing reading</span>
                          )}
                          {row.reading && (
                            <p className="mt-0.5 text-[11px] text-emerald-600">
                              Saved ({row.reading.consumption} u)
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          {isFinalized ? (
                            <span className="text-xs font-medium text-emerald-600">Finalized</span>
                          ) : (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={
                                savingReadingRoomId === row.roomId ||
                                input.currentReading === '' ||
                                (!row.hasPriorReading && input.previousReading === '') ||
                                isLowerInvalid
                              }
                              onClick={() => saveSingleReading(row)}
                            >
                              {savingReadingRoomId === row.roomId ? 'Saving...' : 'Save'}
                            </Button>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot className="border-t border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
                  <tr>
                    <td colSpan={5} className="px-4 py-3">
                      Completed readings: {monthlyData?.summary.roomsWithCompletedReadings ?? 0} of 26 rooms
                      {' · '}
                      Missing readings: {monthlyData?.summary.roomsWithMissingReadings ?? 26}
                    </td>
                    <td colSpan={2} className="px-4 py-3 text-right text-sm text-slate-900">
                      Total saved consumption: {monthlyData?.summary.totalSubMeterConsumption ?? 0} units
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>

        {/* =================================================================== */}
        {/* TAB 2: MAIN METER BILLS                                             */}
        {/* =================================================================== */}
        <div id="section-bills-distribution" className={activeTab === 'bills' ? 'mt-2' : 'hidden'}>
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
            <div>
              <h4 className="text-sm sm:text-lg font-bold tracking-tight text-slate-950">
                {isBn ? `মেইন মিটার বিদ্যুৎ বিল (${formatBillingMonth(selectedMonth)})` : `Main Meter Electricity Bills (${formatBillingMonth(selectedMonth)})`}
              </h4>
              <p className="hidden sm:block text-xs text-slate-500">
                {isBn ? 'প্রতিটি মেইন মিটারের মাসিক বিল লিখুন। ইউনিট সাব-মিটার থেকে অটো যোগ হবে।' : "Enter each main meter's monthly electricity bill. Units are summed automatically from sub-meter readings."}
              </p>
            </div>

            {!isFinalized && (
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" onClick={saveBatchBills} disabled={savingAllBills || loadingMonthly}>
                  <Save data-icon="inline-start" className="size-3.5" />
                  {savingAllBills
                    ? isBn
                      ? 'সেভ হচ্ছে...'
                      : 'Saving...'
                    : isBn
                      ? 'সব বিল সেভ করুন'
                      : 'Save all bills'}
                </Button>
              </div>
            )}
          </div>

          {/* Mobile Compact 2-Column Main Meter Bills Cards (sorted by serial) */}
          <div className="mt-2.5 grid grid-cols-2 gap-1.5 lg:hidden">
            {[...(monthlyData?.mainMeterRows ?? [])]
              .sort((a, b) =>
                (a.serialNumber || String(a.slotNumber)).localeCompare(
                  b.serialNumber || String(b.slotNumber),
                  undefined,
                  { numeric: true },
                ),
              )
              .map((mRow) => {
                const input = billInputs[mRow.mainMeterId] ?? {
                  billAmount: '',
                  billDate: '',
                  billReference: '',
                }
                const isOwnUse = mRow.meterCategory === 'own_use'
                const isPctSplit = mRow.billingMode === 'percentage'
                const canEnterBill =
                  !isFinalized &&
                  mRow.status === 'active' &&
                  (isOwnUse ||
                    (isPctSplit && mRow.assignedRooms.length > 0) ||
                    (mRow.assignedRooms.length > 0 &&
                      mRow.allReadingsComplete &&
                      mRow.totalConsumption > 0))

                return (
                  <div
                    key={mRow.mainMeterId}
                    className={`rounded-xl border p-2 shadow-2xs space-y-1.5 ${isOwnUse ? 'border-violet-200 bg-violet-50/30' : 'border-slate-200 bg-white'
                      }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <div className="min-w-0">
                        <p className="text-[11px] font-extrabold text-slate-950 truncate">
                          {mRow.serialNumber ? `#${mRow.serialNumber}` : mRow.name}
                        </p>
                        <p className="text-[9.5px] text-slate-400 truncate">
                          {isOwnUse
                            ? mRow.name
                            : isPctSplit
                              ? isBn
                                ? 'শতাংশ ভাগ'
                                : '% Split'
                              : `${mRow.totalConsumption}u${mRow.bill && mRow.totalConsumption > 0 ? ` · ৳${(mRow.bill.billAmount / mRow.totalConsumption).toFixed(1)}/u` : ''}`}
                        </p>
                      </div>
                      {!isFinalized && (
                        <Button
                          size="xs"
                          variant={mRow.bill ? 'outline' : 'default'}
                          disabled={!canEnterBill || savingBillMeterId === mRow.mainMeterId}
                          onClick={() => saveSingleBill(mRow)}
                          className="h-6 px-1.5 text-[10px] shrink-0"
                        >
                          {savingBillMeterId === mRow.mainMeterId ? '...' : mRow.bill ? (isBn ? 'আপডেট' : 'Upd') : (isBn ? 'সেভ' : 'Save')}
                        </Button>
                      )}
                    </div>

                    {mRow.assignedRooms.length > 0 && (
                      <div className="flex flex-wrap gap-0.5">
                        {mRow.assignedRooms.map((r) => (
                          <span
                            key={r.roomId}
                            className={`rounded px-1 py-0.2 text-[9px] font-semibold ${r.hasReading || isPctSplit
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-amber-50 text-amber-800'
                              }`}
                          >
                            R{formatRoomNumber(r.roomNumber)}
                          </span>
                        ))}
                      </div>
                    )}

                    <div>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        disabled={!canEnterBill}
                        placeholder={isBn ? '৳ বিল লিখুন' : '৳ Amount'}
                        value={input.billAmount}
                        onChange={(e) => updateBillInput(mRow.mainMeterId, 'billAmount', e.target.value)}
                        className="h-7 w-full rounded-lg border border-slate-200 px-2 text-xs font-bold font-mono focus:border-indigo-500 focus:outline-none disabled:bg-slate-50"
                      />
                    </div>
                  </div>
                )
              })}
          </div>

          {/* Main Meter Bill Entry Table (Desktop) */}
          <div className="mt-5 hidden lg:block overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50 text-xs uppercase tracking-wide text-slate-400">
                  <tr>
                    <th className="px-4 py-3.5">Main Meter</th>
                    <th className="px-4 py-3.5">Assigned Rooms</th>
                    <th className="px-4 py-3.5">Total Units</th>
                    <th className="px-4 py-3.5">Electricity Bill (BDT)</th>
                    <th className="px-4 py-3.5">Bill Date</th>
                    <th className="px-4 py-3.5">Reference / Notes</th>
                    <th className="px-4 py-3.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[...(monthlyData?.mainMeterRows ?? [])]
                    .sort((a, b) =>
                      (a.serialNumber || String(a.slotNumber)).localeCompare(
                        b.serialNumber || String(b.slotNumber),
                        undefined,
                        { numeric: true },
                      ),
                    )
                    .map((mRow) => {
                      const input = billInputs[mRow.mainMeterId] ?? {
                        billAmount: '',
                        billDate: '',
                        billReference: '',
                      }
                      const isOwnUse = mRow.meterCategory === 'own_use'
                      const isPctSplit = mRow.billingMode === 'percentage'
                      const canEnterBill =
                        !isFinalized &&
                        mRow.status === 'active' &&
                        (isOwnUse ||
                          (isPctSplit && mRow.assignedRooms.length > 0) ||
                          (mRow.assignedRooms.length > 0 &&
                            mRow.allReadingsComplete &&
                            mRow.totalConsumption > 0))

                      return (
                        <tr key={mRow.mainMeterId} className="hover:bg-slate-50">
                          <td className="px-4 py-3.5 font-medium text-slate-900">
                            <div className="flex items-center gap-1.5">
                              <span>
                                {mRow.serialNumber ? `#${mRow.serialNumber} · ` : ''}
                                {mRow.name}
                              </span>
                              {isOwnUse && (
                                <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-800">
                                  {isBn ? 'নিজস্ব' : 'Own Use'}
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-xs font-normal text-slate-400">
                              {mRow.meterNumber || (isBn ? 'মিটার নাম্বার নেই' : 'No meter #')} · {mRow.status === 'active' ? (isBn ? 'চালু' : 'Active') : isBn ? 'বন্ধ' : 'Inactive'}
                            </p>
                          </td>
                          <td className="px-4 py-3.5">
                            {isOwnUse ? (
                              <span className="inline-flex items-center rounded-md bg-violet-50 border border-violet-200 px-2 py-0.5 text-xs font-medium text-violet-800">
                                {isBn ? 'নিজস্ব ব্যবহার' : 'Owner Use'}
                              </span>
                            ) : mRow.assignedRooms.length > 0 ? (
                              <div className="flex flex-wrap gap-1.5">
                                {mRow.assignedRooms.map((r) => (
                                  <span
                                    key={r.roomId}
                                    className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-medium ${r.hasReading
                                        ? 'bg-emerald-50 text-emerald-800'
                                        : 'bg-amber-50 text-amber-800'
                                      }`}
                                  >
                                    {formatRoomNumber(r.roomNumber)}
                                    {r.hasReading ? ` (${r.consumption}u)` : ' (missing)'}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400">No rooms assigned</span>
                            )}
                            {mRow.distributionWarning && mRow.distributionStatus !== 'missing_bill' && (
                              <p className="mt-1 text-xs text-amber-700">{mRow.distributionWarning}</p>
                            )}
                          </td>
                          <td className="px-4 py-3.5 font-semibold text-slate-900">
                            {mRow.totalConsumption} units
                          </td>
                          <td className="px-4 py-3.5">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              disabled={!canEnterBill}
                              aria-label={`Electricity bill amount for ${mRow.name}`}
                              placeholder="৳ Bill amount"
                              value={input.billAmount}
                              onChange={(e) =>
                                updateBillInput(mRow.mainMeterId, 'billAmount', e.target.value)
                              }
                              className="h-9 w-36 rounded-md border border-slate-200 px-2.5 text-sm disabled:bg-slate-50"
                            />
                            {mRow.bill && (
                              <p className="mt-0.5 text-[11px] text-emerald-600">
                                Saved: {formatCurrency(mRow.bill.billAmount)}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3.5">
                            <input
                              type="date"
                              disabled={!canEnterBill}
                              aria-label={`Bill date for ${mRow.name}`}
                              value={input.billDate}
                              onChange={(e) =>
                                updateBillInput(mRow.mainMeterId, 'billDate', e.target.value)
                              }
                              className="h-9 rounded-md border border-slate-200 px-2.5 text-sm disabled:bg-slate-50"
                            />
                          </td>
                          <td className="px-4 py-3.5">
                            <input
                              type="text"
                              disabled={!canEnterBill}
                              aria-label={`Bill reference for ${mRow.name}`}
                              placeholder="Note / Ref"
                              value={input.billReference}
                              onChange={(e) =>
                                updateBillInput(mRow.mainMeterId, 'billReference', e.target.value)
                              }
                              className="h-9 w-40 rounded-md border border-slate-200 px-2.5 text-sm disabled:bg-slate-50"
                            />
                          </td>
                          <td className="px-4 py-3.5 text-right">
                            {isFinalized ? (
                              <span className="text-xs font-medium text-emerald-600">Finalized</span>
                            ) : (
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={
                                  !canEnterBill ||
                                  savingBillMeterId === mRow.mainMeterId ||
                                  input.billAmount === ''
                                }
                                onClick={() => saveSingleBill(mRow)}
                              >
                                {savingBillMeterId === mRow.mainMeterId ? 'Saving...' : 'Save bill'}
                              </Button>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* =================================================================== */}
        {/* TAB 3: ROOM BREAKDOWN, ADJUSTMENTS & FINALIZATION                   */}
        {/* =================================================================== */}
        <div className={activeTab === 'breakdown' ? 'mt-2' : 'hidden'}>
          {/* Room-Wise Electricity Breakdown with Manual Per-Room Adjustment */}
          <section aria-labelledby="room-breakdown-heading" className="mt-2">
            <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
              <div>
                <h5 id="room-breakdown-heading" className="text-sm sm:text-lg font-bold text-slate-900">
                  {isBn
                    ? `রুম অনুযায়ী বিদ্যুৎ হিসাব (${formatBillingMonth(selectedMonth)})`
                    : `Room-Wise Electricity Breakdown (${formatBillingMonth(selectedMonth)})`}
                </h5>
                <p className="mt-0.5 text-[11px] sm:text-xs text-slate-500">
                  {isBn
                    ? `প্রতিটি রুম আলাদাভাবে অ্যাডজাস্ট করুন: ইউনিট প্রতি (৳${appliedRate}), এক্সট্রা নেই (৳০), ফিক্সড (+৳১০/+৳২০), রাউন্ড ৳১০ অথবা কাস্টম।`
                    : `Adjust every room individually: Per Unit (৳${appliedRate}/u), No Adjust (৳0), Fixed (+৳10/+৳20), Round ৳10, or Custom Final.`}
                </p>
              </div>

              {!isFinalized && monthlyData && monthlyData.allocations.length > 0 && (
                <Button
                  size="sm"
                  onClick={saveRoomAdjustments}
                  disabled={savingAdjustments}
                  className="shrink-0"
                >
                  {savingAdjustments
                    ? isBn
                      ? 'সেভ হচ্ছে...'
                      : 'Saving...'
                    : isBn
                      ? 'অ্যাডজাস্ট সেভ করুন'
                      : 'Save Adjustments'}
                </Button>
              )}
            </div>

            {/* Mobile Compact 2-Column Breakdown Cards */}
            <div className="mt-2.5 grid grid-cols-2 gap-1.5 lg:hidden">
              {(monthlyData?.roomRows ?? []).map((row) => {
                const alloc = row.allocation
                const inp = roomAdjustments[row.roomId] ?? {
                  adjustmentType: alloc?.adjustmentType ?? 'per_unit',
                  adjustmentValue: alloc?.adjustmentValue ? String(alloc.adjustmentValue) : '',
                  roundToTen: Boolean(alloc?.roundToTen),
                }
                const preview = alloc ? previewAdjustedValues(alloc, inp, appliedRate) : null

                return (
                  <div
                    key={row.roomId}
                    className="rounded-xl border border-slate-200 bg-white p-2 shadow-2xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <div className="min-w-0">
                        <span className="text-[11px] font-extrabold text-slate-950">
                          R{formatRoomNumber(row.roomNumber)}
                        </span>
                        <p className="text-[9.5px] text-slate-500 truncate">
                          {alloc ? (alloc.isVacant ? (isBn ? 'খালি' : 'Vacant') : alloc.residentName || row.residentName) : row.isVacant ? (isBn ? 'খালি' : 'Vacant') : row.residentName}
                        </p>
                      </div>
                      <p className="text-xs font-extrabold text-indigo-700 shrink-0">
                        {preview ? formatCurrency(preview.finalAmount) : '—'}
                      </p>
                    </div>

                    {alloc && preview && (
                      <>
                        <div className="flex items-center justify-between rounded-lg bg-slate-50 px-1.5 py-1 text-[9.5px]">
                          <span className="font-bold text-slate-700">{alloc.consumption}u</span>
                          <span className="font-semibold text-slate-600">{formatCurrency(alloc.mainMeterShare)}</span>
                          <span className="font-bold text-amber-700">
                            {preview.extraCharge >= 0 ? '+' : ''}
                            {formatCurrency(preview.extraCharge)}
                          </span>
                        </div>

                        {!isFinalized && (
                          <div className="space-y-1">
                            <div className="flex items-center gap-1">
                              <select
                                value={inp.adjustmentType}
                                onChange={(e) =>
                                  updateRoomAdjustment(row.roomId, {
                                    adjustmentType: e.target.value as AdjustmentType,
                                    adjustmentValue:
                                      e.target.value === 'custom_final'
                                        ? String(Math.ceil(alloc.mainMeterShare / 10) * 10)
                                        : e.target.value === 'fixed'
                                          ? inp.adjustmentValue || '10'
                                          : '',
                                  })
                                }
                                className="h-6 flex-1 min-w-0 rounded-lg border border-indigo-200 bg-white px-1 text-[10px] font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none"
                              >
                                <option value="per_unit">৳/u</option>
                                <option value="none">৳0</option>
                                <option value="fixed">+৳</option>
                                <option value="round_10">R10</option>
                                <option value="custom_final">Custom</option>
                              </select>

                              {(inp.adjustmentType === 'fixed' || inp.adjustmentType === 'custom_final' || inp.adjustmentType === 'per_unit') && (
                                <input
                                  type="number"
                                  step="any"
                                  value={inp.adjustmentValue}
                                  onChange={(e) => updateRoomAdjustment(row.roomId, { adjustmentValue: e.target.value })}
                                  placeholder={String(appliedRate)}
                                  className="h-6 w-12 rounded-lg border border-slate-200 bg-white px-1 text-[10px] font-bold text-slate-900 focus:border-indigo-500 focus:outline-none"
                                />
                              )}
                            </div>

                            {inp.adjustmentType !== 'round_10' && inp.adjustmentType !== 'custom_final' && (
                              <label className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50/70 px-1.5 py-0.5 text-[9.5px] font-semibold text-emerald-800 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={inp.roundToTen}
                                  onChange={(e) => updateRoomAdjustment(row.roomId, { roundToTen: e.target.checked })}
                                  className="accent-emerald-600"
                                />
                                Round ৳10
                              </label>
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )
              })}
            </div>

            {/* Desktop Table View */}
            <div className="mt-4 hidden lg:block overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[960px] text-left text-sm">
                  <thead className="border-b border-slate-100 bg-slate-50 text-xs uppercase tracking-wide text-slate-400">
                    <tr>
                      <th className="px-4 py-3.5">Room</th>
                      <th className="px-4 py-3.5">Resident</th>
                      <th className="px-4 py-3.5 text-right">Units</th>
                      <th className="px-4 py-3.5 text-right">Main Share</th>
                      <th className="px-4 py-3.5">Manual Adjustment</th>
                      <th className="px-4 py-3.5 text-right">Extra</th>
                      <th className="px-4 py-3.5 text-right">Final Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(monthlyData?.roomRows ?? []).map((row) => {
                      const alloc = row.allocation
                      const inp = roomAdjustments[row.roomId] ?? {
                        adjustmentType: alloc?.adjustmentType ?? 'per_unit',
                        adjustmentValue: alloc?.adjustmentValue ? String(alloc.adjustmentValue) : '',
                        roundToTen: Boolean(alloc?.roundToTen),
                      }
                      const preview = alloc ? previewAdjustedValues(alloc, inp, appliedRate) : null

                      return (
                        <tr key={row.roomId} className="hover:bg-slate-50/80">
                          <td className="px-4 py-3 font-semibold text-slate-900 whitespace-nowrap">
                            Room {formatRoomNumber(row.roomNumber)}
                            <span className="ml-1.5 text-xs font-normal text-slate-400">
                              F{row.floor}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            {alloc ? (
                              alloc.isVacant ? (
                                <span className="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                                  Vacant
                                </span>
                              ) : (
                                <span className="font-medium text-slate-800">
                                  {alloc.residentName || row.residentName}
                                </span>
                              )
                            ) : row.isVacant ? (
                              <span className="text-xs text-slate-400">Vacant</span>
                            ) : (
                              <span className="text-slate-700">{row.residentName}</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right font-medium text-slate-800">
                            {alloc ? alloc.consumption : row.reading ? row.reading.consumption : '—'}
                          </td>
                          <td className="px-4 py-3 text-right text-slate-800">
                            {alloc ? formatCurrency(alloc.mainMeterShare) : 'Pending'}
                          </td>
                          <td className="px-4 py-3">
                            {alloc && !isFinalized ? (
                              <div className="flex items-center gap-1.5">
                                <select
                                  value={inp.adjustmentType}
                                  onChange={(e) =>
                                    updateRoomAdjustment(row.roomId, {
                                      adjustmentType: e.target.value as AdjustmentType,
                                      adjustmentValue:
                                        e.target.value === 'custom_final'
                                          ? String(Math.ceil(alloc.mainMeterShare / 10) * 10)
                                          : e.target.value === 'fixed'
                                            ? inp.adjustmentValue || '10'
                                            : '',
                                    })
                                  }
                                  className="h-8 rounded-lg border border-indigo-200 bg-white px-2 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none"
                                >
                                  <option value="per_unit">Per Unit (৳{appliedRate}/u)</option>
                                  <option value="none">No Adjust (৳0)</option>
                                  <option value="fixed">Fixed (+৳)</option>
                                  <option value="round_10">Round ৳10</option>
                                  <option value="custom_final">Custom Final</option>
                                </select>

                                {(inp.adjustmentType === 'fixed' || inp.adjustmentType === 'custom_final' || inp.adjustmentType === 'per_unit') && (
                                  <input
                                    type="number"
                                    step="1"
                                    value={inp.adjustmentValue}
                                    onChange={(e) => updateRoomAdjustment(row.roomId, { adjustmentValue: e.target.value })}
                                    placeholder={
                                      inp.adjustmentType === 'fixed'
                                        ? '10 / 20'
                                        : inp.adjustmentType === 'custom_final'
                                          ? 'Final ৳'
                                          : String(appliedRate)
                                    }
                                    className="h-8 w-20 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none"
                                  />
                                )}

                                {inp.adjustmentType === 'fixed' && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => updateRoomAdjustment(row.roomId, { adjustmentValue: '10' })}
                                      className="rounded-md border border-amber-200 bg-amber-50 px-1.5 py-1 text-[11px] font-bold text-amber-800 hover:bg-amber-100"
                                    >
                                      +10
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => updateRoomAdjustment(row.roomId, { adjustmentValue: '20' })}
                                      className="rounded-md border border-amber-200 bg-amber-50 px-1.5 py-1 text-[11px] font-bold text-amber-800 hover:bg-amber-100"
                                    >
                                      +20
                                    </button>
                                  </>
                                )}

                                {inp.adjustmentType !== 'round_10' && inp.adjustmentType !== 'custom_final' && (
                                  <label className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 whitespace-nowrap cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={inp.roundToTen}
                                      onChange={(e) => updateRoomAdjustment(row.roomId, { roundToTen: e.target.checked })}
                                      className="accent-emerald-600"
                                    />
                                    Round ৳10
                                  </label>
                                )}
                              </div>
                            ) : alloc ? (
                              <span className="text-xs text-slate-500">
                                {alloc.adjustmentType === 'none'
                                  ? 'No adjustment'
                                  : alloc.adjustmentType === 'fixed'
                                    ? `Fixed +৳${alloc.adjustmentValue ?? 0}`
                                    : alloc.adjustmentType === 'round_10'
                                      ? 'Rounded to ৳10'
                                      : alloc.adjustmentType === 'custom_final'
                                        ? 'Custom final'
                                        : `Per unit (৳${alloc.additionalChargeRate}/u)`}
                                {alloc.roundToTen ? ' · Rounded ৳10' : ''}
                              </span>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right font-medium text-amber-700">
                            {preview ? formatCurrency(preview.extraCharge) : 'Pending'}
                          </td>
                          <td className="px-4 py-3 text-right font-bold text-indigo-700">
                            {preview ? formatCurrency(preview.finalAmount) : 'Pending'}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                  {monthlyData && monthlyData.allocations.length > 0 && (
                    <tfoot className="border-t border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900">
                      <tr>
                        <td colSpan={2} className="px-4 py-3.5">
                          Total ({monthlyData.allocations.length} rooms distributed)
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          {monthlyData.summary.totalSubMeterConsumption}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          {formatCurrency(monthlyData.summary.totalMainMeterShareDistributed)}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          {!isFinalized && (
                            <Button
                              size="xs"
                              onClick={saveRoomAdjustments}
                              disabled={savingAdjustments}
                              className="bg-indigo-600 text-white hover:bg-indigo-700"
                            >
                              {savingAdjustments ? 'Saving...' : 'Save Adjustments'}
                            </Button>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right text-amber-700">
                          {formatCurrency(monthlyData.summary.totalAdditionalCharges)}
                        </td>
                        <td className="px-4 py-3.5 text-right text-indigo-700">
                          {formatCurrency(monthlyData.summary.totalElectricityAmountDistributed)}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>
          </section>

          {/* Finalization & Controlled Correction Panel */}
          {monthlyData && (
            <section
              aria-label="Monthly finalization controls"
              className="mt-5 rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-white to-indigo-50/40 p-3.5 sm:p-5 shadow-2xs"
            >
              <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
                <div>
                  <h5 className="text-sm sm:text-base font-bold text-slate-950">
                    {isBn
                      ? `${formatBillingMonth(selectedMonth)} হিসাব ফাইনাল করুন`
                      : `Finalize ${formatBillingMonth(selectedMonth)} Calculations`}
                  </h5>
                  <p className="mt-0.5 text-xs sm:text-sm text-slate-500">
                    {isFinalized
                      ? isBn
                        ? `এই মাসের হিসাব ${formatDate(monthlyData.cycle.finalizedAt)} তারিখে ফাইনাল করা হয়েছে এবং লক আছে।`
                        : `This month was finalized on ${formatDate(monthlyData.cycle.finalizedAt)}. Records are locked.`
                      : isBn
                        ? 'ফাইনাল করলে সব ২৬ রুমের রিডিং, মেইন বিল ও বিদ্যুৎ হিসাব লক হয়ে যাবে।'
                        : 'Finalizing locks all 26 room readings, main meter bills, and room-wise electricity allocations.'}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {isFinalized ? (
                    <Button size="sm" variant="outline" onClick={() => setReopenModalOpen(true)}>
                      <RotateCcw data-icon="inline-start" className="size-3.5" />
                      {isBn ? 'সংশোধনের জন্য আনলক করুন' : 'Reopen / Correct'}
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      disabled={!monthlyData.canFinalize}
                      onClick={() => setFinalizeConfirmOpen(true)}
                    >
                      <FileCheck2 data-icon="inline-start" className="size-3.5" />
                      {isBn ? 'মাস ফাইনাল করুন' : 'Finalize Month'}
                    </Button>
                  )}
                </div>
              </div>

              {monthlyData.cycle.auditLog && monthlyData.cycle.auditLog.length > 0 && (
                <div className="mt-4 border-t border-slate-100 pt-3">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                    {isBn ? `অডিট লগ (${monthlyData.cycle.auditLog.length})` : `Audit Trail (${monthlyData.cycle.auditLog.length})`}
                  </p>
                  <ul className="mt-1.5 space-y-1 text-xs text-slate-600">
                    {monthlyData.cycle.auditLog.map((entry, idx) => (
                      <li key={idx} className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-slate-800">
                          {formatDate(entry.timestamp)}
                        </span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10.5px] font-semibold text-slate-700">
                          {entry.action}
                        </span>
                        <span>{entry.reason}</span>
                        {entry.totalFinalAmount > 0 && (
                          <span className="text-slate-400">
                            ({formatCurrency(entry.totalFinalAmount)})
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}
        </div>
      </section>

      {/* Quick Meter Reading Modal (Exact Homepage Quick-Reading Experience) */}
      {quickReadingOpen && monthlyData && (() => {
        const q = qrSearch.trim().toLowerCase()
        const filteredQrRows = monthlyData.roomRows.filter((r) => {
          if (qrFloor !== 0 && r.floor !== qrFloor) return false
          if (!q) return true
          return (
            String(r.roomNumber).includes(q) ||
            formatRoomNumber(r.roomNumber).includes(q) ||
            (r.residentName ?? '').toLowerCase().includes(q)
          )
        })
        const selectedQrRow = monthlyData.roomRows.find((r) => r.roomId === qrRoomId)
        const prevNum = Number(qrPrev || 0)
        const currNum = qrCurr === '' ? null : Number(qrCurr)
        const liveUnits = currNum !== null && !Number.isNaN(currNum) && currNum >= prevNum ? currNum - prevNum : null

        return (
          <div
            role="presentation"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 backdrop-blur-xs p-3 sm:p-4"
            onClick={() => setQuickReadingOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl border border-slate-200/80 max-h-[94dvh] flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 sm:px-5 sm:py-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex size-10 items-center justify-center rounded-2xl border border-orange-200 bg-orange-50 text-orange-700 shrink-0">
                    <Gauge className="size-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base sm:text-lg font-bold text-slate-950 truncate">
                      {isBn ? 'রিডিং' : 'Meter Reading'}
                    </h3>
                    <p className="text-xs text-slate-500 truncate">
                      {isBn ? 'মিটার ইউনিট লিখুন' : 'Log room sub-meter reading'} · {selectedMonth}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setQuickReadingOpen(false)}
                  aria-label="Close"
                  className="rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition shrink-0"
                >
                  <X className="size-4" />
                </button>
              </div>

              {/* Body */}
              <form onSubmit={handleQuickReadingSave} className="flex-1 overflow-y-auto px-3.5 py-3 sm:px-5 sm:py-4 space-y-3">
                {/* Step 1: Fast Room Picker (Dropdown + Search + Floor Pills + Compact Number Chips) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-slate-800">
                      {isBn ? '১. রুম / ভাড়াটিয়া বাছুন' : '1. Select Room / Resident'}
                    </label>
                    <span className="text-[11px] font-semibold text-slate-400">
                      {filteredQrRows.length} {isBn ? 'রুম' : 'rooms'}
                    </span>
                  </div>

                  {/* Instant 1-Tap Dropdown + Quick Search */}
                  <div className="flex items-center gap-1.5">
                    <select
                      aria-label={isBn ? 'রুম বাছুন' : 'Select room'}
                      value={qrRoomId}
                      onChange={(e) => {
                        const found = monthlyData.roomRows.find((r) => r.roomId === e.target.value)
                        if (found) selectQuickReadingRoom(found, true)
                      }}
                      className="h-9 flex-1 min-w-0 rounded-xl border-2 border-indigo-200 bg-white px-2.5 text-xs font-bold text-slate-900 focus:border-indigo-600 focus:outline-none"
                    >
                      {filteredQrRows.map((r) => (
                        <option key={r.roomId} value={r.roomId}>
                          {isBn ? 'রুম' : 'Room'} {formatRoomNumber(r.roomNumber)}
                          {r.residentName ? ` · ${r.residentName}` : ''}
                          {r.reading ? ` (${r.reading.consumption}u)` : ''}
                        </option>
                      ))}
                    </select>

                    <div className="relative w-28 sm:w-36 shrink-0">
                      <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-slate-400" />
                      <input
                        type="text"
                        value={qrSearch}
                        onChange={(e) => setQrSearch(e.target.value)}
                        placeholder={isBn ? 'খুঁজুন...' : 'Search...'}
                        className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-7 pr-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Floor Filter Pills — All 6 fit in 1 row with zero scroll */}
                  <div className="grid grid-cols-6 gap-1">
                    {[0, 1, 2, 3, 4, 5].map((fl) => (
                      <button
                        key={fl}
                        type="button"
                        onClick={() => setQrFloor(fl)}
                        className={`rounded-full px-1 py-0.5 text-[10.5px] font-bold text-center whitespace-nowrap transition ${qrFloor === fl
                            ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-2xs'
                            : 'bg-slate-100 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700'
                          }`}
                      >
                        {fl === 0 ? (isBn ? 'সব' : 'All') : isBn ? `${fl} তলা` : `F${fl}`}
                      </button>
                    ))}
                  </div>

                  {/* Ultra-Compact 5-Per-Row Room Chips */}
                  <div className="grid grid-cols-5 sm:grid-cols-6 gap-1.5 max-h-56 overflow-y-auto pr-0.5">
                    {filteredQrRows.map((row) => {
                      const isSelected = row.roomId === qrRoomId
                      const draft = qrDrafts[row.roomId]
                      const hasDraft = Boolean(draft && draft.currentReading !== '')
                      const done = Boolean(row.reading)
                      return (
                        <button
                          key={row.roomId}
                          type="button"
                          onClick={() => selectQuickReadingRoom(row, true)}
                          className={`flex flex-col items-center justify-center rounded-xl border px-1 py-1.5 text-center transition active:scale-95 ${isSelected
                              ? 'border-indigo-600 bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-xs'
                              : hasDraft
                                ? 'border-slate-300 bg-slate-200/90 text-slate-800'
                                : done
                                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100'
                                  : 'border-slate-200 bg-white text-slate-800 hover:border-indigo-300 hover:bg-indigo-50/40'
                            }`}
                        >
                          <span className="text-xs font-extrabold leading-none">
                            {formatRoomNumber(row.roomNumber)}
                          </span>
                          <span
                            className={`mt-0.5 text-[9px] leading-tight truncate max-w-full ${isSelected ? 'text-indigo-100' : hasDraft ? 'text-slate-600 font-bold' : done ? 'text-emerald-700' : 'text-slate-500'
                              }`}
                          >
                            {hasDraft
                              ? `${draft.currentReading}•`
                              : done
                                ? `${row.reading?.consumption}u`
                                : row.residentName?.split(' ')[0] || '—'}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Selected Room Reading Inputs */}
                {selectedQrRow && (
                  <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                          {isBn ? 'আগের রিডিং' : 'Previous Reading'}
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          disabled={selectedQrRow.hasPriorReading}
                          value={qrPrev}
                          onChange={(e) => updateQrField('previousReading', e.target.value)}
                          className="w-full rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 text-sm font-bold text-slate-600 font-mono disabled:opacity-90"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-800 mb-1">
                          {isBn ? 'বর্তমান রিডিং (ইউনিট)' : 'Current Reading'} *
                        </label>
                        <input
                          ref={qrCurrInputRef}
                          type="number"
                          inputMode="decimal"
                          enterKeyHint="next"
                          step="0.01"
                          value={qrCurr}
                          onChange={(e) => updateQrField('currentReading', e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              goNextQuickReadingRoom()
                            }
                          }}
                          onFocus={(e) => e.currentTarget.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                          placeholder={String(prevNum)}
                          className="w-full scroll-mb-24 rounded-xl border-2 border-indigo-200 bg-white px-3 py-2 text-sm font-bold text-slate-950 font-mono focus:border-indigo-600 focus:outline-none"
                        />
                      </div>
                    </div>

                    {liveUnits !== null && (
                      <div className="flex items-center justify-between rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs">
                        <span className="font-semibold text-amber-800">
                          {isBn ? 'খরচ ইউনিট' : 'Consumed Units'}
                        </span>
                        <span className="text-sm font-extrabold text-amber-900">
                          {liveUnits} {isBn ? 'ইউনিট' : 'kWh'}
                        </span>
                      </div>
                    )}

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                        {isBn ? 'তারিখ' : 'Date'}
                      </label>
                      <input
                        type="date"
                        value={qrDate}
                        onChange={(e) => updateQrField('readingDate', e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                {qrError && (
                  <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                    {qrError}
                  </p>
                )}

                {(() => {
                  const draftedCount = Object.values(qrDrafts).filter((d) => d.currentReading !== '').length
                  return (
                    <div className="grid grid-cols-5 gap-2">
                      <button
                        type="submit"
                        disabled={qrSaving || (draftedCount === 0 && qrCurr === '')}
                        className="col-span-3 rounded-2xl bg-gradient-to-r from-orange-500 to-rose-500 hover:from-orange-600 hover:to-rose-600 py-3 text-xs sm:text-sm font-bold text-white shadow-lg shadow-orange-500/25 transition active:scale-[0.99] disabled:opacity-50"
                      >
                        {qrSaving
                          ? isBn
                            ? 'সেভ হচ্ছে...'
                            : 'Saving...'
                          : isBn
                            ? `সেভ করুন${draftedCount > 1 ? ` (${draftedCount})` : ''}`
                            : `Save${draftedCount > 1 ? ` (${draftedCount})` : ''}`}
                      </button>
                      <button
                        type="button"
                        onClick={goNextQuickReadingRoom}
                        className="col-span-2 rounded-2xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 py-3 text-xs sm:text-sm font-bold text-indigo-800 transition active:scale-[0.99]"
                      >
                        {isBn ? 'পরবর্তী →' : 'Next →'}
                      </button>
                    </div>
                  )
                })()}
              </form>
            </div>
          </div>
        )
      })()}

      {/* Quick Main Meter Bill Modal (Matching Homepage UX) */}
      {quickBillOpen && monthlyData && (() => {
        const q = qbSearch.trim().toLowerCase()
        const filteredQbMeters = [...monthlyData.mainMeterRows]
          .sort((a, b) =>
            (a.serialNumber || String(a.slotNumber)).localeCompare(
              b.serialNumber || String(b.slotNumber),
              undefined,
              { numeric: true },
            ),
          )
          .filter((m) => {
            if (!q) return true
            return (
              m.name.toLowerCase().includes(q) ||
              String(m.slotNumber).includes(q) ||
              (m.serialNumber ?? '').toLowerCase().includes(q) ||
              (m.meterNumber ?? '').toLowerCase().includes(q) ||
              m.assignedRooms.some((rm) => formatRoomNumber(rm.roomNumber).includes(q))
            )
          })
        const selectedQbMeter = monthlyData.mainMeterRows.find((m) => m.mainMeterId === qbMeterId)

        return (
          <div
            role="presentation"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 backdrop-blur-xs p-3 sm:p-4"
            onClick={() => setQuickBillOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl border border-slate-200/80 max-h-[94dvh] flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 sm:px-5 sm:py-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex size-10 items-center justify-center rounded-2xl border border-amber-200 bg-amber-50 text-amber-700 shrink-0">
                    <Zap className="size-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base sm:text-lg font-bold text-slate-950 truncate">
                      {isBn ? 'মেইন মিটার বিল' : 'Main Meter Bill'}
                    </h3>
                    <p className="text-xs text-slate-500 truncate">
                      {isBn ? 'মাসিক মেইন মিটারের বিল লিখুন' : 'Log monthly main meter bill'} · {selectedMonth}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setQuickBillOpen(false)}
                  aria-label="Close"
                  className="rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition shrink-0"
                >
                  <X className="size-4" />
                </button>
              </div>

              {/* Body */}
              <form onSubmit={handleQuickBillSave} className="flex-1 overflow-y-auto px-3.5 py-3 sm:px-5 sm:py-4 space-y-3">
                {/* Step 1: Fast Main Meter Picker */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-slate-800">
                      {isBn ? '১. মেইন মিটার বাছুন' : '1. Select Main Meter'}
                    </label>
                    <span className="text-[11px] font-semibold text-slate-400">
                      {filteredQbMeters.length} {isBn ? 'মিটার' : 'meters'}
                    </span>
                  </div>

                  {/* Instant 1-Tap Dropdown + Quick Search */}
                  <div className="flex items-center gap-1.5">
                    <select
                      aria-label={isBn ? 'মেইন মিটার বাছুন' : 'Select main meter'}
                      value={qbMeterId}
                      onChange={(e) => {
                        const found = monthlyData.mainMeterRows.find((m) => m.mainMeterId === e.target.value)
                        if (found) selectQuickBillMeter(found, true)
                      }}
                      className="h-9 flex-1 min-w-0 rounded-xl border-2 border-indigo-200 bg-white px-2.5 text-xs font-bold text-slate-900 focus:border-indigo-600 focus:outline-none"
                    >
                      {filteredQbMeters.map((m) => {
                        const isOwn = m.meterCategory === 'own_use'
                        const serialPrefix = m.serialNumber ? `#${m.serialNumber} · ` : ''
                        return (
                          <option key={m.mainMeterId} value={m.mainMeterId}>
                            {serialPrefix}
                            {m.name} ({isOwn ? (isBn ? 'নিজস্ব' : 'Own') : `${m.assignedRooms.length} ${isBn ? 'রুম' : 'rooms'} · ${m.totalConsumption}u`})
                            {m.bill ? ` — ৳${m.bill.billAmount}` : ''}
                          </option>
                        )
                      })}
                    </select>

                    <div className="relative w-28 sm:w-36 shrink-0">
                      <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-slate-400" />
                      <input
                        type="text"
                        value={qbSearch}
                        onChange={(e) => setQbSearch(e.target.value)}
                        placeholder={isBn ? 'খুঁজুন...' : 'Search...'}
                        className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-7 pr-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Compact 5-Per-Row Main Meter Chips (10 Room + 3 Own-Use) */}
                  <div className="grid grid-cols-5 gap-1.5">
                    {filteredQbMeters.map((mRow) => {
                      const isSelected = mRow.mainMeterId === qbMeterId
                      const draft = qbDrafts[mRow.mainMeterId]
                      const hasDraft = Boolean(draft && draft.billAmount !== '')
                      const done = Boolean(mRow.bill)
                      const isOwnUse = mRow.meterCategory === 'own_use'
                      return (
                        <button
                          key={mRow.mainMeterId}
                          type="button"
                          onClick={() => selectQuickBillMeter(mRow, true)}
                          className={`flex flex-col items-center justify-center rounded-xl border px-1 py-1.5 text-center transition active:scale-95 ${isSelected
                              ? 'border-indigo-600 bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-xs'
                              : hasDraft
                                ? 'border-slate-300 bg-slate-200/90 text-slate-800'
                                : done
                                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100'
                                  : isOwnUse
                                    ? 'border-violet-200 bg-violet-50/70 text-violet-900 hover:border-indigo-400'
                                    : 'border-slate-200 bg-white text-slate-800 hover:border-indigo-300 hover:bg-indigo-50/40'
                            }`}
                        >
                          <span className="text-[11px] font-extrabold leading-none truncate max-w-full">
                            {mRow.serialNumber || (isOwnUse ? mRow.name : `M${String(mRow.slotNumber).padStart(2, '0')}`)}
                          </span>
                          <span
                            className={`mt-0.5 text-[9px] leading-tight truncate max-w-full ${isSelected ? 'text-indigo-100' : hasDraft ? 'text-slate-600 font-bold' : done ? 'text-emerald-700' : isOwnUse ? 'text-violet-600' : 'text-slate-500'
                              }`}
                          >
                            {hasDraft
                              ? `৳${draft.billAmount}•`
                              : done
                                ? `৳${mRow.bill?.billAmount}`
                                : isOwnUse
                                  ? mRow.name
                                  : `${mRow.totalConsumption}u`}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Selected Main Meter Bill Inputs */}
                {selectedQbMeter && (
                  <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-slate-900 truncate">
                        {selectedQbMeter.serialNumber ? `#${selectedQbMeter.serialNumber} · ` : ''}
                        {selectedQbMeter.name}
                      </span>
                      <span className="shrink-0 rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-bold text-indigo-800">
                        {selectedQbMeter.meterCategory === 'own_use'
                          ? isBn
                            ? 'নিজস্ব মিটার'
                            : 'Own Use'
                          : `${selectedQbMeter.assignedRooms.length} ${isBn ? 'রুম' : 'rooms'} · ${selectedQbMeter.totalConsumption}u`}
                      </span>
                    </div>

                    {selectedQbMeter.assignedRooms.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {selectedQbMeter.assignedRooms.map((rm) => (
                          <span
                            key={rm.roomId}
                            className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-700"
                          >
                            R{formatRoomNumber(rm.roomNumber)}
                            {rm.hasReading ? ` (${rm.consumption}u)` : ''}
                          </span>
                        ))}
                      </div>
                    )}

                    <div>
                      <label className="block text-[11px] font-bold text-slate-800 mb-1">
                        {isBn ? 'মোট বিলের টাকা (৳)' : 'Total Bill Amount (৳)'} *
                      </label>
                      <input
                        ref={qbAmountInputRef}
                        type="number"
                        inputMode="numeric"
                        enterKeyHint="next"
                        min="0"
                        step="1"
                        value={qbAmount}
                        onChange={(e) => updateQbField('billAmount', e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault()
                            goNextQuickBillMeter()
                          }
                        }}
                        onFocus={(e) => e.currentTarget.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                        placeholder={isBn ? 'টাকার পরিমাণ লিখুন...' : 'Enter bill amount...'}
                        className="w-full scroll-mb-24 rounded-xl border-2 border-indigo-200 bg-white px-3 py-2 text-base font-extrabold text-slate-950 font-mono focus:border-indigo-600 focus:outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                          {isBn ? 'বিলের তারিখ' : 'Bill Date'}
                        </label>
                        <input
                          type="date"
                          value={qbDate}
                          onChange={(e) => updateQbField('billDate', e.target.value)}
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                          {isBn ? 'রেফারেন্স' : 'Reference'}
                        </label>
                        <input
                          type="text"
                          value={qbRef}
                          onChange={(e) => updateQbField('billReference', e.target.value)}
                          placeholder={isBn ? 'যেমন: DESCO #12' : 'e.g. DESCO #12'}
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {qbError && (
                  <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                    {qbError}
                  </p>
                )}

                {(() => {
                  const draftedCount = Object.values(qbDrafts).filter((d) => d.billAmount !== '').length
                  return (
                    <div className="grid grid-cols-5 gap-2">
                      <button
                        type="submit"
                        disabled={qbSaving || (draftedCount === 0 && qbAmount === '')}
                        className="col-span-3 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 py-3 text-xs sm:text-sm font-bold text-white shadow-lg shadow-amber-500/25 transition active:scale-[0.99] disabled:opacity-50"
                      >
                        {qbSaving
                          ? isBn
                            ? 'সেভ হচ্ছে...'
                            : 'Saving...'
                          : isBn
                            ? `সেভ করুন${draftedCount > 1 ? ` (${draftedCount})` : ''}`
                            : `Save${draftedCount > 1 ? ` (${draftedCount})` : ''}`}
                      </button>
                      <button
                        type="button"
                        onClick={goNextQuickBillMeter}
                        className="col-span-2 rounded-2xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 py-3 text-xs sm:text-sm font-bold text-indigo-800 transition active:scale-[0.99]"
                      >
                        {isBn ? 'পরবর্তী →' : 'Next →'}
                      </button>
                    </div>
                  )
                })()}
              </form>
            </div>
          </div>
        )
      })()}

      {/* Finalize Confirmation Modal */}
      {finalizeConfirmOpen && monthlyData && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/30 p-3 sm:p-4"
          role="presentation"
          onClick={() => setFinalizeConfirmOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="finalize-month-title"
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-500">
                  {isBn ? 'চূড়ান্ত নিশ্চিতকরণ' : 'Step 5 confirmation'}
                </p>
                <h3 id="finalize-month-title" className="text-xl sm:text-2xl font-bold">
                  {isBn
                    ? `${formatBillingMonth(selectedMonth)} ফাইনাল করুন`
                    : `Finalize ${formatBillingMonth(selectedMonth)}`}
                </h3>
              </div>
              <Button variant="ghost" size="icon" aria-label="Close" onClick={() => setFinalizeConfirmOpen(false)}>
                <X />
              </Button>
            </div>

            <p className="mt-3 text-xs sm:text-sm text-slate-600">
              {isBn ? (
                <>
                  নিচের মাসিক হিসাবটি যাচাই করুন। ফাইনাল করলে{' '}
                  <span className="font-semibold text-slate-900">{formatBillingMonth(selectedMonth)}</span>-এর রিডিং, মেইন বিল ও রুমের হিসাব স্থায়ীভাবে লক হয়ে যাবে।
                </>
              ) : (
                <>
                  Please verify the monthly summary below. Once finalized, readings, bills, and allocations for{' '}
                  <span className="font-medium text-slate-900">{formatBillingMonth(selectedMonth)}</span> will be locked as permanent historical records.
                </>
              )}
            </p>

            <dl className="mt-4 space-y-2.5 rounded-xl bg-slate-50 p-3.5 text-xs sm:text-sm">
              <div className="flex justify-between">
                <dt className="text-slate-500">
                  {isBn ? 'রিডিং সম্পন্ন রুম' : 'Rooms with completed readings'}
                </dt>
                <dd className="font-semibold text-slate-900">
                  {monthlyData.summary.roomsWithCompletedReadings} / 26
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">
                  {isBn ? 'মোট বিদ্যুৎ ব্যবহার' : 'Total consumption'}
                </dt>
                <dd className="font-semibold text-slate-900">
                  {monthlyData.summary.totalSubMeterConsumption} {isBn ? 'ইউনিট' : 'units'}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">
                  {isBn ? 'মোট মেইন মিটার বিল' : 'Total main meter bills'}
                </dt>
                <dd className="font-semibold text-slate-900">
                  {formatCurrency(monthlyData.summary.totalMainMeterBills)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">
                  {isBn
                    ? `মোট অতিরিক্ত চার্জ (৳${appliedRate}/ইউনিট)`
                    : `Total additional charges (৳${appliedRate}/u)`}
                </dt>
                <dd className="font-semibold text-slate-900">
                  {formatCurrency(monthlyData.summary.totalAdditionalCharges)}
                </dd>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2.5 text-sm sm:text-base">
                <dt className="font-semibold text-slate-900">
                  {isBn ? 'চূড়ান্ত মোট বিদ্যুৎ বিল' : 'Final electricity distributed'}
                </dt>
                <dd className="font-semibold text-emerald-700">
                  {formatCurrency(monthlyData.summary.totalElectricityAmountDistributed)}
                </dd>
              </div>
            </dl>

            <label className="mt-3.5 flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/60 px-3 py-2 text-xs font-semibold text-indigo-950 cursor-pointer">
              <input
                type="checkbox"
                checked={autoGenerateBillsOnFinalize}
                onChange={(e) => setAutoGenerateBillsOnFinalize(e.target.checked)}
                className="size-4 rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>
                {isBn
                  ? 'সাথে সাথে এই মাসের সকল ভাড়াটিয়ার মাসিক বিলও তৈরি করুন (১ ক্লিকে)'
                  : 'Also auto-generate all monthly bills right after finalizing'}
              </span>
            </label>

            <div className="mt-4 flex justify-end gap-2">
              <Button variant="outline" onClick={() => setFinalizeConfirmOpen(false)}>
                {isBn ? 'বাতিল' : 'Cancel'}
              </Button>
              <Button onClick={confirmFinalizeMonth} disabled={finalizing}>
                {finalizing
                  ? isBn
                    ? 'ফাইনাল হচ্ছে...'
                    : 'Finalizing...'
                  : isBn
                    ? 'নিশ্চিত ও ফাইনাল করুন'
                    : 'Confirm & Finalize'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Controlled Correction / Reopen Modal */}
      {reopenModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/30 p-3 sm:p-4"
          role="presentation"
          onClick={() => setReopenModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="reopen-month-title"
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-500">
                  {isBn ? 'সংশোধনের জন্য আনলক' : 'Controlled correction'}
                </p>
                <h3 id="reopen-month-title" className="text-xl font-bold">
                  {isBn
                    ? `${formatBillingMonth(selectedMonth)} আনলক করুন`
                    : `Reopen ${formatBillingMonth(selectedMonth)}`}
                </h3>
              </div>
              <Button variant="ghost" size="icon" aria-label="Close" onClick={() => setReopenModalOpen(false)}>
                <X />
              </Button>
            </div>

            <form onSubmit={confirmReopenMonth} className="mt-4 flex flex-col gap-4">
              <p className="text-xs leading-5 text-slate-600">
                {isBn
                  ? 'ফাইনাল করা মাস আনলক করলে বর্তমান হিসাব ও আপনার সংশোধনের কারণ অডিট লগে সংরক্ষিত থাকবে।'
                  : 'Reopening a finalized month records an audit trail entry with the current financial snapshot and your reason for correction.'}
              </p>

              <label className="flex flex-col gap-2 text-xs sm:text-sm font-medium">
                {isBn ? 'সংশোধনের কারণ *' : 'Reason for correction *'}
                <input
                  required
                  minLength={3}
                  type="text"
                  value={reopenReason}
                  onChange={(e) => setReopenReason(e.target.value)}
                  placeholder={isBn ? 'যেমন: রুম ০৪-এর রিডিং সংশোধন' : 'e.g. Corrected meter reading on Room 04'}
                  className="h-10 rounded-md border border-slate-200 px-3 font-normal"
                />
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setReopenModalOpen(false)}>
                  {isBn ? 'বাতিল' : 'Cancel'}
                </Button>
                <Button type="submit" disabled={reopening || reopenReason.trim().length < 3}>
                  {reopening
                    ? isBn
                      ? 'আনলক হচ্ছে...'
                      : 'Reopening...'
                    : isBn
                      ? 'নিশ্চিত ও আনলক করুন'
                      : 'Confirm & Unlock'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Main Meter Edit & Room Assignment Modal */}
      {editingMainMeter && mainMeterForm && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/45 backdrop-blur-xs p-3 sm:p-4"
          role="presentation"
          onClick={() => setEditingMainMeter(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-main-meter-title"
            className="w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl border border-indigo-100"
            onClick={(event) => event.stopPropagation()}
          >
            {/* Pinned Header */}
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:px-6 sm:py-4 shrink-0">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-indigo-600">
                  {isBn ? `মেইন মিটার #${String(editingMainMeter.slotNumber).padStart(2, '0')}` : `Main meter #${String(editingMainMeter.slotNumber).padStart(2, '0')}`}
                  {editingMainMeter.serialNumber ? ` · #${editingMainMeter.serialNumber}` : ''}
                </p>
                <h3 id="edit-main-meter-title" className="text-base sm:text-xl font-bold text-slate-950 truncate">
                  {editingMainMeter.name}
                </h3>
              </div>
              <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={() => setEditingMainMeter(null)}>
                <X className="size-4" />
              </Button>
            </div>

            {/* Scrollable Form Body */}
            <form onSubmit={saveMainMeter} className="flex-1 flex flex-col overflow-hidden">
              <div className="flex-1 overflow-y-auto px-4 py-3 sm:px-6 sm:py-4 space-y-4">
                <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
                  <label className="col-span-2 sm:col-span-1 flex flex-col gap-1 text-[11px] sm:text-xs font-bold text-slate-700">
                    {isBn ? 'মিটারের নাম *' : 'Meter name *'}
                    <input
                      required
                      type="text"
                      value={mainMeterForm.name}
                      onChange={(e) => setMainMeterForm({ ...mainMeterForm, name: e.target.value })}
                      className="h-9 rounded-xl border border-slate-200 px-3 text-xs sm:text-sm font-normal focus:border-indigo-500 focus:outline-none"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-[11px] sm:text-xs font-bold text-slate-700">
                    {isBn ? 'সিরিয়াল নাম্বার' : 'Serial number'}
                    <input
                      type="text"
                      value={mainMeterForm.serialNumber}
                      onChange={(e) => setMainMeterForm({ ...mainMeterForm, serialNumber: e.target.value })}
                      placeholder={isBn ? 'যেমন: 1596' : 'e.g. 1596'}
                      className="h-9 rounded-xl border-2 border-indigo-200 px-3 text-xs sm:text-sm font-bold text-slate-900 focus:border-indigo-500 focus:outline-none"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-[11px] sm:text-xs font-bold text-slate-700">
                    {isBn ? 'মিটার নাম্বার' : 'Meter number'}
                    <input
                      type="text"
                      value={mainMeterForm.meterNumber}
                      onChange={(e) => setMainMeterForm({ ...mainMeterForm, meterNumber: e.target.value })}
                      placeholder={isBn ? 'অফিসিয়াল মিটার নং' : 'Official meter #'}
                      className="h-9 rounded-xl border border-slate-200 px-3 text-xs sm:text-sm font-normal focus:border-indigo-500 focus:outline-none"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-[11px] sm:text-xs font-bold text-slate-700">
                    {isBn ? 'মিটারের ধরন' : 'Meter type'}
                    <select
                      value={mainMeterForm.meterCategory}
                      onChange={(e) =>
                        setMainMeterForm({
                          ...mainMeterForm,
                          meterCategory: e.target.value as 'tenant' | 'own_use',
                        })
                      }
                      className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs sm:text-sm font-normal focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="tenant">{isBn ? 'রুম মিটার' : 'Room meter'}</option>
                      <option value="own_use">{isBn ? 'নিজস্ব মিটার' : 'Own use'}</option>
                    </select>
                  </label>

                  <label className="flex flex-col gap-1 text-[11px] sm:text-xs font-bold text-slate-700">
                    {isBn ? 'স্ট্যাটাস' : 'Status'}
                    <select
                      value={mainMeterForm.status}
                      onChange={(e) =>
                        setMainMeterForm({
                          ...mainMeterForm,
                          status: e.target.value as 'active' | 'inactive',
                        })
                      }
                      className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs sm:text-sm font-normal focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="active">{isBn ? 'চালু' : 'Active'}</option>
                      <option value="inactive">{isBn ? 'বন্ধ' : 'Inactive'}</option>
                    </select>
                  </label>

                  <label className="flex flex-col gap-1 text-[11px] sm:text-xs font-bold text-slate-700">
                    {isBn ? 'অবস্থান' : 'Location'}
                    <input
                      type="text"
                      value={mainMeterForm.location}
                      onChange={(e) => setMainMeterForm({ ...mainMeterForm, location: e.target.value })}
                      placeholder={isBn ? 'যেমন: নিচতলা বোর্ড' : 'e.g. Ground floor'}
                      className="h-9 rounded-xl border border-slate-200 px-3 text-xs sm:text-sm font-normal focus:border-indigo-500 focus:outline-none"
                    />
                  </label>

                  <label className="col-span-2 flex flex-col gap-1 text-[11px] sm:text-xs font-bold text-slate-700">
                    {isBn ? 'নোট' : 'Description'}
                    <input
                      type="text"
                      value={mainMeterForm.description}
                      onChange={(e) => setMainMeterForm({ ...mainMeterForm, description: e.target.value })}
                      placeholder={isBn ? 'মিটারের নোট' : 'Notes about this meter'}
                      className="h-9 rounded-xl border border-slate-200 px-3 text-xs sm:text-sm font-normal focus:border-indigo-500 focus:outline-none"
                    />
                  </label>
                </div>

                {mainMeterForm.meterCategory === 'tenant' && (
                  <div className="border-t border-slate-100 pt-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs sm:text-sm font-bold text-slate-900">
                        {isBn
                          ? `রুম যুক্ত করুন (${mainMeterForm.status === 'inactive' ? 0 : mainMeterForm.assignedRooms.length}টি নির্বাচিত)`
                          : `Assign rooms (${mainMeterForm.status === 'inactive' ? 0 : mainMeterForm.assignedRooms.length} selected)`}
                      </p>
                      <span className="text-[10px] text-slate-400">
                        {isBn ? 'ট্যাপ করে বাছুন/সরান' : 'Tap to toggle'}
                      </span>
                    </div>

                    {mainMeterForm.status === 'inactive' && (
                      <p className="mt-2 rounded-lg bg-amber-50 px-3 py-1.5 text-[11px] text-amber-800">
                        {isBn ? 'বন্ধ মিটারে রুম যুক্ত করা যাবে না।' : 'Inactive main meters cannot have assigned rooms.'}
                      </p>
                    )}

                    <div className="mt-2.5 grid grid-cols-5 sm:grid-cols-6 gap-1.5">
                      {rooms.map((room) => {
                        const ownerMeter = roomToMainMeterMap.get(room._id)
                        const ownedByOther = Boolean(ownerMeter && ownerMeter._id !== editingMainMeter._id)
                        const isSelected =
                          mainMeterForm.status === 'active' && mainMeterForm.assignedRooms.includes(room._id)
                        const isDisabled = ownedByOther || mainMeterForm.status === 'inactive'

                        return (
                          <button
                            key={room._id}
                            type="button"
                            disabled={isDisabled}
                            onClick={() => toggleRoomInModal(room._id)}
                            className={`flex flex-col items-center justify-center rounded-xl border px-1 py-1.5 text-center transition ${isSelected
                                ? 'border-emerald-600 bg-emerald-50 text-emerald-950 ring-1 ring-emerald-600'
                                : ownedByOther
                                  ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
                                  : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/40'
                              }`}
                          >
                            <span className="text-xs font-extrabold leading-none">
                              R{formatRoomNumber(room.roomNumber)}
                            </span>
                            <span className="mt-0.5 text-[9px] truncate max-w-full text-slate-500">
                              {ownedByOther
                                ? ownerMeter?.serialNumber || ownerMeter?.name
                                : isSelected
                                  ? '✓'
                                  : `F${room.floor}`}
                            </span>
                          </button>
                        )
                      })}
                    </div>

                    {/* Billing Mode: Sub-Meter Units vs Percentage Split (for rooms without sub-meters like R13/R14) */}
                    {mainMeterForm.status === 'active' && mainMeterForm.assignedRooms.length > 0 && (
                      <div className="mt-3.5 rounded-2xl border border-indigo-100 bg-indigo-50/40 p-3 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] sm:text-xs font-bold text-indigo-950">
                            {isBn ? 'বিল ভাগ করার পদ্ধতি' : 'Bill Split Mode'}
                          </span>
                          <div className="inline-flex rounded-xl border border-indigo-200 bg-white p-0.5">
                            <button
                              type="button"
                              onClick={() => setMainMeterForm({ ...mainMeterForm, billingMode: 'sub_meter' })}
                              className={`rounded-lg px-2 py-1 text-[10.5px] font-bold transition ${
                                mainMeterForm.billingMode === 'sub_meter'
                                  ? 'bg-indigo-600 text-white'
                                  : 'text-slate-600 hover:text-indigo-700'
                              }`}
                            >
                              {isBn ? 'সাব-মিটার ইউনিট' : 'Sub-Meter'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const assigned = mainMeterForm.assignedRooms
                                const nextSplits = { ...mainMeterForm.roomSplits }
                                const hasValues = assigned.some((rId) => Number(nextSplits[rId] ?? 0) > 0)
                                if (!hasValues && assigned.length > 0) {
                                  if (assigned.length === 2) {
                                    nextSplits[assigned[0]] = '25'
                                    nextSplits[assigned[1]] = '75'
                                  } else {
                                    const equal = Math.floor(100 / assigned.length)
                                    assigned.forEach((rId, idx) => {
                                      nextSplits[rId] = String(
                                        idx === assigned.length - 1
                                          ? 100 - equal * (assigned.length - 1)
                                          : equal,
                                      )
                                    })
                                  }
                                }
                                setMainMeterForm({
                                  ...mainMeterForm,
                                  billingMode: 'percentage',
                                  roomSplits: nextSplits,
                                })
                              }}
                              className={`rounded-lg px-2 py-1 text-[10.5px] font-bold transition ${
                                mainMeterForm.billingMode === 'percentage'
                                  ? 'bg-indigo-600 text-white'
                                  : 'text-slate-600 hover:text-indigo-700'
                              }`}
                            >
                              {isBn ? 'শতাংশ (%)' : '% Split'}
                            </button>
                          </div>
                        </div>

                        {mainMeterForm.billingMode === 'percentage' && (() => {
                          const assignedRoomObjs = mainMeterForm.assignedRooms
                            .map((rId) => rooms.find((r) => r._id === rId))
                            .filter((r): r is RoomRef => Boolean(r))
                            .sort((a, b) => a.roomNumber - b.roomNumber)
                          const totalPct = assignedRoomObjs.reduce(
                            (sum, r) => sum + Number(mainMeterForm.roomSplits[r._id] ?? 0),
                            0,
                          )
                          return (
                            <div className="space-y-2">
                              {assignedRoomObjs.length === 2 && (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {[
                                    [25, 75],
                                    [20, 80],
                                    [30, 70],
                                    [50, 50],
                                  ].map(([p1, p2]) => (
                                    <button
                                      key={`${p1}-${p2}`}
                                      type="button"
                                      onClick={() =>
                                        setMainMeterForm({
                                          ...mainMeterForm,
                                          roomSplits: {
                                            ...mainMeterForm.roomSplits,
                                            [assignedRoomObjs[0]._id]: String(p1),
                                            [assignedRoomObjs[1]._id]: String(p2),
                                          },
                                        })
                                      }
                                      className="rounded-full border border-indigo-200 bg-white px-2 py-0.5 text-[10px] font-bold text-indigo-700 hover:bg-indigo-100"
                                    >
                                      {p1}% / {p2}%
                                    </button>
                                  ))}
                                </div>
                              )}

                              <div className="grid grid-cols-2 gap-2">
                                {assignedRoomObjs.map((rm) => (
                                  <label
                                    key={rm._id}
                                    className="flex items-center justify-between gap-2 rounded-xl border border-indigo-200/80 bg-white px-2.5 py-1.5"
                                  >
                                    <span className="text-xs font-extrabold text-slate-900">
                                      R{formatRoomNumber(rm.roomNumber)}
                                    </span>
                                    <div className="flex items-center gap-1">
                                      <input
                                        type="number"
                                        min="0"
                                        max="100"
                                        step="1"
                                        value={mainMeterForm.roomSplits[rm._id] ?? ''}
                                        onChange={(e) =>
                                          setMainMeterForm({
                                            ...mainMeterForm,
                                            roomSplits: {
                                              ...mainMeterForm.roomSplits,
                                              [rm._id]: e.target.value,
                                            },
                                          })
                                        }
                                        className="w-14 rounded-lg border border-slate-200 px-1.5 py-1 text-right text-xs font-extrabold text-slate-900 focus:border-indigo-500 focus:outline-none"
                                      />
                                      <span className="text-xs font-bold text-slate-500">%</span>
                                    </div>
                                  </label>
                                ))}
                              </div>

                              <div className="flex items-center justify-between text-[11px] font-bold">
                                <span className="text-slate-500">
                                  {isBn ? 'সাব-মিটার ছাড়াই মেইন বিল ভাগ হবে' : 'Splits main bill without sub-meter units'}
                                </span>
                                <span
                                  className={
                                    Math.abs(totalPct - 100) <= 0.01 ? 'text-emerald-700' : 'text-rose-600'
                                  }
                                >
                                  {isBn ? `মোট: ${totalPct}%` : `Total: ${totalPct}%`}
                                </span>
                              </div>
                            </div>
                          )
                        })()}
                      </div>
                    )}
                  </div>
                )}

                {mainMeterError && <p className="text-xs font-semibold text-rose-600">{mainMeterError}</p>}
              </div>

              {/* Pinned Footer */}
              <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-4 py-3 sm:px-6 shrink-0">
                <Button type="button" variant="outline" size="sm" onClick={() => setEditingMainMeter(null)}>
                  {isBn ? 'বাতিল' : 'Cancel'}
                </Button>
                <Button type="submit" size="sm" disabled={savingMainMeter}>
                  {savingMainMeter ? (isBn ? 'সেভ হচ্ছে...' : 'Saving...') : isBn ? 'সেভ করুন' : 'Save changes'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Sub-Meter Edit Modal */}
      {editingSubMeter && subMeterForm && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/45 backdrop-blur-xs p-3 sm:p-4"
          role="presentation"
          onClick={() => setEditingSubMeter(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-sub-meter-title"
            className="w-full max-w-md max-h-[92vh] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl border border-indigo-100"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:px-5 sm:py-4 shrink-0">
              <div>
                <p className="text-[11px] font-semibold text-indigo-600">
                  {isBn ? `${editingSubMeter.roomId?.floor ?? '—'} তলা` : `Floor ${editingSubMeter.roomId?.floor ?? '—'}`}
                </p>
                <h3 id="edit-sub-meter-title" className="text-base sm:text-xl font-bold text-slate-950">
                  {isBn
                    ? `রুম ${formatRoomNumber(editingSubMeter.roomNumber)} সাব-মিটার`
                    : `Room ${formatRoomNumber(editingSubMeter.roomNumber)} Sub-Meter`}
                </h3>
              </div>
              <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={() => setEditingSubMeter(null)}>
                <X className="size-4" />
              </Button>
            </div>

            <form onSubmit={saveSubMeter} className="flex-1 flex flex-col overflow-hidden">
              <div className="flex-1 overflow-y-auto px-4 py-3 sm:px-5 sm:py-4 grid grid-cols-2 gap-2.5 sm:gap-3">
                {/* Per-Room Sub-Meter Electricity Adjustment Policy */}
                <div className="col-span-2 rounded-2xl border border-amber-200 bg-amber-50/50 p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold text-amber-950">
                      {isBn ? 'বিদ্যুৎ অ্যাডজাস্টমেন্ট (এই রুম)' : 'Electricity Adjustment (This Room)'}
                    </span>
                    <span className="text-[10px] font-semibold text-amber-700">
                      {isBn ? 'চলতি ও পরবর্তী মাস' : 'Current & future months'}
                    </span>
                  </div>

                  {/* Quick 1-Tap Presets */}
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { label: '৳1/u', type: 'per_unit' as const, val: '1', round: false },
                      { label: '৳0.5/u', type: 'per_unit' as const, val: '0.5', round: false },
                      { label: '৳0', type: 'none' as const, val: '0', round: false },
                      { label: '+৳10', type: 'fixed' as const, val: '10', round: false },
                      { label: '+৳20', type: 'fixed' as const, val: '20', round: false },
                      { label: '+৳30', type: 'fixed' as const, val: '30', round: false },
                      { label: 'Round ৳10', type: 'round_10' as const, val: '0', round: true },
                    ].map((p) => {
                      const active =
                        subMeterForm.defaultAdjustmentType === p.type &&
                        (p.type === 'none' || p.type === 'round_10' || subMeterForm.defaultAdjustmentValue === p.val)
                      return (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() =>
                            setSubMeterForm({
                              ...subMeterForm,
                              defaultAdjustmentType: p.type,
                              defaultAdjustmentValue: p.val,
                              defaultRoundToTen: p.round,
                            })
                          }
                          className={`rounded-lg border px-2 py-1 text-[11px] font-bold transition ${active
                              ? 'border-indigo-600 bg-indigo-600 text-white shadow-2xs'
                              : 'border-amber-200 bg-white text-slate-700 hover:border-indigo-400'
                            }`}
                        >
                          {p.label}
                        </button>
                      )
                    })}
                  </div>

                  <div className="grid grid-cols-2 gap-2 items-center">
                    <select
                      value={subMeterForm.defaultAdjustmentType}
                      onChange={(e) =>
                        setSubMeterForm({
                          ...subMeterForm,
                          defaultAdjustmentType: e.target.value as 'per_unit' | 'none' | 'fixed' | 'round_10',
                        })
                      }
                      className="h-8.5 rounded-xl border border-amber-200 bg-white px-2 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="per_unit">{isBn ? 'প্রতি ইউনিট (৳/u)' : 'Per Unit (৳/u)'}</option>
                      <option value="fixed">{isBn ? 'নির্দিষ্ট (+৳)' : 'Fixed (+৳)'}</option>
                      <option value="none">{isBn ? 'কোনো অ্যাডজাস্ট নেই (৳0)' : 'No Adjust (৳0)'}</option>
                      <option value="round_10">{isBn ? 'রাউন্ড ৳১০' : 'Round ৳10'}</option>
                    </select>

                    {(subMeterForm.defaultAdjustmentType === 'per_unit' ||
                      subMeterForm.defaultAdjustmentType === 'fixed') && (
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          value={subMeterForm.defaultAdjustmentValue}
                          onChange={(e) =>
                            setSubMeterForm({ ...subMeterForm, defaultAdjustmentValue: e.target.value })
                          }
                          placeholder={subMeterForm.defaultAdjustmentType === 'per_unit' ? '1 / 0.5' : '10 / 20 / 30'}
                          className="h-8.5 rounded-xl border border-amber-200 bg-white px-2.5 text-xs font-bold text-slate-900 focus:border-indigo-500 focus:outline-none"
                        />
                      )}
                  </div>

                  {subMeterForm.defaultAdjustmentType !== 'round_10' && (
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-800 cursor-pointer leading-snug">
                      <input
                        type="checkbox"
                        checked={subMeterForm.defaultRoundToTen}
                        onChange={(e) =>
                          setSubMeterForm({ ...subMeterForm, defaultRoundToTen: e.target.checked })
                        }
                        className="size-4 accent-emerald-600"
                      />
                      {isBn ? 'ফাইনাল বিল ৳10-এ রাউন্ড করুন' : 'Also round final bill to nearest ৳10'}
                    </label>
                  )}
                </div>

                <label className="col-span-2 flex flex-col gap-1 text-[11px] sm:text-xs font-bold text-slate-700">
                  {isBn ? 'সাব-মিটার / সিরিয়াল নাম্বার' : 'Sub-meter / serial number'}
                  <input
                    type="text"
                    value={subMeterForm.meterNumber}
                    onChange={(e) => setSubMeterForm({ ...subMeterForm, meterNumber: e.target.value })}
                    placeholder={isBn ? 'যেমন: SM-01' : 'Unique sub-meter serial number'}
                    className="h-9 rounded-xl border-2 border-indigo-200 px-3 text-xs sm:text-sm font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1 text-[11px] sm:text-xs font-bold text-slate-700">
                  {isBn ? 'অবস্থান' : 'Meter location'}
                  <input
                    type="text"
                    value={subMeterForm.location}
                    onChange={(e) => setSubMeterForm({ ...subMeterForm, location: e.target.value })}
                    placeholder={isBn ? 'যেমন: করিডোর' : `Floor ${editingSubMeter.roomId?.floor ?? ''} corridor`}
                    className="h-9 rounded-xl border border-slate-200 px-3 text-xs sm:text-sm font-normal focus:border-indigo-500 focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1 text-[11px] sm:text-xs font-bold text-slate-700">
                  {isBn ? 'স্ট্যাটাস' : 'Status'}
                  <select
                    value={subMeterForm.status}
                    onChange={(e) =>
                      setSubMeterForm({
                        ...subMeterForm,
                        status: e.target.value as 'active' | 'inactive',
                      })
                    }
                    className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs sm:text-sm font-normal focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="active">{isBn ? 'সক্রিয়' : 'Active'}</option>
                    <option value="inactive">{isBn ? 'বন্ধ' : 'Inactive'}</option>
                  </select>
                </label>

                <label className="col-span-2 flex flex-col gap-1 text-[11px] sm:text-xs font-bold text-slate-700">
                  {isBn ? 'স্থাপনের তারিখ' : 'Installation date'}
                  <input
                    type="date"
                    value={subMeterForm.installationDate}
                    onChange={(e) => setSubMeterForm({ ...subMeterForm, installationDate: e.target.value })}
                    className="h-9 rounded-xl border border-slate-200 px-3 text-xs sm:text-sm font-normal focus:border-indigo-500 focus:outline-none"
                  />
                </label>

                <label className="col-span-2 flex flex-col gap-1 text-[11px] sm:text-xs font-bold text-slate-700">
                  {isBn ? 'নোট' : 'Description'}
                  <input
                    type="text"
                    value={subMeterForm.description}
                    onChange={(e) => setSubMeterForm({ ...subMeterForm, description: e.target.value })}
                    placeholder={isBn ? 'অতিরিক্ত তথ্য' : 'Notes'}
                    className="h-9 rounded-xl border border-slate-200 px-3 text-xs sm:text-sm font-normal focus:border-indigo-500 focus:outline-none"
                  />
                </label>

                {subMeterError && <p className="col-span-2 text-xs font-semibold text-rose-600">{subMeterError}</p>}
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-4 py-3 sm:px-5 shrink-0">
                <Button type="button" variant="outline" size="sm" onClick={() => setEditingSubMeter(null)}>
                  {isBn ? 'বাতিল' : 'Cancel'}
                </Button>
                <Button type="submit" size="sm" disabled={savingSubMeter}>
                  {savingSubMeter ? (isBn ? 'সেভ হচ্ছে...' : 'Saving...') : isBn ? 'সেভ করুন' : 'Save sub-meter'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  )
}
