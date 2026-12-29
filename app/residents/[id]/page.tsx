'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import {
  ArrowLeft,
  ArrowLeftRight,
  Eye,
  Pencil,
  RotateCcw,
  UserRound,
  X,
} from 'lucide-react'
import { useLanguage } from '@/components/language-provider'
import { PageLoadingOverlay } from '@/components/page-loading-overlay'
import { PhoneActions } from '@/components/phone-actions'
import { PhotoUploadField } from '@/components/photo-upload-field'
import { RentersShell } from '@/components/renters-shell'
import { Button } from '@/components/ui/button'
import { getResidentName, getResidentNickname, pickLocalized, type ResidentEnFields } from '@/lib/resident-i18n'
import { formatCurrency, formatRoomNumber } from '@/lib/utils'

type PhotoDoc = {
  url?: string | null
  name?: string | null
  unavailable?: boolean
}

type Resident = {
  _id: string
  fullName: string
  nickname?: string
  en?: ResidentEnFields | null
  spouseName?: string
  partnerNid?: string
  spouseDateOfBirth?: string
  fatherName?: string
  motherName?: string
  phone: string
  alternativePhone?: string
  phoneImei?: string
  nidNumber?: string
  dateOfBirth?: string
  permanentAddress?: string
  profilePhoto?: PhotoDoc | null
  spousePhoto?: PhotoDoc | null
  nidFront?: PhotoDoc | null
  nidBack?: PhotoDoc | null
  monthlyRent: number
  rentPaymentType?: 'running' | 'postpaid'
  wifiCharge?: number
  advanceBalance?: number
  securityDeposit?: number | null
  moveInDate: string
  moveOutDate?: string | null
  status: 'active' | 'inactive'
  roomId?: { _id: string; roomNumber: number; floor: number } | null
}

type PaymentAllocationDetail = {
  targetBillId: string
  billingMonth: string
  category: 'rent' | 'electricity' | 'wifi' | 'otherCharges' | 'previousDue' | 'advance'
  amount: number
}

type BillHistoryItem = {
  _id: string
  billingMonth: string
  totalElectricity: number
  electricityPaid: number
  previousOutstandingBreakdown?: {
    billingMonth: string
    unpaidElectricity?: number
  }[]
  adjustments?: {
    type: 'discount' | 'positive' | 'negative'
    targetCategory?: string
    description: string
    amount: number
    date: string
  }[]
  categoryState?: {
    unpaidElectricity: number
    electricityCap: number
  }
}

type PaymentRecord = {
  _id: string
  billId: string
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
  allocationDetails?: PaymentAllocationDetail[]
  status: 'completed' | 'reversed'
  reversedAt?: string | null
  reversalReason?: string
  createdAt?: string
}

type EditForm = {
  fullName: string
  nickname: string
  spouseName: string
  partnerNid: string
  spouseDateOfBirth: string
  fatherName: string
  motherName: string
  phone: string
  alternativePhone: string
  phoneImei: string
  nidNumber: string
  dateOfBirth: string
  permanentAddress: string
  moveInDate: string
  monthlyRent: string
  rentPaymentType: 'running' | 'postpaid'
  wifiCharge: string
  securityDeposit: string
}

const editFields: [keyof EditForm, string, string][] = [
  ['fullName', 'পূর্ণ নাম *', 'Full name *'],
  ['nickname', 'ডাকনাম', 'Nickname'],
  ['phone', 'মোবাইল নাম্বার *', 'Phone number *'],
  ['phoneImei', 'ফোন IMEI', 'Phone IMEI'],
  ['fatherName', 'পিতার নাম', "Father's name"],
  ['motherName', 'মাতার নাম', "Mother's name"],
  ['nidNumber', 'এনআইডি (NID)', 'NID number'],
  ['dateOfBirth', 'জন্ম তারিখ', 'Date of birth'],
  ['permanentAddress', 'স্থায়ী ঠিকানা', 'Permanent address'],
  ['moveInDate', 'ওঠার তারিখ *', 'Move-in date *'],
  ['spouseName', 'স্বামী/স্ত্রীর নাম', 'Spouse name'],
  ['alternativePhone', 'স্বামী/স্ত্রীর মোবাইল', 'Spouse phone'],
  ['partnerNid', 'স্বামী/স্ত্রীর এনআইডি', 'Spouse NID'],
  ['spouseDateOfBirth', 'স্বামী/স্ত্রীর জন্ম তারিখ', 'Spouse DOB'],
]

function toEditForm(resident: Resident): EditForm {
  return {
    fullName: resident.fullName ?? '',
    nickname: resident.nickname ?? '',
    spouseName: resident.spouseName ?? '',
    partnerNid: resident.partnerNid ?? '',
    spouseDateOfBirth: resident.spouseDateOfBirth ?? '',
    fatherName: resident.fatherName ?? '',
    motherName: resident.motherName ?? '',
    phone: resident.phone ?? '',
    alternativePhone: resident.alternativePhone ?? '',
    phoneImei: resident.phoneImei ?? '',
    nidNumber: resident.nidNumber ?? '',
    dateOfBirth: resident.dateOfBirth ?? '',
    permanentAddress: resident.permanentAddress ?? '',
    moveInDate: resident.moveInDate ?? '',
    monthlyRent: String(resident.monthlyRent ?? ''),
    rentPaymentType: resident.rentPaymentType === 'postpaid' ? 'postpaid' : 'running',
    wifiCharge: String(resident.wifiCharge ?? 0),
    securityDeposit: resident.securityDeposit != null ? String(resident.securityDeposit) : '',
  }
}

