'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  AlertCircle,
  ArrowRight,
  Banknote,
  Building2,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Clock,
  Cpu,
  CreditCard,
  DoorOpen,
  FileText,
  Filter,
  Flame,
  Gauge,
  HelpCircle,
  History,
  Home,
  Image as ImageIcon,
  LogOut,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Upload,
  User,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  Wallet,
  Wifi,
  X,
  Zap,
} from 'lucide-react'
import { useLanguage } from '@/components/language-provider'
import { MonthlyLedgerList } from '@/components/monthly-ledger-list'
import { PageLoadingOverlay } from '@/components/page-loading-overlay'
import { PhoneActions } from '@/components/phone-actions'
import { PhotoUploadField } from '@/components/photo-upload-field'
import { QuickCollectModal, type QuickActionMode } from '@/components/quick-collect-modal'
import { getResidentName, getResidentNickname, pickLocalized, type ResidentEnFields } from '@/lib/resident-i18n'
import { formatBillingMonth, formatCurrency, formatRoomNumber } from '@/lib/utils'
import { buildWhatsAppBillUrl } from '@/lib/whatsapp-bill'

type PastResident = {
  _id: string
  fullName: string
  nickname?: string
  en?: ResidentEnFields | null
  phone: string
  nidNumber: string
  photoUrl: string
  partnerName: string
  permanentAddress: string
  moveInDate: string
  moveOutDate: string
  status: string
}

type RoomSummary = {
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
    email: string
    nidNumber: string
    photoUrl: string
    partnerName: string
    partnerPhone: string
    partnerNid: string
    permanentAddress: string
    nidFrontUrl: string
    nidBackUrl: string
    moveInDate: string
    rentPaymentType?: 'running' | 'postpaid'
    advanceBalance?: number
    monthlyRent?: number
    roomHistory?: Array<{
      roomId: string
      roomNumber: number
      floor: number
      monthlyRent: number
      fromDate: string
      toDate?: string | null
      reason?: string
    }>
    status: string
  } | null
  pastResidents: PastResident[]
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
    status: string
  } | null
  baselinePreviousReading: number
  electricityAllocation: {
    status: string
    mainMeterShare: number
    additionalCharge: number
    finalElectricityAmount: number
  } | null
  wifi: {
    hasConfig: boolean
    subscriberId?: string
    status: string
    monthlyCharge: number
    previousDue?: number
    paidThisMonth?: number
    remainingDue?: number
    deviceCount: number
  } | null
  bill: {
    _id: string
    billingMonth: string
    status: 'unpaid' | 'partially_paid' | 'paid'
    monthlyRent: number
    rentPaymentType?: 'running' | 'postpaid'
    rentForMonth?: string
    rentPaid?: number
    electricityUnits: number
    totalElectricity: number
    electricityPaid?: number
    wifiCharge: number
    wifiPaid?: number
    totalPayable: number
    totalPaid: number
    remainingDue: number
    previousOutstanding: number
    previousOutstandingPaid?: number
    previousRentDue?: number
    previousElectricityDue?: number
  } | null
}

type DashboardData = {
  billingMonth: string
  availableMonths: string[]
  summary: {
    totalRooms: number
    occupiedCount: number
    vacantCount: number
    readingsCount: number
    totalBilled: number
    totalCollected: number
    totalDue: number
    totalUnits: number
  }
  rooms: RoomSummary[]
}

const floors = [
  { value: 0, label: 'All floors' },
  { value: 1, label: 'Floor 1 (R1-5)' },
  { value: 2, label: 'Floor 2 (R6-10)' },
  { value: 3, label: 'Floor 3 (R11-15)' },
  { value: 4, label: 'Floor 4 (R16-20)' },
  { value: 5, label: 'Floor 5 (R21-26)' },
]

