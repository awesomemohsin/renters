'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowLeftRight, ChevronRight, CircleDollarSign, DoorOpen, Pencil, StickyNote, UserPlus, Users, X, Zap, type LucideIcon } from 'lucide-react'
import { useLanguage } from '@/components/language-provider'
import { PageLoadingOverlay } from '@/components/page-loading-overlay'
import { PhoneActions } from '@/components/phone-actions'
import { Button } from '@/components/ui/button'
import { pickLocalized } from '@/lib/resident-i18n'
import { useModalBackHandler } from '@/lib/use-modal-back-handler'
import { formatCurrency, formatRoomNumber } from '@/lib/utils'

type PastRoomResident = {
  _id: string
  fullName: string
  nickname?: string
  en?: { fullName?: string; nickname?: string } | null
  phone: string
  moveInDate: string
  moveOutDate: string
  photoUrl: string
}

type Room = {
  _id: string
  roomNumber: number
  floor: number
  status: 'occupied' | 'vacant'
  monthlyRent: number | null
  notes?: string
  subMeterNumber?: string | null
  mainMeterName?: string | null
  mainMeterSerial?: string | null
  currentResidentId?: string | null
  currentResident: string | null
  currentResidentNickname?: string | null
  currentResidentEn?: { fullName?: string; nickname?: string } | null
  currentResidentPhone?: string
  currentResidentMoveInDate?: string
  currentResidentPhoto?: string
  pastResidents?: PastRoomResident[]
}

const floors = [
  { value: 0, label: 'All floors' },
  { value: 1, label: '1st floor' },
  { value: 2, label: '2nd floor' },
  { value: 3, label: '3rd floor' },
  { value: 4, label: '4th floor' },
  { value: 5, label: '5th floor' },
]