export default function ResidentProfile({ params }: { params: Promise<{ id: string }> }) {
  const { lang } = useLanguage()
  const [residentId, setResidentId] = useState<string>('')
  const [resident, setResident] = useState<Resident | null>(null)
  const [bills, setBills] = useState<BillHistoryItem[]>([])
  const [payments, setPayments] = useState<PaymentRecord[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [editForm, setEditForm] = useState<EditForm | null>(null)
  const [editError, setEditError] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)

  // Room Change / Switch / Swap modal state
  type RoomOption = {
    _id: string
    roomNumber: number
    floor: number
    status: 'occupied' | 'vacant'
    monthlyRent: number | null
    currentResident?: string | null
  }
  const [shiftOpen, setShiftOpen] = useState(false)
  const [allRooms, setAllRooms] = useState<RoomOption[]>([])
  const [loadingRooms, setLoadingRooms] = useState(false)
  const [targetRoomId, setTargetRoomId] = useState('')
  const [shiftDate, setShiftDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [shiftRent, setShiftRent] = useState('')
  const [shiftNotes, setShiftNotes] = useState('')
  const [shiftError, setShiftError] = useState('')
  const [savingShift, setSavingShift] = useState(false)
  const [confirmShiftStep, setConfirmShiftStep] = useState(false)
  const [vacateConfirmOpen, setVacateConfirmOpen] = useState(false)

  // Detailed payment view & controlled reversal state
  const [selectedPayment, setSelectedPayment] = useState<PaymentRecord | null>(null)
  const [reversingId, setReversingId] = useState<string | null>(null)
  const [reversalReason, setReversalReason] = useState('')
  const [paymentActionError, setPaymentActionError] = useState('')
  const [paymentActionBusy, setPaymentActionBusy] = useState(false)

  const loadProfile = useCallback(async (id: string) => {
    try {
      const r = await fetch(`/api/residents/${id}`)
      const d = await r.json()
      if (d.resident) {
        setResident(d.resident)
        setBills(d.bills ?? [])
        setPayments(d.payments ?? [])
      } else {
        setError(d.error ?? 'Unable to load resident.')
      }
    } catch {
      setError('Unable to load resident.')
    }
  }, [])

  useEffect(() => {
    params.then(({ id }) => {
      setResidentId(id)
      loadProfile(id)
    })
  }, [params, loadProfile])

  const openEdit = () => {
    if (!resident) return
    setEditForm(toEditForm(resident))
    setEditError('')
    setEditOpen(true)
  }

  const openShiftModal = async () => {
    if (!resident) return
    setShiftOpen(true)
    setConfirmShiftStep(false)
    setTargetRoomId('')
    setShiftDate(new Date().toISOString().slice(0, 10))
    setShiftRent(String(resident.monthlyRent ?? ''))
    setShiftNotes('')
    setShiftError('')
    setLoadingRooms(true)
    try {
      const res = await fetch('/api/rooms')
      const data = await res.json()
      if (res.ok && Array.isArray(data.rooms)) {
        setAllRooms(data.rooms)
      }
    } finally {
      setLoadingRooms(false)
    }
  }

  const handleSelectShiftRoom = (roomId: string) => {
    setTargetRoomId(roomId)
    const found = allRooms.find((r) => r._id === roomId)
    if (found && found.monthlyRent != null) {
      setShiftRent(String(found.monthlyRent))
    }
  }

  const saveShiftRoom = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!resident || !targetRoomId) return
    if (!confirmShiftStep) {
      setConfirmShiftStep(true)
      return
    }
    const targetRoom = allRooms.find((r) => r._id === targetRoomId)
    setSavingShift(true)
    setShiftError('')
    try {
      const res = await fetch(`/api/residents/${resident._id}/shift-room`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetRoomId,
          shiftDate,
          newMonthlyRent: shiftRent ? Number(shiftRent) : undefined,
          notes: shiftNotes,
          allowSwap: targetRoom?.status === 'occupied',
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setShiftError(data.error || (lang === 'bn' ? 'রুম পরিবর্তন করা যায়নি।' : 'Unable to switch room.'))
        setConfirmShiftStep(false)
      } else {
        setShiftOpen(false)
        setConfirmShiftStep(false)
        await loadProfile(resident._id)
      }
    } catch {
      setShiftError(lang === 'bn' ? 'নেটওয়ার্ক সমস্যা হয়েছে।' : 'Network error.')
      setConfirmShiftStep(false)
    } finally {
      setSavingShift(false)
    }
  }

  const updateField = (key: keyof EditForm, value: string) => {
    setEditForm((current) => (current ? { ...current, [key]: value } : current))
  }

  const saveEdit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!resident || !editForm) return
    setSavingEdit(true)
    setEditError('')

    const response = await fetch(`/api/residents/${resident._id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...editForm,
        monthlyRent: Number(editForm.monthlyRent),
        wifiCharge: editForm.wifiCharge === '' ? 0 : Number(editForm.wifiCharge),
        securityDeposit: editForm.securityDeposit === '' ? null : Number(editForm.securityDeposit),
      }),
    })
    const data = await response.json()
    if (!response.ok) {
      setEditError(data.error ?? 'Unable to update resident.')
    } else {
      setResident(data.resident)
      setEditOpen(false)
      if (residentId) await loadProfile(residentId)
    }
    setSavingEdit(false)
  }

  const vacate = async () => {
    if (!resident) return
    setBusy(true)
    setError('')
    const r = await fetch(`/api/residents/${resident._id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'vacate' }),
    })
    const d = await r.json()
    if (r.ok) {
      setResident(d.resident)
      if (residentId) await loadProfile(residentId)
    } else {
      setError(d.error ?? 'Unable to vacate resident.')
    }
    setBusy(false)
  }

  const handleReversePayment = async (paymentId: string) => {
    if (!reversalReason.trim()) {
      setPaymentActionError('Please provide a reason for reversing the payment.')
      return
    }
    setPaymentActionBusy(true)
    setPaymentActionError('')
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
        setPaymentActionError(data.error ?? 'Unable to reverse payment.')
      } else {
        setReversingId(null)
        setReversalReason('')
        if (residentId) {
          await loadProfile(residentId)
        }
        if (selectedPayment?._id === paymentId) {
          setSelectedPayment(data.payment)
        }
      }
    } catch {
      setPaymentActionError('Network error while reversing payment.')
    } finally {
      setPaymentActionBusy(false)
    }
  }

  if (error && !resident) {
    return (
      <RentersShell currentPath="/residents" title="Resident profile">
        <main className="mx-auto max-w-5xl px-5 py-10 sm:px-8">
          <Link href="/residents" className="inline-flex items-center gap-2 text-sm text-slate-500 hover:text-slate-900">
            <ArrowLeft className="size-4" /> Back to residents
          </Link>
          <p className="mt-6 text-red-600">{error}</p>
        </main>
      </RentersShell>
    )
  }

  if (!resident) {
    return (
      <RentersShell currentPath="/residents" title="Resident profile">
        <PageLoadingOverlay />
      </RentersShell>
    )
  }

  const displayName = getResidentName(lang, resident)
  const displayNickname = getResidentNickname(lang, resident)
  const fields: [string, string | undefined, boolean?][] = [
    [lang === 'bn' ? 'ডাকনাম' : 'Nickname', displayNickname],
    [lang === 'bn' ? 'মোবাইল নাম্বার' : 'Phone', resident.phone],
    [lang === 'bn' ? 'এনআইডি (NID)' : 'NID number', resident.nidNumber],
    [lang === 'bn' ? 'জন্ম তারিখ' : 'Date of birth', resident.dateOfBirth],
    [lang === 'bn' ? 'ফোন IMEI' : 'Phone IMEI', resident.phoneImei],
    [
      lang === 'bn' ? 'ভাড়ার ধরন' : 'Rent cycle',
      resident.rentPaymentType === 'postpaid'
        ? lang === 'bn'
          ? 'মাস শেষে (১ মাস পর)'
          : 'Postpaid (after stay)'
        : lang === 'bn'
          ? 'চলতি মাস (অগ্রিম)'
          : 'Running (current month)',
    ],
    [lang === 'bn' ? 'পিতার নাম' : "Father's name", pickLocalized(lang, resident.fatherName, resident.en?.fatherName)],
    [lang === 'bn' ? 'মাতার নাম' : "Mother's name", pickLocalized(lang, resident.motherName, resident.en?.motherName)],
    [lang === 'bn' ? 'স্বামী/স্ত্রীর নাম' : 'Spouse name', pickLocalized(lang, resident.spouseName, resident.en?.spouseName)],
    [lang === 'bn' ? 'স্বামী/স্ত্রীর মোবাইল' : 'Spouse phone', resident.alternativePhone],
    ...(resident.partnerNid
      ? [[lang === 'bn' ? 'স্বামী/স্ত্রীর এনআইডি' : 'Spouse NID', resident.partnerNid] as [string, string]]
      : []),
    ...(resident.spouseDateOfBirth
      ? [[lang === 'bn' ? 'স্বামী/স্ত্রীর জন্ম তারিখ' : 'Spouse DOB', resident.spouseDateOfBirth] as [string, string]]
      : []),
    [
      lang === 'bn' ? 'স্থায়ী ঠিকানা' : 'Permanent address',
      pickLocalized(lang, resident.permanentAddress, resident.en?.permanentAddress),
      true,
    ],
  ]

  const updateResidentPhoto = async (
    field: 'profilePhoto' | 'spousePhoto' | 'nidFront' | 'nidBack',
    nextUrl: string | null,
  ) => {
    if (!residentId || !resident) return
    setError('')
    const docPayload = nextUrl
      ? { url: nextUrl, name: `${resident.fullName}-${field}`, unavailable: false }
      : { url: null, name: null, unavailable: true }

    const res = await fetch(`/api/residents/${residentId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ [field]: docPayload }),
    })
    const data = await res.json()
    if (!res.ok) {
      setError(data.error || 'Unable to update photo.')
    } else if (data.resident) {
      setResident(data.resident)
    }
  }

  return (
    <RentersShell currentPath="/residents" title={lang === 'bn' ? 'ভাড়াটিয়ার প্রোফাইল' : 'Resident profile'}>
      <main className="mx-auto max-w-5xl px-3 py-3 sm:px-6 sm:py-6 lg:px-8 lg:py-8">
        <Link href="/residents" scroll={false} className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-900">
          <ArrowLeft className="size-3.5" /> {lang === 'bn' ? 'ভাড়াটিয়া তালিকায় ফিরুন' : 'Back to residents'}
        </Link>

        <div className="mt-2.5 sm:mt-4 flex items-center gap-3 border-b border-slate-200 pb-3 sm:pb-4">
          {resident.profilePhoto?.url ? (
            <img
              src={resident.profilePhoto.url}
              alt={displayName}
              className="size-11 sm:size-14 rounded-2xl object-cover border border-indigo-200 shadow-xs shrink-0"
            />
          ) : (
            <div className="flex size-11 sm:size-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 shrink-0">
              <UserRound className="size-5 sm:size-6" />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-slate-950 truncate">{displayName}</h1>
              {displayNickname && (
                <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                  {displayNickname}
                </span>
              )}
            </div>
            <p className="text-[11px] sm:text-xs text-slate-500">
              {resident.roomId
                ? `${lang === 'bn' ? 'রুম' : 'Room'} ${formatRoomNumber(resident.roomId.roomNumber)} · ${
                    lang === 'bn' ? `${resident.roomId.floor} তলা` : `Floor ${resident.roomId.floor}`
                  } · `
                : ''}
              {resident.status === 'active'
                ? lang === 'bn'
                  ? 'বর্তমান ভাড়াটিয়া'
                  : 'Active resident'
                : lang === 'bn'
                  ? 'পুরনো ভাড়াটিয়ার রেকর্ড'
                  : 'Historical resident record'}
            </p>
          </div>
        </div>

        {error && <p className="mt-3 text-xs sm:text-sm text-red-600">{error}</p>}

        {/* Photos & Documents (Camera, Gallery, Replace, Delete with Vercel Blob purge) */}
        <section className="mt-4 sm:mt-6 rounded-2xl border border-indigo-100 bg-white p-3.5 sm:p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-950">
                {lang === 'bn' ? 'ছবি ও ডকুমেন্ট' : 'Photos & Documents'}
              </h2>
              <p className="text-[11px] text-slate-500">
                {lang === 'bn'
                  ? 'ছবি ও ডকুমেন্ট আপলোড, পরিবর্তন বা মুছে ফেলুন।'
                  : 'Upload, replace, or remove photos and documents.'}
              </p>
            </div>
            {resident.status === 'inactive' && (
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10.5px] font-bold text-slate-600 shrink-0">
                {lang === 'bn' ? 'সংরক্ষিত পুরনো রেকর্ড' : 'Archived Record'}
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
            <PhotoUploadField
              label={lang === 'bn' ? 'ভাড়াটিয়ার ছবি' : 'Renter Photo'}
              photoType="renter-photo"
              roomNumber={resident.roomId?.roomNumber ?? null}
              residentName={resident.en?.fullName || resident.fullName}
              value={resident.profilePhoto?.url ?? null}
              onChange={(url) => updateResidentPhoto('profilePhoto', url)}
            />
            <PhotoUploadField
              label={lang === 'bn' ? 'স্ত্রী/স্বামীর ছবি' : 'Spouse Photo'}
              photoType="spouse-photo"
              roomNumber={resident.roomId?.roomNumber ?? null}
              residentName={resident.en?.fullName || resident.fullName}
              value={resident.spousePhoto?.url ?? null}
              onChange={(url) => updateResidentPhoto('spousePhoto', url)}
            />
            <PhotoUploadField
              label={lang === 'bn' ? 'NID (সামনে)' : 'NID Front'}
              photoType="nid-front"
              roomNumber={resident.roomId?.roomNumber ?? null}
              residentName={resident.en?.fullName || resident.fullName}
              value={resident.nidFront?.url ?? null}
              onChange={(url) => updateResidentPhoto('nidFront', url)}
            />
            <PhotoUploadField
              label={lang === 'bn' ? 'NID (পেছনে)' : 'NID Back'}
              photoType="nid-back"
              roomNumber={resident.roomId?.roomNumber ?? null}
              residentName={resident.en?.fullName || resident.fullName}
              value={resident.nidBack?.url ?? null}
              onChange={(url) => updateResidentPhoto('nidBack', url)}
            />
          </div>
        </section>

        <div className="mt-4 sm:mt-6 grid gap-4 sm:gap-6 lg:grid-cols-[1.2fr_0.8fr]">
          <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm sm:text-base font-semibold text-slate-950">
                {lang === 'bn' ? 'ব্যক্তিগত তথ্য' : 'Personal details'}
              </h2>
              <Button variant="outline" size="xs" onClick={openEdit} className="text-xs border-indigo-200 text-indigo-700 hover:bg-indigo-50">
                <Pencil data-icon="inline-start" className="size-3" /> {lang === 'bn' ? 'এডিট' : 'Edit'}
              </Button>
            </div>
            <div className="mt-4 sm:mt-5 grid grid-cols-2 gap-x-3 sm:gap-x-6 gap-y-3 sm:gap-y-4">
              {fields.map(([label, value, fullRow]) => {
                const isPhoneField =
                  label === 'Phone' ||
                  label === 'মোবাইল নাম্বার' ||
                  label === 'Spouse phone' ||
                  label === 'স্বামী/স্ত্রীর মোবাইল'
                return (
                  <div key={label} className={fullRow ? 'col-span-2' : ''}>
                    <p className="text-[10px] sm:text-[11px] uppercase tracking-wide text-slate-400">{label}</p>
                    {isPhoneField && value ? (
                      <div className="mt-0.5">
                        <PhoneActions phone={value} />
                      </div>
                    ) : (
                      <p className="mt-0.5 text-xs sm:text-sm text-slate-800 break-words">
                        {value || (lang === 'bn' ? 'দেওয়া হয়নি' : 'Not provided')}
                      </p>
                    )}
                  </div>
                )
              })}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm sm:text-base font-semibold text-slate-950">
                {lang === 'bn' ? 'ভাড়ার তথ্য' : 'Rental details'}
              </h2>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  resident.status === 'active'
                    ? 'bg-emerald-50 border border-emerald-200 text-emerald-700'
                    : 'bg-slate-100 border border-slate-200 text-slate-600'
                }`}
              >
                <span
                  className={`size-1.5 rounded-full ${resident.status === 'active' ? 'bg-emerald-500' : 'bg-slate-400'}`}
                />
                {resident.status === 'active'
                  ? lang === 'bn'
                    ? 'চালু'
                    : 'Active'
                  : lang === 'bn'
                    ? 'ছেড়ে দিয়েছে'
                    : 'Inactive'}
              </span>
            </div>
            <dl className="mt-3 sm:mt-4 grid grid-cols-3 gap-x-2.5 sm:gap-x-4 gap-y-2.5 sm:gap-y-3 text-xs sm:text-sm">
              <div>
                <dt className="text-[10px] sm:text-[11px] uppercase tracking-wide text-slate-400">
                  {resident.status === 'active'
                    ? lang === 'bn'
                      ? 'বর্তমান রুম'
                      : 'Assigned room'
                    : lang === 'bn'
                      ? 'আগের রুম'
                      : 'Previous room'}
                </dt>
                <dd className="mt-0.5 font-semibold text-slate-800">
                  {resident.roomId
                    ? `${lang === 'bn' ? 'রুম' : 'Room'} ${formatRoomNumber(resident.roomId.roomNumber)}${
                        resident.status === 'inactive'
                          ? lang === 'bn'
                            ? ' (খালি)'
                            : ' (Vacated)'
                          : ''
                      }`
                    : lang === 'bn'
                      ? 'খালি'
                      : 'Vacated'}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] sm:text-[11px] uppercase tracking-wide text-slate-400">
                  {lang === 'bn' ? 'ফ্লোর' : 'Floor'}
                </dt>
                <dd className="mt-0.5 font-semibold text-slate-800">
                  {resident.roomId ? (lang === 'bn' ? `${resident.roomId.floor} তলা` : `Floor ${resident.roomId.floor}`) : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] sm:text-[11px] uppercase tracking-wide text-slate-400">
                  {lang === 'bn' ? 'মাসিক ভাড়া' : 'Monthly rent'}
                </dt>
                <dd className="mt-0.5 font-semibold text-slate-800">{formatCurrency(resident.monthlyRent)}</dd>
              </div>
              <div>
                <dt className="text-[10px] sm:text-[11px] uppercase tracking-wide text-slate-400">
                  {lang === 'bn' ? 'অগ্রিম ব্যালেন্স' : 'Advance credit'}
                </dt>
                <dd className="mt-0.5 font-semibold text-emerald-700">{formatCurrency(resident.advanceBalance ?? 0)}</dd>
              </div>
              <div>
                <dt className="text-[10px] sm:text-[11px] uppercase tracking-wide text-slate-400">
                  {lang === 'bn' ? 'ওঠার তারিখ' : 'Move-in date'}
                </dt>
                <dd className="mt-0.5 text-slate-800">{resident.moveInDate}</dd>
              </div>
              {(resident.status === 'inactive' || resident.moveOutDate) && (
                <div>
                  <dt className="text-[10px] sm:text-[11px] uppercase tracking-wide text-slate-400">
                    {lang === 'bn' ? 'ছেড়ে যাওয়ার তারিখ' : 'Move-out date'}
                  </dt>
                  <dd className="mt-0.5 text-slate-800">
                    {resident.moveOutDate || (lang === 'bn' ? 'রেকর্ড নেই' : 'Not recorded')}
                  </dd>
                </div>
              )}
              <div>
                <dt className="text-[10px] sm:text-[11px] uppercase tracking-wide text-slate-400">
                  {lang === 'bn' ? 'জামানত / অ্যাডভান্স' : 'Security deposit'}
                </dt>
                <dd className="mt-0.5 font-semibold text-slate-800">
                  {resident.securityDeposit != null
                    ? formatCurrency(resident.securityDeposit)
                    : lang === 'bn'
                      ? 'দেওয়া হয়নি'
                      : 'Not set'}
                </dd>
              </div>
            </dl>
            {resident.status === 'active' && (
              <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={openShiftModal}
                  className="w-full text-xs border-indigo-200 bg-indigo-50/70 text-indigo-700 hover:bg-indigo-100"
                >
                  <ArrowLeftRight data-icon="inline-start" className="size-3.5" />
                  {lang === 'bn' ? 'রুম পরিবর্তন' : 'Switch room'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => setVacateConfirmOpen(true)}
                  className="w-full text-xs border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 hover:text-rose-800"
                >
                  {busy
                    ? lang === 'bn'
                      ? 'খালি হচ্ছে...'
                      : 'Vacating...'
                    : lang === 'bn'
                      ? 'রুম খালি করুন'
                      : 'Vacate room'}
                </Button>
              </div>
            )}
          </section>
        </div>

        {/* Month-Wise Electricity Payment, Due & Adjustment History */}
        <section className="mt-6 rounded-2xl border border-amber-200/80 bg-white p-4 sm:p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-950">
                {lang === 'bn'
                  ? 'বিদ্যুৎ বিল, বকেয়া ও অ্যাডজাস্টমেন্ট ইতিহাস'
                  : 'Electricity Payment, Due & Adjustment History'}
              </h2>
              <p className="mt-0.5 text-[11px] sm:text-xs text-slate-500">
                {lang === 'bn'
                  ? 'প্রতি মাসের বিদ্যুৎ বিল, জমা, বকেয়া (Due) অথবা ডিসকাউন্ট (Adjustment)-এর স্থায়ী হিসাব।'
                  : 'Month-wise record of electricity charges, payments, carried dues, and discount adjustments.'}
              </p>
            </div>
            {(() => {
              const totalElecDue = bills.reduce(
                (sum, b) => sum + Number(b.categoryState?.unpaidElectricity ?? 0),
                0,
              )
              return (
                <span
                  className={`rounded-full px-3 py-1 text-xs font-extrabold ${
                    totalElecDue > 0
                      ? 'bg-rose-50 border border-rose-200 text-rose-700'
                      : 'bg-emerald-50 border border-emerald-200 text-emerald-700'
                  }`}
                >
                  {lang === 'bn' ? 'মোট বিদ্যুৎ বকেয়া:' : 'Total Elec Due:'} {formatCurrency(totalElecDue)}
                </span>
              )
            })()}
          </div>

          {bills.length === 0 ? (
            <p className="mt-4 text-center text-xs text-slate-400 py-4">
              {lang === 'bn' ? 'এখনো কোনো মাসের বিদ্যুৎ বিল রেকর্ড নেই।' : 'No monthly electricity bills recorded yet.'}
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {bills.map((b) => {
                const elecAdjustments = (b.adjustments ?? []).filter(
                  (a) => a.type === 'discount' && a.targetCategory === 'electricity',
                )
                const adjustedDiscount = elecAdjustments.reduce((s, a) => s + Number(a.amount || 0), 0)
                const prevElecItems = (b.previousOutstandingBreakdown ?? []).filter(
                  (p) => Number(p.unpaidElectricity ?? 0) > 0,
                )
                const prevElecDue = prevElecItems.reduce(
                  (s, p) => s + Number(p.unpaidElectricity ?? 0),
                  0,
                )
                const remainingDue = Number(b.categoryState?.unpaidElectricity ?? 0)
                const statusBadge =
                  remainingDue > 0
                    ? {
                        label: lang === 'bn' ? 'বকেয়া (Due)' : 'Carried as Due',
                        cls: 'bg-rose-50 text-rose-700 border-rose-200',
                      }
                    : adjustedDiscount > 0
                      ? {
                          label: lang === 'bn' ? 'অ্যাডজাস্টমেন্ট (Adjusted)' : 'Adjusted (Discount)',
                          cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
                        }
                      : {
                          label: lang === 'bn' ? 'পরিশোধিত' : 'Paid',
                          cls: 'bg-indigo-50 text-indigo-700 border-indigo-200',
                        }

                return (
                  <div
                    key={b._id}
                    className="rounded-xl border border-slate-200 bg-slate-50/40 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs sm:text-sm font-extrabold text-slate-900">
                        {b.billingMonth}
                      </span>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusBadge.cls}`}>
                        {statusBadge.label}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 text-[11px]">
                      <div className="rounded-lg bg-white border border-slate-100 px-2 py-1.5">
                        <span className="block text-[10px] text-slate-400">
                          {lang === 'bn' ? 'এই মাসের বিল' : 'Month Bill'}
                        </span>
                        <span className="font-bold text-slate-900">{formatCurrency(b.totalElectricity)}</span>
                      </div>
                      <div className="rounded-lg bg-white border border-slate-100 px-2 py-1.5">
                        <span className="block text-[10px] text-slate-400">
                          {lang === 'bn' ? 'আগের বকেয়া' : 'Prev Due'}
                        </span>
                        <span className="font-bold text-amber-700">
                          {formatCurrency(prevElecDue)}
                          {prevElecItems.length > 0 && (
                            <span className="ml-1 text-[9.5px] font-normal text-slate-400">
                              ({prevElecItems.map((p) => p.billingMonth).join(', ')})
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="rounded-lg bg-white border border-slate-100 px-2 py-1.5">
                        <span className="block text-[10px] text-slate-400">
                          {lang === 'bn' ? 'জমা দিয়েছে' : 'Paid'}
                        </span>
                        <span className="font-bold text-emerald-700">{formatCurrency(b.electricityPaid)}</span>
                      </div>
                      <div className="rounded-lg bg-white border border-slate-100 px-2 py-1.5">
                        <span className="block text-[10px] text-slate-400">
                          {lang === 'bn' ? 'অ্যাডজাস্টমেন্ট' : 'Adjustment'}
                        </span>
                        <span className="font-bold text-indigo-700">{formatCurrency(adjustedDiscount)}</span>
                      </div>
                      <div className="col-span-2 sm:col-span-1 rounded-lg bg-white border border-slate-100 px-2 py-1.5">
                        <span className="block text-[10px] text-slate-400">
                          {lang === 'bn' ? 'বাকি (Due)' : 'Remaining Due'}
                        </span>
                        <span className={`font-extrabold ${remainingDue > 0 ? 'text-rose-600' : 'text-slate-700'}`}>
                          {formatCurrency(remainingDue)}
                        </span>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>

        {/* Payment History Section */}
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold text-slate-950">
                {lang === 'bn' ? 'পেমেন্টের ইতিহাস' : 'Payment History'}
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                {lang === 'bn'
                  ? `${displayName}-এর সকল জমা ও বিলের স্থায়ী রেকর্ড।`
                  : `All payment records for ${displayName}.`}
              </p>
            </div>
            <Link href="/monthly-records" className="text-xs font-medium text-slate-600 underline hover:text-slate-950">
              {lang === 'bn' ? 'মাসিক বিল পেজে যান →' : 'Open Monthly Bills →'}
            </Link>
          </div>

          {paymentActionError && (
            <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{paymentActionError}</p>
          )}

          {/* Mobile Zero-Scroll Payment History Cards */}
          <div className="mt-4 space-y-2 lg:hidden">
            {payments.map((pmt) => (
              <div
                key={pmt._id}
                className={`rounded-xl border border-slate-200 bg-white p-2.5 shadow-2xs ${
                  pmt.status === 'reversed' ? 'opacity-60 bg-slate-50' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-slate-950">
                      {formatCurrency(pmt.amountReceived)} · {pmt.paymentMethod}
                    </p>
                    <p className="text-[10.5px] text-slate-500">
                      {pmt.paymentDate} · Bill {pmt.billingMonth}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        pmt.status === 'reversed'
                          ? 'bg-rose-50 text-rose-600'
                          : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {pmt.status === 'reversed' ? 'Reversed' : 'Paid'}
                    </span>
                    <Button size="xs" variant="outline" onClick={() => setSelectedPayment(pmt)}>
                      <Eye className="size-3" />
                    </Button>
                  </div>
                </div>
                <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-lg bg-slate-50 p-1.5 text-center text-[10px]">
                  <div>
                    <span className="text-slate-400">Rent</span>
                    <p className="font-bold text-slate-800">{formatCurrency(pmt.rentAllocation)}</p>
                  </div>
                  <div>
                    <span className="text-slate-400">Elec</span>
                    <p className="font-bold text-slate-800">{formatCurrency(pmt.electricityAllocation)}</p>
                  </div>
                  <div>
                    <span className="text-slate-400">Adv/Prev</span>
                    <p className="font-bold text-slate-800">
                      {formatCurrency((pmt.previousDueAllocation || 0) + (pmt.advanceAllocation || 0))}
                    </p>
                  </div>
                </div>
              </div>
            ))}
            {payments.length === 0 && (
              <p className="py-6 text-center text-xs text-slate-400">
                {lang === 'bn' ? 'এখনো কোনো পেমেন্ট রেকর্ড নেই।' : 'No payments recorded yet.'}
              </p>
            )}
          </div>

          <div className="mt-5 hidden lg:block overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 text-[11px] uppercase tracking-wide text-slate-400">
                <tr>
                  <th className="px-3 py-3">{lang === 'bn' ? 'তারিখ' : 'Payment Date'}</th>
                  <th className="px-3 py-3">{lang === 'bn' ? 'বিলের মাস' : 'Billing Month'}</th>
                  <th className="px-3 py-3">{lang === 'bn' ? 'মোট জমা' : 'Amount Received'}</th>
                  <th className="px-3 py-3">{lang === 'bn' ? 'ভাড়া' : 'Rent'}</th>
                  <th className="px-3 py-3">{lang === 'bn' ? 'বিদ্যুৎ' : 'Electricity'}</th>
                  <th className="px-3 py-3">{lang === 'bn' ? 'ওয়াইফাই' : 'WiFi'}</th>
                  <th className="px-3 py-3">{lang === 'bn' ? 'অন্যান্য' : 'Other'}</th>
                  <th className="px-3 py-3">{lang === 'bn' ? 'মাধ্যম' : 'Method'}</th>
                  <th className="px-3 py-3">{lang === 'bn' ? 'রেফারেন্স' : 'Ref.'}</th>
                  <th className="px-3 py-3">{lang === 'bn' ? 'অবস্থা' : 'Status'}</th>
                  <th className="px-3 py-3 text-right">{lang === 'bn' ? 'অ্যাকশন' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.map((pmt) => {
                  const otherTotal =
                    Math.round(
                      ((pmt.otherAllocation || 0) +
                        (pmt.previousDueAllocation || 0) +
                        (pmt.advanceAllocation || 0) +
                        Number.EPSILON) *
                      100,
                    ) / 100
                  return (
                    <tr key={pmt._id} className={pmt.status === 'reversed' ? 'bg-slate-50/60 opacity-60' : ''}>
                      <td className="px-3 py-3 font-medium text-slate-800">{pmt.paymentDate}</td>
                      <td className="px-3 py-3 text-slate-700">{pmt.billingMonth}</td>
                      <td className="px-3 py-3 font-semibold text-slate-950">{formatCurrency(pmt.amountReceived)}</td>
                      <td className="px-3 py-3 text-slate-700">{formatCurrency(pmt.rentAllocation)}</td>
                      <td className="px-3 py-3 text-slate-700">{formatCurrency(pmt.electricityAllocation)}</td>
                      <td className="px-3 py-3 text-slate-700">{formatCurrency(pmt.wifiAllocation)}</td>
                      <td className="px-3 py-3 text-slate-700">
                        {formatCurrency(otherTotal)}
                        {(pmt.previousDueAllocation > 0 || pmt.advanceAllocation > 0) && (
                          <p className="text-[10px] text-slate-400">
                            {pmt.otherAllocation > 0 ? `Other ${formatCurrency(pmt.otherAllocation)} ` : ''}
                            {pmt.previousDueAllocation > 0 ? `Prev ${formatCurrency(pmt.previousDueAllocation)} ` : ''}
                            {pmt.advanceAllocation > 0 ? `Adv ${formatCurrency(pmt.advanceAllocation)}` : ''}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3 text-slate-700">{pmt.paymentMethod}</td>
                      <td className="px-3 py-3 text-slate-600">{pmt.transactionReference || '—'}</td>
                      <td className="px-3 py-3">
                        {pmt.status === 'reversed' ? (
                          <span className="font-medium text-rose-600" title={pmt.reversalReason}>
                            Reversed
                          </span>
                        ) : (
                          <span className="font-medium text-emerald-700">Completed</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button size="xs" variant="outline" onClick={() => setSelectedPayment(pmt)}>
                            <Eye className="size-3" /> Details
                          </Button>
                          {pmt.status === 'completed' && (
                            <Button
                              size="xs"
                              variant="ghost"
                              onClick={() => {
                                setReversingId(pmt._id)
                                setReversalReason('')
                                setPaymentActionError('')
                              }}
                            >
                              <RotateCcw className="size-3" /> Reverse
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
                {payments.length === 0 && (
                  <tr>
                    <td colSpan={11} className="px-4 py-10 text-center text-xs text-slate-400">
                      {lang === 'bn' ? 'এখনো কোনো পেমেন্ট রেকর্ড নেই।' : 'No payment records found for this resident yet.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {reversingId && (
            <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs">
              <span className="font-semibold text-rose-800">
                Controlled Payment Reversal (preserves record & restores due):
              </span>
              <input
                type="text"
                placeholder="Enter reason for reversal *"
                value={reversalReason}
                onChange={(e) => setReversalReason(e.target.value)}
                className="h-8 flex-1 rounded border border-rose-300 bg-white px-2.5 text-xs"
              />
              <Button
                size="xs"
                variant="destructive"
                disabled={paymentActionBusy}
                onClick={() => handleReversePayment(reversingId)}
              >
                {paymentActionBusy ? 'Reversing...' : 'Confirm Reversal'}
              </Button>
              <Button size="xs" variant="outline" onClick={() => setReversingId(null)}>
                Cancel
              </Button>
            </div>
          )}
        </section>

        {/* Detailed Payment Modal */}
        {selectedPayment && (
          <div className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-slate-950/30 p-4 sm:items-center">
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="payment-detail-title"
              className="my-8 w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl"
            >
              <div className="flex items-start justify-between border-b border-slate-100 pb-4">
                <div>
                  <p className="text-xs uppercase tracking-wide text-slate-400">Payment Receipt Details</p>
                  <h3 id="payment-detail-title" className="mt-1 text-lg font-semibold text-slate-950">
                    {formatCurrency(selectedPayment.amountReceived)} · {selectedPayment.paymentDate}
                  </h3>
                </div>
                <Button variant="ghost" size="icon" aria-label="Close" onClick={() => setSelectedPayment(null)}>
                  <X />
                </Button>
              </div>
              <dl className="mt-4 space-y-2.5 text-xs">
                <div className="flex justify-between">
                  <dt className="text-slate-500">Billing Month</dt>
                  <dd className="font-medium text-slate-900">{selectedPayment.billingMonth}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Payment Method</dt>
                  <dd className="font-medium text-slate-900">{selectedPayment.paymentMethod}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Transaction Reference</dt>
                  <dd className="font-medium text-slate-900">{selectedPayment.transactionReference || '—'}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Notes</dt>
                  <dd className="font-medium text-slate-900">{selectedPayment.notes || '—'}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Status</dt>
                  <dd
                    className={`font-semibold ${selectedPayment.status === 'reversed' ? 'text-rose-600' : 'text-emerald-700'
                      }`}
                  >
                    {selectedPayment.status === 'reversed'
                      ? `Reversed (${selectedPayment.reversalReason || 'No reason'})`
                      : 'Completed'}
                  </dd>
                </div>
                <div className="border-t border-slate-100 pt-2.5">
                  <p className="font-semibold text-slate-800">Manual Category Allocations</p>
                  <div className="mt-2 grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3">
                    <div>
                      Rent: <strong>{formatCurrency(selectedPayment.rentAllocation)}</strong>
                    </div>
                    <div>
                      Electricity: <strong>{formatCurrency(selectedPayment.electricityAllocation)}</strong>
                    </div>
                    <div>
                      WiFi: <strong>{formatCurrency(selectedPayment.wifiAllocation)}</strong>
                    </div>
                    <div>
                      Other Charges: <strong>{formatCurrency(selectedPayment.otherAllocation)}</strong>
                    </div>
                    <div>
                      Previous Due: <strong>{formatCurrency(selectedPayment.previousDueAllocation)}</strong>
                    </div>
                    <div>
                      Advance Credit: <strong>{formatCurrency(selectedPayment.advanceAllocation)}</strong>
                    </div>
                  </div>
                </div>
              </dl>
            </div>
          </div>
        )}

        {/* Edit Resident Profile Modal */}
        {editOpen && editForm && (
          <div className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-slate-950/40 backdrop-blur-xs p-2 sm:p-4 sm:items-center">
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="edit-resident-title"
              className="my-auto w-full max-w-3xl lg:max-w-5xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-3.5 sm:p-6 lg:p-7 shadow-2xl border border-indigo-100"
            >
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[11px] font-semibold text-indigo-600">
                    {lang === 'bn' ? 'ভাড়াটিয়ার তথ্য' : 'Resident record'}
                  </p>
                  <h3 id="edit-resident-title" className="text-base sm:text-2xl font-bold tracking-tight text-slate-950">
                    {lang === 'bn' ? 'ভাড়াটিয়ার প্রোফাইল এডিট করুন' : 'Edit resident profile'}
                  </h3>
                </div>
                <Button variant="ghost" size="icon" aria-label="Close" onClick={() => setEditOpen(false)}>
                  <X />
                </Button>
              </div>

              <form onSubmit={saveEdit} className="mt-3 sm:mt-5 grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3.5">
                {editFields.map(([key, bnLabel, enLabel]) => (
                  <label key={key} className="flex flex-col gap-1 text-[11px] sm:text-xs font-semibold text-slate-700">
                    {lang === 'bn' ? bnLabel : enLabel}
                    <input
                      required={key === 'fullName' || key === 'phone' || key === 'moveInDate'}
                      type={
                        key === 'moveInDate' || key === 'dateOfBirth' || key === 'spouseDateOfBirth'
                          ? 'date'
                          : 'text'
                      }
                      value={editForm[key]}
                      onChange={(e) => updateField(key, e.target.value)}
                      className="h-8.5 sm:h-10 rounded-xl border border-slate-200 px-2.5 text-xs sm:text-sm font-normal focus:border-indigo-500 focus:outline-none"
                    />
                  </label>
                ))}
                <label className="flex flex-col gap-1 text-[11px] sm:text-xs font-semibold text-slate-700">
                  {lang === 'bn' ? 'মাসিক ভাড়া (৳) *' : 'Monthly rent *'}
                  <input
                    required
                    min="0"
                    type="number"
                    value={editForm.monthlyRent}
                    onChange={(e) => updateField('monthlyRent', e.target.value)}
                    className="h-8.5 sm:h-10 rounded-xl border border-slate-200 px-2.5 text-xs sm:text-sm font-normal focus:border-indigo-500 focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[11px] sm:text-xs font-semibold text-slate-700">
                  {lang === 'bn' ? 'ভাড়ার ধরন' : 'Rent cycle'}
                  <select
                    value={editForm.rentPaymentType}
                    onChange={(e) => updateField('rentPaymentType', e.target.value)}
                    className="h-8.5 sm:h-10 rounded-xl border border-slate-200 bg-white px-2 text-xs sm:text-sm font-normal focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="running">{lang === 'bn' ? 'চলতি মাস (অগ্রিম)' : 'Running (current month)'}</option>
                    <option value="postpaid">{lang === 'bn' ? 'মাস শেষে (থাকার পর)' : 'Postpaid (after stay)'}</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-[11px] sm:text-xs font-semibold text-slate-700">
                  {lang === 'bn' ? 'ওয়াইফাই বিল (৳)' : 'WiFi charge'}
                  <input
                    min="0"
                    type="number"
                    value={editForm.wifiCharge}
                    onChange={(e) => updateField('wifiCharge', e.target.value)}
                    className="h-8.5 sm:h-10 rounded-xl border border-slate-200 px-2.5 text-xs sm:text-sm font-normal focus:border-indigo-500 focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[11px] sm:text-xs font-semibold text-slate-700">
                  {lang === 'bn' ? 'জামানত / অ্যাডভান্স (৳)' : 'Security deposit'}
                  <input
                    min="0"
                    type="number"
                    value={editForm.securityDeposit}
                    onChange={(e) => updateField('securityDeposit', e.target.value)}
                    className="h-8.5 sm:h-10 rounded-xl border border-slate-200 px-2.5 text-xs sm:text-sm font-normal focus:border-indigo-500 focus:outline-none"
                  />
                </label>

                {editError && <p className="col-span-2 lg:col-span-4 text-xs sm:text-sm text-red-600">{editError}</p>}

                <div className="col-span-2 lg:col-span-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <span className="text-xs text-slate-400">
                    {resident.roomId
                      ? `Room ${formatRoomNumber(resident.roomId.roomNumber)} · Floor ${resident.roomId.floor}`
                      : 'Unassigned room'}
                  </span>
                  <div className="flex gap-2">
                    <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
                      {lang === 'bn' ? 'বাতিল' : 'Cancel'}
                    </Button>
                    <Button type="submit" disabled={savingEdit}>
                      {savingEdit
                        ? lang === 'bn'
                          ? 'সেভ হচ্ছে...'
                          : 'Saving...'
                        : lang === 'bn'
                          ? 'সেভ করুন'
                          : 'Save changes'}
                    </Button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        )}

        {shiftOpen && resident.status === 'active' && (() => {
          const currentRoomId = resident.roomId?._id
          const otherRooms = allRooms.filter((r) => r._id !== currentRoomId)
          const vacantRooms = otherRooms.filter((r) => r.status === 'vacant')
          const occupiedRooms = otherRooms.filter((r) => r.status === 'occupied')
          const selectedTarget = allRooms.find((r) => r._id === targetRoomId)
          return (
            <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center overflow-y-auto bg-slate-950/40 backdrop-blur-xs p-2 sm:p-4">
              <div
                role="dialog"
                aria-modal="true"
                className="my-auto w-full max-w-md rounded-2xl bg-white p-4 sm:p-6 shadow-2xl border border-indigo-100"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold text-indigo-600">
                      {lang === 'bn' ? 'রুম পরিবর্তন / অদলবদল' : 'Change or Swap Room'}
                    </p>
                    <h3 className="text-base sm:text-xl font-bold text-slate-950">
                      {displayName}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {resident.roomId
                        ? lang === 'bn'
                          ? `বর্তমান রুম: রুম ${formatRoomNumber(resident.roomId.roomNumber)} (${resident.roomId.floor} তলা)`
                          : `Current: Room ${formatRoomNumber(resident.roomId.roomNumber)} (Floor ${resident.roomId.floor})`
                        : ''}
                    </p>
                  </div>
                  <Button variant="ghost" size="icon" aria-label="Close" onClick={() => setShiftOpen(false)}>
                    <X />
                  </Button>
                </div>

                <form onSubmit={saveShiftRoom} className="mt-4 space-y-3">
                  <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
                    {lang === 'bn' ? 'নতুন রুম নির্বাচন করুন *' : 'Select destination room *'}
                    <select
                      required
                      disabled={loadingRooms}
                      value={targetRoomId}
                      onChange={(e) => handleSelectShiftRoom(e.target.value)}
                      className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs sm:text-sm font-normal focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="">
                        {loadingRooms
                          ? lang === 'bn'
                            ? 'রুম লোড হচ্ছে...'
                            : 'Loading rooms...'
                          : lang === 'bn'
                            ? 'রুম বাছুন'
                            : 'Choose a room'}
                      </option>
                      {vacantRooms.length > 0 && (
                        <optgroup label={lang === 'bn' ? 'খালি রুম (সরাসরি শিফট)' : 'Vacant rooms (Direct move)'}>
                          {vacantRooms.map((r) => (
                            <option key={r._id} value={r._id}>
                              {lang === 'bn'
                                ? `রুম ${formatRoomNumber(r.roomNumber)} · ${r.floor} তলা (খালি)`
                                : `Room ${formatRoomNumber(r.roomNumber)} · Floor ${r.floor} (Vacant)`}
                              {r.monthlyRent != null ? ` — ${formatCurrency(r.monthlyRent)}` : ''}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {occupiedRooms.length > 0 && (
                        <optgroup label={lang === 'bn' ? 'ভাড়া আছে (রুম অদলবদল / Swap)' : 'Occupied rooms (Swap residents)'}>
                          {occupiedRooms.map((r) => (
                            <option key={r._id} value={r._id}>
                              {lang === 'bn'
                                ? `রুম ${formatRoomNumber(r.roomNumber)} · ${r.currentResident || 'ভাড়াটিয়া'} (Swap)`
                                : `Room ${formatRoomNumber(r.roomNumber)} · ${r.currentResident || 'Occupied'} (Swap)`}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </label>

                  {selectedTarget?.status === 'occupied' && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      {lang === 'bn'
                        ? `রুম ${formatRoomNumber(selectedTarget.roomNumber)}-এর ভাড়াটিয়া (${selectedTarget.currentResident || ''}) এবং ${displayName}-এর রুম একে অপরের সাথে অদলবদল (Swap) হয়ে যাবে।`
                        : `Room ${formatRoomNumber(selectedTarget.roomNumber)} (${selectedTarget.currentResident || ''}) and ${displayName} will swap rooms atomically.`}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
                      {lang === 'bn' ? 'পরিবর্তনের তারিখ' : 'Shift date'}
                      <input
                        type="date"
                        value={shiftDate}
                        onChange={(e) => setShiftDate(e.target.value)}
                        className="h-9 rounded-xl border border-slate-200 px-2.5 text-xs sm:text-sm font-normal focus:border-indigo-500 focus:outline-none"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
                      {lang === 'bn' ? 'নতুন মাসিক ভাড়া (৳)' : 'New monthly rent (৳)'}
                      <input
                        type="number"
                        min="0"
                        value={shiftRent}
                        onChange={(e) => setShiftRent(e.target.value)}
                        className="h-9 rounded-xl border border-slate-200 px-2.5 text-xs sm:text-sm font-normal focus:border-indigo-500 focus:outline-none"
                      />
                    </label>
                  </div>

                  <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
                    {lang === 'bn' ? 'কারণ / নোট' : 'Reason / Note'}
                    <input
                      type="text"
                      value={shiftNotes}
                      onChange={(e) => setShiftNotes(e.target.value)}
                      placeholder={lang === 'bn' ? 'যেমন: বড় রুমে শিফট / ভুল রুম সংশোধন' : 'e.g. Upgraded room / correction'}
                      className="h-9 rounded-xl border border-slate-200 px-2.5 text-xs sm:text-sm font-normal focus:border-indigo-500 focus:outline-none"
                    />
                  </label>

                  {shiftError && <p className="text-xs font-medium text-red-600">{shiftError}</p>}

                  {confirmShiftStep && selectedTarget && (
                    <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-xs text-indigo-900 font-medium">
                      {selectedTarget.status === 'occupied'
                        ? lang === 'bn'
                          ? `নিশ্চিত করুন: ${displayName} (রুম ${formatRoomNumber(resident.roomId?.roomNumber ?? 0)}) এবং ${selectedTarget.currentResident || ''} (রুম ${formatRoomNumber(selectedTarget.roomNumber)}) এর রুম অদলবদল করবেন?`
                          : `Confirm swap between ${displayName} and Room ${formatRoomNumber(selectedTarget.roomNumber)}?`
                        : lang === 'bn'
                          ? `নিশ্চিত করুন: ${displayName}-কে রুম ${formatRoomNumber(selectedTarget.roomNumber)}-এ পরিবর্তন করতে চান?`
                          : `Confirm moving ${displayName} to Room ${formatRoomNumber(selectedTarget.roomNumber)}?`}
                    </div>
                  )}

                  <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        if (confirmShiftStep) {
                          setConfirmShiftStep(false)
                        } else {
                          setShiftOpen(false)
                        }
                      }}
                    >
                      {confirmShiftStep
                        ? lang === 'bn'
                          ? 'ফিরে যান'
                          : 'Back'
                        : lang === 'bn'
                          ? 'বাতিল'
                          : 'Cancel'}
                    </Button>
                    <Button type="submit" disabled={savingShift || !targetRoomId}>
                      {savingShift
                        ? lang === 'bn'
                          ? 'পরিবর্তন হচ্ছে...'
                          : 'Switching...'
                        : confirmShiftStep
                          ? lang === 'bn'
                            ? 'হ্যাঁ, নিশ্চিত করুন'
                            : 'Yes, Confirm'
                          : selectedTarget?.status === 'occupied'
                            ? lang === 'bn'
                              ? 'রুম অদলবদল করুন'
                              : 'Swap rooms'
                            : lang === 'bn'
                              ? 'রুম পরিবর্তন করুন'
                              : 'Switch room'}
                    </Button>
                  </div>
                </form>
              </div>
            </div>
          )
        })()}

        {/* Vacate Room Confirmation Modal */}
        {vacateConfirmOpen && resident.status === 'active' && (
          <div
            role="presentation"
            onClick={() => !busy && setVacateConfirmOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 backdrop-blur-xs p-4"
          >
            <div
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl border border-rose-100 space-y-4"
            >
              <div>
                <h3 className="text-base font-bold text-slate-950">
                  {lang === 'bn' ? 'রুম খালি নিশ্চিত করুন' : 'Confirm Vacate Room'}
                </h3>
                <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                  {lang === 'bn'
                    ? `আপনি কি নিশ্চিতভাবে ${displayName}-কে ${resident.roomId ? `রুম ${formatRoomNumber(resident.roomId.roomNumber)}` : 'এই রুম'} থেকে খালি করতে চান? তাদের সকল পুরনো হিসাব ও ছবি সংরক্ষিত থাকবে।`
                    : `Are you sure you want to vacate ${displayName} from ${resident.roomId ? `Room ${formatRoomNumber(resident.roomId.roomNumber)}` : 'this room'}? All past records and photos will be preserved.`}
                </p>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => setVacateConfirmOpen(false)}
                >
                  {lang === 'bn' ? 'বাতিল' : 'Cancel'}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy}
                  onClick={async () => {
                    await vacate()
                    setVacateConfirmOpen(false)
                  }}
                  className="bg-rose-600 text-white hover:bg-rose-700"
                >
                  {busy
                    ? lang === 'bn'
                      ? 'খালি হচ্ছে...'
                      : 'Vacating...'
                    : lang === 'bn'
                      ? 'হ্যাঁ, রুম খালি করুন'
                      : 'Yes, Vacate Room'}
                </Button>
              </div>
            </div>
          </div>
        )}
      </main>
    </RentersShell>
  )
}
