'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Camera, CreditCard, Home, Loader2, Search, Sparkles, UserPlus, UserRound, X } from 'lucide-react'
import { CollectPaymentModal, type CollectibleBillTarget } from '@/components/collect-payment-modal'
import { useLanguage } from '@/components/language-provider'
import { PageLoadingOverlay } from '@/components/page-loading-overlay'
import { PhoneActions } from '@/components/phone-actions'
import { PhotoUploadField } from '@/components/photo-upload-field'
import { Button } from '@/components/ui/button'
import { getResidentName, getResidentNickname, type ResidentEnFields } from '@/lib/resident-i18n'
import { formatCurrency, formatRoomNumber } from '@/lib/utils'

type Room = {
  _id: string
  roomNumber: number
  floor: number
  status: 'occupied' | 'vacant'
  monthlyRent: number | null
}

type ResidentBillingSummary = {
  billId: string
  billingMonth: string
  monthlyRent: number
  rentDue: number
  electricityDue: number
  wifiDue: number
  otherDue: number
  previousOutstanding: number
  previousDueRemaining: number
  totalPayable: number
  totalPaid: number
  remainingDue: number
  status: 'Paid' | 'Partially Paid' | 'Unpaid'
  isLocked: boolean
}

type Resident = {
  _id: string
  fullName: string
  nickname?: string
  en?: ResidentEnFields | null
  phone: string
  monthlyRent: number
  wifiCharge?: number
  advanceBalance?: number
  status: 'active' | 'inactive'
  roomId?: Room | null
  nidNumber?: string
  dateOfBirth?: string
  moveInDate: string
  moveOutDate?: string | null
  securityDeposit?: number | null
  profilePhoto?: { url?: string | null } | null
  spousePhoto?: { url?: string | null } | null
  billingSummary?: ResidentBillingSummary | null
}