export function RoomsPage() {
  const { lang } = useLanguage()
  const isBn = lang === 'bn'
  const [rooms, setRooms] = useState<Room[]>([])
  const [selectedFloor, setSelectedFloor] = useState(0)
  const [selectedRoom, setSelectedRoom] = useState<Room | null>(null)
  const [rent, setRent] = useState('')
  const [notes, setNotes] = useState('')
  const [status, setStatus] = useState<Room['status']>('vacant')
  const [isSaving, setIsSaving] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [switchOpen, setSwitchOpen] = useState(false)
  const [targetRoomId, setTargetRoomId] = useState('')
  const [switching, setSwitching] = useState(false)
  const [bulkOpen, setBulkOpen] = useState(false)
  const [bulkRents, setBulkRents] = useState<Record<number, string>>({})
  const [savingBulk, setSavingBulk] = useState(false)

  const loadRooms = () => {
    setLoading(true)
    fetch('/api/rooms')
      .then((response) => response.json())
      .then((data) => setRooms(data.rooms ?? []))
      .catch(() => setError('Unable to load rooms.'))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    loadRooms()
  }, [])

  useModalBackHandler(Boolean(selectedRoom), () => setSelectedRoom(null))
  useModalBackHandler(bulkOpen, () => {
    if (savingBulk) return false
    setBulkOpen(false)
  })

  const filteredRooms = useMemo(
    () => (selectedFloor ? rooms.filter((room) => room.floor === selectedFloor) : rooms),
    [rooms, selectedFloor],
  )
  const occupiedCount = filteredRooms.filter((room) => room.status === 'occupied').length
  const vacantCount = filteredRooms.length - occupiedCount
  const totalMonthlyRent = filteredRooms.reduce((sum, room) => sum + Number(room.monthlyRent ?? 0), 0)

  const summaryCards: { label: string; value: string; detail: string; icon: LucideIcon }[] = [
    {
      label: selectedFloor ? (isBn ? `${selectedFloor} তলার রুম` : `Floor ${selectedFloor}`) : isBn ? 'মোট রুম' : 'Total rooms',
      value: String(filteredRooms.length),
      detail: isBn ? `${occupiedCount} ভাড়া · ${vacantCount} খালি` : `${occupiedCount} occ · ${vacantCount} vac`,
      icon: DoorOpen,
    },
    {
      label: isBn ? 'ভাড়া / খালি' : 'Occupied / Vac',
      value: `${occupiedCount} / ${vacantCount}`,
      detail: isBn ? 'বর্তমান অবস্থা' : 'Current status',
      icon: Users,
    },
    {
      label: selectedFloor ? (isBn ? `${selectedFloor} তলার ভাড়া` : `F${selectedFloor} Rent`) : isBn ? 'মোট মাসিক ভাড়া' : 'Total Rent',
      value: formatCurrency(totalMonthlyRent),
      detail: isBn ? 'মাসিক আয়' : 'Monthly potential',
      icon: CircleDollarSign,
    },
  ]

  const openRoom = (room: Room) => {
    setSelectedRoom(room)
    setRent(room.monthlyRent == null ? '' : String(room.monthlyRent))
    setNotes(room.notes ?? '')
    setStatus(room.status)
    setSwitchOpen(false)
    setTargetRoomId('')
    setError('')
  }

  const openBulkModal = () => {
    const map: Record<number, string> = {}
    for (const r of filteredRooms) {
      map[r.roomNumber] = r.monthlyRent == null ? '' : String(r.monthlyRent)
    }
    setBulkRents(map)
    setError('')
    setBulkOpen(true)
  }

  const bumpBulkRents = (delta: number) => {
    setBulkRents((prev) => {
      const next: Record<number, string> = {}
      for (const [k, v] of Object.entries(prev)) {
        const num = Number(v)
        next[Number(k)] = Number.isFinite(num) && v !== '' ? String(Math.max(0, num + delta)) : v
      }
      return next
    })
  }

  const saveBulkRents = async (event: React.FormEvent) => {
    event.preventDefault()
    const updates = filteredRooms
      .map((r) => ({
        roomNumber: r.roomNumber,
        monthlyRent: Number(bulkRents[r.roomNumber]),
        changed: String(r.monthlyRent ?? '') !== String(bulkRents[r.roomNumber] ?? ''),
      }))
      .filter((u) => u.changed && Number.isFinite(u.monthlyRent) && u.monthlyRent >= 0)
    if (updates.length === 0) {
      setBulkOpen(false)
      return
    }
    setSavingBulk(true)
    setError('')
    try {
      const res = await fetch('/api/rooms', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'bulk_update_rent', updates }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error ?? (isBn ? 'ভাড়া আপডেট করা যায়নি।' : 'Unable to update rents.'))
      } else {
        setBulkOpen(false)
        loadRooms()
      }
    } catch {
      setError(isBn ? 'নেটওয়ার্ক সমস্যা হয়েছে।' : 'Network error.')
    } finally {
      setSavingBulk(false)
    }
  }

  const handleRoomSwitch = async () => {
    if (!selectedRoom?.currentResidentId || !targetRoomId) return
    const targetRoom = rooms.find((r) => r._id === targetRoomId)
    setSwitching(true)
    setError('')
    try {
      const res = await fetch(`/api/residents/${selectedRoom.currentResidentId}/shift-room`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetRoomId,
          allowSwap: targetRoom?.status === 'occupied',
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error ?? (isBn ? 'রুম পরিবর্তন করা যায়নি।' : 'Unable to switch room.'))
      } else {
        setSelectedRoom(null)
        setSwitchOpen(false)
        setTargetRoomId('')
        loadRooms()
      }
    } catch {
      setError(isBn ? 'নেটওয়ার্ক সমস্যা হয়েছে।' : 'Network error.')
    } finally {
      setSwitching(false)
    }
  }

  const saveRoom = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!selectedRoom) return
    setIsSaving(true)
    setError('')
    const response = await fetch('/api/rooms', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomNumber: selectedRoom.roomNumber, monthlyRent: rent, status, notes }),
    })
    const data = await response.json()
    if (!response.ok) {
      setError(data.error ?? (isBn ? 'রুম সেভ করা যায়নি।' : 'Unable to save room.'))
    } else {
      setRooms((current) =>
        current.map((room) =>
          room.roomNumber === selectedRoom.roomNumber
            ? {
                ...room,
                monthlyRent: rent === '' ? null : Number(rent),
                status,
                notes: notes.trim(),
              }
            : room,
        ),
      )
      setSelectedRoom(null)
    }
    setIsSaving(false)
  }

  if (loading && rooms.length === 0) {
    return <PageLoadingOverlay />
  }

  return (
    <main className="mx-auto max-w-7xl px-2.5 py-3 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
      <section className="flex items-center justify-between gap-2 md:items-end">
        <div className="min-w-0">
          <div className="hidden sm:inline-flex mb-2 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600">
            <DoorOpen aria-hidden="true" className="size-3 text-slate-700" /> Rooms & floors
          </div>
          <h2 className="text-base sm:text-2xl lg:text-3xl font-bold tracking-tight text-slate-950 truncate">
            {isBn ? 'সকল রুম ও ফ্লোর' : 'Rooms & Floors'}
          </h2>
          <p className="hidden sm:block mt-1 max-w-xl text-xs sm:text-sm leading-relaxed text-slate-500">
            {isBn
              ? '৫ তলার ২৬টি রুম, ভাড়া, মিটার, মেরামত নোট ও পূর্বের ভাড়াটিয়াদের ইতিহাস।'
              : 'Manage all 26 rooms, rents, meter links, maintenance notes, and past resident history.'}
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={openBulkModal} className="shrink-0 h-8 sm:h-9 text-xs border-indigo-200 text-indigo-700 hover:bg-indigo-50">
          <Pencil className="size-3.5" /> {isBn ? 'একসাথে ভাড়া আপডেট' : 'Bulk rent edit'}
        </Button>
      </section>

      <section aria-label="Room summary" className="mt-2.5 sm:mt-6 grid grid-cols-3 gap-2 sm:gap-4">
        {summaryCards.map((card, idx) => {
          const Icon = card.icon
          const tones = [
            'border-indigo-200/80 bg-gradient-to-br from-white to-indigo-50/60 text-indigo-800',
            'border-emerald-200/80 bg-gradient-to-br from-white to-emerald-50/60 text-emerald-800',
            'border-amber-200/80 bg-gradient-to-br from-white to-amber-50/60 text-amber-800',
          ]
          return (
            <article
              key={card.label}
              className={`rounded-2xl border p-2.5 sm:p-4 shadow-2xs ${tones[idx % tones.length]}`}
            >
              <div className="flex items-center justify-between">
                <p className="text-[11px] sm:text-xs font-semibold leading-tight">{card.label}</p>
                <Icon aria-hidden="true" className="hidden sm:block size-4 shrink-0" />
              </div>
              <div className="mt-1 flex items-baseline gap-1.5">
                <p className="text-lg sm:text-2xl font-extrabold tracking-tight text-slate-950">{card.value}</p>
                <p className="hidden sm:block text-xs text-slate-500">{card.detail}</p>
              </div>
            </article>
          )
        })}
      </section>

      <div className="mt-2.5 sm:mt-5 grid grid-cols-6 sm:flex items-center gap-1 sm:gap-1.5" aria-label="Filter rooms by floor">
        {floors.map((floor) => (
          <Button
            key={floor.value}
            variant={selectedFloor === floor.value ? 'default' : 'outline'}
            size="xs"
            className="h-7 sm:h-8 px-1 sm:px-3 text-[11px] sm:text-xs"
            onClick={() => setSelectedFloor(floor.value)}
          >
            <span className="sm:hidden">{floor.value === 0 ? (isBn ? 'সব' : 'All') : isBn ? `${floor.value} তলা` : `F${floor.value}`}</span>
            <span className="hidden sm:inline">{floor.value === 0 ? (isBn ? 'সব ফ্লোর' : 'All floors') : isBn ? `${floor.value} তলা` : floor.label}</span>
          </Button>
        ))}
      </div>
      {error && !selectedRoom && <p className="mt-2 text-xs sm:text-sm text-red-600">{error}</p>}
      <section aria-label="Rooms" className="mt-2.5 sm:mt-5 grid grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-4">
        {filteredRooms.map((room) => (
          <button
            key={room.roomNumber}
            type="button"
            onClick={() => openRoom(room)}
            className="group rounded-xl sm:rounded-2xl border border-slate-200 bg-white p-2.5 sm:p-5 text-left shadow-2xs transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md"
          >
            <div className="flex items-start justify-between gap-1">
              <div className="min-w-0">
                <p className="text-xs sm:text-xl font-bold tracking-tight text-slate-950 truncate">
                  {room.status === 'occupied' && pickLocalized(lang, room.currentResidentNickname, room.currentResidentEn?.nickname)
                    ? `(${pickLocalized(lang, room.currentResidentNickname, room.currentResidentEn?.nickname)} - ${isBn ? 'রুম' : 'Room'} ${formatRoomNumber(room.roomNumber)})`
                    : `${isBn ? 'রুম' : 'Room'} ${formatRoomNumber(room.roomNumber)}`}
                </p>
                <p className="mt-0.5 text-[10.5px] sm:text-xs text-slate-500 truncate">
                  {isBn ? `${room.floor} তলা` : `F${room.floor}`}
                  {room.currentResident ? ` · ${pickLocalized(lang, room.currentResident, room.currentResidentEn?.fullName)}` : ''}
                  {room.pastResidents && room.pastResidents.length > 0
                    ? isBn
                      ? ` · আগে ${room.pastResidents.length} জন`
                      : ` · ${room.pastResidents.length} prev`
                    : ''}
                </p>
              </div>
              <ChevronRight aria-hidden="true" className="size-3.5 sm:size-5 text-slate-300 transition group-hover:text-slate-700 shrink-0" />
            </div>
            <div className="mt-2.5 sm:mt-5 flex items-center justify-between border-t border-slate-100 pt-2 sm:pt-3.5">
              <span
                className={`inline-flex items-center gap-1 text-[10.5px] sm:text-sm font-medium ${
                  room.status === 'occupied' ? 'text-emerald-600' : 'text-slate-500'
                }`}
              >
                <span
                  className={`size-1.5 sm:size-2 rounded-full ${room.status === 'occupied' ? 'bg-emerald-500' : 'bg-slate-300'}`}
                />
                {room.status === 'occupied' ? (isBn ? 'ভাড়া আছে' : 'Occupied') : isBn ? 'খালি' : 'Vacant'}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] sm:text-sm font-semibold text-slate-900">
                {room.notes ? <StickyNote className="size-3 text-amber-500 shrink-0" /> : null}
                {formatCurrency(room.monthlyRent, '—')}
              </span>
            </div>
          </button>
        ))}
      </section>

      {selectedRoom && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/30 p-3 sm:p-4"
          role="presentation"
          onClick={() => setSelectedRoom(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="room-details-title"
            className="my-auto w-full max-w-md max-h-[92vh] overflow-y-auto rounded-2xl bg-white p-4 sm:p-6 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs text-slate-500">
                  {isBn ? `${selectedRoom.floor} তলা` : `Floor ${selectedRoom.floor}`}
                </p>
                <h3 id="room-details-title" className="text-lg sm:text-2xl font-bold text-slate-950">
                  {selectedRoom.status === 'occupied' && selectedRoom.currentResidentNickname
                    ? `(${selectedRoom.currentResidentNickname} - ${isBn ? 'রুম' : 'Room'} ${formatRoomNumber(selectedRoom.roomNumber)})`
                    : `${isBn ? 'রুম' : 'Room'} ${formatRoomNumber(selectedRoom.roomNumber)}`}
                </h3>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setSelectedRoom(null)}>
                {isBn ? 'বন্ধ' : 'Close'}
              </Button>
            </div>
            <form onSubmit={saveRoom} className="mt-4 sm:mt-5 flex flex-col gap-3">
              {/* Linked Main Meter & Sub-Meter Info */}
              {(selectedRoom.mainMeterSerial || selectedRoom.subMeterNumber) && (
                <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-amber-200/80 bg-amber-50/60 px-3 py-2 text-[11px] font-semibold text-amber-900">
                  <Zap className="size-3.5 text-amber-600 shrink-0" />
                  <span>
                    {isBn ? 'মেইন মিটার:' : 'Main Meter:'}{' '}
                    {selectedRoom.mainMeterSerial || selectedRoom.mainMeterName || '—'}
                  </span>
                  {selectedRoom.subMeterNumber && (
                    <span className="text-amber-700">
                      · {isBn ? 'সাব-মিটার:' : 'Sub:'} {selectedRoom.subMeterNumber}
                    </span>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
                  {isBn ? 'রুমের অবস্থা' : 'Occupancy status'}
                  <select
                    value={status}
                    onChange={(event) => setStatus(event.target.value as Room['status'])}
                    className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs sm:text-sm font-normal"
                  >
                    <option value="vacant">{isBn ? 'খালি' : 'Vacant'}</option>
                    <option value="occupied">{isBn ? 'ভাড়া আছে' : 'Occupied'}</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
                  {isBn ? 'মাসিক ভাড়া (৳)' : 'Monthly rent (BDT)'}
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={rent}
                    onChange={(event) => setRent(event.target.value)}
                    placeholder={isBn ? 'ভাড়া লিখুন...' : 'Not configured'}
                    className="h-9 rounded-xl border border-slate-200 px-2.5 text-xs sm:text-sm font-normal"
                  />
                </label>
              </div>

              <label className="flex flex-col gap-1 text-xs font-medium text-slate-700">
                {isBn ? 'রুমের নোট / মেরামত (স্থায়ী)' : 'Room maintenance / notes'}
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={isBn ? 'যেমন: রং করা হয়েছে, বাথরুমের ট্যাপ বদলানো, ফ্যান নোট...' : 'e.g. Painted, tap replaced, fixture notes...'}
                  className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-normal focus:border-indigo-500 focus:outline-none resize-none"
                />
              </label>
              {/* Room Tenancy Cards: Current Renter -> Previous -> Earlier */}
              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  {isBn ? 'ভাড়াটিয়া ও পূর্বের ইতিহাস' : 'Current & Past Renters'}
                </p>

                {/* Current Renter Card */}
                {selectedRoom.currentResidentId ? (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {selectedRoom.currentResidentPhoto ? (
                          <img
                            src={selectedRoom.currentResidentPhoto}
                            alt={selectedRoom.currentResident || ''}
                            className="size-9 rounded-xl object-cover border border-emerald-200 shrink-0"
                          />
                        ) : (
                          <div className="flex size-9 items-center justify-center rounded-xl bg-emerald-600 text-xs font-bold text-white shrink-0">
                            {(pickLocalized(lang, selectedRoom.currentResident, selectedRoom.currentResidentEn?.fullName) || 'R').charAt(0)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <Link
                              href={`/residents/${selectedRoom.currentResidentId}`}
                              className="text-xs sm:text-sm font-bold text-slate-900 hover:text-indigo-700 hover:underline truncate"
                            >
                              {pickLocalized(lang, selectedRoom.currentResident, selectedRoom.currentResidentEn?.fullName)}
                            </Link>
                            <span className="rounded-full bg-emerald-100 border border-emerald-200 px-1.5 py-0.5 text-[9.5px] font-bold text-emerald-800 shrink-0">
                              {isBn ? 'বর্তমান' : 'Current'}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                            {selectedRoom.currentResidentPhone && (
                              <PhoneActions phone={selectedRoom.currentResidentPhone} compact />
                            )}
                            {selectedRoom.currentResidentMoveInDate && (
                              <span className="text-[10px] text-slate-500 font-mono">
                                {selectedRoom.currentResidentMoveInDate} → {isBn ? 'চলমান' : 'Present'}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="pt-1.5 border-t border-emerald-200/60">
                      {!switchOpen ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => setSwitchOpen(true)}
                          className="w-full border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-50"
                        >
                          <ArrowLeftRight className="size-3.5" />
                          {isBn ? 'রুম পরিবর্তন / Swap করুন' : 'Switch / Swap room'}
                        </Button>
                      ) : (
                        <div className="space-y-2">
                          <select
                            value={targetRoomId}
                            onChange={(e) => setTargetRoomId(e.target.value)}
                            className="h-9 w-full rounded-xl border border-indigo-200 bg-white px-2.5 text-xs text-slate-800"
                          >
                            <option value="">{isBn ? 'নতুন রুম নির্বাচন করুন' : 'Choose destination room'}</option>
                            {rooms
                              .filter((r) => r._id !== selectedRoom._id)
                              .map((r) => (
                                <option key={r._id} value={r._id}>
                                  {isBn ? `রুম ${formatRoomNumber(r.roomNumber)}` : `Room ${formatRoomNumber(r.roomNumber)}`}
                                  {r.status === 'occupied'
                                    ? ` — ${pickLocalized(lang, r.currentResident, r.currentResidentEn?.fullName)} (Swap)`
                                    : isBn
                                      ? ' (খালি)'
                                      : ' (Vacant)'}
                                </option>
                              ))}
                          </select>
                          <div className="flex gap-2">
                            <Button
                              type="button"
                              size="xs"
                              disabled={!targetRoomId || switching}
                              onClick={handleRoomSwitch}
                              className="flex-1"
                            >
                              {switching
                                ? isBn
                                  ? 'পরিবর্তন হচ্ছে...'
                                  : 'Switching...'
                                : isBn
                                  ? 'নিশ্চিত করুন'
                                  : 'Confirm switch'}
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              onClick={() => {
                                setSwitchOpen(false)
                                setTargetRoomId('')
                              }}
                            >
                              {isBn ? 'বাতিল' : 'Cancel'}
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-indigo-200 bg-indigo-50/40 p-3 text-center space-y-2">
                    <p className="text-xs text-slate-600">
                      {isBn ? 'বর্তমানে এই রুমে কোনো ভাড়াটিয়া নেই (খালি)।' : 'Currently vacant (no active resident).'}
                    </p>
                    <Link
                      href={`/residents?addRoom=${selectedRoom._id}`}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 transition"
                    >
                      <UserPlus className="size-3.5" />
                      {isBn ? 'নতুন ভাড়াটিয়া যোগ করুন' : 'Add New Resident'}
                    </Link>
                  </div>
                )}

                {/* Past Renters Cards (Most Recent Previous -> Earlier -> Earlier) */}
                {selectedRoom.pastResidents && selectedRoom.pastResidents.length > 0 && (
                  <div className="space-y-1.5">
                    {selectedRoom.pastResidents.map((pr, idx) => {
                      const prName = pickLocalized(lang, pr.fullName, pr.en?.fullName)
                      return (
                        <div
                          key={pr._id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {pr.photoUrl ? (
                              <img
                                src={pr.photoUrl}
                                alt={prName}
                                className="size-8 rounded-lg object-cover border border-slate-200 shrink-0"
                              />
                            ) : (
                              <div className="flex size-8 items-center justify-center rounded-lg bg-slate-200 text-xs font-bold text-slate-600 shrink-0">
                                {(prName || 'P').charAt(0)}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <Link
                                  href={`/residents/${pr._id}`}
                                  className="text-xs font-bold text-slate-800 hover:text-indigo-700 hover:underline truncate"
                                >
                                  {prName}
                                </Link>
                                <span className="rounded-full bg-slate-200/80 px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-600 shrink-0">
                                  {isBn ? `পূর্বের #${idx + 1}` : `Prev #${idx + 1}`}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                                {pr.phone && <PhoneActions phone={pr.phone} compact />}
                                <span className="text-[10px] text-slate-400 font-mono">
                                  {pr.moveInDate} → {pr.moveOutDate || (isBn ? 'ছেড়ে দিয়েছে' : 'Vacated')}
                                </span>
                              </div>
                            </div>
                          </div>
                          <Link
                            href={`/residents/${pr._id}`}
                            className="text-[11px] font-semibold text-indigo-600 hover:underline shrink-0"
                          >
                            {isBn ? 'দেখুন →' : 'View →'}
                          </Link>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
              {error && <p className="text-xs sm:text-sm text-red-600">{error}</p>}
              <Button type="submit" disabled={isSaving} className="mt-1">
                <Pencil data-icon="inline-start" className="size-3.5" />
                {isSaving
                  ? isBn
                    ? 'সেভ হচ্ছে...'
                    : 'Saving...'
                  : isBn
                    ? 'সেভ করুন'
                    : 'Save changes'}
              </Button>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Rent Update Modal */}
      {bulkOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 backdrop-blur-xs p-3 sm:p-4"
          role="presentation"
          onClick={() => !savingBulk && setBulkOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="my-auto w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl bg-white p-4 sm:p-6 shadow-2xl border border-indigo-100"
          >
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-slate-950">
                  {selectedFloor
                    ? isBn
                      ? `${selectedFloor} তলার সব রুমের ভাড়া আপডেট`
                      : `Update Floor ${selectedFloor} Rents`
                    : isBn
                      ? 'সব রুমের ভাড়া একসাথে আপডেট'
                      : 'Bulk Update Monthly Rents'}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {isBn
                    ? 'একসাথে ভাড়া বাড়ান বা নির্দিষ্ট রুমের ভাড়া এডিট করে সেভ করুন।'
                    : 'Adjust rents across rooms and save all changes at once.'}
                </p>
              </div>
              <Button variant="ghost" size="icon" aria-label="Close" onClick={() => setBulkOpen(false)}>
                <X />
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 py-2.5 border-b border-slate-100">
              <span className="text-[11px] font-semibold text-slate-500">
                {isBn ? 'দ্রুত বাড়ান:' : 'Quick bump:'}
              </span>
              {[100, 200, 300, 500].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => bumpBulkRents(amt)}
                  className="rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100"
                >
                  +৳{amt}
                </button>
              ))}
            </div>

            <form onSubmit={saveBulkRents} className="flex-1 flex flex-col min-h-0">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 py-3 overflow-y-auto pr-0.5">
                {filteredRooms.map((r) => (
                  <label
                    key={r.roomNumber}
                    className="flex flex-col gap-1 rounded-xl border border-slate-200 bg-slate-50/60 p-2 text-xs"
                  >
                    <span className="font-bold text-slate-800 truncate">
                      {isBn ? `রুম ${formatRoomNumber(r.roomNumber)}` : `R${formatRoomNumber(r.roomNumber)}`}
                      {r.currentResident ? (
                        <span className="font-normal text-slate-500">
                          {' '}· {pickLocalized(lang, r.currentResidentNickname || r.currentResident, r.currentResidentEn?.nickname || r.currentResidentEn?.fullName)}
                        </span>
                      ) : null}
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={bulkRents[r.roomNumber] ?? ''}
                      onChange={(e) =>
                        setBulkRents((prev) => ({ ...prev, [r.roomNumber]: e.target.value }))
                      }
                      className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-bold text-slate-900 focus:border-indigo-500 focus:outline-none"
                    />
                  </label>
                ))}
              </div>

              {error && <p className="text-xs text-red-600 mb-2">{error}</p>}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <Button type="button" variant="outline" size="sm" onClick={() => setBulkOpen(false)}>
                  {isBn ? 'বাতিল' : 'Cancel'}
                </Button>
                <Button type="submit" size="sm" disabled={savingBulk}>
                  {savingBulk
                    ? isBn
                      ? 'সেভ হচ্ছে...'
                      : 'Saving...'
                    : isBn
                      ? 'সব ভাড়া সেভ করুন'
                      : 'Save all rents'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  )
}
