'use client'

import { useEffect, useMemo, useState } from 'react'
import { ChevronRight, CircleDollarSign, DoorOpen, Pencil, Users, type LucideIcon } from 'lucide-react'
import { useLanguage } from '@/components/language-provider'
import { PageLoadingOverlay } from '@/components/page-loading-overlay'
import { Button } from '@/components/ui/button'
import { formatCurrency, formatRoomNumber } from '@/lib/utils'

type Room = {
  roomNumber: number
  floor: number
  status: 'occupied' | 'vacant'
  monthlyRent: number | null
  currentResident: string | null
  currentResidentNickname?: string | null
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
  const [status, setStatus] = useState<Room['status']>('vacant')
  const [isSaving, setIsSaving] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    setLoading(true)
    fetch('/api/rooms')
      .then((response) => response.json())
      .then((data) => setRooms(data.rooms ?? []))
      .catch(() => setError('Unable to load rooms.'))
      .finally(() => setLoading(false))
  }, [])

  const filteredRooms = useMemo(
    () => (selectedFloor ? rooms.filter((room) => room.floor === selectedFloor) : rooms),
    [rooms, selectedFloor],
  )
  const occupied = rooms.filter((room) => room.status === 'occupied').length

  const summaryCards: { label: string; value: number; detail: string; icon: LucideIcon }[] = [
    { label: isBn ? 'মোট রুম' : 'Total rooms', value: rooms.length, detail: isBn ? '৫ তলা জুড়ে' : 'Across 5 floors', icon: DoorOpen },
    { label: isBn ? 'ভাড়া আছে' : 'Occupied', value: occupied, detail: isBn ? 'বর্তমান অবস্থা' : 'Current status', icon: Users },
    { label: isBn ? 'খালি রুম' : 'Vacant', value: rooms.length - occupied, detail: isBn ? 'ভাড়ার জন্য খালি' : 'Available rooms', icon: CircleDollarSign },
  ]

  const openRoom = (room: Room) => {
    setSelectedRoom(room)
    setRent(room.monthlyRent == null ? '' : String(room.monthlyRent))
    setStatus(room.status)
    setError('')
  }

  const saveRoom = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!selectedRoom) return
    setIsSaving(true)
    setError('')
    const response = await fetch('/api/rooms', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomNumber: selectedRoom.roomNumber, monthlyRent: rent, status }),
    })
    const data = await response.json()
    if (!response.ok) {
      setError(data.error ?? (isBn ? 'রুম সেভ করা যায়নি।' : 'Unable to save room.'))
    } else {
      if (data.room) {
        setRooms((current) => current.map((room) => (room.roomNumber === data.room.roomNumber ? data.room : room)))
      } else {
        setRooms((current) =>
          current.map((room) =>
            room.roomNumber === selectedRoom.roomNumber
              ? { ...room, monthlyRent: rent === '' ? null : Number(rent), status }
              : room,
          ),
        )
      }
      setSelectedRoom(null)
    }
    setIsSaving(false)
  }

  if (loading && rooms.length === 0) {
    return <PageLoadingOverlay />
  }

  return (
    <main className="mx-auto max-w-7xl px-2.5 py-3 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
      <section className="flex flex-col justify-between gap-2 md:flex-row md:items-end">
        <div>
          <div className="hidden sm:inline-flex mb-2 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600">
            <DoorOpen aria-hidden="true" className="size-3 text-slate-700" /> Rooms & floors
          </div>
          <h2 className="text-base sm:text-2xl lg:text-3xl font-bold tracking-tight text-slate-950">
            {isBn ? 'সকল রুম ও ফ্লোর' : 'Rooms & Floors'}
          </h2>
          <p className="hidden sm:block mt-1 max-w-xl text-xs sm:text-sm leading-relaxed text-slate-500">
            {isBn
              ? '৫ তলার ২৬টি রুম ও মাসিক ভাড়া সহজে পরিচালনা করুন।'
              : 'Manage the 26 rooms across five floors. Resident details stay connected to each assigned room.'}
          </p>
        </div>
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
                  {room.status === 'occupied' && room.currentResidentNickname
                    ? `(${room.currentResidentNickname} - ${isBn ? 'রুম' : 'Room'} ${formatRoomNumber(room.roomNumber)})`
                    : `${isBn ? 'রুম' : 'Room'} ${formatRoomNumber(room.roomNumber)}`}
                </p>
                <p className="mt-0.5 text-[10.5px] sm:text-xs text-slate-500 truncate">
                  {isBn ? `${room.floor} তলা` : `F${room.floor}`}
                  {room.currentResident ? ` · ${room.currentResident}` : ''}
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
              <span className="text-[11px] sm:text-sm font-semibold text-slate-900">{formatCurrency(room.monthlyRent, '—')}</span>
            </div>
          </button>
        ))}
      </section>

      {selectedRoom && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/30 p-2 sm:p-4 sm:items-center"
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
            <form onSubmit={saveRoom} className="mt-4 sm:mt-6 flex flex-col gap-3.5">
              <label className="flex flex-col gap-1.5 text-xs sm:text-sm font-medium text-slate-700">
                {isBn ? 'রুমের অবস্থা' : 'Occupancy status'}
                <select
                  value={status}
                  onChange={(event) => setStatus(event.target.value as Room['status'])}
                  className="h-9 sm:h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs sm:text-sm font-normal"
                >
                  <option value="vacant">{isBn ? 'খালি' : 'Vacant'}</option>
                  <option value="occupied">{isBn ? 'ভাড়া আছে' : 'Occupied'}</option>
                </select>
              </label>
              <label className="flex flex-col gap-1.5 text-xs sm:text-sm font-medium text-slate-700">
                {isBn ? 'মাসিক ভাড়া (৳)' : 'Monthly rent (BDT)'}
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={rent}
                  onChange={(event) => setRent(event.target.value)}
                  placeholder={isBn ? 'ভাড়া লিখুন...' : 'Not configured'}
                  className="h-9 sm:h-10 rounded-xl border border-slate-200 px-3 text-xs sm:text-sm font-normal"
                />
              </label>
              <div className="rounded-xl bg-slate-50 p-3 text-xs sm:text-sm text-slate-500">
                {isBn ? 'বর্তমান ভাড়াটিয়া:' : 'Current resident:'}{' '}
                <span className="font-semibold text-slate-800">
                  {selectedRoom.currentResident || (isBn ? 'কেউ নেই' : 'Not assigned')}
                </span>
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
    </main>
  )
}