const getCurrentMonthFirstDate = () => {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`
}

const empty = {
  fullName: '',
  nickname: '',
  spouseName: '',
  partnerNid: '',
  spouseDateOfBirth: '',
  fatherName: '',
  motherName: '',
  phone: '',
  alternativePhone: '',
  phoneImei: '',
  nidNumber: '',
  dateOfBirth: '',
  permanentAddress: '',
  roomId: '',
  monthlyRent: '',
  rentPaymentType: 'running',
  wifiCharge: '',
  moveInDate: getCurrentMonthFirstDate(),
  securityDeposit: '',
  photoUrl: '',
  spousePhotoUrl: '',
  nidFrontUrl: '',
  nidBackUrl: '',
}

const formFields: [keyof typeof empty, string, string][] = [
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
]

export function ResidentsPage() {
  const router = useRouter()
  const { lang } = useLanguage()
  const isBn = lang === 'bn'
  const [residents, setResidents] = useState<Resident[]>([])
  const [rooms, setRooms] = useState<Room[]>([])
  const [summary, setSummary] = useState({ total: 0, active: 0, vacant: 0 })
  const [search, setSearch] = useState('')
  const [floor, setFloor] = useState('0')
  const [status, setStatus] = useState('all')
  const [form, setForm] = useState<typeof empty>(empty)
  const [pendingFiles, setPendingFiles] = useState<{
    photoUrl: File | null
    spousePhotoUrl: File | null
    nidFrontUrl: File | null
    nidBackUrl: File | null
  }>({
    photoUrl: null,
    spousePhotoUrl: null,
    nidFrontUrl: null,
    nidBackUrl: null,
  })
  const [open, setOpen] = useState(false)
  const [ocrStatus, setOcrStatus] = useState<{ scanning: boolean; message: string; isError?: boolean }>({
    scanning: false,
    message: '',
  })
  const [scanningImei, setScanningImei] = useState(false)
  const imeiInputRef = useRef<HTMLInputElement>(null)
  const [scanningSpouseNid, setScanningSpouseNid] = useState(false)
  const [showSpouseNidFields, setShowSpouseNidFields] = useState(false)
  const [enFields, setEnFields] = useState<ResidentEnFields>({})
  const spouseNidInputRef = useRef<HTMLInputElement>(null)
  const autoCroppedPhotoRef = useRef(false)
  const autoCroppedSpousePhotoRef = useRef(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadedOnce, setLoadedOnce] = useState(false)
  const [collectTarget, setCollectTarget] = useState<CollectibleBillTarget | null>(null)

  const load = async () => {
    setLoading(true)
    try {
      const response = await fetch('/api/residents')
      const data = await response.json()
      if (response.ok) {
        setResidents(data.residents)
        setRooms(data.rooms)
        setSummary(data.summary)
      } else {
        setError(data.error)
      }
    } finally {
      setLoading(false)
      setLoadedOnce(true)
    }
  }

  useEffect(() => {
    load()
  }, [])

  useEffect(() => {
    if (!loadedOnce || rooms.length === 0) return
    const params = new URLSearchParams(window.location.search)
    const addRoomId = params.get('addRoom')
    if (addRoomId) {
      const target = rooms.find((r) => r._id === addRoomId && r.status === 'vacant')
      if (target) {
        setForm((current) => ({
          ...current,
          roomId: target._id,
          monthlyRent: target.monthlyRent != null ? String(target.monthlyRent) : current.monthlyRent,
        }))
        setOpen(true)
        window.history.replaceState({}, '', '/residents')
      }
    }
  }, [loadedOnce, rooms])

  const filteredResidents = useMemo(() => {
    const q = search.trim().toLowerCase()
    const fl = Number(floor || 0)
    return residents
      .filter((r) => {
        if (status !== 'all' && r.status !== status) return false
        if (fl && r.roomId?.floor !== fl) return false
        if (q) {
          const hay = `${r.fullName} ${r.nickname || ''} ${r.en?.fullName || ''} ${r.en?.nickname || ''} ${r.phone} ${r.roomId?.roomNumber ?? ''}`.toLowerCase()
          if (!hay.includes(q)) return false
        }
        return true
      })
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'active' ? -1 : 1
        const ra = a.roomId?.roomNumber ?? 999
        const rb = b.roomId?.roomNumber ?? 999
        return ra - rb
      })
  }, [residents, search, floor, status])

  const available = useMemo(() => rooms.filter((room) => room.status === 'vacant'), [rooms])
  const selectedRoom = rooms.find((room) => room._id === form.roomId)

  const update = (key: keyof typeof empty, value: string) =>
    setForm((current) => ({ ...current, [key]: value }))

  const selectRoom = (roomId: string) => {
    const chosenRoom = rooms.find((room) => room._id === roomId)
    setForm((current) => ({
      ...current,
      roomId,
      monthlyRent: chosenRoom?.monthlyRent != null ? String(chosenRoom.monthlyRent) : '',
    }))
  }

  const closeAddModal = () => {
    const unsavedUrls = [form.photoUrl, form.spousePhotoUrl, form.nidFrontUrl, form.nidBackUrl].filter(Boolean)
    for (const url of unsavedUrls) {
      if (url.startsWith('blob:')) {
        URL.revokeObjectURL(url)
      } else {
        fetch('/api/upload', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url }),
        }).catch(() => {})
      }
    }
    setOpen(false)
    setForm(empty)
    setPendingFiles({ photoUrl: null, spousePhotoUrl: null, nidFrontUrl: null, nidBackUrl: null })
    setOcrStatus({ scanning: false, message: '' })
    setShowSpouseNidFields(false)
    setEnFields({})
    autoCroppedPhotoRef.current = false
    autoCroppedSpousePhotoRef.current = false
    setError('')
  }

  const cropFaceFromImage = async (
    file: File,
    faceBox: [number, number, number, number],
  ): Promise<File | null> => {
    try {
      const bitmap = await createImageBitmap(file)
      const [ymin, xmin, ymax, xmax] = faceBox
      const rawX = (xmin / 1000) * bitmap.width
      const rawY = (ymin / 1000) * bitmap.height
      const rawW = ((xmax - xmin) / 1000) * bitmap.width
      const rawH = ((ymax - ymin) / 1000) * bitmap.height
      const padX = rawW * 0.06
      const padY = rawH * 0.06
      const sx = Math.max(0, Math.round(rawX - padX))
      const sy = Math.max(0, Math.round(rawY - padY))
      const sw = Math.min(bitmap.width - sx, Math.round(rawW + padX * 2))
      const sh = Math.min(bitmap.height - sy, Math.round(rawH + padY * 2))
      if (sw < 24 || sh < 24) {
        bitmap.close?.()
        return null
      }
      const canvas = document.createElement('canvas')
      canvas.width = sw
      canvas.height = sh
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        bitmap.close?.()
        return null
      }
      ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh)
      bitmap.close?.()
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.85),
      )
      if (!blob) return null
      return new File([blob], 'renter-photo.jpg', { type: 'image/jpeg' })
    } catch {
      return null
    }
  }

  const scanNidImage = async (file: File, side: 'front' | 'back') => {
    setOcrStatus({
      scanning: true,
      message: isBn
        ? side === 'front'
          ? 'NID (সামনে) থেকে তথ্য পড়া হচ্ছে...'
          : 'NID (পেছনে) থেকে ঠিকানা পড়া হচ্ছে...'
        : side === 'front'
          ? 'Reading NID Front details...'
          : 'Reading NID Back address...',
    })
    try {
      const fd = new FormData()
      fd.append('file', file)
      fd.append('side', side)
      const res = await fetch('/api/nid-ocr', { method: 'POST', body: fd })
      const json = await res.json().catch(() => ({}))
      if (res.status === 503 && json.configured === false) {
        setOcrStatus({ scanning: false, message: '' })
        return
      }
      if (!res.ok || !json.data) {
        setOcrStatus({
          scanning: false,
          message: isBn ? 'NID পড়া যায়নি — নিজে লিখে নিন।' : 'Could not auto-read NID — please enter manually.',
          isError: true,
        })
        return
      }

      const d = json.data as {
        fullName?: string
        fullNameEn?: string
        fatherName?: string
        fatherNameEn?: string
        motherName?: string
        motherNameEn?: string
        nidNumber?: string
        dateOfBirth?: string
        permanentAddress?: string
        permanentAddressEn?: string
        faceBox?: [number, number, number, number] | null
      }

      let filledCount = 0
      setForm((current) => {
        const next = { ...current }
        if (side === 'front') {
          const nameVal = isBn ? d.fullName || d.fullNameEn : d.fullNameEn || d.fullName
          const fatherVal = isBn ? d.fatherName || d.fatherNameEn : d.fatherNameEn || d.fatherName
          const motherVal = isBn ? d.motherName || d.motherNameEn : d.motherNameEn || d.motherName
          const addrVal = isBn ? d.permanentAddress || d.permanentAddressEn : d.permanentAddressEn || d.permanentAddress
          if (nameVal) {
            next.fullName = nameVal
            filledCount++
          }
          if (fatherVal) {
            next.fatherName = fatherVal
            filledCount++
          }
          if (motherVal) {
            next.motherName = motherVal
            filledCount++
          }
          if (d.nidNumber) {
            next.nidNumber = d.nidNumber
            filledCount++
          }
          if (d.dateOfBirth) {
            next.dateOfBirth = d.dateOfBirth
            filledCount++
          }
          if (addrVal) {
            next.permanentAddress = addrVal
            filledCount++
          }
        } else {
          const addrVal = isBn ? d.permanentAddress || d.permanentAddressEn : d.permanentAddressEn || d.permanentAddress
          if (addrVal) {
            next.permanentAddress = addrVal
            filledCount++
          }
        }
        return next
      })
      setEnFields((prev) => ({
        ...prev,
        ...(d.fullNameEn ? { fullName: d.fullNameEn } : {}),
        ...(d.fatherNameEn ? { fatherName: d.fatherNameEn } : {}),
        ...(d.motherNameEn ? { motherName: d.motherNameEn } : {}),
        ...(d.permanentAddressEn ? { permanentAddress: d.permanentAddressEn } : {}),
      }))

      if (side === 'front' && d.faceBox && (!form.photoUrl || autoCroppedPhotoRef.current)) {
        const cropped = await cropFaceFromImage(file, d.faceBox)
        if (cropped) {
          const previewUrl = URL.createObjectURL(cropped)
          autoCroppedPhotoRef.current = true
          setPendingFiles((prev) => ({ ...prev, photoUrl: cropped }))
          setForm((current) => {
            if (current.photoUrl && current.photoUrl.startsWith('blob:')) {
              URL.revokeObjectURL(current.photoUrl)
            }
            return { ...current, photoUrl: previewUrl }
          })
          filledCount++
        }
      }

      setOcrStatus({
        scanning: false,
        message:
          filledCount > 0
            ? isBn
              ? 'NID থেকে তথ্য অটো-পূরণ হয়েছে — প্রয়োজনে যাচাই করে নিন।'
              : 'Auto-filled from NID — please review before saving.'
            : isBn
              ? 'NID পড়া হয়েছে (ফাঁকা ঘর ছিল না)।'
              : 'NID scanned (no empty fields to fill).',
      })
    } catch {
      setOcrStatus({
        scanning: false,
        message: isBn ? 'NID স্ক্যান ব্যর্থ হয়েছে।' : 'NID scan failed.',
        isError: true,
      })
    }
  }

  const scanImeiImage = async (file: File | null) => {
    if (!file) return
    setScanningImei(true)
    setOcrStatus({
      scanning: true,
      message: isBn ? 'IMEI নাম্বার স্ক্যান করা হচ্ছে...' : 'Scanning IMEI numbers...',
    })
    try {
      let uploadFile = file
      if (file.type.startsWith('image/') && file.size > 180 * 1024) {
        try {
          const bitmap = await createImageBitmap(file)
          const maxDim = 1000
          const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height))
          const canvas = document.createElement('canvas')
          canvas.width = Math.max(1, Math.round(bitmap.width * scale))
          canvas.height = Math.max(1, Math.round(bitmap.height * scale))
          const ctx = canvas.getContext('2d')
          if (ctx) {
            ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
            const blob = await new Promise<Blob | null>((resolve) =>
              canvas.toBlob(resolve, 'image/jpeg', 0.8),
            )
            if (blob && blob.size < file.size) {
              uploadFile = new File([blob], 'imei.jpg', { type: 'image/jpeg' })
            }
          }
          bitmap.close?.()
        } catch {
          // Keep original file if compression fails
        }
      }

      const fd = new FormData()
      fd.append('file', uploadFile)
      fd.append('side', 'imei')
      const res = await fetch('/api/nid-ocr', { method: 'POST', body: fd })
      const json = await res.json().catch(() => ({}))
      const imeiText = typeof json?.data?.imei === 'string' ? json.data.imei.trim() : ''
      if (!res.ok || !imeiText) {
        setOcrStatus({
          scanning: false,
          message: isBn ? 'IMEI পাওয়া যায়নি — পরিষ্কার ছবি তুলুন বা নিজে লিখুন।' : 'No IMEI detected — try a clearer photo.',
          isError: true,
        })
        return
      }
      update('phoneImei', imeiText)
      setOcrStatus({
        scanning: false,
        message: isBn ? 'IMEI অটো-পূরণ হয়েছে।' : 'IMEI auto-filled.',
      })
    } catch {
      setOcrStatus({
        scanning: false,
        message: isBn ? 'IMEI স্ক্যান ব্যর্থ হয়েছে।' : 'IMEI scan failed.',
        isError: true,
      })
    } finally {
      setScanningImei(false)
      if (imeiInputRef.current) imeiInputRef.current.value = ''
    }
  }

  const scanSpouseNidImage = async (file: File | null) => {
    if (!file) return
    setScanningSpouseNid(true)
    setShowSpouseNidFields(true)
    setOcrStatus({
      scanning: true,
      message: isBn ? 'স্বামী/স্ত্রীর NID স্ক্যান করা হচ্ছে...' : 'Scanning spouse NID...',
    })
    try {
      let uploadFile = file
      if (file.type.startsWith('image/') && file.size > 180 * 1024) {
        try {
          const bitmap = await createImageBitmap(file)
          const maxDim = 1000
          const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height))
          const canvas = document.createElement('canvas')
          canvas.width = Math.max(1, Math.round(bitmap.width * scale))
          canvas.height = Math.max(1, Math.round(bitmap.height * scale))
          const ctx = canvas.getContext('2d')
          if (ctx) {
            ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
            const blob = await new Promise<Blob | null>((resolve) =>
              canvas.toBlob(resolve, 'image/jpeg', 0.8),
            )
            if (blob && blob.size < file.size) {
              uploadFile = new File([blob], 'spouse-nid.jpg', { type: 'image/jpeg' })
            }
          }
          bitmap.close?.()
        } catch {
          // Keep original file if compression fails
        }
      }

      const fd = new FormData()
      fd.append('file', uploadFile)
      fd.append('side', 'front')
      const res = await fetch('/api/nid-ocr', { method: 'POST', body: fd })
      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json.data) {
        setOcrStatus({
          scanning: false,
          message: isBn ? 'স্বামী/স্ত্রীর NID পড়া যায়নি — নিজে লিখে নিন।' : 'Could not read spouse NID — enter manually.',
          isError: true,
        })
        return
      }

      const d = json.data as {
        fullName?: string
        fullNameEn?: string
        nidNumber?: string
        dateOfBirth?: string
        faceBox?: [number, number, number, number] | null
      }

      const spouseDisplayName = isBn ? d.fullName || d.fullNameEn : d.fullNameEn || d.fullName
      setForm((current) => ({
        ...current,
        spouseName: spouseDisplayName || current.spouseName,
        partnerNid: d.nidNumber || current.partnerNid,
        spouseDateOfBirth: d.dateOfBirth || current.spouseDateOfBirth,
      }))
      if (d.fullNameEn) {
        setEnFields((prev) => ({ ...prev, spouseName: d.fullNameEn }))
      }

      if (d.faceBox && (!form.spousePhotoUrl || autoCroppedSpousePhotoRef.current)) {
        const cropped = await cropFaceFromImage(uploadFile, d.faceBox)
        if (cropped) {
          const previewUrl = URL.createObjectURL(cropped)
          autoCroppedSpousePhotoRef.current = true
          setPendingFiles((prev) => ({ ...prev, spousePhotoUrl: cropped }))
          setForm((current) => {
            if (current.spousePhotoUrl && current.spousePhotoUrl.startsWith('blob:')) {
              URL.revokeObjectURL(current.spousePhotoUrl)
            }
            return { ...current, spousePhotoUrl: previewUrl }
          })
        }
      }

      setOcrStatus({
        scanning: false,
        message: isBn
          ? 'স্বামী/স্ত্রীর তথ্য ও ছবি অটো-পূরণ হয়েছে।'
          : 'Spouse details and photo auto-filled.',
      })
    } catch {
      setOcrStatus({
        scanning: false,
        message: isBn ? 'স্বামী/স্ত্রীর NID স্ক্যান ব্যর্থ হয়েছে।' : 'Spouse NID scan failed.',
        isError: true,
      })
    } finally {
      setScanningSpouseNid(false)
      if (spouseNidInputRef.current) spouseNidInputRef.current.value = ''
    }
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const targetRoomNum = selectedRoom?.roomNumber ?? null
      const uploadedUrls: Partial<Record<'photoUrl' | 'spousePhotoUrl' | 'nidFrontUrl' | 'nidBackUrl', string>> = {}
      const pendingEntries: Array<['photoUrl' | 'spousePhotoUrl' | 'nidFrontUrl' | 'nidBackUrl', 'renter-photo' | 'spouse-photo' | 'nid-front' | 'nid-back', File | null]> = [
        ['photoUrl', 'renter-photo', pendingFiles.photoUrl],
        ['spousePhotoUrl', 'spouse-photo', pendingFiles.spousePhotoUrl],
        ['nidFrontUrl', 'nid-front', pendingFiles.nidFrontUrl],
        ['nidBackUrl', 'nid-back', pendingFiles.nidBackUrl],
      ]

      const toUpload = pendingEntries.filter(([, , file]) => file !== null)
      if (toUpload.length > 0) {
        const results = await Promise.all(
          toUpload.map(async ([fieldKey, photoType, file]) => {
            const fd = new FormData()
            fd.append('file', file!)
            if (targetRoomNum !== null) {
              fd.append('roomNumber', String(targetRoomNum))
            }
            const blobFolderName = (enFields.fullName || form.fullName).trim()
            if (blobFolderName) {
              fd.append('residentName', blobFolderName)
            }
            fd.append('photoType', photoType)
            const upRes = await fetch('/api/upload', { method: 'POST', body: fd })
            const upData = await upRes.json()
            if (!upRes.ok || !upData.url) {
              throw new Error(upData.error || (isBn ? 'ছবি আপলোড করা যায়নি।' : 'Failed to upload image.'))
            }
            return [fieldKey, upData.url as string] as const
          }),
        )
        for (const [fieldKey, url] of results) {
          uploadedUrls[fieldKey] = url
        }
      }

      const payload = {
        ...form,
        photoUrl: uploadedUrls.photoUrl ?? (form.photoUrl.startsWith('blob:') ? '' : form.photoUrl),
        spousePhotoUrl: uploadedUrls.spousePhotoUrl ?? (form.spousePhotoUrl.startsWith('blob:') ? '' : form.spousePhotoUrl),
        nidFrontUrl: uploadedUrls.nidFrontUrl ?? (form.nidFrontUrl.startsWith('blob:') ? '' : form.nidFrontUrl),
        nidBackUrl: uploadedUrls.nidBackUrl ?? (form.nidBackUrl.startsWith('blob:') ? '' : form.nidBackUrl),
        monthlyRent: Number(form.monthlyRent),
        wifiCharge: form.wifiCharge ? Number(form.wifiCharge) : 0,
        securityDeposit: form.securityDeposit ? Number(form.securityDeposit) : null,
        en: enFields,
      }

      const response = await fetch('/api/residents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await response.json()
      if (!response.ok) {
        setError(data.error)
      } else {
        for (const url of [form.photoUrl, form.spousePhotoUrl, form.nidFrontUrl, form.nidBackUrl]) {
          if (url && url.startsWith('blob:')) URL.revokeObjectURL(url)
        }
        setOpen(false)
        setForm(empty)
        setPendingFiles({ photoUrl: null, spousePhotoUrl: null, nidFrontUrl: null, nidBackUrl: null })
        setOcrStatus({ scanning: false, message: '' })
        setShowSpouseNidFields(false)
        setEnFields({})
        autoCroppedPhotoRef.current = false
        autoCroppedSpousePhotoRef.current = false
        load()
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : isBn ? 'সেভ করতে সমস্যা হয়েছে।' : 'Unable to save resident.')
    } finally {
      setSaving(false)
    }
  }

  const openQuickCollect = (resident: Resident) => {
    const bs = resident.billingSummary
    if (!bs) return
    setCollectTarget({
      billId: bs.billId,
      billingMonth: bs.billingMonth,
      residentId: resident._id,
      residentName: resident.fullName,
      roomNumber: resident.roomId?.roomNumber ?? 0,
      floor: resident.roomId?.floor ?? 0,
      rentDue: bs.rentDue,
      electricityDue: bs.electricityDue,
      wifiDue: bs.wifiDue,
      otherDue: bs.otherDue,
      previousDueRemaining: bs.previousDueRemaining,
      totalPayable: bs.totalPayable,
      totalPaid: bs.totalPaid,
      remainingDue: bs.remainingDue,
    })
  }

  const summaryItems: [string, number, string][] = [
    [isBn ? 'মোট ভাড়াটিয়া' : 'Total residents', summary.total, isBn ? 'সকল রেকর্ড' : 'All resident records'],
    [isBn ? 'চালু ভাড়াটিয়া' : 'Active residents', summary.active, isBn ? 'বর্তমানে বসবাসরত' : 'Currently living here'],
    [isBn ? 'খালি রুম' : 'Vacant rooms', summary.vacant, isBn ? 'ভাড়ার জন্য খালি' : 'Available for assignment'],
  ]

  if (!loadedOnce && loading) {
    return <PageLoadingOverlay />
  }

  return (
    <main className="mx-auto max-w-7xl px-2.5 py-3 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
      <div className="flex items-center justify-between gap-2 md:items-end">
        <div className="min-w-0">
          <div className="hidden sm:inline-flex mb-2 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600">
            <UserRound aria-hidden="true" className="size-3 text-slate-700" /> {isBn ? 'ভাড়াটিয়া ব্যবস্থাপনা' : 'Resident management'}
          </div>
          <h2 className="text-base sm:text-2xl lg:text-3xl font-bold tracking-tight text-slate-950 truncate">
            {isBn ? 'সকল ভাড়াটিয়া' : 'Residents'}
          </h2>
          <p className="hidden sm:block mt-1 max-w-xl text-xs sm:text-sm leading-relaxed text-slate-500">
            {isBn
              ? 'প্রতিটি রুমের ভাড়াটিয়ার তথ্য, মাসিক বকেয়া এবং সরাসরি বিল আদায় করুন।'
              : 'Keep resident details connected to their room, view monthly dues, and collect payments.'}
          </p>
        </div>
        <Button
          size="sm"
          className="shrink-0 text-xs sm:text-sm h-8 sm:h-9 px-2.5 sm:px-4"
          onClick={() => {
            setOpen(true)
            setError('')
          }}
        >
          <UserPlus data-icon="inline-start" className="size-3.5 sm:size-4" /> {isBn ? 'নতুন ভাড়াটিয়া' : 'Add resident'}
        </Button>
      </div>

      <section aria-label="Resident summary" className="mt-2.5 sm:mt-6 grid grid-cols-3 gap-2 sm:gap-4">
        {summaryItems.map(([label, value, detail], idx) => {
          const tones = [
            'border-indigo-200/80 bg-gradient-to-br from-white to-indigo-50/60 text-indigo-800',
            'border-emerald-200/80 bg-gradient-to-br from-white to-emerald-50/60 text-emerald-800',
            'border-amber-200/80 bg-gradient-to-br from-white to-amber-50/60 text-amber-800',
          ]
          return (
            <article key={label} className={`rounded-2xl border p-2.5 sm:p-4 shadow-2xs ${tones[idx % tones.length]}`}>
              <p className="text-[11px] sm:text-xs font-semibold leading-tight">{label}</p>
              <p className="mt-1 text-lg sm:text-2xl font-extrabold tracking-tight text-slate-950">{value}</p>
              <p className="hidden sm:block mt-0.5 text-xs text-slate-500">{detail}</p>
            </article>
          )
        })}
      </section>

      {/* Floor Filter Pills (Same as Home) */}
      <div className="mt-2.5 sm:mt-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="grid grid-cols-6 sm:flex items-center gap-1 sm:gap-1.5">
          {[0, 1, 2, 3, 4, 5].map((fl) => {
            const active = Number(floor) === fl
            return (
              <button
                key={fl}
                type="button"
                onClick={() => setFloor(String(fl))}
                className={`h-7 sm:h-8 rounded-full px-1 sm:px-3 text-[11px] sm:text-xs font-semibold transition text-center whitespace-nowrap ${
                  active
                    ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-xs'
                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {fl === 0 ? (isBn ? 'সব' : 'All') : isBn ? `${fl} তলা` : `F${fl}`}
              </button>
            )
          })}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <label className="relative flex-1 sm:w-64 min-w-0">
            <Search aria-hidden="true" className="absolute left-2.5 top-2 sm:top-2.5 size-3.5 sm:size-4 text-slate-400" />
            <input
              aria-label="Search residents"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isBn ? 'রুম, নাম বা ফোন খুঁজুন...' : 'Search room, name or phone...'}
              className="h-8 sm:h-9 w-full rounded-xl border border-slate-200 bg-white pl-7 sm:pl-9 pr-2 text-[11px] sm:text-sm outline-none focus:border-indigo-400"
            />
          </label>
          <select
            aria-label="Filter by status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="h-8 sm:h-9 rounded-xl border border-slate-200 bg-white px-2 sm:px-3 text-[11px] sm:text-sm shrink-0"
          >
            <option value="all">{isBn ? 'সব' : 'All'}</option>
            <option value="active">{isBn ? 'চালু' : 'Active'}</option>
            <option value="inactive">{isBn ? 'ছেড়ে দিয়েছে' : 'Inactive'}</option>
          </select>
        </div>
      </div>

      {error && !open && <p className="mt-2 text-xs sm:text-sm text-red-600">{error}</p>}

      {/* Home-Style Compact 2-Col Mobile / 3-4 Col Desktop Resident Cards (Sorted Serial by Room No.) */}
      <div className="mt-3 sm:mt-5 grid grid-cols-2 gap-2 sm:gap-3.5 lg:grid-cols-3 xl:grid-cols-4">
        {filteredResidents.map((resident) => {
          const bs = resident.billingSummary
          const displayName = getResidentName(lang, resident)
          const displayNick = getResidentNickname(lang, resident)
          const isActive = resident.status === 'active'
          const hasDue = Boolean(bs && bs.remainingDue > 0)

          return (
            <div
              key={resident._id}
              onClick={() => router.push(`/residents/${resident._id}`)}
              className={`group relative flex flex-col justify-between rounded-2xl sm:rounded-3xl border p-2 sm:p-3.5 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md cursor-pointer ${
                isActive
                  ? hasDue
                    ? 'border-rose-200/90 bg-gradient-to-b from-white to-rose-50/35 hover:border-rose-300'
                    : 'border-emerald-200/90 bg-gradient-to-b from-white to-emerald-50/35 hover:border-emerald-300'
                  : 'border-slate-200/80 bg-slate-50/50 hover:border-slate-300 opacity-85'
              }`}
            >
              <div>
                {/* Header: Photo + Room + Floor + Status */}
                <div className="flex items-start justify-between gap-1">
                  <div className="flex items-center gap-2 min-w-0">
                    {resident.profilePhoto?.url ? (
                      <img
                        src={resident.profilePhoto.url}
                        alt={displayName}
                        className="size-8 sm:size-10 rounded-xl sm:rounded-2xl object-cover border-2 border-indigo-100 shadow-xs shrink-0"
                      />
                    ) : (
                      <div
                        className={`flex size-8 sm:size-10 items-center justify-center rounded-xl sm:rounded-2xl font-bold text-xs shadow-xs shrink-0 ${
                          isActive
                            ? 'bg-gradient-to-br from-indigo-600 to-violet-600 text-white'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {resident.roomId ? formatRoomNumber(resident.roomId.roomNumber) : '—'}
                      </div>
                    )}
                    <div className="min-w-0">
                      <h3 className="text-xs sm:text-sm font-bold text-slate-900 leading-snug truncate">
                        {resident.roomId
                          ? `${isBn ? 'রুম' : 'Room'} ${formatRoomNumber(resident.roomId.roomNumber)}`
                          : isBn
                            ? 'খালি'
                            : 'Vacated'}
                      </h3>
                      <p className="text-[10.5px] text-slate-500">
                        {resident.roomId ? (isBn ? `${resident.roomId.floor} তলা` : `Floor ${resident.roomId.floor}`) : '—'}
                      </p>
                    </div>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-1.5 sm:px-2 py-0.5 text-[10px] font-semibold shrink-0 ${
                      isActive
                        ? 'bg-emerald-100/90 text-emerald-800 border border-emerald-200'
                        : 'bg-slate-100 text-slate-500 border border-slate-200'
                    }`}
                  >
                    <span className={`size-1.5 rounded-full ${isActive ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                    <span className="hidden sm:inline">
                      {isActive ? (isBn ? 'চালু' : 'Active') : isBn ? 'ছেড়ে দিয়েছে' : 'Inactive'}
                    </span>
                  </span>
                </div>

                {/* Name + Direct Call/WhatsApp */}
                <div className="mt-1.5 sm:mt-2.5 pb-1 sm:pb-2 border-b border-slate-100 space-y-0.5">
                  <p className="text-xs font-semibold text-slate-900 leading-snug truncate">
                    {displayName}
                    {displayNick ? <span className="text-slate-400 font-normal"> ({displayNick})</span> : null}
                  </p>
                  <PhoneActions phone={resident.phone} compact />
                </div>

                {/* Compact 1-Row Rent & Due Strip */}
                <div className="mt-1.5 grid grid-cols-2 gap-1 text-[10.5px] sm:text-xs">
                  <div className="flex items-center justify-between gap-1 rounded-lg bg-indigo-50/70 border border-indigo-100/80 px-1.5 py-0.5">
                    <Home className="size-3 text-indigo-500 shrink-0" />
                    <span className="font-bold text-slate-900 truncate">{formatCurrency(resident.monthlyRent)}</span>
                  </div>
                  <div
                    className={`flex items-center justify-between gap-1 rounded-lg border px-1.5 py-0.5 ${
                      hasDue
                        ? 'bg-rose-50/80 border-rose-200/80 text-rose-700'
                        : 'bg-emerald-50/70 border-emerald-100/80 text-emerald-700'
                    }`}
                  >
                    <span className="text-[9.5px] font-semibold shrink-0">{isBn ? 'বকেয়া' : 'Due'}</span>
                    <span className="font-bold truncate">{bs ? formatCurrency(bs.remainingDue) : '৳0'}</span>
                  </div>
                </div>
              </div>

              {/* Optional Collect Action (only when an unlocked bill exists) */}
              {bs && !bs.isLocked && (
                <div className="mt-1.5 pt-1 border-t border-slate-100 flex justify-end">
                  <Button
                    size="xs"
                    className="h-6 px-2 text-[10.5px]"
                    onClick={(e) => {
                      e.stopPropagation()
                      openQuickCollect(resident)
                    }}
                  >
                    <CreditCard className="size-3" /> {isBn ? 'আদায়' : 'Collect'}
                  </Button>
                </div>
              )}
            </div>
          )
        })}

        {filteredResidents.length === 0 && (
          <div className="col-span-2 lg:col-span-3 xl:col-span-4 rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
            {isBn ? 'কোনো ভাড়াটিয়া পাওয়া যায়নি।' : 'No residents found.'}
          </div>
        )}
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-slate-950/40 backdrop-blur-xs p-2 sm:p-4 sm:items-center">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-resident-title"
            className="my-auto w-full max-w-3xl lg:max-w-5xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white p-3.5 sm:p-6 lg:p-7 shadow-2xl border border-indigo-100"
          >
            <div className="flex items-start justify-between">
              <div>
                <p className="text-[11px] font-semibold text-indigo-600">
                  {isBn ? 'ভাড়াটিয়ার তথ্য' : 'Resident record'}
                </p>
                <h3 id="add-resident-title" className="text-base sm:text-2xl font-bold tracking-tight text-slate-950">
                  {isBn ? 'নতুন ভাড়াটিয়া যোগ করুন' : 'Add new resident'}
                </h3>
              </div>
              <Button variant="ghost" size="icon" aria-label="Close" onClick={closeAddModal}>
                <X />
              </Button>
            </div>
            <form onSubmit={submit} className="mt-3 sm:mt-5 grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3.5">
              {/* Photos & Documents (Camera + Gallery + Vercel Blob) */}
              <div className="col-span-2 lg:col-span-4 grid grid-cols-2 sm:grid-cols-4 gap-2 pb-2 border-b border-slate-100">
                <PhotoUploadField
                  label={isBn ? 'ভাড়াটিয়ার ছবি' : 'Renter Photo'}
                  photoType="renter-photo"
                  roomNumber={selectedRoom?.roomNumber ?? null}
                  value={form.photoUrl || null}
                  deferUpload
                  onPendingFileChange={(file) => {
                    autoCroppedPhotoRef.current = false
                    setPendingFiles((prev) => ({ ...prev, photoUrl: file }))
                  }}
                  onChange={(url) => update('photoUrl', url ?? '')}
                />
                <PhotoUploadField
                  label={isBn ? 'স্ত্রী/স্বামীর ছবি' : 'Spouse Photo'}
                  photoType="spouse-photo"
                  roomNumber={selectedRoom?.roomNumber ?? null}
                  value={form.spousePhotoUrl || null}
                  deferUpload
                  onPendingFileChange={(file) => {
                    autoCroppedSpousePhotoRef.current = false
                    setPendingFiles((prev) => ({ ...prev, spousePhotoUrl: file }))
                  }}
                  onChange={(url) => update('spousePhotoUrl', url ?? '')}
                />
                <PhotoUploadField
                  label={isBn ? 'NID (সামনে) / জন্ম নিবন্ধন' : 'NID Front / Birth Cert'}
                  photoType="nid-front"
                  roomNumber={selectedRoom?.roomNumber ?? null}
                  value={form.nidFrontUrl || null}
                  deferUpload
                  onPendingFileChange={(file) => setPendingFiles((prev) => ({ ...prev, nidFrontUrl: file }))}
                  onFileProcessed={(file) => {
                    void scanNidImage(file, 'front')
                  }}
                  onChange={(url) => update('nidFrontUrl', url ?? '')}
                />
                <PhotoUploadField
                  label={isBn ? 'NID (পেছনে)' : 'NID Back'}
                  photoType="nid-back"
                  roomNumber={selectedRoom?.roomNumber ?? null}
                  value={form.nidBackUrl || null}
                  deferUpload
                  onPendingFileChange={(file) => setPendingFiles((prev) => ({ ...prev, nidBackUrl: file }))}
                  onFileProcessed={(file) => {
                    void scanNidImage(file, 'back')
                  }}
                  onChange={(url) => update('nidBackUrl', url ?? '')}
                />
                {(ocrStatus.scanning || ocrStatus.message) && (
                  <div
                    className={`col-span-2 sm:col-span-4 flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium ${
                      ocrStatus.isError
                        ? 'bg-amber-50 text-amber-700 border border-amber-200'
                        : 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                    }`}
                  >
                    {ocrStatus.scanning ? (
                      <Loader2 className="size-3.5 animate-spin shrink-0" />
                    ) : (
                      <Sparkles className="size-3.5 shrink-0" />
                    )}
                    <span>{ocrStatus.message}</span>
                  </div>
                )}
              </div>

              {formFields.map(([key, bnLabel, enLabel]) => (
                <div key={key} className="contents">
                  <label className="flex flex-col gap-1 text-[11px] sm:text-xs font-semibold text-slate-700">
                    {isBn ? bnLabel : enLabel}
                    {key === 'phoneImei' ? (
                      <div className="relative">
                        <input
                          type="text"
                          value={form[key]}
                          onChange={(e) => update(key, e.target.value)}
                          className="h-8.5 sm:h-9 w-full rounded-xl border border-slate-200 pl-2.5 pr-9 text-xs sm:text-sm font-normal focus:border-indigo-500 focus:outline-none"
                        />
                        <input
                          ref={imeiInputRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => void scanImeiImage(e.target.files?.[0] ?? null)}
                        />
                        <button
                          type="button"
                          disabled={scanningImei}
                          onClick={() => imeiInputRef.current?.click()}
                          aria-label={isBn ? 'IMEI স্ক্যান করুন' : 'Scan IMEI'}
                          title={isBn ? 'ক্যামেরা দিয়ে IMEI স্ক্যান করুন' : 'Scan IMEI with camera'}
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-500 hover:bg-indigo-50 hover:text-indigo-600 disabled:opacity-50"
                        >
                          {scanningImei ? (
                            <Loader2 className="size-4 animate-spin text-indigo-600" />
                          ) : (
                            <Camera className="size-4" />
                          )}
                        </button>
                      </div>
                    ) : key === 'spouseName' ? (
                      <div className="relative">
                        <input
                          type="text"
                          value={form[key]}
                          onChange={(e) => update(key, e.target.value)}
                          className="h-8.5 sm:h-9 w-full rounded-xl border border-slate-200 pl-2.5 pr-9 text-xs sm:text-sm font-normal focus:border-indigo-500 focus:outline-none"
                        />
                        <input
                          ref={spouseNidInputRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => void scanSpouseNidImage(e.target.files?.[0] ?? null)}
                        />
                        <button
                          type="button"
                          disabled={scanningSpouseNid}
                          onClick={() => spouseNidInputRef.current?.click()}
                          aria-label={isBn ? 'স্বামী/স্ত্রীর NID স্ক্যান করুন' : 'Scan Spouse NID'}
                          title={
                            isBn
                              ? 'স্বামী/স্ত্রীর NID (সামনে) বা জন্ম নিবন্ধন স্ক্যান করুন'
                              : 'Scan spouse NID front or birth certificate'
                          }
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-500 hover:bg-indigo-50 hover:text-indigo-600 disabled:opacity-50"
                        >
                          {scanningSpouseNid ? (
                            <Loader2 className="size-4 animate-spin text-indigo-600" />
                          ) : (
                            <Camera className="size-4" />
                          )}
                        </button>
                      </div>
                    ) : (
                      <input
                        required={key === 'fullName' || key === 'phone' || key === 'moveInDate'}
                        type={key === 'moveInDate' || key === 'dateOfBirth' ? 'date' : 'text'}
                        value={form[key]}
                        onChange={(e) => update(key, e.target.value)}
                        className="h-8.5 sm:h-9 rounded-xl border border-slate-200 px-2.5 text-xs sm:text-sm font-normal focus:border-indigo-500 focus:outline-none"
                      />
                    )}
                  </label>
                  {key === 'alternativePhone' && showSpouseNidFields && (
                    <>
                      <label className="flex flex-col gap-1 text-[11px] sm:text-xs font-semibold text-slate-700">
                        {isBn ? 'স্বামী/স্ত্রীর এনআইডি / জন্ম নিবন্ধন' : 'Spouse NID / Birth Reg'}
                        <input
                          type="text"
                          value={form.partnerNid}
                          onChange={(e) => update('partnerNid', e.target.value)}
                          className="h-8.5 sm:h-9 rounded-xl border border-indigo-200 bg-indigo-50/30 px-2.5 text-xs sm:text-sm font-normal focus:border-indigo-500 focus:outline-none"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-[11px] sm:text-xs font-semibold text-slate-700">
                        {isBn ? 'স্বামী/স্ত্রীর জন্ম তারিখ' : 'Spouse DOB'}
                        <input
                          type="date"
                          value={form.spouseDateOfBirth}
                          onChange={(e) => update('spouseDateOfBirth', e.target.value)}
                          className="h-8.5 sm:h-9 rounded-xl border border-indigo-200 bg-indigo-50/30 px-2.5 text-xs sm:text-sm font-normal focus:border-indigo-500 focus:outline-none"
                        />
                      </label>
                    </>
                  )}
                </div>
              ))}
              <label className="flex flex-col gap-1 text-[11px] sm:text-xs font-semibold text-slate-700">
                {isBn ? 'রুম *' : 'Room *'}
                <select
                  required
                  value={form.roomId}
                  onChange={(e) => selectRoom(e.target.value)}
                  className="h-8.5 sm:h-9 rounded-xl border border-slate-200 bg-white px-2 text-xs sm:text-sm font-normal focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">{isBn ? 'রুম বাছুন' : 'Select room'}</option>
                  {available.map((room) => (
                    <option key={room._id} value={room._id}>
                      {isBn ? `রুম ${formatRoomNumber(room.roomNumber)} · ${room.floor} তলা` : `R${formatRoomNumber(room.roomNumber)} · F${room.floor}`}
                      {room.monthlyRent != null ? ` (${formatCurrency(room.monthlyRent)})` : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[11px] sm:text-xs font-semibold text-slate-700">
                {isBn ? 'মাসিক ভাড়া (৳) *' : 'Monthly rent *'}
                <input
                  required
                  min="0"
                  type="number"
                  value={form.monthlyRent}
                  onChange={(e) => update('monthlyRent', e.target.value)}
                  className="h-8.5 sm:h-9 rounded-xl border border-slate-200 px-2.5 text-xs sm:text-sm font-normal focus:border-indigo-500 focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] sm:text-xs font-semibold text-slate-700">
                {isBn ? 'ভাড়ার ধরন *' : 'Rent cycle *'}
                <select
                  value={form.rentPaymentType}
                  onChange={(e) => update('rentPaymentType', e.target.value)}
                  className="h-8.5 sm:h-9 rounded-xl border border-slate-200 bg-white px-2 text-xs sm:text-sm font-normal focus:border-indigo-500 focus:outline-none"
                >
                  <option value="running">{isBn ? 'চলতি মাস (অগ্রিম)' : 'Running (current month)'}</option>
                  <option value="postpaid">{isBn ? 'মাস শেষে (থাকার পর)' : 'Postpaid (after stay)'}</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[11px] sm:text-xs font-semibold text-slate-700">
                {isBn ? 'জামানত / অ্যাডভান্স (৳)' : 'Security deposit'}
                <input
                  min="0"
                  type="number"
                  value={form.securityDeposit}
                  onChange={(e) => update('securityDeposit', e.target.value)}
                  className="h-8.5 sm:h-9 rounded-xl border border-slate-200 px-2.5 text-xs sm:text-sm font-normal focus:border-indigo-500 focus:outline-none"
                />
              </label>
              {error && <p className="col-span-2 lg:col-span-4 text-xs sm:text-sm text-red-600">{error}</p>}
              <div className="col-span-2 lg:col-span-4 flex flex-col sm:flex-row items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <span className="text-[11px] sm:text-xs text-slate-400 text-center sm:text-left">
                  {selectedRoom
                    ? isBn
                      ? `${selectedRoom.floor} তলা · রুম ${formatRoomNumber(selectedRoom.roomNumber)} খালি আছে${
                          selectedRoom.monthlyRent != null ? ` · নির্ধারিত ভাড়া ${formatCurrency(selectedRoom.monthlyRent)}` : ''
                        }`
                      : `Floor ${selectedRoom.floor} · Room ${formatRoomNumber(selectedRoom.roomNumber)} available${
                          selectedRoom.monthlyRent != null ? ` · Default rent ${formatCurrency(selectedRoom.monthlyRent)}` : ''
                        }`
                    : isBn
                      ? 'রুম নির্বাচন করলে ফ্লোর ও ভাড়া দেখাবে।'
                      : 'Room floor appears after selection.'}
                </span>
                <Button type="submit" disabled={saving} className="w-full sm:w-auto">
                  {saving ? (isBn ? 'সেভ হচ্ছে...' : 'Saving...') : isBn ? 'ভাড়াটিয়া সেভ করুন' : 'Save resident'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <CollectPaymentModal
        target={collectTarget}
        onClose={() => setCollectTarget(null)}
        onSuccess={() => {
          load()
        }}
      />
    </main>
  )
}