export function DashboardPage() {
  const router = useRouter()
  const { t, lang } = useLanguage()
  const currentMonth = new Date().toISOString().slice(0, 7)
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const d = new Date()
    d.setDate(1)
    d.setMonth(d.getMonth() - 1)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  })
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedFloor, setSelectedFloor] = useState(0)
  const [lightboxImage, setLightboxImage] = useState<{ src: string; title: string } | null>(null)
  const [statusFilter, setStatusFilter] = useState<'all' | 'occupied' | 'vacant' | 'needs_reading' | 'has_due'>('all')
  const [searchQuery, setSearchQuery] = useState('')

  // Quick 1-tap collect / reading modal
  const [quickAction, setQuickAction] = useState<QuickActionMode | null>(null)

  // Active drawer room
  const [activeRoom, setActiveRoom] = useState<RoomSummary | null>(null)
  const [drawerTab, setDrawerTab] = useState<'renter' | 'rent' | 'electricity' | 'wifi'>('renter')
  const [drawerRemainingAction, setDrawerRemainingAction] = useState<'due' | 'adjustment'>('due')

  // --- Renter Form State (Add Renter) ---
  const [renterName, setRenterName] = useState('')
  const [renterNickname, setRenterNickname] = useState('')
  const [renterPhone, setRenterPhone] = useState('')
  const [renterNid, setRenterNid] = useState('')
  const [renterPhotoUrl, setRenterPhotoUrl] = useState('')
  const [spousePhotoUrl, setSpousePhotoUrl] = useState('')
  const [partnerName, setPartnerName] = useState('')
  const [partnerPhone, setPartnerPhone] = useState('')
  const [partnerNid, setPartnerNid] = useState('')
  const [permanentAddress, setPermanentAddress] = useState('')
  const [nidFrontUrl, setNidFrontUrl] = useState('')
  const [nidBackUrl, setNidBackUrl] = useState('')
  const [renterRent, setRenterRent] = useState('')
  const [renterRentType, setRenterRentType] = useState<'running' | 'postpaid'>('running')
  const [updatingRentType, setUpdatingRentType] = useState(false)
  const getFirstOfCurrentMonth = () => {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`
  }
  const [renterMoveInDate, setRenterMoveInDate] = useState(getFirstOfCurrentMonth)
  const [savingRenter, setSavingRenter] = useState(false)
  const [uploadingPhoto, setUploadingPhoto] = useState(false)
  const [uploadingDoc, setUploadingDoc] = useState<'front' | 'back' | null>(null)
  const [renterMessage, setRenterMessage] = useState<{ text: string; isError: boolean } | null>(null)
  const [vacatingRenter, setVacatingRenter] = useState(false)

  // File input refs
  const photoInputRef = useRef<HTMLInputElement>(null)
  const nidFrontInputRef = useRef<HTMLInputElement>(null)
  const nidBackInputRef = useRef<HTMLInputElement>(null)

  // Reading form state
  const [readingPrev, setReadingPrev] = useState<number>(0)
  const [readingCurr, setReadingCurr] = useState<string>('')
  const [readingDate, setReadingDate] = useState(new Date().toISOString().slice(0, 10))
  const [savingReading, setSavingReading] = useState(false)
  const [readingMessage, setReadingMessage] = useState<{ text: string; isError: boolean } | null>(null)

  // WiFi form state
  const [wifiFee, setWifiFee] = useState<string>('600')
  const [savingWifi, setSavingWifi] = useState(false)
  const [wifiMessage, setWifiMessage] = useState<{ text: string; isError: boolean } | null>(null)

  // Bill generation state
  const [generatingBill, setGeneratingBill] = useState(false)
  const [billMessage, setBillMessage] = useState<{ text: string; isError: boolean } | null>(null)

  // Payment form state
  const [payMode, setPayMode] = useState<'bill' | 'advance'>('bill')
  const [applyingAdvance, setApplyingAdvance] = useState(false)
  const [payAmount, setPayAmount] = useState<string>('')
  const [payMethod, setPayMethod] = useState<'cash' | 'bkash' | 'nagad' | 'bank_transfer'>('cash')
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10))
  const [payRef, setPayRef] = useState('')
  const [savingPayment, setSavingPayment] = useState(false)
  const [paymentMessage, setPaymentMessage] = useState<{ text: string; isError: boolean } | null>(null)
  const [ledgerTick, setLedgerTick] = useState(0)

  // Room shift state
  const [showShiftModal, setShowShiftModal] = useState(false)
  const [shiftTargetRoomId, setShiftTargetRoomId] = useState('')
  const [shiftDate, setShiftDate] = useState(new Date().toISOString().slice(0, 10))
  const [shiftRent, setShiftRent] = useState('')
  const [shiftNotes, setShiftNotes] = useState('')
  const [shiftingResident, setShiftingResident] = useState(false)
  const [shiftMessage, setShiftMessage] = useState<{ text: string; isError: boolean } | null>(null)

  // Fetch Dashboard Data
  const loadDashboard = async (month: string) => {
    try {
      setLoading(true)
      setError('')
      const res = await fetch(`/api/dashboard/rooms?month=${month}`)
      if (!res.ok) throw new Error('Unable to load rooms data')
      const json = await res.json()
      setData(json)
    } catch {
      setError('Unable to load building rooms. Please refresh.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadDashboard(selectedMonth)
  }, [selectedMonth])

  // Open drawer for a room
  const handleOpenRoom = (room: RoomSummary, defaultTab?: typeof drawerTab) => {
    setActiveRoom(room)
    setReadingMessage(null)
    setWifiMessage(null)
    setBillMessage(null)
    setPaymentMessage(null)
    setRenterMessage(null)

    // Pre-populate Renter form
    setRenterName('')
    setRenterNickname('')
    setRenterPhone('')
    setRenterNid('')
    setRenterPhotoUrl('')
    setSpousePhotoUrl('')
    setPartnerName('')
    setPartnerPhone('')
    setPartnerNid('')
    setPermanentAddress('')
    setNidFrontUrl('')
    setNidBackUrl('')
    setRenterRent(room.monthlyRent ? String(room.monthlyRent) : '')
    setRenterRentType('running')
    setRenterMoveInDate(getFirstOfCurrentMonth())

    // Pre-populate electricity reading
    const prev = room.reading ? room.reading.previousReading : room.baselinePreviousReading
    setReadingPrev(prev)
    setReadingCurr(room.reading ? String(room.reading.currentReading) : '')
    setReadingDate(room.reading ? room.reading.readingDate : new Date().toISOString().slice(0, 10))

    // Pre-populate WiFi
    setWifiFee(room.wifi ? String(room.wifi.monthlyCharge) : '600')

    // Pre-populate Payment (leave amount empty so partial payments are fast & safe)
    setPayAmount('')
    if (room.bill && room.bill.remainingDue > 0) {
      setPayMode('bill')
    } else {
      setPayMode(room.resident ? 'advance' : 'bill')
    }
    setShowShiftModal(false)
    setShiftTargetRoomId('')
    setShiftRent(room.resident?.monthlyRent ? String(room.resident.monthlyRent) : '')
    setShiftNotes('')
    setShiftMessage(null)
    setDrawerRemainingAction('due')

    setDrawerTab(defaultTab ?? 'renter')
  }

  const handleDrawerCollect = async (e: React.FormEvent, category: 'rent' | 'electricity' | 'wifi') => {
    e.preventDefault()
    if (!activeRoom || !activeRoom.resident) return
    const numAmt = Number(payAmount)
    if (!Number.isFinite(numAmt) || numAmt <= 0) {
      setPaymentMessage({
        text: lang === 'bn' ? 'সঠিক টাকার পরিমাণ লিখুন।' : 'Enter a valid amount.',
        isError: true,
      })
      return
    }
    setSavingPayment(true)
    setPaymentMessage(null)
    try {
      let res: Response
      if (category === 'wifi') {
        if (!activeRoom.wifi?.subscriberId) {
          setPaymentMessage({
            text: lang === 'bn' ? 'এই রুমে ওয়াইফাই সংযোগ নেই।' : 'No WiFi subscription found.',
            isError: true,
          })
          setSavingPayment(false)
          return
        }
        res = await fetch('/api/wifi/subscribers', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'collect_payment',
            id: activeRoom.wifi.subscriberId,
            billingMonth: selectedMonth,
            amount: numAmt,
            method: payMethod === 'cash' ? 'Cash' : payMethod === 'bkash' ? 'bKash' : payMethod === 'nagad' ? 'Nagad' : 'Bank',
            paidDate: payDate,
            notes: payRef.trim(),
            remainingAction: drawerRemainingAction,
          }),
        })
      } else {
        res = await fetch('/api/monthly-bills/payments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'quick_collect',
            roomId: activeRoom._id,
            residentId: activeRoom.resident._id,
            billingMonth: selectedMonth,
            category,
            amount: numAmt,
            paymentMethod: payMethod,
            paymentDate: payDate,
            notes: payRef.trim(),
            remainingAction: drawerRemainingAction,
          }),
        })
      }
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        setPaymentMessage({
          text: json.error || (lang === 'bn' ? 'জমা সেভ করা যায়নি।' : 'Failed to record payment.'),
          isError: true,
        })
      } else {
        setPaymentMessage({
          text: lang === 'bn' ? `৳${numAmt.toLocaleString()} সফলভাবে জমা হয়েছে!` : `Recorded ৳${numAmt.toLocaleString()}!`,
          isError: false,
        })
        setLedgerTick((t) => t + 1)
        setPayAmount('')
        setPayRef('')
        setDrawerRemainingAction('due')
        await loadDashboard(selectedMonth)
      }
    } catch {
      setPaymentMessage({
        text: lang === 'bn' ? 'নেটওয়ার্ক সমস্যা হয়েছে।' : 'Network error.',
        isError: true,
      })
    } finally {
      setSavingPayment(false)
    }
  }

  // Upload an image file to Vercel Blob via /api/upload
  const handleUploadImage = async (file: File): Promise<string> => {
    const formData = new FormData()
    formData.append('file', file)
    const res = await fetch('/api/upload', {
      method: 'POST',
      body: formData,
    })
    const json = await res.json()
    if (!res.ok) {
      throw new Error(json.error || 'Failed to upload image.')
    }
    return json.url as string
  }

  // Upload Photo handler
  const onPhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      setUploadingPhoto(true)
      setRenterMessage(null)
      const url = await handleUploadImage(file)
      setRenterPhotoUrl(url)
    } catch (err) {
      setRenterMessage({ text: (err as Error).message || 'Photo upload failed', isError: true })
    } finally {
      setUploadingPhoto(false)
    }
  }

  // Upload NID Front / Back
  const onDocSelected = async (e: React.ChangeEvent<HTMLInputElement>, type: 'front' | 'back') => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      setUploadingDoc(type)
      setRenterMessage(null)
      const url = await handleUploadImage(file)
      if (type === 'front') setNidFrontUrl(url)
      if (type === 'back') setNidBackUrl(url)
    } catch (err) {
      setRenterMessage({ text: (err as Error).message || 'Document upload failed', isError: true })
    } finally {
      setUploadingDoc(null)
    }
  }

  // Add / Assign Renter
  const closeRoomDrawer = () => {
    const unsavedUrls = [renterPhotoUrl, spousePhotoUrl, nidFrontUrl, nidBackUrl].filter(Boolean)
    for (const url of unsavedUrls) {
      fetch('/api/upload', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      }).catch(() => {})
    }
    setRenterPhotoUrl('')
    setSpousePhotoUrl('')
    setNidFrontUrl('')
    setNidBackUrl('')
    setActiveRoom(null)
  }

  const handleAddRenter = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeRoom) return

    if (!renterName.trim()) {
      setRenterMessage({ text: "Renter's full name is required.", isError: true })
      return
    }
    if (!renterPhone.trim()) {
      setRenterMessage({ text: "Renter's mobile number is required.", isError: true })
      return
    }
    if (!renterPhotoUrl.trim()) {
      setRenterMessage({ text: "Renter's photo is mandatory. Please upload an image.", isError: true })
      return
    }
    if (!renterRent || Number(renterRent) <= 0) {
      setRenterMessage({ text: 'Please specify monthly rent for this room.', isError: true })
      return
    }

    try {
      setSavingRenter(true)
      setRenterMessage(null)

      const res = await fetch('/api/residents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: renterName.trim(),
          nickname: renterNickname.trim(),
          phone: renterPhone.trim(),
          nidNumber: renterNid.trim(),
          photoUrl: renterPhotoUrl,
          spousePhotoUrl,
          partnerName: partnerName.trim(),
          partnerPhone: partnerPhone.trim(),
          partnerNid: partnerNid.trim(),
          permanentAddress: permanentAddress.trim(),
          nidFrontUrl,
          nidBackUrl,
          roomId: activeRoom._id,
          monthlyRent: Number(renterRent),
          rentPaymentType: renterRentType,
          moveInDate: renterMoveInDate,
          wifiCharge: 0,
        }),
      })

      const result = await res.json()
      if (!res.ok) {
        setRenterMessage({ text: result.error || 'Failed to add renter.', isError: true })
      } else {
        setRenterPhotoUrl('')
        setSpousePhotoUrl('')
        setNidFrontUrl('')
        setNidBackUrl('')
        setRenterMessage({ text: `Renter ${renterName} assigned to Room ${formatRoomNumber(activeRoom.roomNumber)}!`, isError: false })
        await loadDashboard(selectedMonth)
      }
    } catch {
      setRenterMessage({ text: 'Error adding resident.', isError: true })
    } finally {
      setSavingRenter(false)
    }
  }

  // Instant 1-tap toggle for resident's rent payment cycle (Running Month vs After 1 Month Stay)
  const handleToggleRentType = async (nextType: 'running' | 'postpaid') => {
    if (!activeRoom?.resident || updatingRentType) return
    if ((activeRoom.resident.rentPaymentType ?? 'running') === nextType) return
    try {
      setUpdatingRentType(true)
      setRenterMessage(null)
      const res = await fetch(`/api/residents/${activeRoom.resident._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rentPaymentType: nextType }),
      })
      const result = await res.json()
      if (!res.ok) {
        setRenterMessage({ text: result.error || 'Failed to update rent cycle.', isError: true })
      } else {
        setRenterMessage({
          text:
            nextType === 'postpaid'
              ? lang === 'bn'
                ? 'ভাড়ার ধরন "মাস শেষে (১ মাস পর)" সেট হয়েছে।'
                : 'Updated to After 1 Month Stay (Postpaid).'
              : lang === 'bn'
                ? 'ভাড়ার ধরন "চলতি মাস" সেট হয়েছে।'
                : 'Updated to Running Month Rent.',
          isError: false,
        })
        await loadDashboard(selectedMonth)
      }
    } catch {
      setRenterMessage({ text: 'Error updating rent payment cycle.', isError: true })
    } finally {
      setUpdatingRentType(false)
    }
  }

  // Vacate current renter
  const handleVacateRenter = async () => {
    if (!activeRoom || !activeRoom.resident) return
    const confirmed = window.confirm(
      `Are you sure you want to vacate ${activeRoom.resident.fullName} from Room ${formatRoomNumber(activeRoom.roomNumber)}?\n\nTheir records, past bills, and documents will be preserved in room history permanently.`,
    )
    if (!confirmed) return

    try {
      setVacatingRenter(true)
      setRenterMessage(null)

      const res = await fetch(`/api/residents/${activeRoom.resident._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'vacate' }),
      })

      const result = await res.json()
      if (!res.ok) {
        setRenterMessage({ text: result.error || 'Failed to vacate renter.', isError: true })
      } else {
        setRenterMessage({
          text: `Renter vacated successfully. Room ${formatRoomNumber(activeRoom.roomNumber)} is now vacant.`,
          isError: false,
        })
        await loadDashboard(selectedMonth)
      }
    } catch {
      setRenterMessage({ text: 'Error vacating renter.', isError: true })
    } finally {
      setVacatingRenter(false)
    }
  }

  // Save electricity reading
  const handleSaveReading = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeRoom) return
    const curr = Number(readingCurr)
    if (Number.isNaN(curr) || curr < readingPrev) {
      setReadingMessage({
        text: `Current reading (${readingCurr || 0}) must be greater than or equal to previous reading (${readingPrev}).`,
        isError: true,
      })
      return
    }

    try {
      setSavingReading(true)
      setReadingMessage(null)
      const res = await fetch('/api/utilities/readings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          billingMonth: selectedMonth,
          roomId: activeRoom._id,
          previousReading: readingPrev,
          currentReading: curr,
          readingDate,
        }),
      })
      const result = await res.json()
      if (!res.ok) {
        setReadingMessage({ text: result.error || 'Failed to save reading.', isError: true })
      } else {
        setReadingMessage({ text: `Meter reading saved: ${curr - readingPrev} units consumed.`, isError: false })
        await loadDashboard(selectedMonth)
      }
    } catch {
      setReadingMessage({ text: 'Error saving meter reading.', isError: true })
    } finally {
      setSavingReading(false)
    }
  }

  // Save WiFi configuration
  const handleSaveWifi = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeRoom || !activeRoom.resident) return
    const charge = Number(wifiFee)
    if (Number.isNaN(charge) || charge < 0) {
      setWifiMessage({ text: 'Monthly WiFi charge must be a non-negative number.', isError: true })
      return
    }

    try {
      setSavingWifi(true)
      setWifiMessage(null)
      const res = await fetch('/api/wifi/subscribers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add',
          roomNumber: activeRoom.roomNumber,
          personName: activeRoom.resident.nickname || activeRoom.resident.fullName,
          phone: activeRoom.resident.phone || '',
          monthlyCharge: charge,
          startMonth: selectedMonth,
          deviceCount: 1,
          devices: [{ label: 'Phone 1', macRef: '' }],
          status: 'active',
        }),
      })
      const result = await res.json()
      if (!res.ok) {
        setWifiMessage({ text: result.error || 'Failed to update WiFi.', isError: true })
      } else {
        setWifiMessage({ text: `WiFi package updated to ৳${charge}/month.`, isError: false })
        await loadDashboard(selectedMonth)
      }
    } catch {
      setWifiMessage({ text: 'Error saving WiFi package.', isError: true })
    } finally {
      setSavingWifi(false)
    }
  }

  // Generate / refresh bill for this room
  const handleGenerateBill = async () => {
    if (!activeRoom || !activeRoom.resident) return
    try {
      setGeneratingBill(true)
      setBillMessage(null)
      const res = await fetch('/api/monthly-bills', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          billingMonth: selectedMonth,
          residentId: activeRoom.resident._id,
          allowUnfinalizedElectricity: true,
        }),
      })
      const result = await res.json()
      if (!res.ok) {
        setBillMessage({ text: result.error || 'Failed to generate monthly bill.', isError: true })
      } else {
        setBillMessage({ text: 'Monthly bill generated successfully.', isError: false })
        await loadDashboard(selectedMonth)
      }
    } catch {
      setBillMessage({ text: 'Error generating bill.', isError: true })
    } finally {
      setGeneratingBill(false)
    }
  }

  // Record payment (Regular or Advance)
  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeRoom || !activeRoom.resident) return
    const amount = Number(payAmount)
    if (Number.isNaN(amount) || amount <= 0) {
      setPaymentMessage({ text: 'Please enter a valid payment amount.', isError: true })
      return
    }

    try {
      setSavingPayment(true)
      setPaymentMessage(null)

      const isAdv = payMode === 'advance' || !activeRoom.bill
      const payload = isAdv
        ? {
            action: 'record_advance',
            residentId: activeRoom.resident._id,
            roomId: activeRoom._id,
            amount,
            paymentMethod: payMethod,
            paymentDate: payDate,
            notes: payRef || 'Advance bill payment deposit',
          }
        : {
            billId: activeRoom.bill?._id,
            amount,
            paymentMethod: payMethod,
            paymentDate: payDate,
            notes: payRef,
            recordExcessAsAdvance: true,
          }

      const res = await fetch('/api/monthly-bills/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const result = await res.json()
      if (!res.ok) {
        setPaymentMessage({ text: result.error || 'Failed to record payment.', isError: true })
      } else {
        const msg = isAdv
          ? `Advance payment of ৳${amount.toLocaleString()} credited successfully!`
          : `Payment of ৳${amount.toLocaleString()} recorded successfully!`
        setPaymentMessage({ text: msg, isError: false })
        setLedgerTick((t) => t + 1)
        setPayAmount('')
        await loadDashboard(selectedMonth)
      }
    } catch {
      setPaymentMessage({ text: 'Error recording payment.', isError: true })
    } finally {
      setSavingPayment(false)
    }
  }

  // Apply advance credit to current bill
  const handleApplyAdvance = async (customAmount?: number) => {
    if (!activeRoom || !activeRoom.bill || !activeRoom.resident?.advanceBalance) return
    const maxApply = Math.min(activeRoom.resident.advanceBalance, activeRoom.bill.remainingDue)
    const applyAmt = customAmount && customAmount > 0 ? Math.min(customAmount, maxApply) : maxApply
    if (applyAmt <= 0) return

    try {
      setApplyingAdvance(true)
      setPaymentMessage(null)
      const res = await fetch(`/api/monthly-bills/${activeRoom.bill._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'apply_advance',
          amount: applyAmt,
          notes: `Applied ৳${applyAmt} from renter advance balance`,
        }),
      })
      const result = await res.json()
      if (!res.ok) {
        setPaymentMessage({ text: result.error || 'Failed to apply advance.', isError: true })
      } else {
        setPaymentMessage({
          text: `Successfully adjusted ৳${applyAmt.toLocaleString()} from advance balance!`,
          isError: false,
        })
        setLedgerTick((t) => t + 1)
        await loadDashboard(selectedMonth)
      }
    } catch {
      setPaymentMessage({ text: 'Error applying advance credit.', isError: true })
    } finally {
      setApplyingAdvance(false)
    }
  }

  // Shift / Transfer room
  const handleShiftRoom = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeRoom || !activeRoom.resident) return
    if (!shiftTargetRoomId) {
      setShiftMessage({ text: 'Please select a vacant destination room.', isError: true })
      return
    }

    try {
      setShiftingResident(true)
      setShiftMessage(null)
      const res = await fetch(`/api/residents/${activeRoom.resident._id}/shift-room`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetRoomId: shiftTargetRoomId,
          shiftDate,
          newMonthlyRent: shiftRent ? Number(shiftRent) : undefined,
          notes: shiftNotes,
        }),
      })
      const result = await res.json()
      if (!res.ok) {
        setShiftMessage({ text: result.error || 'Failed to shift room.', isError: true })
      } else {
        setShiftMessage({ text: result.message || 'Room shifted successfully!', isError: false })
        setShowShiftModal(false)
        await loadDashboard(selectedMonth)
      }
    } catch {
      setShiftMessage({ text: 'Error executing room shift.', isError: true })
    } finally {
      setShiftingResident(false)
    }
  }

  // Filtered rooms
  const filteredRooms = useMemo(() => {
    if (!data) return []
    return data.rooms.filter((room) => {
      // Floor filter
      if (selectedFloor !== 0 && room.floor !== selectedFloor) return false

      // Status filter
      if (statusFilter === 'occupied' && room.status !== 'occupied') return false
      if (statusFilter === 'vacant' && room.status !== 'vacant') return false
      if (statusFilter === 'needs_reading' && (room.status !== 'occupied' || room.reading !== null)) return false
      if (statusFilter === 'has_due' && (!room.bill || room.bill.remainingDue <= 0)) return false

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase()
        const roomMatch = `room ${room.roomNumber}`.includes(q) || `r${room.roomNumber}`.includes(q) || String(room.roomNumber) === q
        const resMatch =
          room.resident?.fullName.toLowerCase().includes(q) ||
          room.resident?.nickname?.toLowerCase().includes(q) ||
          room.resident?.en?.fullName?.toLowerCase().includes(q) ||
          room.resident?.en?.nickname?.toLowerCase().includes(q) ||
          room.resident?.phone.includes(q)
        if (!roomMatch && !resMatch) return false
      }

      return true
    })
  }, [data, selectedFloor, statusFilter, searchQuery])

  // Update activeRoom reference when data refreshes
  useEffect(() => {
    if (activeRoom && data) {
      const refreshed = data.rooms.find((r) => r.roomNumber === activeRoom.roomNumber)
      if (refreshed) setActiveRoom(refreshed)
    }
  }, [data])

  if (loading && !data) {
    return <PageLoadingOverlay />
  }

  return (
    <div className="mx-auto max-w-7xl px-2.5 py-2.5 sm:px-6 sm:py-6 lg:px-8">
      {loading && <PageLoadingOverlay />}
      {/* ----------------- Compact Top Header & Month Bar (Same Row on Mobile) ----------------- */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-indigo-50 to-violet-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 border border-indigo-200/70 mb-1">
            <Sparkles className="size-3 text-indigo-600" /> {t('hubBadge')}
          </div>
          <h1 className="text-base sm:text-2xl lg:text-3xl font-extrabold tracking-tight bg-gradient-to-r from-slate-900 via-indigo-950 to-violet-900 bg-clip-text text-transparent">
            {lang === 'bn'
              ? `${data?.summary?.totalRooms ?? data?.rooms?.length ?? 26} রুমের হিসাব`
              : `${data?.summary?.totalRooms ?? data?.rooms?.length ?? 26} Rooms Workspace`}
          </h1>
          <p className="hidden sm:block mt-0.5 text-xs sm:text-sm text-slate-500">
            {t('hubSubtitle')}
          </p>
        </div>

        {/* Month Picker Pills */}
        <div className="flex items-center gap-1 rounded-xl border border-indigo-200/80 bg-white p-1 shadow-xs shrink-0">
          <Calendar className="ml-1 size-3.5 text-indigo-500 shrink-0" />
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="cursor-pointer bg-transparent py-0.5 pr-1 text-xs font-semibold text-slate-800 focus:outline-none sm:text-sm"
          >
            {data?.availableMonths.map((m) => (
              <option key={m} value={m}>
                {formatBillingMonth(m)}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => loadDashboard(selectedMonth)}
            title="Refresh dashboard"
            className="rounded-lg p-1 text-indigo-500 hover:bg-indigo-50 hover:text-indigo-700 transition"
          >
            <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* ----------------- TOP QUICK COLLECT & ENTRY ACTIONS (Vibrant & Unclipped) ----------------- */}
      <section aria-label={t('quickActionsTitle')} className="mt-2.5 sm:mt-4">
        <div className="hidden sm:flex items-center justify-between mb-2">
          <h2 className="text-xs sm:text-sm font-bold text-slate-800">{t('quickActionsTitle')}</h2>
          <span className="text-[11px] font-medium text-indigo-500">{t('quickActionsHint')}</span>
        </div>
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          {[
            {
              mode: 'rent' as QuickActionMode,
              label: t('collectRent'),
              icon: Home,
              cardCls: 'border-emerald-200 bg-gradient-to-br from-emerald-50 to-teal-50/80 hover:from-emerald-100 hover:to-teal-100 text-emerald-950 shadow-emerald-500/10',
              iconCls: 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-emerald-500/30',
            },
            {
              mode: 'electricity' as QuickActionMode,
              label: t('collectElectricity'),
              icon: Zap,
              cardCls: 'border-amber-200 bg-gradient-to-br from-amber-50 to-orange-50/80 hover:from-amber-100 hover:to-orange-100 text-amber-950 shadow-amber-500/10',
              iconCls: 'bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-amber-500/30',
            },
            {
              mode: 'all' as QuickActionMode,
              label: t('collectAll'),
              icon: Banknote,
              cardCls: 'border-indigo-200 bg-gradient-to-br from-indigo-50 to-violet-50/80 hover:from-indigo-100 hover:to-violet-100 text-indigo-950 shadow-indigo-500/10',
              iconCls: 'bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-indigo-500/30',
            },
          ].map((btn) => {
            const Icon = btn.icon
            return (
              <button
                key={btn.mode}
                type="button"
                onClick={() => setQuickAction(btn.mode)}
                className={`group flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2.5 rounded-2xl border px-2 py-2.5 sm:p-3.5 text-center shadow-sm transition-all active:scale-95 ${btn.cardCls}`}
              >
                <div className={`flex size-8 sm:size-9 items-center justify-center rounded-xl shadow-sm transition group-hover:scale-105 ${btn.iconCls}`}>
                  <Icon className="size-4 sm:size-[18px]" />
                </div>
                <span className="text-[11px] sm:text-xs font-bold leading-snug">{btn.label}</span>
              </button>
            )
          })}
        </div>
      </section>

      {/* ----------------- Vibrant Compact KPI Strip (2x2 Horizontal Cards on Mobile — Zero Clipping!) ----------------- */}
      {data?.summary && (
        <div className="mt-2.5 sm:mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3.5">
          {/* Occupancy */}
          <div className="flex items-center gap-2.5 sm:block rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-white to-emerald-50/60 px-2.5 py-2 sm:p-4 shadow-xs">
            <div className="flex size-8 sm:size-9 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 shrink-0 sm:mb-2">
              <Users className="size-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] sm:text-xs font-semibold text-emerald-800/80 leading-tight">{t('kpiOccupancy')}</p>
              <div className="flex items-baseline gap-1 mt-0.5">
                <span className="text-base sm:text-2xl font-extrabold text-slate-900">{data.summary.occupiedCount}</span>
                <span className="text-[11px] text-slate-400 font-medium">/ 26</span>
              </div>
              <div className="hidden sm:block mt-0.5 text-[11px] text-emerald-700 font-medium">
                {data.summary.vacantCount} {t('kpiVacantCount')}
              </div>
            </div>
          </div>

          {/* Electricity Units */}
          <div className="flex items-center gap-2.5 sm:block rounded-2xl border border-amber-200/80 bg-gradient-to-br from-white to-amber-50/60 px-2.5 py-2 sm:p-4 shadow-xs">
            <div className="flex size-8 sm:size-9 items-center justify-center rounded-xl bg-amber-100 text-amber-700 shrink-0 sm:mb-2">
              <Zap className="size-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] sm:text-xs font-semibold text-amber-800/80 leading-tight">{t('kpiElectricity')}</p>
              <div className="flex items-baseline gap-1 mt-0.5">
                <span className="text-base sm:text-2xl font-extrabold text-slate-900">{data.summary.totalUnits.toLocaleString()}</span>
                <span className="text-[10px] sm:text-xs text-amber-700/70 font-semibold">kWh</span>
              </div>
              <div className="hidden sm:block mt-0.5 text-[11px] text-amber-700 font-medium">
                {data.summary.readingsCount} / {data.summary.occupiedCount} {t('kpiReadingsLogged')}
              </div>
            </div>
          </div>

          {/* Collected */}
          <div className="flex items-center gap-2.5 sm:block rounded-2xl border border-teal-200/80 bg-gradient-to-br from-white to-teal-50/60 px-2.5 py-2 sm:p-4 shadow-xs">
            <div className="flex size-8 sm:size-9 items-center justify-center rounded-xl bg-teal-100 text-teal-700 shrink-0 sm:mb-2">
              <CheckCircle2 className="size-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] sm:text-xs font-semibold text-teal-800/80 leading-tight">{t('kpiCollected')}</p>
              <div className="mt-0.5">
                <span className="text-base sm:text-2xl font-extrabold text-teal-700">৳{data.summary.totalCollected.toLocaleString()}</span>
              </div>
              <div className="hidden sm:block mt-0.5 text-[11px] text-slate-500">
                {t('kpiTotalBilled')}: ৳{data.summary.totalBilled.toLocaleString()}
              </div>
            </div>
          </div>

          {/* Due */}
          <div className="flex items-center gap-2.5 sm:block rounded-2xl border border-rose-200/80 bg-gradient-to-br from-white to-rose-50/60 px-2.5 py-2 sm:p-4 shadow-xs">
            <div className="flex size-8 sm:size-9 items-center justify-center rounded-xl bg-rose-100 text-rose-600 shrink-0 sm:mb-2">
              <AlertCircle className="size-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] sm:text-xs font-semibold text-rose-800/80 leading-tight">{t('kpiOutstandingDue')}</p>
              <div className="mt-0.5">
                <span className="text-base sm:text-2xl font-extrabold text-rose-600">৳{data.summary.totalDue.toLocaleString()}</span>
              </div>
              <div className="hidden sm:block mt-0.5 text-[11px] text-rose-600 font-medium">
                {data.summary.totalDue > 0 ? t('kpiPendingPayments') : t('paidBadge')}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ----------------- Filters & Floor Pills ----------------- */}
      <div className="mt-2.5 sm:mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-indigo-100 pb-2.5 sm:pb-3.5">
        {/* Floor Pills — All 6 fit in 1 row with zero horizontal scroll */}
        <div className="grid grid-cols-6 sm:flex gap-1 sm:gap-1.5">
          {floors.map((floor) => (
            <button
              key={floor.value}
              type="button"
              onClick={() => setSelectedFloor(floor.value)}
              className={`rounded-full px-1 py-1 sm:px-3.5 sm:py-1.5 text-[11px] sm:text-xs font-semibold text-center whitespace-nowrap transition-all ${
                selectedFloor === floor.value
                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-500/25'
                  : 'bg-white border border-indigo-100 text-slate-600 hover:border-indigo-300 hover:bg-indigo-50/50'
              }`}
            >
              {floor.value === 0 ? (
                <>
                  <span className="sm:hidden">{lang === 'bn' ? 'সব' : 'All'}</span>
                  <span className="hidden sm:inline">{t('allFloors')}</span>
                </>
              ) : lang === 'bn' ? (
                `${floor.value} ${t('floorPrefix')}`
              ) : (
                <>
                  <span className="sm:hidden">F{floor.value}</span>
                  <span className="hidden sm:inline">{floor.label}</span>
                </>
              )}
            </button>
          ))}
        </div>

        {/* Search & Quick Status Filters in 1 row on mobile */}
        <div className="flex items-center gap-1.5 w-full sm:w-auto">
          <div className="relative flex-1 sm:flex-initial">
            <Search className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-indigo-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('searchPlaceholder')}
              className="h-8 w-full rounded-full border border-indigo-100 bg-white pl-7 pr-3 text-xs placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none sm:w-56"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="h-8 rounded-full border border-indigo-100 bg-white px-2.5 sm:px-3 text-xs font-semibold text-slate-700 focus:border-indigo-500 focus:outline-none shrink-0"
          >
            <option value="all">{t('allStatuses')}</option>
            <option value="occupied">{t('filterOccupied')}</option>
            <option value="vacant">{t('filterVacant')}</option>
            <option value="needs_reading">{t('filterNeedsReading')}</option>
            <option value="has_due">{t('filterHasDue')}</option>
          </select>
        </div>
      </div>

      {/* ----------------- 26 Compact 2-Column Mobile Room Cards Grid ----------------- */}
      <div className="mt-3 sm:mt-5 grid grid-cols-2 gap-2 sm:gap-3.5 lg:grid-cols-3 xl:grid-cols-4">
        {filteredRooms.map((room) => {
          const isOccupied = room.status === 'occupied'
          const hasReading = room.reading !== null
          const hasBill = room.bill !== null
          const billStatus = room.bill?.status

          return (
            <div
              key={room.roomNumber}
              onClick={() => handleOpenRoom(room)}
              className={`group relative flex flex-col justify-between rounded-2xl sm:rounded-3xl border p-2 sm:p-4 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md cursor-pointer ${
                isOccupied
                  ? room.bill && room.bill.remainingDue > 0
                    ? 'border-rose-200/90 bg-gradient-to-b from-white to-rose-50/35 hover:border-rose-300'
                    : 'border-emerald-200/90 bg-gradient-to-b from-white to-emerald-50/35 hover:border-emerald-300'
                  : 'border-slate-200/80 bg-white hover:border-indigo-200'
              }`}
            >
              {/* Card Header: Room Number + Floor + Status */}
              <div>
                <div className="flex items-start justify-between gap-1.5">
                  <div className="flex items-center gap-2 min-w-0">
                    {/* Renter Photo / Avatar Thumbnail */}
                    {isOccupied && room.resident?.photoUrl ? (
                      <img
                        src={room.resident.photoUrl}
                        alt={room.resident.fullName}
                        loading="lazy"
                        decoding="async"
                        className="size-8 sm:size-10 rounded-xl sm:rounded-2xl object-cover border-2 border-indigo-100 shadow-xs shrink-0"
                      />
                    ) : (
                      <div
                        className={`flex size-8 sm:size-10 items-center justify-center rounded-xl sm:rounded-2xl font-bold text-xs shadow-xs shrink-0 ${
                          isOccupied
                            ? 'bg-gradient-to-br from-indigo-600 to-violet-600 text-white'
                            : 'bg-slate-100 text-slate-600 border border-slate-200'
                        }`}
                      >
                        {formatRoomNumber(room.roomNumber)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <h2 className="text-xs sm:text-sm font-bold text-slate-900 leading-snug">
                        {isOccupied && room.resident?.nickname
                          ? `(${room.resident.nickname} - ${t('roomPrefix')} ${formatRoomNumber(room.roomNumber)})`
                          : `${t('roomPrefix')} ${formatRoomNumber(room.roomNumber)}`}
                      </h2>
                      <p className="text-[10.5px] text-slate-500">
                        {lang === 'bn' ? `${room.floor} ${t('floorPrefix')}` : `Floor ${room.floor}`}
                      </p>
                    </div>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-1.5 sm:px-2.5 py-0.5 text-[10px] sm:text-[11px] font-semibold shrink-0 ${
                      isOccupied
                        ? 'bg-emerald-100/90 text-emerald-800 border border-emerald-200'
                        : 'bg-slate-100 text-slate-500 border border-slate-200'
                    }`}
                  >
                    <span className={`size-1.5 rounded-full ${isOccupied ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                    <span className="hidden sm:inline">{isOccupied ? t('occupied') : t('vacant')}</span>
                  </span>
                </div>

                {/* Resident Details */}
                <div className="mt-1.5 sm:mt-3 pb-1 sm:pb-2.5 border-b border-slate-100">
                  {isOccupied && room.resident ? (
                    <div>
                      <p className="text-xs font-semibold text-slate-800 leading-snug">{getResidentName(lang, room.resident)}</p>
                      <div className="hidden sm:flex items-center justify-between text-[11px] text-slate-500 font-mono mt-0.5">
                        <PhoneActions phone={room.resident.phone} compact />
                        {room.resident.nidNumber ? (
                          <span className="text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                            NID: {room.resident.nidNumber}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] sm:text-xs text-slate-400">{t('noResident')}</p>
                      <span className="hidden sm:inline text-[11px] font-semibold text-indigo-600 group-hover:underline">
                        {t('addRenterCta')}
                      </span>
                    </div>
                  )}
                </div>

                {/* Compact Vital Metrics — Rent Left, Electricity (unit/bill) Right on Mobile */}
                <div className="mt-1.5 sm:mt-2.5 grid grid-cols-[auto_1fr] sm:grid-cols-1 gap-1 sm:gap-1.5">
                  {/* Rent */}
                  <div className="flex items-center justify-between gap-1 rounded-lg sm:rounded-xl bg-indigo-50/60 border border-indigo-100/80 px-1.5 sm:px-2 py-0.5 sm:py-1 text-[10.5px] sm:text-xs">
                    <span className="flex items-center gap-1 font-semibold text-indigo-900">
                      <Home className="size-3 text-indigo-500 shrink-0" />
                      <span className="hidden sm:inline">{lang === 'bn' ? 'ভাড়া' : 'Rent'}</span>
                    </span>
                    <span className="font-bold text-slate-900 shrink-0">
                      {room.monthlyRent ? `৳${room.monthlyRent.toLocaleString()}` : '—'}
                    </span>
                  </div>

                  {/* Electricity */}
                  <div className="flex items-center justify-between gap-1 rounded-lg sm:rounded-xl bg-amber-50/70 border border-amber-100/80 px-1.5 sm:px-2 py-0.5 sm:py-1 text-[10.5px] sm:text-xs min-w-0">
                    <span className="flex items-center gap-1 font-semibold text-amber-900 shrink-0">
                      <Zap className="size-3 text-amber-500 shrink-0" />
                      <span className="hidden sm:inline">{t('electricityLabel')}</span>
                    </span>
                    {hasReading ? (
                      <span className="font-bold text-slate-900 truncate">
                        {room.reading?.consumption}u
                        {room.electricityAllocation ? (
                          <span className="text-amber-700 font-semibold">
                            /{room.electricityAllocation.finalElectricityAmount}
                          </span>
                        ) : null}
                      </span>
                    ) : isOccupied ? (
                      <span className="text-[10px] sm:text-[11px] font-semibold text-amber-700 shrink-0">
                        {t('filterNeedsReading')}
                      </span>
                    ) : (
                      <span className="text-[10.5px] text-slate-400 shrink-0">0u</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Bottom Card Footer: Total Bill & Status */}
              <div className="mt-1.5 sm:mt-3 pt-1 sm:pt-2.5 border-t border-slate-100">
                <div className="flex items-center justify-between gap-1">
                  <div>
                    <span className="hidden sm:block text-[10px] uppercase font-bold tracking-wider text-slate-400">
                      {selectedMonth} {t('billLabel')}
                    </span>
                    <div className="text-xs sm:text-base font-extrabold text-slate-900">
                      {hasBill ? `৳${room.bill?.totalPayable.toLocaleString()}` : t('unbilled')}
                    </div>
                  </div>

                  {/* Status Pill */}
                  {hasBill ? (
                    billStatus === 'paid' ? (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] sm:text-xs font-bold text-emerald-800 shrink-0">
                        <Check className="size-2.5 sm:size-3 stroke-[3]" /> {t('paidBadge')}
                      </span>
                    ) : billStatus === 'partially_paid' ? (
                      <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[10px] sm:text-xs font-bold text-amber-800 shrink-0">
                        ৳{room.bill?.remainingDue.toLocaleString()}
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full bg-rose-100 px-2 py-0.5 text-[10px] sm:text-xs font-bold text-rose-700 shrink-0">
                        ৳{room.bill?.remainingDue.toLocaleString()}
                      </span>
                    )
                  ) : null}
                </div>

                {/* Desktop Prompt */}
                <div className="hidden sm:flex mt-2.5 items-center justify-between text-xs font-semibold text-indigo-700 group-hover:text-indigo-900 transition">
                  <span className="text-[11px] text-slate-500 group-hover:text-indigo-700">
                    {t('quickBillsReadings')}
                  </span>
                  <div className="flex size-6 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white transition">
                    <ArrowRight className="size-3" />
                  </div>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* ----------------- Slide-Over Drawer / Quick Action Modal ----------------- */}
      {activeRoom && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-end bg-slate-950/40 backdrop-blur-xs p-0 transition-opacity"
          onClick={() => setActiveRoom(null)}
        >
          <div
            className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl animate-in slide-in-from-right duration-200 sm:rounded-l-3xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className="flex items-start justify-between border-b border-slate-200/80 bg-[#fbfbfc] p-3.5 sm:p-6">
              <div>
                <div className="flex items-center gap-2 sm:gap-2.5">
                  {activeRoom.resident?.photoUrl ? (
                    <img
                      src={activeRoom.resident.photoUrl}
                      alt={activeRoom.resident.fullName}
                      className="size-9 sm:size-10 rounded-2xl object-cover border border-slate-200 shadow-xs"
                    />
                  ) : (
                    <div className="flex size-9 sm:size-10 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-xs font-bold text-white shadow-sm">
                      {formatRoomNumber(activeRoom.roomNumber)}
                    </div>
                  )}
                  <div>
                    <h3 className="text-base sm:text-xl font-bold text-slate-900">
                      {getResidentNickname(lang, activeRoom.resident)
                        ? `(${getResidentNickname(lang, activeRoom.resident)} - ${lang === 'bn' ? 'রুম' : 'Room'} ${formatRoomNumber(activeRoom.roomNumber)})`
                        : `${lang === 'bn' ? 'রুম' : 'Room'} ${formatRoomNumber(activeRoom.roomNumber)}`}
                    </h3>
                    <p className="text-[11px] sm:text-xs text-slate-500 truncate max-w-[170px] sm:max-w-none">
                      {lang === 'bn' ? `${activeRoom.floor} তলা` : `Floor ${activeRoom.floor}`} ·{' '}
                      {activeRoom.resident
                        ? getResidentName(lang, activeRoom.resident)
                        : lang === 'bn'
                          ? 'খালি রুম'
                          : 'Vacant Room'}
                    </p>
                  </div>
                  <span
                    className={`ml-1.5 rounded-full px-2 py-0.5 text-[10px] sm:text-xs font-semibold shrink-0 ${
                      activeRoom.status === 'occupied'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {activeRoom.status === 'occupied'
                      ? lang === 'bn'
                        ? 'ভাড়া আছে'
                        : 'Occupied'
                      : lang === 'bn'
                        ? 'খালি'
                        : 'Vacant'}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={closeRoomDrawer}
                className="rounded-full p-1.5 sm:p-2 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700 transition"
              >
                <X className="size-4 sm:size-5" />
              </button>
            </div>

            {/* Quick Action Navigation Tabs */}
            <div className="flex items-center gap-1 border-b border-slate-100 bg-white px-3 sm:px-6 py-2 overflow-x-auto scrollbar-none [scrollbar-width:none] [-ms-overflow-style:none]">
              <button
                type="button"
                onClick={() => {
                  setDrawerTab('renter')
                  setPaymentMessage(null)
                }}
                className={`flex items-center gap-1.5 rounded-full px-2.5 sm:px-3.5 py-1 sm:py-1.5 text-xs font-semibold whitespace-nowrap transition ${
                  drawerTab === 'renter'
                    ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-500/25'
                    : 'text-slate-600 hover:bg-indigo-50 hover:text-indigo-700'
                }`}
              >
                <User className="size-3.5" /> {t('tabRenter')}
              </button>

              <button
                type="button"
                onClick={() => {
                  setDrawerTab('rent')
                  setPayAmount('')
                  setPaymentMessage(null)
                  setDrawerRemainingAction('due')
                }}
                className={`flex items-center gap-1.5 rounded-full px-2.5 sm:px-3.5 py-1 sm:py-1.5 text-xs font-semibold whitespace-nowrap transition ${
                  drawerTab === 'rent'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Banknote className="size-3.5" /> {lang === 'bn' ? 'ভাড়া' : 'Rent'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setDrawerTab('electricity')
                  setPayAmount('')
                  setPaymentMessage(null)
                  setDrawerRemainingAction('due')
                }}
                className={`flex items-center gap-1.5 rounded-full px-2.5 sm:px-3.5 py-1 sm:py-1.5 text-xs font-semibold whitespace-nowrap transition ${
                  drawerTab === 'electricity'
                    ? 'bg-amber-500 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Zap className="size-3.5" /> {t('tabElectricity')}
              </button>

              <button
                type="button"
                onClick={() => {
                  setDrawerTab('wifi')
                  setPayAmount('')
                  setPaymentMessage(null)
                  setDrawerRemainingAction('due')
                }}
                className={`flex items-center gap-1.5 rounded-full px-2.5 sm:px-3.5 py-1 sm:py-1.5 text-xs font-semibold whitespace-nowrap transition ${
                  drawerTab === 'wifi'
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Wifi className="size-3.5" /> {lang === 'bn' ? 'ওয়াইফাই' : 'WiFi'}
              </button>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto p-3.5 sm:p-6 space-y-5 sm:space-y-6">
              {/* TAB 0: RENTER PROFILE & DOCUMENTS */}
              {drawerTab === 'renter' && (
                <div className="space-y-6">
                  {/* If Room is Occupied: Show Current Renter Profile & Documents */}
                  {activeRoom.status === 'occupied' && activeRoom.resident ? (
                    <div className="space-y-5">
                      <div className="rounded-3xl border border-slate-200/80 bg-slate-50/50 p-5">
                        <div className="flex items-start gap-4">
                          {activeRoom.resident.photoUrl ? (
                            <button
                              type="button"
                              onClick={() =>
                                setLightboxImage({
                                  src: activeRoom.resident!.photoUrl,
                                  title: getResidentName(lang, activeRoom.resident),
                                })
                              }
                              className="group relative shrink-0 overflow-hidden rounded-2xl border-2 border-white shadow-md focus:outline-none"
                            >
                              <img
                                src={activeRoom.resident.photoUrl}
                                alt={getResidentName(lang, activeRoom.resident)}
                                className="size-20 object-cover transition group-hover:scale-105"
                              />
                            </button>
                          ) : (
                            <div className="flex size-20 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white font-bold text-xl shadow-sm">
                              {activeRoom.resident.fullName.charAt(0)}
                            </div>
                          )}
                          <div className="flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <h4 className="text-base font-bold text-slate-900">
                                {getResidentName(lang, activeRoom.resident)}
                              </h4>
                              {getResidentNickname(lang, activeRoom.resident) && (
                                <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                                  {getResidentNickname(lang, activeRoom.resident)}
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5">
                              <PhoneActions phone={activeRoom.resident.phone} />
                            </div>
                            {(activeRoom.resident.partnerName || activeRoom.resident.partnerPhone) && (
                              <div className="mt-1.5 pt-1.5 border-t border-slate-200/70 space-y-0.5">
                                {activeRoom.resident.partnerName && (
                                  <p className="text-[11px] text-slate-600">
                                    <span className="text-slate-400">{lang === 'bn' ? 'স্বামী/স্ত্রী:' : 'Spouse:'}</span>{' '}
                                    <span className="font-semibold text-slate-800">
                                      {pickLocalized(lang, activeRoom.resident.partnerName, activeRoom.resident.en?.spouseName)}
                                    </span>
                                  </p>
                                )}
                                {activeRoom.resident.partnerPhone && (
                                  <PhoneActions phone={activeRoom.resident.partnerPhone} compact />
                                )}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="mt-3 grid grid-cols-2 gap-2">
                          <a
                            href={`tel:${(activeRoom.resident.phone || '').replace(/[^\d+]/g, '')}`}
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 transition shadow-xs"
                          >
                            <Phone className="size-3.5 shrink-0" />
                            <span>{lang === 'bn' ? 'কল করুন' : 'Call Now'}</span>
                          </a>
                          {(() => {
                            const rentDue = activeRoom.bill
                              ? Math.max(0, activeRoom.bill.monthlyRent - (activeRoom.bill.rentPaid ?? 0))
                              : activeRoom.monthlyRent ?? 0
                            const elecDue = activeRoom.bill
                              ? Math.max(0, activeRoom.bill.totalElectricity - (activeRoom.bill.electricityPaid ?? 0))
                              : activeRoom.electricityAllocation?.finalElectricityAmount ?? 0
                            const wifiDue = activeRoom.wifi?.remainingDue ?? 0
                            const totalSlipDue = Math.ceil(rentDue + elecDue + wifiDue)
                            const waUrl =
                              totalSlipDue > 0
                                ? buildWhatsAppBillUrl({
                                    phone: activeRoom.resident.phone,
                                    name:
                                      getResidentNickname(lang, activeRoom.resident) ||
                                      getResidentName(lang, activeRoom.resident),
                                    roomNumber: activeRoom.roomNumber,
                                    billingMonth: selectedMonth,
                                    rentDue,
                                    electricityDue: elecDue,
                                    electricityUnits:
                                      activeRoom.bill?.electricityUnits ??
                                      activeRoom.reading?.consumption ??
                                      0,
                                    wifiDue,
                                    totalDue: totalSlipDue,
                                    lang,
                                  })
                                : null
                            return waUrl ? (
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center justify-center gap-1 rounded-xl border border-sky-200 bg-sky-50 px-2.5 py-2 text-xs font-bold text-sky-700 hover:bg-sky-100 transition"
                              >
                                <span>{lang === 'bn' ? 'বিল পাঠান' : 'Send Bill'}</span>
                              </a>
                            ) : null
                          })()}
                          <Link
                            href={`/residents/${activeRoom.resident._id}`}
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white hover:bg-indigo-700 transition shadow-xs"
                          >
                            {lang === 'bn' ? 'সম্পূর্ণ প্রোফাইল →' : 'Full Profile →'}
                          </Link>
                        </div>

                        {/* Additional Renter Details */}
                        <div className="mt-4 pt-4 border-t border-slate-200/60 grid grid-cols-2 gap-3 text-xs">
                          <div className="space-y-2.5">
                            <div>
                              <span className="text-slate-400 block text-[10px] uppercase font-bold tracking-wider">
                                {lang === 'bn' ? 'এনআইডি (NID)' : 'NID Number'}
                              </span>
                              <span className="font-semibold text-slate-800 font-mono">
                                {activeRoom.resident.nidNumber || (lang === 'bn' ? 'নেই' : 'None')}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-400 block text-[10px] uppercase font-bold tracking-wider">
                                {lang === 'bn' ? 'ওঠার তারিখ' : 'Move-in Date'}
                              </span>
                              <span className="font-semibold text-slate-800 font-mono">
                                {activeRoom.resident.moveInDate || (lang === 'bn' ? 'নেই' : 'None')}
                              </span>
                            </div>
                            {activeRoom.resident.partnerNid && (
                              <div>
                                <span className="text-slate-400 block text-[10px] uppercase font-bold tracking-wider">
                                  {lang === 'bn' ? 'স্বামী/স্ত্রীর এনআইডি' : 'Spouse NID'}
                                </span>
                                <span className="font-semibold text-slate-800 font-mono">
                                  {activeRoom.resident.partnerNid}
                                </span>
                              </div>
                            )}
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[10px] uppercase font-bold tracking-wider">
                              {lang === 'bn' ? 'স্থায়ী ঠিকানা' : 'Permanent Address'}
                            </span>
                            <span className="font-semibold text-slate-800 break-words block">
                              {pickLocalized(lang, activeRoom.resident.permanentAddress, activeRoom.resident.en?.permanentAddress) || (lang === 'bn' ? 'দেওয়া হয়নি' : 'None provided')}
                            </span>
                          </div>
                        </div>

                        {/* Document Previews (NID Front & Back) */}
                        <div className="mt-4 pt-4 border-t border-slate-200/60">
                          <span className="text-slate-500 block text-xs font-bold mb-2">
                            {lang === 'bn' ? 'আপলোড করা ডকুমেন্ট' : 'Uploaded Documents'}
                          </span>
                          <div className="grid grid-cols-2 gap-3">
                            <div>
                              <p className="text-[10px] text-slate-400 mb-1">
                                {lang === 'bn' ? 'NID (সামনে)' : 'NID Front'}
                              </p>
                              {activeRoom.resident.nidFrontUrl ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setLightboxImage({
                                      src: activeRoom.resident!.nidFrontUrl,
                                      title: lang === 'bn' ? 'NID (সামনে)' : 'NID Front',
                                    })
                                  }
                                  className="group relative block w-full overflow-hidden rounded-xl border border-slate-200 bg-white"
                                >
                                  <img
                                    src={activeRoom.resident.nidFrontUrl}
                                    alt="NID Front"
                                    className="h-24 w-full object-cover group-hover:scale-105 transition"
                                  />
                                </button>
                              ) : (
                                <div className="flex h-20 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-white text-xs text-slate-400">
                                  {lang === 'bn' ? 'ছবি নেই' : 'No NID Front'}
                                </div>
                              )}
                            </div>
                            <div>
                              <p className="text-[10px] text-slate-400 mb-1">
                                {lang === 'bn' ? 'NID (পেছনে)' : 'NID Back'}
                              </p>
                              {activeRoom.resident.nidBackUrl ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setLightboxImage({
                                      src: activeRoom.resident!.nidBackUrl,
                                      title: lang === 'bn' ? 'NID (পেছনে)' : 'NID Back',
                                    })
                                  }
                                  className="group relative block w-full overflow-hidden rounded-xl border border-slate-200 bg-white"
                                >
                                  <img
                                    src={activeRoom.resident.nidBackUrl}
                                    alt="NID Back"
                                    className="h-24 w-full object-cover group-hover:scale-105 transition"
                                  />
                                </button>
                              ) : (
                                <div className="flex h-20 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-white text-xs text-slate-400">
                                  {lang === 'bn' ? 'ছবি নেই' : 'No NID Back'}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Room Tenancy & Shift History if any */}
                        {Array.isArray(activeRoom.resident.roomHistory) &&
                          activeRoom.resident.roomHistory.length > 0 && (
                            <div className="mt-4 rounded-2xl border border-slate-200/70 bg-slate-50/60 p-3.5">
                              <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider block mb-2">
                                Room Shift History
                              </span>
                              <div className="space-y-1.5 text-xs text-slate-600">
                                {activeRoom.resident.roomHistory.map((h, i) => (
                                  <div
                                    key={i}
                                    className="flex items-center justify-between py-1 border-b border-slate-200/50 last:border-0"
                                  >
                                    <span className="font-semibold text-slate-800">
                                      Room {formatRoomNumber(h.roomNumber)} (Floor {h.floor})
                                    </span>
                                    <span className="font-mono text-[11px] text-slate-400">
                                      {h.fromDate} → {h.toDate || 'Present'}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                        {/* Room Shift Form Modal / Section */}
                        {showShiftModal && (
                          <div className="mt-4 rounded-2xl border border-indigo-200 bg-indigo-50/60 p-4 space-y-3">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-900">
                                <RefreshCw className="size-3.5 text-indigo-600" />
                                <span>Shift Renter to Another Room</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => setShowShiftModal(false)}
                                className="text-xs text-slate-400 hover:text-slate-600"
                              >
                                Cancel
                              </button>
                            </div>

                            <p className="text-[11px] text-indigo-700/80 leading-relaxed">
                              Move {activeRoom.resident.fullName} to a vacant room. All unpaid dues (including past electricity bills arriving 1 month late) automatically carry forward to the new room.
                            </p>

                            <form onSubmit={handleShiftRoom} className="space-y-3 pt-1">
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                                  Destination Room *
                                </label>
                                <select
                                  required
                                  value={shiftTargetRoomId}
                                  onChange={(e) => {
                                    setShiftTargetRoomId(e.target.value)
                                    const target = data?.rooms.find((r) => r._id === e.target.value)
                                    if (target?.monthlyRent) {
                                      setShiftRent(String(target.monthlyRent))
                                    }
                                  }}
                                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-slate-950 focus:outline-none"
                                >
                                  <option value="">-- Choose Vacant Room --</option>
                                  {data?.rooms
                                    .filter((r) => r.status === 'vacant' && r._id !== activeRoom._id)
                                    .map((r) => (
                                      <option key={r._id} value={r._id}>
                                        Room {formatRoomNumber(r.roomNumber)} (Floor {r.floor}) — ৳
                                        {r.monthlyRent ? r.monthlyRent.toLocaleString() : 'N/A'}/mo
                                      </option>
                                    ))}
                                </select>
                              </div>

                              <div className="grid grid-cols-2 gap-3">
                                <div>
                                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                                    Effective Shift Date *
                                  </label>
                                  <input
                                    type="date"
                                    required
                                    value={shiftDate}
                                    onChange={(e) => setShiftDate(e.target.value)}
                                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-slate-950 focus:outline-none"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                                    New Monthly Rent (৳)
                                  </label>
                                  <input
                                    type="number"
                                    min="0"
                                    value={shiftRent}
                                    onChange={(e) => setShiftRent(e.target.value)}
                                    placeholder="Keep or override rent"
                                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-slate-950 focus:outline-none"
                                  />
                                </div>
                              </div>

                              <div>
                                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                                  Shift Reason / Note
                                </label>
                                <input
                                  type="text"
                                  value={shiftNotes}
                                  onChange={(e) => setShiftNotes(e.target.value)}
                                  placeholder="e.g. Shifted to larger room"
                                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-slate-950 focus:outline-none"
                                />
                              </div>

                              {shiftMessage && (
                                <div
                                  className={`rounded-xl p-2.5 text-xs font-medium ${
                                    shiftMessage.isError
                                      ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                      : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  }`}
                                >
                                  {shiftMessage.text}
                                </div>
                              )}

                              <button
                                type="submit"
                                disabled={shiftingResident || !shiftTargetRoomId}
                                className="w-full rounded-xl bg-indigo-600 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 transition disabled:opacity-50"
                              >
                                {shiftingResident ? 'Shifting Renter...' : 'Confirm Room Shift & Transfer Dues'}
                              </button>
                            </form>
                          </div>
                        )}

                      </div>
                    </div>
                  ) : (
                    /* If Room is Vacant: Direct link to the unified Add Resident form with this room pre-selected */
                    <div className="rounded-2xl border border-dashed border-indigo-200 bg-indigo-50/40 p-5 text-center space-y-3">
                      <div className="mx-auto flex size-11 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-600">
                        <UserPlus className="size-5" />
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-slate-900">
                          {lang === 'bn'
                            ? `রুম ${formatRoomNumber(activeRoom.roomNumber)} বর্তমানে খালি আছে`
                            : `Room ${formatRoomNumber(activeRoom.roomNumber)} is currently vacant`}
                        </h4>
                        <p className="mt-1 text-xs text-slate-500">
                          {lang === 'bn'
                            ? 'নতুন ভাড়াটিয়া যোগ করতে নিচের বাটনে ক্লিক করুন (NID/জন্ম নিবন্ধন স্ক্যানসহ)।'
                            : 'Add a new resident for this room using the main resident form.'}
                        </p>
                      </div>
                      <Link
                        href={`/residents?addRoom=${activeRoom._id}`}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm hover:from-indigo-700 hover:to-violet-700 transition"
                      >
                        <UserPlus className="size-4" />
                        {lang === 'bn' ? 'নতুন ভাড়াটিয়া যোগ করুন' : 'Add New Resident'}
                      </Link>
                    </div>
                  )}

                  {/* Room Past Renters History */}
                  <div className="pt-4 border-t border-slate-100">
                    <div className="flex items-center gap-2 mb-3">
                      <History className="size-4 text-slate-400" />
                      <h5 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                        {lang === 'bn'
                          ? `আগের ভাড়াটিয়াদের ইতিহাস (${activeRoom.pastResidents?.length || 0})`
                          : `Past Renters History (${activeRoom.pastResidents?.length || 0})`}
                      </h5>
                    </div>

                    {activeRoom.pastResidents && activeRoom.pastResidents.length > 0 ? (
                      <div className="space-y-2.5">
                        {activeRoom.pastResidents.map((pr) => (
                          <div
                            key={pr._id}
                            className="flex items-center justify-between rounded-2xl border border-slate-200/70 bg-white p-3 text-xs"
                          >
                            <div className="flex items-center gap-3">
                              {pr.photoUrl ? (
                                <img
                                  src={pr.photoUrl}
                                  alt={pr.fullName}
                                  className="size-10 rounded-xl object-cover border border-slate-200"
                                />
                              ) : (
                                <div className="flex size-10 items-center justify-center rounded-xl bg-slate-100 text-slate-600 font-bold">
                                  {pr.fullName.charAt(0)}
                                </div>
                              )}
                              <div>
                                <p className="font-bold text-slate-800">{getResidentName(lang, pr)}</p>
                                <PhoneActions phone={pr.phone} compact />
                              </div>
                            </div>
                            <div className="text-right text-[11px] text-slate-500">
                              <span className="rounded bg-slate-100 px-1.5 py-0.5">
                                {lang === 'bn' ? 'ছেড়ে দিয়েছে' : 'Vacated'}
                              </span>
                              <p className="mt-1 text-[10px] text-slate-400 font-mono">
                                {pr.moveInDate} → {pr.moveOutDate || (lang === 'bn' ? 'ছেড়ে দিয়েছে' : 'Vacated')}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400 italic">
                        {lang === 'bn'
                          ? 'এই রুমে আগের কোনো ভাড়াটিয়ার রেকর্ড নেই।'
                          : 'No previous renters on record for this room.'}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* TABS 1-3: COMPACT RENT / ELECTRICITY / WIFI DETAILS & COLLECTION */}
              {(drawerTab === 'rent' || drawerTab === 'electricity' || drawerTab === 'wifi') && (() => {
                const isRent = drawerTab === 'rent'
                const isElec = drawerTab === 'electricity'
                const isWifi = drawerTab === 'wifi'

                if (!activeRoom.resident) {
                  return (
                    <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center text-xs text-slate-500">
                      {lang === 'bn' ? 'এই রুমটি বর্তমানে খালি আছে।' : 'This room is currently vacant.'}
                    </div>
                  )
                }

                if (isWifi && !activeRoom.wifi?.hasConfig) {
                  return (
                    <div className="rounded-2xl border border-dashed border-sky-200 bg-sky-50/40 p-5 text-center space-y-3">
                      <Wifi className="mx-auto size-6 text-sky-500" />
                      <p className="text-xs font-semibold text-slate-700">
                        {lang === 'bn'
                          ? 'এই রুমে এখনো কোনো ওয়াইফাই সংযোগ যোগ করা হয়নি।'
                          : 'No WiFi subscription is configured for this room.'}
                      </p>
                      <Link
                        href="/wifi"
                        className="inline-flex items-center justify-center rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white hover:bg-sky-700 transition"
                      >
                        {lang === 'bn' ? 'ওয়াইফাই পেজে যান →' : 'Go to WiFi Page →'}
                      </Link>
                    </div>
                  )
                }

                const thisMonthBill = isRent
                  ? activeRoom.bill?.monthlyRent ?? activeRoom.monthlyRent ?? 0
                  : isElec
                    ? activeRoom.bill?.totalElectricity ?? activeRoom.electricityAllocation?.finalElectricityAmount ?? 0
                    : activeRoom.wifi?.monthlyCharge ?? 0

                const prevDue = isRent
                  ? activeRoom.bill?.previousRentDue ?? 0
                  : isElec
                    ? activeRoom.bill?.previousElectricityDue ?? 0
                    : activeRoom.wifi?.previousDue ?? 0

                const paidThisMonth = isRent
                  ? activeRoom.bill?.rentPaid ?? 0
                  : isElec
                    ? activeRoom.bill?.electricityPaid ?? 0
                    : activeRoom.wifi?.paidThisMonth ?? 0

                const totalDue = isWifi
                  ? activeRoom.wifi?.remainingDue ?? Math.max(0, thisMonthBill + prevDue - paidThisMonth)
                  : Math.max(0, thisMonthBill + prevDue - paidThisMonth)

                const numPay = Number(payAmount)
                const showPartialAction = numPay > 0 && totalDue > 0 && numPay < totalDue

                const accent = isRent
                  ? {
                      box: 'border-emerald-200/80 bg-emerald-50/40',
                      title: 'text-emerald-900',
                      btn: 'bg-emerald-600 hover:bg-emerald-700',
                    }
                  : isElec
                    ? {
                        box: 'border-amber-200/80 bg-amber-50/40',
                        title: 'text-amber-900',
                        btn: 'bg-amber-500 hover:bg-amber-600',
                      }
                    : {
                        box: 'border-sky-200/80 bg-sky-50/40',
                        title: 'text-sky-900',
                        btn: 'bg-sky-600 hover:bg-sky-700',
                      }

                const units = activeRoom.bill?.electricityUnits ?? activeRoom.reading?.consumption ?? 0

                return (
                  <div className="space-y-3.5">
                    {/* Compact Breakdown Card */}
                    <div className={`rounded-2xl border p-3.5 space-y-2.5 ${accent.box}`}>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className={`font-bold ${accent.title}`}>
                          {isRent
                            ? lang === 'bn'
                              ? `মাসিক ভাড়া (${selectedMonth})`
                              : `Monthly Rent (${selectedMonth})`
                            : isElec
                              ? lang === 'bn'
                                ? `বিদ্যুৎ বিল (${selectedMonth})`
                                : `Electricity Bill (${selectedMonth})`
                              : lang === 'bn'
                                ? `ওয়াইফাই বিল (${selectedMonth})`
                                : `WiFi Bill (${selectedMonth})`}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            totalDue <= 0
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-rose-100 text-rose-700'
                          }`}
                        >
                          {totalDue <= 0
                            ? lang === 'bn'
                              ? 'পরিশোধিত'
                              : 'Paid'
                            : lang === 'bn'
                              ? 'বকেয়া আছে'
                              : 'Due'}
                        </span>
                      </div>

                      {isElec && (
                        <div className="flex items-center justify-between rounded-xl bg-white/90 border border-amber-200/60 px-3 py-2 text-xs">
                          <span className="text-slate-600 font-medium">
                            {lang === 'bn' ? 'ব্যবহৃত ইউনিট' : 'Units Used'}
                            {activeRoom.reading ? (
                              <span className="ml-1.5 text-[10px] text-slate-400 font-mono">
                                ({activeRoom.reading.previousReading} → {activeRoom.reading.currentReading})
                              </span>
                            ) : null}
                          </span>
                          <span className="font-extrabold text-amber-800">{units} kWh</span>
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="rounded-xl bg-white/90 border border-slate-200/60 px-2.5 py-2">
                          <span className="block text-[10px] text-slate-500">
                            {isRent
                              ? lang === 'bn'
                                ? 'প্রতি মাসের ভাড়া'
                                : 'Monthly Rent'
                              : isElec
                                ? lang === 'bn'
                                  ? 'এই মাসের বিল'
                                  : 'Month Bill'
                                : lang === 'bn'
                                  ? 'প্রতি মাসের বিল'
                                  : 'Monthly WiFi'}
                          </span>
                          <span className="font-bold text-slate-900">৳{thisMonthBill.toLocaleString()}</span>
                        </div>
                        <div className="rounded-xl bg-white/90 border border-slate-200/60 px-2.5 py-2">
                          <span className="block text-[10px] text-slate-500">
                            {lang === 'bn' ? 'আগের বকেয়া' : 'Previous Due'}
                          </span>
                          <span className="font-bold text-amber-700">৳{prevDue.toLocaleString()}</span>
                        </div>
                        <div className="rounded-xl bg-white/90 border border-slate-200/60 px-2.5 py-2">
                          <span className="block text-[10px] text-slate-500">
                            {lang === 'bn' ? 'এই মাসে জমা' : 'Paid'}
                          </span>
                          <span className="font-bold text-emerald-700">৳{paidThisMonth.toLocaleString()}</span>
                        </div>
                        <div className="rounded-xl bg-white/90 border border-slate-200/60 px-2.5 py-2">
                          <span className="block text-[10px] text-slate-500">
                            {lang === 'bn' ? 'মোট বকেয়া' : 'Total Due'}
                          </span>
                          <span className="font-extrabold text-rose-600">৳{totalDue.toLocaleString()}</span>
                        </div>
                      </div>
                    </div>

                    {/* Ultra-Compact Collection Form */}
                    <form onSubmit={(e) => handleDrawerCollect(e, drawerTab)} className="space-y-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-slate-700">
                          {isRent
                            ? lang === 'bn'
                              ? 'ভাড়া আদায় (৳)'
                              : 'Collect Rent (৳)'
                            : isElec
                              ? lang === 'bn'
                                ? 'বিদ্যুৎ বিল আদায় (৳)'
                                : 'Collect Electricity (৳)'
                              : lang === 'bn'
                                ? 'ওয়াইফাই বিল আদায় (৳)'
                                : 'Collect WiFi (৳)'}
                        </span>
                        {totalDue > 0 ? (
                          <button
                            type="button"
                            onClick={() => setPayAmount(String(totalDue))}
                            className="font-semibold text-indigo-600 hover:underline"
                          >
                            {lang === 'bn' ? `পূর্ণ: ৳${totalDue.toLocaleString()}` : `Full: ৳${totalDue.toLocaleString()}`}
                          </button>
                        ) : (
                          <span className="text-[10px] font-medium text-emerald-700">
                            {lang === 'bn' ? 'অগ্রিম জমাও করা যাবে' : 'Advance accepted'}
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-[1fr_112px] gap-1.5">
                        <div className="relative">
                          <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-2.5 text-xs font-bold text-slate-400">
                            ৳
                          </span>
                          <input
                            type="number"
                            min="1"
                            step="1"
                            required
                            value={payAmount}
                            onChange={(e) => setPayAmount(e.target.value)}
                            placeholder="0"
                            className="h-8.5 w-full rounded-xl border border-slate-300 bg-white pl-6 pr-2.5 text-sm font-bold text-slate-900 focus:border-indigo-500 focus:outline-none"
                          />
                        </div>
                        <select
                          value={payMethod}
                          onChange={(e) => setPayMethod(e.target.value as typeof payMethod)}
                          className="h-8.5 rounded-xl border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none"
                        >
                          <option value="cash">{lang === 'bn' ? 'নগদ' : 'Cash'}</option>
                          <option value="bkash">{lang === 'bn' ? 'বিকাশ' : 'bKash'}</option>
                          <option value="nagad">{lang === 'bn' ? 'নগদ অ্যাপ' : 'Nagad'}</option>
                          <option value="bank_transfer">{lang === 'bn' ? 'ব্যাংক' : 'Bank'}</option>
                        </select>
                      </div>

                      {numPay > totalDue && (
                        <p className="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[10.5px] font-semibold text-emerald-700">
                          {lang === 'bn'
                            ? `অতিরিক্ত ৳${(numPay - totalDue).toLocaleString()} অগ্রিম হিসেবে জমা হবে।`
                            : `Extra ৳${(numPay - totalDue).toLocaleString()} will be saved as advance.`}
                        </p>
                      )}

                      {showPartialAction && (
                        <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-2.5 py-1.5">
                          <span className="text-[10.5px] font-semibold text-amber-900 truncate">
                            {lang === 'bn'
                              ? `বাকি ৳${(totalDue - numPay).toLocaleString()}:`
                              : `Left ৳${(totalDue - numPay).toLocaleString()}:`}
                          </span>
                          <div className="flex gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => setDrawerRemainingAction('due')}
                              className={`rounded-lg border px-2 py-0.5 text-[10.5px] font-bold transition ${
                                drawerRemainingAction === 'due'
                                  ? 'border-amber-600 bg-amber-600 text-white'
                                  : 'border-amber-200 bg-white text-amber-800'
                              }`}
                            >
                              {lang === 'bn' ? 'বকেয়া' : 'Due'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setDrawerRemainingAction('adjustment')}
                              className={`rounded-lg border px-2 py-0.5 text-[10.5px] font-bold transition ${
                                drawerRemainingAction === 'adjustment'
                                  ? 'border-emerald-600 bg-emerald-600 text-white'
                                  : 'border-slate-200 bg-white text-slate-700'
                              }`}
                            >
                              {lang === 'bn' ? 'ডিসকাউন্ট' : 'Adj'}
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          type="date"
                          value={payDate}
                          onChange={(e) => setPayDate(e.target.value)}
                          className="h-8.5 rounded-xl border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none"
                        />
                        <input
                          type="text"
                          value={payRef}
                          onChange={(e) => setPayRef(e.target.value)}
                          placeholder={lang === 'bn' ? 'নোট / রেফারেন্স' : 'Note / Ref'}
                          className="h-8.5 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                        />
                      </div>

                      {paymentMessage && (
                        <div
                          className={`rounded-xl px-2.5 py-1.5 text-xs font-medium ${
                            paymentMessage.isError
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          }`}
                        >
                          {paymentMessage.text}
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={savingPayment}
                        className={`w-full rounded-xl py-2 text-xs font-bold text-white shadow-xs transition disabled:opacity-50 ${accent.btn}`}
                      >
                        {savingPayment
                          ? lang === 'bn'
                            ? 'সেভ হচ্ছে...'
                            : 'Saving...'
                          : isRent
                            ? lang === 'bn'
                              ? 'ভাড়া জমা নিন'
                              : 'Collect Rent'
                            : isElec
                              ? lang === 'bn'
                                ? 'বিদ্যুৎ বিল জমা নিন'
                                : 'Collect Electricity Bill'
                              : lang === 'bn'
                                ? 'ওয়াইফাই বিল জমা নিন'
                                : 'Collect WiFi Bill'}
                      </button>
                    </form>

                    {/* Individual Area Month-by-Month Payment History (last 3 -> +20 -> +20) */}
                    {activeRoom.resident && (
                      <div className="pt-2 border-t border-slate-100 space-y-1.5">
                        <p className="text-[11px] font-bold text-slate-700">
                          {isRent
                            ? lang === 'bn'
                              ? 'মাসভিত্তিক ভাড়ার হিসাব'
                              : 'Monthly Rent History'
                            : isElec
                              ? lang === 'bn'
                                ? 'মাসভিত্তিক বিদ্যুৎ হিসাব'
                                : 'Monthly Electricity History'
                              : lang === 'bn'
                                ? 'মাসভিত্তিক ওয়াইফাই হিসাব'
                                : 'Monthly WiFi History'}
                        </p>
                        <MonthlyLedgerList
                          residentId={activeRoom.resident._id}
                          wifiSubscriberId={activeRoom.wifi?.subscriberId}
                          area={drawerTab}
                          refreshKey={ledgerTick}
                          compact
                        />
                      </div>
                    )}
                  </div>
                )
              })()}
            </div>
          </div>
        </div>
      )}
      {quickAction && data && (
        <QuickCollectModal
          mode={quickAction}
          selectedMonth={selectedMonth}
          rooms={data.rooms}
          onClose={() => setQuickAction(null)}
          onCompleted={() => loadDashboard(selectedMonth)}
        />
      )}

      {/* Fullscreen Image Lightbox Modal */}
      {lightboxImage && (
        <div
          role="presentation"
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/85 backdrop-blur-xs p-3 sm:p-6"
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[92vh] max-w-3xl w-full overflow-hidden rounded-2xl bg-white p-2.5 sm:p-3 shadow-2xl"
          >
            <div className="flex items-center justify-between px-1 pb-2">
              <span className="text-xs sm:text-sm font-bold text-slate-800 truncate">{lightboxImage.title}</span>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setLightboxImage(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="size-4" />
              </button>
            </div>
            <img
              src={lightboxImage.src}
              alt={lightboxImage.title}
              className="max-h-[82vh] w-auto max-w-full rounded-xl object-contain mx-auto"
            />
          </div>
        </div>
      )}
    </div>
  )
}
