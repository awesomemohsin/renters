'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  DollarSign,
  Download,
  Filter,
  Layers,
  Phone,
  Printer,
  RefreshCw,
  Search,
  TrendingUp,
  User,
  Wifi,
  Zap,
} from 'lucide-react'
import { useLanguage } from '@/components/language-provider'
import { PageLoadingOverlay } from '@/components/page-loading-overlay'
import { Button } from '@/components/ui/button'
import { formatCurrency, formatRoomNumber } from '@/lib/utils'

type SummaryData = {
  monthlyRentCollection: number
  monthlyElectricityCollection: number
  monthlyWifiCollection: number
  totalAmountBilled: number
  totalAmountCollected: number
  totalOutstandingDue: number
  previousMonthOutstanding: number
  collectionRate: number
  totalBillsCount: number
  paidBillsCount: number
  partiallyPaidBillsCount: number
  unpaidBillsCount: number
}

type MonthlyIncomeItem = {
  billingMonth: string
  totalBilled: number
  totalCollected: number
  totalDue: number
  rentBilled: number
  rentCollected: number
  elecBilled: number
  elecCollected: number
  wifiBilled: number
  wifiCollected: number
  billCount: number
  collectionRate: number
}

type ResidentOutstandingItem = {
  billId: string
  residentId: string
  residentName: string
  phone: string
  roomNumber: number
  floor: number
  billingMonth: string
  monthlyRent: number
  totalElectricity: number
  wifiCharge: number
  previousOutstanding: number
  totalPayable: number
  totalPaid: number
  remainingDue: number
  unpaidRent: number
  unpaidElectricity: number
  unpaidWifi: number
  status: 'paid' | 'partially_paid' | 'unpaid'
}

type RoomBillingItem = {
  roomId: string
  roomNumber: number
  floor: number
  status: 'occupied' | 'vacant'
  currentResident: string | null
  monthlyRent: number
  billsCount: number
  totalBilled: number
  totalPaid: number
  remainingDue: number
}

type ElectricityConsumptionItem = {
  readingId: string
  roomId: string
  roomNumber: number
  floor: number
  billingMonth: string
  residentName: string
  previousReading: number
  currentReading: number
  consumption: number
  readingDate: string
  mainMeterShare: number
  additionalCharge: number
  finalElectricityAmount: number
  status: string
}

type MainMeterDistributionItem = {
  meterId: string
  slotNumber: number
  name: string
  meterNumber: string
  location: string
  status: 'active' | 'inactive'
  assignedRooms: number[]
  assignedRoomsCount: number
  billingMonth: string
  billAmount: number
  totalUnits: number
  unitRate: number
  billReference: string
}

type WiFiBillingItem = {
  configId: string
  residentId: string
  residentName: string
  roomNumber: number | null
  floor: number | null
  wifiName: string
  monthlyCharge: number
  status: 'active' | 'inactive'
  totalDevicesCount: number
  activeDevicesCount: number
  totalWifiBilled: number
  totalWifiPaid: number
  unpaidWifi: number
  startDate: string
}

type PaymentHistoryItem = {
  paymentId: string
  billId: string
  residentId: string
  residentName: string
  roomNumber: number
  billingMonth: string
  paymentDate: string
  amountReceived: number
  paymentMethod: string
  transactionReference: string
  status: string
  notes: string
  allocations: { category: string; amount: number }[]
  createdAt: string
}

type ReportsResponse = {
  availableMonths: string[]
  selectedFilters: {
    month: string
    floor: number | null
    roomNumber: number | null
    residentId: string | null
  }
  summary: SummaryData
  monthlyIncomeSummary: MonthlyIncomeItem[]
  residentOutstandingReport: ResidentOutstandingItem[]
  roomBillingSummary: RoomBillingItem[]
  electricityConsumptionSummary: ElectricityConsumptionItem[]
  mainMeterBillDistribution: MainMeterDistributionItem[]
  wifiBillingSummary: WiFiBillingItem[]
  paymentHistory: PaymentHistoryItem[]
  partialAndUnpaidBills: ResidentOutstandingItem[]
}

type TabType =
  | 'income'
  | 'residents'
  | 'rooms'
  | 'electricity'
  | 'meters'
  | 'wifi'
  | 'payments'
  | 'unpaid'

