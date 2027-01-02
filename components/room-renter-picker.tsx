'use client'

import type { ReactNode } from 'react'
import { Search } from 'lucide-react'
import { FloorFilterPills } from '@/components/floor-filter-pills'
import { useLanguage } from '@/components/language-provider'
import { formatRoomNumber } from '@/lib/utils'

export type RoomRenterPickerItem = {
  id: string
  roomNumber: number
  floor: number
  name: string
  dropdownLabel?: string
  subLabel?: string
  badge?: string
  tone?: 'default' | 'paid' | 'due' | 'draft' | 'inactive'
}

/**
 * Picks the next room to focus after saving/collecting:
 * 1. Next higher room on the current floor
 * 2. First remaining room on the next floor up (even if earlier rooms on the current floor were skipped)
 * 3. Wrap around to the earliest remaining room only after the highest floor is done
 */
export function pickNextRoomByFloor<T extends { floor: number; roomNumber: number }>(
  candidates: T[],
  current: { floor: number; roomNumber: number },
  activeFloor: number,
): T | null {
  if (candidates.length === 0) return null
  const sorted = [...candidates].sort((a, b) => a.floor - b.floor || a.roomNumber - b.roomNumber)
  const targetFloor = activeFloor || current.floor

  const nextSameFloor = sorted.find(
    (r) => r.floor === targetFloor && r.roomNumber > current.roomNumber,
  )
  if (nextSameFloor) return nextSameFloor

  const nextFloorUp = sorted.find((r) => r.floor > targetFloor)
  if (nextFloorUp) return nextFloorUp

  return sorted[0] ?? null
}

type RoomRenterPickerProps = {
  items: RoomRenterPickerItem[]
  selectedId: string
  onSelect: (id: string) => void
  floorFilter: number
  onFloorChange: (floor: number) => void
  search?: string
  onSearchChange?: (value: string) => void
  onlyDue?: boolean
  onToggleOnlyDue?: () => void
  onlyDueLabel?: string
  showDropdown?: boolean
  showSelectedBanner?: boolean
  selectedBannerRight?: ReactNode
  accent?: 'indigo' | 'sky'
  label?: string
  emptyText?: string
}

