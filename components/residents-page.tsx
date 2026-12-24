'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { Camera, CreditCard, Loader2, Search, Sparkles, UserPlus, UserRound, X } from 'lucide-react'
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
    return residents.filter((r) => {
      if (status !== 'all' && r.status !== status) return false
      if (fl && r.roomId?.floor !== fl) return false
      if (q) {
        const hay = `${r.fullName} ${r.nickname || ''} ${r.en?.fullName || ''} ${r.en?.nickname || ''} ${r.phone} ${r.roomId?.roomNumber ?? ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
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

      <div className="mt-2.5 sm:mt-5 flex items-center gap-1.5 sm:gap-2.5">
        <label className="relative flex-1 min-w-0">
          <Search aria-hidden="true" className="absolute left-2.5 top-2 sm:top-2.5 size-3.5 sm:size-4 text-slate-400" />
          <input
            aria-label="Search residents"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isBn ? 'নাম বা ফোন খুঁজুন...' : 'Search name/phone...'}
            className="h-8 sm:h-9 w-full rounded-xl border border-slate-200 bg-white pl-7 sm:pl-9 pr-2 text-[11px] sm:text-sm outline-none focus:border-slate-400"
          />
        </label>
        <select
          aria-label="Filter by floor"
          value={floor}
          onChange={(e) => setFloor(e.target.value)}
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
          aria-label="Filter by status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="h-8 sm:h-9 rounded-xl border border-slate-200 bg-white px-1.5 sm:px-3 text-[11px] sm:text-sm shrink-0"
        >
          <option value="all">{isBn ? 'সব' : 'All'}</option>
          <option value="active">{isBn ? 'সক্রিয়' : 'Active'}</option>
          <option value="inactive">{isBn ? 'ছেড়ে দিয়েছে' : 'Inactive'}</option>
        </select>
      </div>

      {error && !open && <p className="mt-2 text-xs sm:text-sm text-red-600">{error}</p>}

      {/* Mobile & Tablet Compact Card View (No Side-Scrolling!) */}
      <div className="mt-2.5 space-y-2 lg:hidden">
        {filteredResidents.map((resident) => {
          const bs = resident.billingSummary
          const displayName = getResidentName(lang, resident)
          const displayNick = getResidentNickname(lang, resident)
          return (
            <article
              key={resident._id}
              className="rounded-xl border border-slate-200 bg-white p-2.5 shadow-2xs transition hover:border-slate-300"
            >
              {/* Header: Room badge + Resident Name & Status */}
              <div className="flex items-start justify-between gap-2 pb-1.5 border-b border-slate-100">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-slate-950 text-xs truncate">
                      {resident.roomId
                        ? displayNick
                          ? `(${displayNick} - ${isBn ? 'রুম' : 'Room'} ${formatRoomNumber(resident.roomId.roomNumber)})`
                          : `${isBn ? 'রুম' : 'Room'} ${formatRoomNumber(resident.roomId.roomNumber)}`
                        : isBn
                          ? 'ছেড়ে দিয়েছে'
                          : 'Vacated'}
                    </span>
                    {resident.roomId && (
                      <span className="text-[10px] font-medium text-slate-400 shrink-0">
                        {isBn ? `${resident.roomId.floor} তলা` : `F${resident.roomId.floor}`}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 mt-0.5 text-[11px]">
                    <Link
                      href={`/residents/${resident._id}`}
                      className="font-medium text-slate-800 hover:underline truncate"
                    >
                      {displayName}
                    </Link>
                    <span className="text-slate-300">·</span>
                    <PhoneActions phone={resident.phone} compact className="shrink-0" />
                  </div>
                </div>
                <span
                  className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-medium shrink-0 ${
                    resident.status === 'active'
                      ? 'border border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border border-slate-200 bg-slate-50 text-slate-500'
                  }`}
                >
                  {resident.status === 'active'
                    ? isBn
                      ? 'চালু'
                      : 'Active'
                    : isBn
                      ? 'ছেড়ে দিয়েছে'
                      : 'Inactive'}
                </span>
              </div>

              {/* Compact 4-Column Breakdown Strip */}
              <div className="grid grid-cols-4 gap-1 py-1.5 text-center bg-slate-50/70 rounded-lg my-1.5 px-1">
                <div>
                  <p className="text-[9px] text-slate-400">{isBn ? 'ভাড়া' : 'Rent'}</p>
                  <p className="text-[11px] font-semibold text-slate-800">{formatCurrency(resident.monthlyRent)}</p>
                </div>
                <div>
                  <p className="text-[9px] text-slate-400">{isBn ? 'বিদ্যুৎ' : 'Elec'}</p>
                  <p className="text-[11px] font-semibold text-slate-800">{bs ? formatCurrency(bs.electricityDue) : '—'}</p>
                </div>
                <div>
                  <p className="text-[9px] text-slate-400">{isBn ? 'ওয়াইফাই' : 'WiFi'}</p>
                  <p className="text-[11px] font-semibold text-slate-800">
                    {bs ? formatCurrency(bs.wifiDue) : formatCurrency(resident.wifiCharge ?? 0)}
                  </p>
                </div>
                <div>
                  <p className="text-[9px] text-slate-400">{isBn ? 'বকেয়া' : 'Due'}</p>
                  <p className="text-[11px] font-bold text-rose-600">{bs ? formatCurrency(bs.remainingDue) : '—'}</p>
                </div>
              </div>

              {/* Compact Footer Row */}
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10.5px] text-slate-500 truncate">
                  {bs ? (
                    <>
                      {isBn ? 'বিল:' : 'Bill:'}{' '}
                      <span className="font-semibold text-slate-800">{formatCurrency(bs.totalPayable)}</span>
                      {' · '}
                      {isBn ? 'জমা:' : 'Paid:'}{' '}
                      <span className="font-semibold text-emerald-700">{formatCurrency(bs.totalPaid)}</span>
                    </>
                  ) : (
                    <span className="text-slate-400">{isBn ? 'বিল হয়নি' : 'No active bill'}</span>
                  )}
                </p>

                <div className="flex items-center gap-1 shrink-0">
                  {bs && !bs.isLocked && (
                    <Button size="xs" className="h-6.5 px-2 text-[11px]" onClick={() => openQuickCollect(resident)}>
                      <CreditCard className="size-3" /> {isBn ? 'আদায়' : 'Collect'}
                    </Button>
                  )}
                  <Link
                    href={`/residents/${resident._id}`}
                    className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 shadow-2xs hover:bg-slate-50"
                  >
                    {isBn ? 'প্রোফাইল' : 'Profile'}
                  </Link>
                </div>
              </div>
            </article>
          )
        })}

        {residents.length === 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
            {isBn ? 'কোনো ভাড়াটিয়া পাওয়া যায়নি।' : 'No residents found.'}
          </div>
        )}
      </div>

      {/* Desktop Table View */}
      <div className="mt-4 sm:mt-5 hidden lg:block overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1000px] text-left text-xs sm:text-sm">
            <thead className="border-b border-slate-100 bg-slate-50 text-[11px] sm:text-xs uppercase tracking-wide text-slate-400">
              <tr>
                <th className="px-3.5 py-3">{isBn ? 'রুম' : 'Room'}</th>
                <th className="px-3.5 py-3">{isBn ? 'ভাড়াটিয়ার নাম' : 'Resident name'}</th>
                <th className="px-3.5 py-3">{isBn ? 'মাসিক ভাড়া' : 'Monthly rent'}</th>
                <th className="px-3.5 py-3">{isBn ? 'বিদ্যুৎ বাকি' : 'Electricity due'}</th>
                <th className="px-3.5 py-3">{isBn ? 'ওয়াইফাই বাকি' : 'WiFi due'}</th>
                <th className="px-3.5 py-3">{isBn ? 'আগের বকেয়া' : 'Prev. due'}</th>
                <th className="px-3.5 py-3">{isBn ? 'মোট বিল' : 'Total payable'}</th>
                <th className="px-3.5 py-3">{isBn ? 'মোট জমা' : 'Total paid'}</th>
                <th className="px-3.5 py-3">{isBn ? 'মোট বকেয়া' : 'Remaining due'}</th>
                <th className="px-3.5 py-3">{isBn ? 'অবস্থা' : 'Status'}</th>
                <th className="px-3.5 py-3 text-right">{isBn ? 'অ্যাকশন' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredResidents.map((resident) => {
                const bs = resident.billingSummary
                const displayName = getResidentName(lang, resident)
                const displayNick = getResidentNickname(lang, resident)
                return (
                  <tr key={resident._id} className="hover:bg-slate-50">
                    <td className="px-3.5 py-3 font-medium text-slate-800">
                      {resident.roomId
                        ? `${
                            displayNick
                              ? `(${displayNick} - ${isBn ? 'রুম' : 'Room'} ${formatRoomNumber(resident.roomId.roomNumber)})`
                              : `${isBn ? 'রুম' : 'Room'} ${formatRoomNumber(resident.roomId.roomNumber)}`
                          }${resident.status === 'inactive' ? (isBn ? ' (ছেড়ে দিয়েছে)' : ' (Vacated)') : ''}`
                        : isBn
                          ? 'ছেড়ে দিয়েছে'
                          : 'Vacated'}
                      <p className="mt-0.5 text-[11px] font-normal text-slate-400">
                        {resident.roomId ? (isBn ? `${resident.roomId.floor} তলা` : `Floor ${resident.roomId.floor}`) : '—'}
                      </p>
                    </td>
                    <td className="px-3.5 py-3">
                      <Link href={`/residents/${resident._id}`} className="font-medium text-slate-900 hover:underline">
                        {displayName}
                        {displayNick ? <span className="text-slate-400 font-normal"> ({displayNick})</span> : null}
                      </Link>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400">
                        <PhoneActions phone={resident.phone} compact />
                        {bs ? <span>· Bill {bs.billingMonth}</span> : null}
                      </div>
                    </td>
                    <td className="px-3.5 py-3 text-slate-700">{formatCurrency(resident.monthlyRent)}</td>
                    <td className="px-3.5 py-3 text-slate-700">
                      {bs ? formatCurrency(bs.electricityDue) : <span className="text-slate-400">—</span>}
                    </td>
                    <td className="px-3.5 py-3 text-slate-700">
                      {bs ? formatCurrency(bs.wifiDue) : formatCurrency(resident.wifiCharge ?? 0)}
                    </td>
                    <td className="px-3.5 py-3 text-slate-700">
                      {bs ? (
                        <span className={bs.previousOutstanding > 0 ? 'font-medium text-amber-700' : 'text-slate-500'}>
                          {formatCurrency(bs.previousOutstanding)}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-3.5 py-3 font-semibold text-slate-900">
                      {bs ? (
                        formatCurrency(bs.totalPayable)
                      ) : (
                        <span className="font-normal text-slate-400">{isBn ? 'বিল হয়নি' : 'No bill'}</span>
                      )}
                    </td>
                    <td className="px-3.5 py-3 font-medium text-emerald-700">
                      {bs ? formatCurrency(bs.totalPaid) : <span className="font-normal text-slate-400">—</span>}
                    </td>
                    <td className="px-3.5 py-3 font-semibold text-rose-600">
                      {bs ? formatCurrency(bs.remainingDue) : <span className="font-normal text-slate-400">—</span>}
                    </td>
                    <td className="px-3.5 py-3">
                      <span className={resident.status === 'active' ? 'text-emerald-600 font-medium' : 'text-slate-400'}>
                        {resident.status === 'active'
                          ? isBn
                            ? 'চালু'
                            : 'Active'
                          : isBn
                            ? 'ছেড়ে দিয়েছে'
                            : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-3.5 py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {bs && !bs.isLocked && (
                          <Button size="xs" onClick={() => openQuickCollect(resident)}>
                            <CreditCard className="size-3" /> {isBn ? 'আদায়' : 'Collect'}
                          </Button>
                        )}
                        <Link
                          href={`/residents/${resident._id}`}
                          className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 shadow-xs hover:bg-slate-50 hover:text-slate-900"
                        >
                          {isBn ? 'প্রোফাইল' : 'Profile'}
                        </Link>
                      </div>
                    </td>
                  </tr>
                )
              })}
              {residents.length === 0 && (
                <tr>
                  <td colSpan={11} className="px-5 py-12 text-center text-xs sm:text-sm text-slate-500">
                    No residents found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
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