export function ReportsPage() {
  const { lang } = useLanguage()
  const isBn = lang === 'bn'
  const [data, setData] = useState<ReportsResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Filters
  const [selectedMonth, setSelectedMonth] = useState<string>('')
  const [selectedFloor, setSelectedFloor] = useState<string>('all')
  const [selectedRoom, setSelectedRoom] = useState<string>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [activeTab, setActiveTab] = useState<TabType>('income')

  const fetchReports = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      const params = new URLSearchParams()
      if (selectedMonth && selectedMonth !== 'all') {
        params.set('month', selectedMonth)
      }
      if (selectedFloor && selectedFloor !== 'all') {
        params.set('floor', selectedFloor)
      }
      if (selectedRoom && selectedRoom !== 'all') {
        params.set('roomNumber', selectedRoom)
      }

      const res = await fetch(`/api/reports?${params.toString()}`)
      if (!res.ok) {
        throw new Error('Failed to load financial reports data.')
      }
      const json: ReportsResponse = await res.json()
      setData(json)
      if (!selectedMonth && json.availableMonths?.length > 0) {
        // default to latest month
        setSelectedMonth(json.availableMonths[0])
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error loading reports')
    } finally {
      setLoading(false)
    }
  }, [selectedMonth, selectedFloor, selectedRoom])

  useEffect(() => {
    fetchReports()
  }, [fetchReports])

  // Filtered resident report based on text search
  const filteredResidents = useMemo(() => {
    if (!data?.residentOutstandingReport) return []
    const q = searchQuery.toLowerCase().trim()
    if (!q) return data.residentOutstandingReport
    return data.residentOutstandingReport.filter(
      (r) =>
        r.residentName.toLowerCase().includes(q) ||
        String(r.roomNumber).includes(q) ||
        r.phone.includes(q),
    )
  }, [data?.residentOutstandingReport, searchQuery])

  // Filtered unpaid bills based on text search
  const filteredUnpaid = useMemo(() => {
    if (!data?.partialAndUnpaidBills) return []
    const q = searchQuery.toLowerCase().trim()
    if (!q) return data.partialAndUnpaidBills
    return data.partialAndUnpaidBills.filter(
      (r) =>
        r.residentName.toLowerCase().includes(q) ||
        String(r.roomNumber).includes(q) ||
        r.phone.includes(q),
    )
  }, [data?.partialAndUnpaidBills, searchQuery])

  // Filtered payments based on text search
  const filteredPayments = useMemo(() => {
    if (!data?.paymentHistory) return []
    const q = searchQuery.toLowerCase().trim()
    if (!q) return data.paymentHistory
    return data.paymentHistory.filter(
      (p) =>
        p.residentName.toLowerCase().includes(q) ||
        String(p.roomNumber).includes(q) ||
        p.transactionReference.toLowerCase().includes(q) ||
        p.paymentMethod.toLowerCase().includes(q),
    )
  }, [data?.paymentHistory, searchQuery])

  const handlePrint = () => {
    window.print()
  }

  const handleExportCSV = () => {
    if (!data) return
    const escapeCell = (v: unknown) => {
      const s = String(v ?? '')
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
    }

    let headers: string[] = []
    let rows: (string | number | null | undefined)[][] = []

    switch (activeTab) {
      case 'income':
        headers = ['Month', 'Bills', 'Rent Billed', 'Rent Collected', 'Elec Billed', 'Elec Collected', 'WiFi Billed', 'WiFi Collected', 'Total Billed', 'Total Collected', 'Total Due', 'Collection Rate (%)']
        rows = data.monthlyIncomeSummary.map((r) => [
          r.billingMonth, r.billCount, r.rentBilled, r.rentCollected, r.elecBilled, r.elecCollected,
          r.wifiBilled, r.wifiCollected, r.totalBilled, r.totalCollected, r.totalDue, r.collectionRate,
        ])
        break
      case 'residents':
        headers = ['Month', 'Room', 'Floor', 'Resident', 'Phone', 'Rent', 'Electricity', 'Prev Due', 'Total Payable', 'Paid', 'Remaining Due', 'Status']
        rows = filteredResidents.map((r) => [
          r.billingMonth, `Room ${formatRoomNumber(r.roomNumber)}`, r.floor, r.residentName, r.phone,
          r.monthlyRent, r.totalElectricity, r.previousOutstanding, r.totalPayable, r.totalPaid, r.remainingDue, r.status,
        ])
        break
      case 'rooms':
        headers = ['Room', 'Floor', 'Status', 'Resident', 'Monthly Rent', 'Bills Count', 'Total Billed', 'Total Paid', 'Remaining Due']
        rows = data.roomBillingSummary.map((r) => [
          `Room ${formatRoomNumber(r.roomNumber)}`, r.floor, r.status, r.currentResident || '',
          r.monthlyRent, r.billsCount, r.totalBilled, r.totalPaid, r.remainingDue,
        ])
        break
      case 'electricity':
        headers = ['Month', 'Room', 'Floor', 'Resident', 'Prev Reading', 'Curr Reading', 'Units', 'Main Share', 'Extra Adj', 'Final Bill', 'Status']
        rows = data.electricityConsumptionSummary.map((e) => [
          e.billingMonth, `Room ${formatRoomNumber(e.roomNumber)}`, e.floor, e.residentName,
          e.previousReading, e.currentReading, e.consumption, e.mainMeterShare, e.additionalCharge, e.finalElectricityAmount, e.status,
        ])
        break
      case 'meters':
        headers = ['Slot', 'Meter Name', 'Meter No', 'Assigned Rooms', 'Month', 'Total Units', 'Unit Rate', 'Bill Amount', 'Reference']
        rows = data.mainMeterBillDistribution.map((m) => [
          m.slotNumber, m.name, m.meterNumber, m.assignedRooms.map((rn) => `R${formatRoomNumber(rn)}`).join(' '),
          m.billingMonth, m.totalUnits, m.unitRate, m.billAmount, m.billReference,
        ])
        break
      case 'wifi':
        headers = ['Room', 'Floor', 'Name', 'Devices', 'Count', 'Monthly Rate', 'Billed', 'Paid', 'Due', 'Status', 'Start Month']
        rows = data.wifiBillingSummary.map((w) => [
          w.roomNumber ? `Room ${formatRoomNumber(w.roomNumber)}` : '', w.floor ?? '', w.residentName, w.wifiName,
          w.totalDevicesCount, w.monthlyCharge, w.totalWifiBilled, w.totalWifiPaid, w.unpaidWifi, w.status, w.startDate,
        ])
        break
      case 'payments':
        headers = ['Date', 'Month', 'Room', 'Resident', 'Method', 'Amount', 'Reference', 'Status', 'Notes']
        rows = filteredPayments.map((p) => [
          p.paymentDate, p.billingMonth, `Room ${formatRoomNumber(p.roomNumber)}`, p.residentName,
          p.paymentMethod, p.amountReceived, p.transactionReference, p.status, p.notes,
        ])
        break
      case 'unpaid':
        headers = ['Month', 'Room', 'Resident', 'Phone', 'Total Payable', 'Paid', 'Unpaid Rent', 'Unpaid Elec', 'Remaining Due', 'Status']
        rows = filteredUnpaid.map((r) => [
          r.billingMonth, `Room ${formatRoomNumber(r.roomNumber)}`, r.residentName, r.phone,
          r.totalPayable, r.totalPaid, r.unpaidRent, r.unpaidElectricity, r.remainingDue, r.status,
        ])
        break
    }

    const csv = '\uFEFF' + [headers, ...rows].map((row) => row.map(escapeCell).join(',')).join('\r\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `renters-${activeTab}-${selectedMonth || 'all'}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  if (loading && !data) {
    return <PageLoadingOverlay />
  }

  return (
    <div className="space-y-3 sm:space-y-5 print:m-0 print:p-0">
      {loading && <PageLoadingOverlay />}
      {/* Top Header & Global Actions in 1 Row on Mobile */}
      <div className="flex items-center justify-between gap-2 border-b pb-2.5 sm:pb-4">
        <div className="min-w-0">
          <h1 className="text-base sm:text-2xl lg:text-3xl font-bold tracking-tight text-foreground flex items-center gap-1.5 sm:gap-2 truncate">
            <BarChart3 className="size-4 sm:size-6 text-primary shrink-0" />
            <span className="truncate">{isBn ? 'আর্থিক রিপোর্ট' : 'Financial Reports'}</span>
          </h1>
          <p className="hidden sm:block mt-0.5 text-xs sm:text-sm text-muted-foreground">
            {isBn
              ? 'ভাড়া, বিদ্যুৎ, আদায় এবং বকেয়ার সম্পূর্ণ আর্থিক বিশ্লেষণ।'
              : 'Complete financial visibility across rent, electricity, collections, and dues.'}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 print:hidden">
          <Button
            variant="outline"
            size="sm"
            onClick={fetchReports}
            disabled={loading}
            className="h-7.5 sm:h-9 px-2 sm:px-3 text-[11px] sm:text-sm"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">{isBn ? 'রিফ্রেশ' : 'Refresh'}</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportCSV}
            disabled={loading || !data}
            title={isBn ? 'Excel / CSV ডাউনলোড' : 'Export Excel / CSV'}
            className="h-7.5 sm:h-9 px-2 sm:px-3 text-[11px] sm:text-sm"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{isBn ? 'CSV / Excel' : 'Export CSV'}</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handlePrint}
            className="h-7.5 sm:h-9 px-2 sm:px-3 text-[11px] sm:text-sm"
          >
            <Printer className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{isBn ? 'প্রিন্ট' : 'Print'}</span>
          </Button>
          <a
            href="/api/backup"
            download
            title={isBn ? 'সম্পূর্ণ ডাটা ব্যাকআপ (JSON)' : 'Download Full Backup (JSON)'}
            className="inline-flex h-7.5 sm:h-9 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2 sm:px-3 text-[11px] sm:text-sm font-semibold text-emerald-800 hover:bg-emerald-100 transition"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{isBn ? 'ব্যাকআপ' : 'Backup'}</span>
          </a>
        </div>
      </div>

      {/* Compact Global Filter Bar */}
      <div className="bg-card border rounded-xl sm:rounded-2xl p-2 sm:p-3.5 shadow-2xs print:hidden">
        <div className="grid grid-cols-3 lg:grid-cols-4 gap-1.5 sm:gap-3">
          {/* Month Filter */}
          <select
            aria-label="Billing Month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="w-full h-8 sm:h-9 bg-background border border-input rounded-lg sm:rounded-xl px-1.5 sm:px-3 text-[11px] sm:text-sm focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <option value="all">{isBn ? 'সব মাস' : 'All Months'}</option>
            {data?.availableMonths?.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          {/* Floor Filter */}
          <select
            aria-label="Floor"
            value={selectedFloor}
            onChange={(e) => setSelectedFloor(e.target.value)}
            className="w-full h-8 sm:h-9 bg-background border border-input rounded-lg sm:rounded-xl px-1.5 sm:px-3 text-[11px] sm:text-sm focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <option value="all">{isBn ? 'সব তলা' : 'All Floors'}</option>
            {[1, 2, 3, 4, 5].map((fl) => (
              <option key={fl} value={String(fl)}>
                {isBn ? `${fl} তলা` : `Floor ${fl}`}
              </option>
            ))}
          </select>

          {/* Room Filter */}
          <select
            aria-label="Room"
            value={selectedRoom}
            onChange={(e) => setSelectedRoom(e.target.value)}
            className="w-full h-8 sm:h-9 bg-background border border-input rounded-lg sm:rounded-xl px-1.5 sm:px-3 text-[11px] sm:text-sm focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <option value="all">{isBn ? 'সব রুম' : 'All Rooms'}</option>
            {Array.from({ length: 26 }, (_, i) => i + 1).map((rn) => (
              <option key={rn} value={String(rn)}>
                {formatRoomNumber(rn)}
              </option>
            ))}
          </select>

          {/* Search Query */}
          <div className="relative col-span-3 lg:col-span-1">
            <Search className="absolute left-2.5 top-2 sm:top-2.5 size-3.5 text-muted-foreground" />
            <input
              type="text"
              placeholder={isBn ? 'নাম, রুম, ফোন খুঁজুন...' : 'Search name, room, phone...'}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-8 sm:h-9 bg-background border border-input rounded-lg sm:rounded-xl pl-7 sm:pl-8 pr-2.5 text-[11px] sm:text-sm focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>
        </div>
      </div>

      {error && (
        <div className="p-2.5 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-xs flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {/* PART B: 8 CORE KPI SUMMARY CARDS (Compact 4x2 on mobile to minimize scroll!) */}
      <div className="grid grid-cols-4 gap-1.5 sm:gap-3.5">
        {/* 1. Monthly Rent Collection */}
        <div className="border border-emerald-200/80 bg-gradient-to-br from-white to-emerald-50/60 rounded-xl sm:rounded-2xl px-2 py-1.5 sm:p-4 shadow-2xs text-center sm:text-left">
          <div className="flex items-center justify-center sm:justify-between text-emerald-800/80 sm:mb-2">
            <span className="text-[10px] sm:text-xs font-semibold truncate">{isBn ? 'ভাড়া' : 'Rent'}</span>
            <DollarSign className="hidden sm:block size-4 text-emerald-600 shrink-0" />
          </div>
          <div className="text-xs sm:text-xl font-extrabold text-slate-900 truncate">
            {formatCurrency(data?.summary.monthlyRentCollection ?? 0)}
          </div>
          <div className="hidden sm:block text-xs text-slate-500 mt-1">{isBn ? 'মোট ভাড়া জমা' : 'Paid on rent'}</div>
        </div>

        {/* 2. Monthly Electricity Collection */}
        <div className="border border-amber-200/80 bg-gradient-to-br from-white to-amber-50/60 rounded-xl sm:rounded-2xl px-2 py-1.5 sm:p-4 shadow-2xs text-center sm:text-left">
          <div className="flex items-center justify-center sm:justify-between text-amber-800/80 sm:mb-2">
            <span className="text-[10px] sm:text-xs font-semibold truncate">{isBn ? 'বিদ্যুৎ' : 'Elec'}</span>
            <Zap className="hidden sm:block size-4 text-amber-500 shrink-0" />
          </div>
          <div className="text-xs sm:text-xl font-extrabold text-slate-900 truncate">
            {formatCurrency(data?.summary.monthlyElectricityCollection ?? 0)}
          </div>
          <div className="hidden sm:block text-xs text-slate-500 mt-1">{isBn ? 'মিটার ও চার্জ' : 'Meter & surcharge'}</div>
        </div>

        {/* 3. Monthly WiFi Collection */}
        <div className="border border-sky-200/80 bg-gradient-to-br from-white to-sky-50/60 rounded-xl sm:rounded-2xl px-2 py-1.5 sm:p-4 shadow-2xs text-center sm:text-left">
          <div className="flex items-center justify-center sm:justify-between text-sky-800/80 sm:mb-2">
            <span className="text-[10px] sm:text-xs font-semibold truncate">{isBn ? 'ওয়াইফাই' : 'WiFi'}</span>
            <Wifi className="hidden sm:block size-4 text-sky-500 shrink-0" />
          </div>
          <div className="text-xs sm:text-xl font-extrabold text-slate-900 truncate">
            {formatCurrency(data?.summary.monthlyWifiCollection ?? 0)}
          </div>
          <div className="hidden sm:block text-xs text-slate-500 mt-1">{isBn ? 'ওয়াইফাই জমা' : 'Paid on WiFi'}</div>
        </div>

        {/* 4. Total Amount Billed */}
        <div className="border border-indigo-200/80 bg-gradient-to-br from-white to-indigo-50/60 rounded-xl sm:rounded-2xl px-2 py-1.5 sm:p-4 shadow-2xs text-center sm:text-left">
          <div className="flex items-center justify-center sm:justify-between text-indigo-800/80 sm:mb-2">
            <span className="text-[10px] sm:text-xs font-semibold truncate">{isBn ? 'মোট বিল' : 'Billed'}</span>
            <Layers className="hidden sm:block size-4 text-indigo-600 shrink-0" />
          </div>
          <div className="text-xs sm:text-xl font-extrabold text-slate-900 truncate">
            {formatCurrency(data?.summary.totalAmountBilled ?? 0)}
          </div>
          <div className="hidden sm:block text-xs text-slate-500 mt-1">
            {data?.summary.totalBillsCount ?? 0} {isBn ? 'টি বিল' : 'invoices'}
          </div>
        </div>

        {/* 5. Total Amount Collected */}
        <div className="border border-teal-200/80 bg-gradient-to-br from-white to-teal-50/60 rounded-xl sm:rounded-2xl px-2 py-1.5 sm:p-4 shadow-2xs text-center sm:text-left">
          <div className="flex items-center justify-center sm:justify-between text-teal-800/80 sm:mb-2">
            <span className="text-[10px] sm:text-xs font-semibold truncate">{isBn ? 'আদায়' : 'Paid'}</span>
            <CheckCircle2 className="hidden sm:block size-4 text-teal-600 shrink-0" />
          </div>
          <div className="text-xs sm:text-xl font-extrabold text-teal-700 truncate">
            {formatCurrency(data?.summary.totalAmountCollected ?? 0)}
          </div>
          <div className="hidden sm:block text-xs text-slate-500 mt-1">
            {data?.summary.paidBillsCount ?? 0} {isBn ? 'টি পরিশোধিত' : 'paid bills'}
          </div>
        </div>

        {/* 6. Total Outstanding Due */}
        <div className="border border-rose-200/80 bg-gradient-to-br from-white to-rose-50/60 rounded-xl sm:rounded-2xl px-2 py-1.5 sm:p-4 shadow-2xs text-center sm:text-left">
          <div className="flex items-center justify-center sm:justify-between text-rose-800/80 sm:mb-2">
            <span className="text-[10px] sm:text-xs font-semibold truncate">{isBn ? 'বকেয়া' : 'Due'}</span>
            <AlertTriangle className="hidden sm:block size-4 text-rose-500 shrink-0" />
          </div>
          <div className="text-xs sm:text-xl font-extrabold text-rose-600 truncate">
            {formatCurrency(data?.summary.totalOutstandingDue ?? 0)}
          </div>
          <div className="hidden sm:block text-xs text-slate-500 mt-1">
            {data?.summary.unpaidBillsCount ?? 0} {isBn ? 'বাকি' : 'unpaid'} / {data?.summary.partiallyPaidBillsCount ?? 0} {isBn ? 'আংশিক' : 'partial'}
          </div>
        </div>

        {/* 7. Previous Month Outstanding */}
        <div className="border border-orange-200/80 bg-gradient-to-br from-white to-orange-50/60 rounded-xl sm:rounded-2xl px-2 py-1.5 sm:p-4 shadow-2xs text-center sm:text-left">
          <div className="flex items-center justify-center sm:justify-between text-orange-800/80 sm:mb-2">
            <span className="text-[10px] sm:text-xs font-semibold truncate">{isBn ? 'আগের' : 'Carried'}</span>
            <Clock className="hidden sm:block size-4 text-orange-500 shrink-0" />
          </div>
          <div className="text-xs sm:text-xl font-extrabold text-orange-600 truncate">
            {formatCurrency(data?.summary.previousMonthOutstanding ?? 0)}
          </div>
          <div className="hidden sm:block text-xs text-slate-500 mt-1">{isBn ? 'আগের মাস থেকে' : 'From prior months'}</div>
        </div>

        {/* 8. Current Collection Rate */}
        <div className="border border-violet-200/80 bg-gradient-to-br from-white to-violet-50/60 rounded-xl sm:rounded-2xl px-2 py-1.5 sm:p-4 shadow-2xs text-center sm:text-left">
          <div className="flex items-center justify-center sm:justify-between text-violet-800/80 sm:mb-2">
            <span className="text-[10px] sm:text-xs font-semibold truncate">{isBn ? 'হার' : 'Rate'}</span>
            <TrendingUp className="hidden sm:block size-4 text-violet-600 shrink-0" />
          </div>
          <div className="text-xs sm:text-xl font-extrabold text-violet-700 truncate">
            {data?.summary.collectionRate ?? 0}%
          </div>
          <div className="hidden sm:block text-xs text-slate-500 mt-1">
            {(data?.summary.collectionRate ?? 0) >= 80 ? (isBn ? 'ভালো গতি' : 'Good pacing') : isBn ? 'বকেয়া আছে' : 'Action needed'}
          </div>
        </div>
      </div>

      {/* PART C: NAVIGATION TABS (Compact 4x2 grid on mobile — zero horizontal scroll) */}
      <div className="print:hidden">
        <nav className="grid grid-cols-4 sm:flex sm:flex-wrap gap-1.5 text-[11px] sm:text-xs font-semibold">
          {[
            { id: 'income', label: isBn ? 'আয়' : 'Income', full: isBn ? 'আয় ও আদায়' : 'Income & Collections', icon: TrendingUp },
            { id: 'residents', label: isBn ? 'ভাড়াটিয়া' : 'Residents', full: isBn ? 'ভাড়াটিয়া হিসাব' : 'Resident Balances', icon: User },
            { id: 'rooms', label: isBn ? 'রুম' : 'Rooms', full: isBn ? 'রুম বিলিং' : 'Room Billing', icon: Layers },
            { id: 'electricity', label: isBn ? 'বিদ্যুৎ' : 'Electric', full: isBn ? 'বিদ্যুৎ ব্যবহার' : 'Electricity', icon: Zap },
            { id: 'meters', label: isBn ? 'মিটার' : 'Meters', full: isBn ? 'মেইন মিটার' : 'Main Meters', icon: BarChart3 },
            { id: 'wifi', label: isBn ? 'ওয়াইফাই' : 'WiFi', full: isBn ? 'ওয়াইফাই' : 'WiFi Services', icon: Wifi },
            { id: 'payments', label: isBn ? 'পেমেন্ট' : 'Payments', full: isBn ? 'পেমেন্ট লগ' : 'Payment Ledger', icon: CreditCard },
            { id: 'unpaid', label: isBn ? 'বাকি' : 'Unpaid', full: isBn ? 'বাকি বিল' : 'Unpaid & Partial', icon: AlertTriangle },
          ].map((tab) => {
            const Icon = tab.icon
            const isActive = activeTab === tab.id
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as TabType)}
                className={`flex items-center justify-center gap-1 px-2 py-1.5 sm:px-3 sm:py-2 rounded-xl border transition-all ${
                  isActive
                    ? 'border-indigo-600 bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-xs'
                    : 'border-indigo-100 bg-white text-slate-600 hover:border-indigo-300 hover:bg-indigo-50/60 hover:text-indigo-700'
                }`}
              >
                <Icon className="size-3 sm:size-3.5 shrink-0" />
                <span className="sm:hidden">{tab.label}</span>
                <span className="hidden sm:inline">{tab.full}</span>
              </button>
            )
          })}
        </nav>
      </div>

      {/* TAB CONTENT SECTIONS */}

      {/* 1. Monthly Income & Collection Summary */}
      {activeTab === 'income' && (
        <div className="bg-card border rounded-2xl shadow-2xs overflow-hidden">
          <div className="px-3 py-2.5 sm:p-4 border-b bg-muted/40 flex items-center justify-between gap-2">
            <h2 className="font-bold text-xs sm:text-base text-foreground flex items-center gap-1.5">
              <TrendingUp className="size-3.5 sm:size-4 text-primary shrink-0" />
              {isBn ? 'মাসিক আয় ও আদায়' : 'Monthly Income & Collection'}
            </h2>
            <span className="text-[10.5px] sm:text-xs text-muted-foreground shrink-0">
              {data?.monthlyIncomeSummary?.length ?? 0} {isBn ? 'মাস' : 'months'}
            </span>
          </div>

          {/* Mobile Zero-Scroll Cards */}
          <div className="divide-y lg:hidden">
            {data?.monthlyIncomeSummary?.length ? (
              data.monthlyIncomeSummary.map((m) => (
                <div key={m.billingMonth} className="p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-slate-900">
                      {m.billingMonth} <span className="font-normal text-slate-400">({m.billCount} {isBn ? 'বিল' : 'bills'})</span>
                    </span>
                    <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                      {m.collectionRate}%
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 text-[10.5px]">
                    <div className="rounded-lg bg-slate-50 px-2 py-1">
                      <span className="block text-slate-400">{isBn ? 'মোট বিল' : 'Billed'}</span>
                      <span className="font-bold text-slate-900">{formatCurrency(m.totalBilled)}</span>
                    </div>
                    <div className="rounded-lg bg-emerald-50/70 px-2 py-1">
                      <span className="block text-emerald-700/80">{isBn ? 'আদায়' : 'Collected'}</span>
                      <span className="font-bold text-emerald-700">{formatCurrency(m.totalCollected)}</span>
                    </div>
                    <div className="rounded-lg bg-rose-50/70 px-2 py-1">
                      <span className="block text-rose-700/80">{isBn ? 'বকেয়া' : 'Due'}</span>
                      <span className="font-bold text-rose-600">{formatCurrency(m.totalDue)}</span>
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <p className="p-6 text-center text-xs text-muted-foreground">
                {isBn ? 'কোনো মাসিক বিলিং রেকর্ড পাওয়া যায়নি।' : 'No monthly billing records found.'}
              </p>
            )}
          </div>

          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-muted text-xs text-muted-foreground uppercase border-b">
                <tr>
                  <th className="px-4 py-3 font-semibold">{isBn ? 'মাস' : 'Month'}</th>
                  <th className="px-4 py-3 font-semibold">{isBn ? 'বিল সংখ্যা' : 'Bills'}</th>
                  <th className="px-4 py-3 font-semibold text-right">{isBn ? 'ভাড়া বিল' : 'Rent Billed'}</th>
                  <th className="px-4 py-3 font-semibold text-right">{isBn ? 'ভাড়া আদায়' : 'Rent Collected'}</th>
                  <th className="px-4 py-3 font-semibold text-right">{isBn ? 'বিদ্যুৎ বিল' : 'Elec Billed'}</th>
                  <th className="px-4 py-3 font-semibold text-right">{isBn ? 'ওয়াইফাই বিল' : 'WiFi Billed'}</th>
                  <th className="px-4 py-3 font-semibold text-right">{isBn ? 'মোট বিল' : 'Total Billed'}</th>
                  <th className="px-4 py-3 font-semibold text-right">{isBn ? 'মোট আদায়' : 'Total Collected'}</th>
                  <th className="px-4 py-3 font-semibold text-right">{isBn ? 'মোট বকেয়া' : 'Outstanding Due'}</th>
                  <th className="px-4 py-3 font-semibold text-right">{isBn ? 'আদায় হার' : 'Rate'}</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data?.monthlyIncomeSummary?.length ? (
                  data.monthlyIncomeSummary.map((m) => (
                    <tr key={m.billingMonth} className="hover:bg-muted/30">
                      <td className="px-4 py-3 font-medium text-foreground">{m.billingMonth}</td>
                      <td className="px-4 py-3 text-muted-foreground">{m.billCount}</td>
                      <td className="px-4 py-3 text-right">{formatCurrency(m.rentBilled)}</td>
                      <td className="px-4 py-3 text-right text-emerald-600">
                        {formatCurrency(m.rentCollected)}
                      </td>
                      <td className="px-4 py-3 text-right">{formatCurrency(m.elecBilled)}</td>
                      <td className="px-4 py-3 text-right">{formatCurrency(m.wifiBilled)}</td>
                      <td className="px-4 py-3 text-right font-medium text-foreground">
                        {formatCurrency(m.totalBilled)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-emerald-600">
                        {formatCurrency(m.totalCollected)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-rose-600">
                        {formatCurrency(m.totalDue)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-xs font-semibold ${
                            m.collectionRate >= 90
                              ? 'bg-emerald-500/10 text-emerald-600'
                              : m.collectionRate >= 70
                                ? 'bg-amber-500/10 text-amber-600'
                                : 'bg-rose-500/10 text-rose-600'
                          }`}
                        >
                          {m.collectionRate}%
                        </span>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center text-muted-foreground">
                      No monthly billing records found for the selected filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 2. Resident-wise Outstanding Balance */}
      {activeTab === 'residents' && (
        <div className="bg-card border rounded-2xl shadow-2xs overflow-hidden">
          <div className="px-3 py-2.5 sm:p-4 border-b bg-muted/40 flex items-center justify-between gap-2">
            <h2 className="font-bold text-xs sm:text-base text-foreground flex items-center gap-1.5">
              <User className="size-3.5 sm:size-4 text-primary shrink-0" />
              {isBn ? 'ভাড়াটিয়া হিসাব ও বকেয়া' : 'Resident Balances'}
            </h2>
            <span className="text-[10.5px] sm:text-xs text-muted-foreground shrink-0">
              {filteredResidents.length} {isBn ? 'জন' : 'accounts'}
            </span>
          </div>

          <div className="divide-y lg:hidden">
            {filteredResidents.length ? (
              filteredResidents.map((r) => (
                <div key={r.billId} className="p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Link href={`/residents/${r.residentId}`} className="text-xs font-bold text-indigo-700 truncate">
                      {r.residentName} · R{formatRoomNumber(r.roomNumber)}
                    </Link>
                    <span className="text-[10px] text-slate-400 shrink-0">{r.billingMonth}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 text-[10.5px]">
                    <div className="rounded-lg bg-slate-50 px-2 py-1">
                      <span className="block text-slate-400">{isBn ? 'মোট বিল' : 'Payable'}</span>
                      <span className="font-bold">{formatCurrency(r.totalPayable)}</span>
                    </div>
                    <div className="rounded-lg bg-emerald-50/70 px-2 py-1">
                      <span className="block text-emerald-700/80">{isBn ? 'জমা' : 'Paid'}</span>
                      <span className="font-bold text-emerald-700">{formatCurrency(r.totalPaid)}</span>
                    </div>
                    <div className="rounded-lg bg-rose-50/70 px-2 py-1">
                      <span className="block text-rose-700/80">{isBn ? 'বাকি' : 'Due'}</span>
                      <span className="font-bold text-rose-600">{formatCurrency(r.remainingDue)}</span>
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <p className="p-6 text-center text-xs text-muted-foreground">
                {isBn ? 'কোনো ভাড়াটিয়ার হিসাব পাওয়া যায়নি।' : 'No resident statements found.'}
              </p>
            )}
          </div>

          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-muted text-xs text-muted-foreground uppercase border-b">
                <tr>
                  <th className="px-4 py-3 font-semibold">Resident</th>
                  <th className="px-4 py-3 font-semibold">Room</th>
                  <th className="px-4 py-3 font-semibold">Month</th>
                  <th className="px-4 py-3 font-semibold text-right">Rent</th>
                  <th className="px-4 py-3 font-semibold text-right">Electricity</th>
                  <th className="px-4 py-3 font-semibold text-right">WiFi</th>
                  <th className="px-4 py-3 font-semibold text-right">Carried Due</th>
                  <th className="px-4 py-3 font-semibold text-right">Payable</th>
                  <th className="px-4 py-3 font-semibold text-right">Paid</th>
                  <th className="px-4 py-3 font-semibold text-right">Balance Due</th>
                  <th className="px-4 py-3 font-semibold text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filteredResidents.length ? (
                  filteredResidents.map((r) => (
                    <tr key={r.billId} className="hover:bg-muted/30">
                      <td className="px-4 py-3">
                        <Link
                          href={`/residents/${r.residentId}`}
                          className="font-medium text-primary hover:underline"
                        >
                          {r.residentName}
                        </Link>
                        <div className="text-xs text-muted-foreground">{r.phone}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-medium">{formatRoomNumber(r.roomNumber)}</span>
                        <div className="text-xs text-muted-foreground">Floor {r.floor}</div>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{r.billingMonth}</td>
                      <td className="px-4 py-3 text-right">{formatCurrency(r.monthlyRent)}</td>
                      <td className="px-4 py-3 text-right">{formatCurrency(r.totalElectricity)}</td>
                      <td className="px-4 py-3 text-right">{formatCurrency(r.wifiCharge)}</td>
                      <td className="px-4 py-3 text-right text-orange-600">
                        {formatCurrency(r.previousOutstanding)}
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-foreground">
                        {formatCurrency(r.totalPayable)}
                      </td>
                      <td className="px-4 py-3 text-right text-emerald-600 font-semibold">
                        {formatCurrency(r.totalPaid)}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-rose-600">
                        {formatCurrency(r.remainingDue)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-xs font-semibold capitalize ${
                            r.status === 'paid'
                              ? 'bg-emerald-500/10 text-emerald-600 border border-emerald-500/20'
                              : r.status === 'partially_paid'
                                ? 'bg-amber-500/10 text-amber-600 border border-amber-500/20'
                                : 'bg-rose-500/10 text-rose-600 border border-rose-500/20'
                          }`}
                        >
                          {r.status.replace('_', ' ')}
                        </span>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={11} className="px-4 py-8 text-center text-muted-foreground">
                      No resident statements matching the criteria.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. Room-wise Billing Summary (26 Rooms) */}
      {activeTab === 'rooms' && (
        <div className="bg-card border rounded-2xl shadow-2xs overflow-hidden">
          <div className="px-3 py-2.5 sm:p-4 border-b bg-muted/40 flex items-center justify-between gap-2">
            <h2 className="font-bold text-xs sm:text-base text-foreground flex items-center gap-1.5">
              <Layers className="size-3.5 sm:size-4 text-primary shrink-0" />
              {isBn ? 'রুম অনুযায়ী বিলিং (২৬ রুম)' : 'Room Billing Summary'}
            </h2>
            <span className="text-[10.5px] sm:text-xs text-muted-foreground shrink-0">
              {data?.roomBillingSummary?.length ?? 0} {isBn ? 'রুম' : 'rooms'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 p-2.5 lg:hidden">
            {data?.roomBillingSummary?.length ? (
              data.roomBillingSummary.map((rm) => (
                <div key={rm.roomId} className="rounded-xl border border-slate-200 bg-white p-2 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-slate-900">
                      {isBn ? 'রুম' : 'R'} {formatRoomNumber(rm.roomNumber)}
                    </span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
                        rm.status === 'occupied' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {rm.status === 'occupied' ? (isBn ? 'ভাড়া' : 'Occ') : isBn ? 'খালি' : 'Vac'}
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-500 truncate">
                    {rm.currentResident || (isBn ? 'খালি রুম' : 'Vacant')}
                  </p>
                  <div className="flex items-center justify-between text-[10px] pt-1 border-t border-slate-100">
                    <span className="text-emerald-700 font-bold">{formatCurrency(rm.totalPaid)}</span>
                    <span className="text-rose-600 font-bold">{formatCurrency(rm.remainingDue)}</span>
                  </div>
                </div>
              ))
            ) : (
              <p className="col-span-2 p-6 text-center text-xs text-muted-foreground">
                {isBn ? 'কোনো রুম পাওয়া যায়নি।' : 'No rooms found.'}
              </p>
            )}
          </div>

          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-muted text-xs text-muted-foreground uppercase border-b">
                <tr>
                  <th className="px-4 py-3 font-semibold">Room #</th>
                  <th className="px-4 py-3 font-semibold">Floor</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Current Resident</th>
                  <th className="px-4 py-3 font-semibold text-right">Monthly Rent</th>
                  <th className="px-4 py-3 font-semibold text-right">Bills Issued</th>
                  <th className="px-4 py-3 font-semibold text-right">Total Billed</th>
                  <th className="px-4 py-3 font-semibold text-right">Total Paid</th>
                  <th className="px-4 py-3 font-semibold text-right">Current Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data?.roomBillingSummary?.length ? (
                  data.roomBillingSummary.map((rm) => (
                    <tr key={rm.roomId} className="hover:bg-muted/30">
                      <td className="px-4 py-3 font-bold text-foreground">
                        {formatRoomNumber(rm.roomNumber)}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">Floor {rm.floor}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-xs font-medium capitalize ${
                            rm.status === 'occupied'
                              ? 'bg-emerald-500/10 text-emerald-600'
                              : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          {rm.status}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {rm.currentResident ? (
                          <span className="font-medium text-foreground">{rm.currentResident}</span>
                        ) : (
                          <span className="text-muted-foreground italic">Vacant</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">{formatCurrency(rm.monthlyRent)}</td>
                      <td className="px-4 py-3 text-right text-muted-foreground">
                        {rm.billsCount}
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-foreground">
                        {formatCurrency(rm.totalBilled)}
                      </td>
                      <td className="px-4 py-3 text-right text-emerald-600 font-semibold">
                        {formatCurrency(rm.totalPaid)}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-rose-600">
                        {formatCurrency(rm.remainingDue)}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-muted-foreground">
                      No rooms found for selected filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 4. Electricity Consumption & Distribution */}
      {activeTab === 'electricity' && (
        <div className="bg-card border rounded-2xl shadow-2xs overflow-hidden">
          <div className="px-3 py-2.5 sm:p-4 border-b bg-muted/40 flex items-center justify-between gap-2">
            <h2 className="font-bold text-xs sm:text-base text-foreground flex items-center gap-1.5">
              <Zap className="size-3.5 sm:size-4 text-amber-500 shrink-0" />
              {isBn ? 'রুম বিদ্যুৎ ব্যবহার ও বিল' : 'Room Electricity Usage'}
            </h2>
            <span className="text-[10.5px] sm:text-xs text-muted-foreground shrink-0">
              {selectedMonth === 'all' ? (isBn ? 'সব মাস' : 'All') : selectedMonth}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 p-2.5 lg:hidden">
            {data?.electricityConsumptionSummary?.length ? (
              data.electricityConsumptionSummary.map((e) => (
                <div key={e.readingId} className="rounded-xl border border-slate-200 bg-white p-2 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-slate-900">
                      R{formatRoomNumber(e.roomNumber)}
                    </span>
                    <span className="text-[10px] font-bold text-amber-700">{e.consumption} kWh</span>
                  </div>
                  <p className="text-[10px] text-slate-500 truncate">{e.residentName}</p>
                  <div className="flex items-center justify-between text-[10px] pt-1 border-t border-slate-100">
                    <span className="text-slate-400">{e.previousReading}→{e.currentReading}</span>
                    <span className="font-extrabold text-indigo-700">{formatCurrency(e.finalElectricityAmount)}</span>
                  </div>
                </div>
              ))
            ) : (
              <p className="col-span-2 p-6 text-center text-xs text-muted-foreground">
                {isBn ? 'কোনো বিদ্যুৎ ব্যবহারের তথ্য নেই।' : 'No electricity records found.'}
              </p>
            )}
          </div>

          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-muted text-xs text-muted-foreground uppercase border-b">
                <tr>
                  <th className="px-4 py-3 font-semibold">Room</th>
                  <th className="px-4 py-3 font-semibold">Floor</th>
                  <th className="px-4 py-3 font-semibold">Resident</th>
                  <th className="px-4 py-3 font-semibold text-right">Previous kWh</th>
                  <th className="px-4 py-3 font-semibold text-right">Current kWh</th>
                  <th className="px-4 py-3 font-semibold text-right">Consumption</th>
                  <th className="px-4 py-3 font-semibold text-right">Main Meter Share</th>
                  <th className="px-4 py-3 font-semibold text-right">+৳1/Unit Surcharge</th>
                  <th className="px-4 py-3 font-semibold text-right">Total Electricity</th>
                  <th className="px-4 py-3 font-semibold text-center">Cycle Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data?.electricityConsumptionSummary?.length ? (
                  data.electricityConsumptionSummary.map((e) => (
                    <tr key={e.readingId} className="hover:bg-muted/30">
                      <td className="px-4 py-3 font-semibold text-foreground">
                        {formatRoomNumber(e.roomNumber)}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">Floor {e.floor}</td>
                      <td className="px-4 py-3 text-foreground">{e.residentName}</td>
                      <td className="px-4 py-3 text-right text-muted-foreground">
                        {e.previousReading}
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-foreground">
                        {e.currentReading}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-amber-600">
                        {e.consumption} kWh
                      </td>
                      <td className="px-4 py-3 text-right">{formatCurrency(e.mainMeterShare)}</td>
                      <td className="px-4 py-3 text-right text-muted-foreground">
                        {formatCurrency(e.additionalCharge)}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-foreground">
                        {formatCurrency(e.finalElectricityAmount)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-xs font-semibold capitalize ${
                            e.status === 'finalized'
                              ? 'bg-emerald-500/10 text-emerald-600'
                              : 'bg-amber-500/10 text-amber-600'
                          }`}
                        >
                          {e.status}
                        </span>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center text-muted-foreground">
                      No electricity consumption records found for the selected filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 5. Main Meter Distribution */}
      {activeTab === 'meters' && (
        <div className="bg-card border rounded-2xl shadow-2xs overflow-hidden">
          <div className="px-3 py-2.5 sm:p-4 border-b bg-muted/40 flex items-center justify-between gap-2">
            <h2 className="font-bold text-xs sm:text-base text-foreground flex items-center gap-1.5">
              <BarChart3 className="size-3.5 sm:size-4 text-primary shrink-0" />
              {isBn ? 'মেইন মিটার ও বিল হিসাব' : 'Main Meters & Distribution'}
            </h2>
            <span className="text-[10.5px] sm:text-xs text-muted-foreground shrink-0">
              {data?.mainMeterBillDistribution?.length ?? 0} {isBn ? 'মিটার' : 'meters'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 p-2.5 lg:hidden">
            {data?.mainMeterBillDistribution?.map((m) => (
              <div key={m.meterId} className="rounded-xl border border-slate-200 bg-white p-2 space-y-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-extrabold text-slate-900 truncate">{m.name}</span>
                  <span className="text-[10px] font-bold text-amber-700 shrink-0">{m.totalUnits}u</span>
                </div>
                <div className="flex items-center justify-between text-[10.5px] pt-1 border-t border-slate-100">
                  <span className="font-bold text-slate-900">{formatCurrency(m.billAmount)}</span>
                  <span className="text-indigo-600 font-semibold">৳{m.unitRate.toFixed(1)}/u</span>
                </div>
              </div>
            ))}
          </div>

          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-muted text-xs text-muted-foreground uppercase border-b">
                <tr>
                  <th className="px-4 py-3 font-semibold">Slot #</th>
                  <th className="px-4 py-3 font-semibold">Meter Name</th>
                  <th className="px-4 py-3 font-semibold">Serial #</th>
                  <th className="px-4 py-3 font-semibold">Assigned Rooms</th>
                  <th className="px-4 py-3 font-semibold text-right">Total kWh</th>
                  <th className="px-4 py-3 font-semibold text-right">Main Bill (৳)</th>
                  <th className="px-4 py-3 font-semibold text-right">Derived Unit Rate</th>
                  <th className="px-4 py-3 font-semibold">Reference</th>
                  <th className="px-4 py-3 font-semibold text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data?.mainMeterBillDistribution?.map((m) => (
                  <tr key={m.meterId} className="hover:bg-muted/30">
                    <td className="px-4 py-3 font-semibold text-muted-foreground">
                      #{String(m.slotNumber).padStart(2, '0')}
                    </td>
                    <td className="px-4 py-3 font-medium text-foreground">{m.name}</td>
                    <td className="px-4 py-3 text-muted-foreground font-mono text-xs">
                      {m.meterNumber}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {m.assignedRooms.length ? (
                          m.assignedRooms.map((rn) => (
                            <span
                              key={rn}
                              className="px-1.5 py-0.5 rounded text-xs bg-muted font-medium"
                            >
                              R{rn}
                            </span>
                          ))
                        ) : (
                          <span className="text-xs text-rose-500 italic">No rooms assigned</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-medium">{m.totalUnits}</td>
                    <td className="px-4 py-3 text-right font-bold text-foreground">
                      {formatCurrency(m.billAmount)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-primary">
                      ৳{m.unitRate.toFixed(2)}/kWh
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{m.billReference}</td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-xs font-semibold capitalize ${
                          m.status === 'active'
                            ? 'bg-emerald-500/10 text-emerald-600'
                            : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        {m.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 6. WiFi Billing Summary */}
      {activeTab === 'wifi' && (
        <div className="bg-card border rounded-2xl shadow-2xs overflow-hidden">
          <div className="px-3 py-2.5 sm:p-4 border-b bg-muted/40 flex items-center justify-between gap-2">
            <h2 className="font-bold text-xs sm:text-base text-foreground flex items-center gap-1.5">
              <Wifi className="size-3.5 sm:size-4 text-sky-500 shrink-0" />
              {isBn ? 'ওয়াইফাই সংযোগ ও আদায়' : 'WiFi Services & Collections'}
            </h2>
            <span className="text-[10.5px] sm:text-xs text-muted-foreground shrink-0">
              {data?.wifiBillingSummary?.length ?? 0} {isBn ? 'টি' : 'active'}
            </span>
          </div>

          <div className="divide-y lg:hidden">
            {data?.wifiBillingSummary?.length ? (
              data.wifiBillingSummary.map((w) => (
                <div key={w.configId} className="p-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">
                      {w.residentName} {w.roomNumber ? `· R${formatRoomNumber(w.roomNumber)}` : ''}
                    </p>
                    <p className="text-[10px] text-slate-500">{w.wifiName} · {w.activeDevicesCount} {isBn ? 'ডিভাইস' : 'dev'}</p>
                  </div>
                  <div className="text-right shrink-0 text-[11px]">
                    <p className="font-bold text-emerald-700">{formatCurrency(w.totalWifiPaid)}</p>
                    {w.unpaidWifi > 0 && <p className="font-bold text-rose-600">{formatCurrency(w.unpaidWifi)}</p>}
                  </div>
                </div>
              ))
            ) : (
              <p className="p-6 text-center text-xs text-muted-foreground">
                {isBn ? 'কোনো ওয়াইফাই তথ্য পাওয়া যায়নি।' : 'No WiFi records found.'}
              </p>
            )}
          </div>

          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-muted text-xs text-muted-foreground uppercase border-b">
                <tr>
                  <th className="px-4 py-3 font-semibold">Resident</th>
                  <th className="px-4 py-3 font-semibold">Room</th>
                  <th className="px-4 py-3 font-semibold">SSID / WiFi Name</th>
                  <th className="px-4 py-3 font-semibold text-center">Active Devices</th>
                  <th className="px-4 py-3 font-semibold text-right">Monthly Charge</th>
                  <th className="px-4 py-3 font-semibold text-right">Total WiFi Billed</th>
                  <th className="px-4 py-3 font-semibold text-right">Total WiFi Paid</th>
                  <th className="px-4 py-3 font-semibold text-right">Unpaid Balance</th>
                  <th className="px-4 py-3 font-semibold">Start Date</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data?.wifiBillingSummary?.length ? (
                  data.wifiBillingSummary.map((w) => (
                    <tr key={w.configId} className="hover:bg-muted/30">
                      <td className="px-4 py-3">
                        <Link
                          href={`/residents/${w.residentId}`}
                          className="font-medium text-primary hover:underline"
                        >
                          {w.residentName}
                        </Link>
                      </td>
                      <td className="px-4 py-3 font-medium">
                        {w.roomNumber ? formatRoomNumber(w.roomNumber) : '—'}
                      </td>
                      <td className="px-4 py-3 font-medium text-foreground">{w.wifiName}</td>
                      <td className="px-4 py-3 text-center">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs bg-sky-500/10 text-sky-600 font-semibold">
                          <Wifi className="h-3 w-3" />
                          {w.activeDevicesCount} / {w.totalDevicesCount}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-foreground">
                        {formatCurrency(w.monthlyCharge)}
                      </td>
                      <td className="px-4 py-3 text-right">{formatCurrency(w.totalWifiBilled)}</td>
                      <td className="px-4 py-3 text-right font-semibold text-emerald-600">
                        {formatCurrency(w.totalWifiPaid)}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-rose-600">
                        {formatCurrency(w.unpaidWifi)}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground text-xs">{w.startDate}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-muted-foreground">
                      No active WiFi configurations found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 7. Payment History (Audit Trail) */}
      {activeTab === 'payments' && (
        <div className="bg-card border rounded-2xl shadow-2xs overflow-hidden">
          <div className="px-3 py-2.5 sm:p-4 border-b bg-muted/40 flex items-center justify-between gap-2">
            <h2 className="font-bold text-xs sm:text-base text-foreground flex items-center gap-1.5">
              <CreditCard className="size-3.5 sm:size-4 text-emerald-600 shrink-0" />
              {isBn ? 'পেমেন্ট ইতিহাস' : 'Payment Collection Ledger'}
            </h2>
            <span className="text-[10.5px] sm:text-xs text-muted-foreground shrink-0">
              {filteredPayments.length} {isBn ? 'টি' : 'txns'}
            </span>
          </div>

          <div className="divide-y lg:hidden">
            {filteredPayments.length ? (
              filteredPayments.map((p) => (
                <div key={p.paymentId} className="p-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">
                      {p.residentName} · R{formatRoomNumber(p.roomNumber)}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      {p.paymentDate} · {p.paymentMethod} · {p.billingMonth}
                    </p>
                  </div>
                  <span className="text-xs font-extrabold text-emerald-700 shrink-0">
                    {formatCurrency(p.amountReceived)}
                  </span>
                </div>
              ))
            ) : (
              <p className="p-6 text-center text-xs text-muted-foreground">
                {isBn ? 'কোনো পেমেন্ট পাওয়া যায়নি।' : 'No payments found.'}
              </p>
            )}
          </div>

          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-muted text-xs text-muted-foreground uppercase border-b">
                <tr>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Resident</th>
                  <th className="px-4 py-3 font-semibold">Room</th>
                  <th className="px-4 py-3 font-semibold">Month</th>
                  <th className="px-4 py-3 font-semibold text-right">Amount Received</th>
                  <th className="px-4 py-3 font-semibold">Method</th>
                  <th className="px-4 py-3 font-semibold">Reference</th>
                  <th className="px-4 py-3 font-semibold">Category Allocation Details</th>
                  <th className="px-4 py-3 font-semibold text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filteredPayments.length ? (
                  filteredPayments.map((p) => (
                    <tr key={p.paymentId} className="hover:bg-muted/30">
                      <td className="px-4 py-3 font-medium text-foreground">{p.paymentDate}</td>
                      <td className="px-4 py-3">
                        <Link
                          href={`/residents/${p.residentId}`}
                          className="font-medium text-primary hover:underline"
                        >
                          {p.residentName}
                        </Link>
                      </td>
                      <td className="px-4 py-3 font-medium">{formatRoomNumber(p.roomNumber)}</td>
                      <td className="px-4 py-3 text-muted-foreground">{p.billingMonth}</td>
                      <td className="px-4 py-3 text-right font-bold text-emerald-600">
                        {formatCurrency(p.amountReceived)}
                      </td>
                      <td className="px-4 py-3 font-medium">{p.paymentMethod}</td>
                      <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                        {p.transactionReference}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1 text-xs">
                          {p.allocations.map((a, idx) => (
                            <span
                              key={idx}
                              className="px-1.5 py-0.5 rounded bg-muted text-muted-foreground font-mono"
                            >
                              {a.category}: ৳{a.amount}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-xs font-semibold capitalize ${
                            p.status === 'valid'
                              ? 'bg-emerald-500/10 text-emerald-600'
                              : 'bg-rose-500/10 text-rose-600'
                          }`}
                        >
                          {p.status}
                        </span>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-muted-foreground">
                      No payments found for the selected filter criteria.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 8. Partial & Unpaid Accounts */}
      {activeTab === 'unpaid' && (
        <div className="bg-card border rounded-2xl shadow-2xs overflow-hidden">
          <div className="px-3 py-2.5 sm:p-4 border-b bg-muted/40 flex items-center justify-between gap-2">
            <h2 className="font-bold text-xs sm:text-base text-foreground flex items-center gap-1.5">
              <AlertTriangle className="size-3.5 sm:size-4 text-rose-600 shrink-0" />
              {isBn ? 'বাকি ও আংশিক বিল' : 'Unpaid & Partial Bills'}
            </h2>
            <span className="text-[10.5px] sm:text-xs font-bold text-rose-600 shrink-0">
              {filteredUnpaid.length} {isBn ? 'টি বাকি' : 'pending'}
            </span>
          </div>

          <div className="divide-y lg:hidden">
            {filteredUnpaid.length ? (
              filteredUnpaid.map((item) => (
                <div key={item.billId} className="p-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <Link href={`/residents/${item.residentId}`} className="text-xs font-bold text-indigo-700 truncate block">
                      {item.residentName} · R{formatRoomNumber(item.roomNumber)}
                    </Link>
                    <p className="text-[10px] text-slate-500">
                      {item.billingMonth} · {item.phone}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs font-extrabold text-rose-600">{formatCurrency(item.remainingDue)}</p>
                    <p className="text-[9.5px] text-emerald-700">{isBn ? 'জমা' : 'Paid'}: {formatCurrency(item.totalPaid)}</p>
                  </div>
                </div>
              ))
            ) : (
              <p className="p-6 text-center text-xs font-semibold text-emerald-600">
                {isBn ? 'কোনো বকেয়া নেই! সব বিল পরিশোধিত।' : 'No unpaid balances!'}
              </p>
            )}
          </div>

          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-muted text-xs text-muted-foreground uppercase border-b">
                <tr>
                  <th className="px-4 py-3 font-semibold">Resident</th>
                  <th className="px-4 py-3 font-semibold">Room</th>
                  <th className="px-4 py-3 font-semibold">Billing Month</th>
                  <th className="px-4 py-3 font-semibold text-right">Rent Due</th>
                  <th className="px-4 py-3 font-semibold text-right">Elec Due</th>
                  <th className="px-4 py-3 font-semibold text-right">WiFi Due</th>
                  <th className="px-4 py-3 font-semibold text-right">Carried Due</th>
                  <th className="px-4 py-3 font-semibold text-right">Total Payable</th>
                  <th className="px-4 py-3 font-semibold text-right">Paid</th>
                  <th className="px-4 py-3 font-semibold text-right">Remaining Balance</th>
                  <th className="px-4 py-3 font-semibold text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filteredUnpaid.length ? (
                  filteredUnpaid.map((item) => (
                    <tr key={item.billId} className="hover:bg-muted/30">
                      <td className="px-4 py-3">
                        <Link
                          href={`/residents/${item.residentId}`}
                          className="font-medium text-primary hover:underline"
                        >
                          {item.residentName}
                        </Link>
                        <div className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                          <Phone className="h-3 w-3" />
                          <a href={`tel:${item.phone}`} className="hover:underline">
                            {item.phone}
                          </a>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-bold">{formatRoomNumber(item.roomNumber)}</span>
                        <div className="text-xs text-muted-foreground">Floor {item.floor}</div>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{item.billingMonth}</td>
                      <td className="px-4 py-3 text-right">{formatCurrency(item.unpaidRent)}</td>
                      <td className="px-4 py-3 text-right">
                        {formatCurrency(item.unpaidElectricity)}
                      </td>
                      <td className="px-4 py-3 text-right">{formatCurrency(item.unpaidWifi)}</td>
                      <td className="px-4 py-3 text-right text-orange-600">
                        {formatCurrency(item.previousOutstanding)}
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-foreground">
                        {formatCurrency(item.totalPayable)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-emerald-600">
                        {formatCurrency(item.totalPaid)}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-rose-600 text-base">
                        {formatCurrency(item.remainingDue)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-xs font-semibold capitalize ${
                            item.status === 'partially_paid'
                              ? 'bg-amber-500/10 text-amber-600 border border-amber-500/20'
                              : 'bg-rose-500/10 text-rose-600 border border-rose-500/20'
                          }`}
                        >
                          {item.status.replace('_', ' ')}
                        </span>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={11} className="px-4 py-8 text-center text-emerald-600 font-medium">
                      🎉 Outstanding balance is zero! All bills are fully settled for this filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