export function RoomRenterPicker({
  items,
  selectedId,
  onSelect,
  floorFilter,
  onFloorChange,
  search,
  onSearchChange,
  onlyDue,
  onToggleOnlyDue,
  onlyDueLabel,
  showDropdown = true,
  showSelectedBanner = true,
  selectedBannerRight,
  accent = 'indigo',
  label,
  emptyText,
}: RoomRenterPickerProps) {
  const { lang } = useLanguage()
  const isBn = lang === 'bn'
  const selectedItem = items.find((i) => i.id === selectedId) ?? items[0] ?? null

  const activeGradient =
    accent === 'sky'
      ? 'bg-gradient-to-r from-sky-500 to-indigo-600 text-white'
      : 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white'

  const activeChipClass =
    accent === 'sky'
      ? 'border-sky-600 bg-gradient-to-br from-sky-500 to-indigo-600 text-white shadow-sm'
      : 'border-indigo-600 bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-xs'

  const bannerClass =
    accent === 'sky'
      ? 'border-sky-200 bg-sky-50/90 text-sky-950'
      : 'border-indigo-200 bg-indigo-50/80 text-indigo-950'

  return (
    <div className="space-y-2">
      {/* Header Row: Label + Optional Due-Only Toggle + Count */}
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-bold text-slate-800">
          {label || (isBn ? '১. রুম / ভাড়াটিয়া বাছুন' : '1. Select Room / Resident')}
        </label>
        <div className="flex items-center gap-1.5">
          {onToggleOnlyDue && (
            <button
              type="button"
              onClick={onToggleOnlyDue}
              className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-bold border transition ${
                onlyDue
                  ? 'border-rose-300 bg-rose-50 text-rose-700'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {onlyDueLabel ||
                (onlyDue
                  ? isBn
                    ? 'শুধু বাকি ✓'
                    : 'Due Only ✓'
                  : isBn
                    ? 'সব রুম'
                    : 'All Rooms')}
            </button>
          )}
          <span className="text-[11px] font-semibold text-slate-400">
            {items.length} {isBn ? 'রুম' : 'rooms'}
          </span>
        </div>
      </div>

      {/* Dropdown + Search Row */}
      {(showDropdown || onSearchChange) && (
        <div className="flex items-center gap-1.5">
          {showDropdown && (
            <select
              aria-label={isBn ? 'রুম বাছুন' : 'Select room'}
              value={selectedItem?.id ?? ''}
              onChange={(e) => onSelect(e.target.value)}
              className="h-9 flex-1 min-w-0 rounded-xl border-2 border-indigo-200 bg-white px-2.5 text-xs font-bold text-slate-900 focus:border-indigo-600 focus:outline-none"
            >
              {items.length === 0 ? (
                <option value="">
                  {emptyText || (isBn ? 'কোনো রুম পাওয়া যায়নি।' : 'No rooms found.')}
                </option>
              ) : (
                items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {isBn ? 'রুম' : 'Room'} {formatRoomNumber(item.roomNumber)}
                    {item.name ? ` · ${item.name}` : ''}
                    {item.dropdownLabel ? ` ${item.dropdownLabel}` : ''}
                  </option>
                ))
              )}
            </select>
          )}

          {onSearchChange && (
            <div className={`relative ${showDropdown ? 'w-28 sm:w-36 shrink-0' : 'flex-1'}`}>
              <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-slate-400" />
              <input
                type="text"
                value={search ?? ''}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={isBn ? 'খুঁজুন...' : 'Search...'}
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-7 pr-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>
          )}
        </div>
      )}

      {/* Zero-Scroll 6-Col Floor Filter Pills */}
      <FloorFilterPills value={floorFilter} onChange={onFloorChange} accent={accent} compact />

      {/* Unified Room / Renter Chip Grid (4 cols on All, 3 cols on Floor, auto-scrolls selected into view) */}
      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 py-4 text-center text-xs text-slate-400">
          {emptyText || (isBn ? 'কোনো রুম পাওয়া যায়নি।' : 'No matching rooms.')}
        </p>
      ) : (
        <div
          className={`grid gap-1 max-h-32 overflow-y-auto pr-0.5 ${
            floorFilter === 0 ? 'grid-cols-4' : 'grid-cols-3'
          }`}
        >
          {items.map((item) => {
            const isSelected = selectedItem?.id === item.id
            const isInactive = item.tone === 'inactive'
            const toneClass = isSelected
              ? isInactive
                ? 'border-slate-700 bg-slate-700 text-white shadow-sm'
                : activeChipClass
              : isInactive
                ? 'border-slate-300 bg-slate-200/80 text-slate-600 hover:bg-slate-200'
                : item.tone === 'draft'
                  ? 'border-slate-300 bg-slate-200/90 text-slate-800'
                  : item.tone === 'paid'
                    ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100'
                    : item.tone === 'due'
                      ? 'border-rose-200 bg-rose-50/50 text-slate-800 hover:border-sky-400'
                      : 'border-slate-200 bg-white text-slate-800 hover:border-indigo-300 hover:bg-indigo-50/40'

            return (
              <button
                key={item.id}
                type="button"
                ref={isSelected ? (el) => el?.scrollIntoView({ block: 'nearest' }) : undefined}
                onClick={() => onSelect(item.id)}
                className={`flex flex-col items-center justify-center rounded-xl border px-1 py-1 text-center transition active:scale-95 ${toneClass}`}
              >
                <span className="inline-flex items-center gap-0.5 text-[11px] font-extrabold leading-tight">
                  {formatRoomNumber(item.roomNumber)}
                  {item.badge && (
                    <span
                      className={`rounded px-1 text-[8px] font-bold ${
                        isSelected
                          ? 'bg-white/20 text-white'
                          : 'bg-slate-300/90 text-slate-700'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </span>
                <span
                  className={`text-[8.5px] font-semibold leading-tight truncate max-w-full ${
                    isSelected
                      ? 'text-white/90'
                      : isInactive
                        ? 'text-slate-600'
                        : item.tone === 'paid'
                          ? 'text-emerald-700'
                          : 'text-slate-600'
                  }`}
                >
                  {item.name || '—'}
                </span>
                {item.subLabel && (
                  <span
                    className={`text-[9px] font-bold leading-tight truncate max-w-full ${
                      isSelected
                        ? 'text-amber-200'
                        : isInactive
                          ? 'text-slate-700'
                          : item.tone === 'due'
                            ? 'text-rose-600'
                            : item.tone === 'paid'
                              ? 'text-emerald-700'
                              : 'text-slate-500'
                    }`}
                  >
                    {item.subLabel}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      )}

      {/* Always-Visible Selected Renter Banner (stays clear even when mobile keyboard is open) */}
      {showSelectedBanner && selectedItem && (
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-xs ${bannerClass}`}
        >
          <span className="font-extrabold truncate">
            {isBn ? 'রুম' : 'Room'} {formatRoomNumber(selectedItem.roomNumber)} ·{' '}
            {selectedItem.name || '—'}
          </span>
          {selectedBannerRight ?? (
            <span className="shrink-0 rounded-full bg-white/90 border border-current/20 px-2 py-0.5 text-[10px] font-bold">
              {isBn ? `${selectedItem.floor} তলা` : `F${selectedItem.floor}`}
            </span>
          )}
        </div>
      )}
    </div>
  )
}
