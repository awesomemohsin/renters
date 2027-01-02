'use client'

import type { ReactNode } from 'react'
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react'

export type MonthPickerTone = 'indigo' | 'sky' | 'amber' | 'slate'

const TONE_STYLES: Record<MonthPickerTone, { border: string; icon: string; hover: string }> = {
  indigo: { border: 'border-indigo-200/80', icon: 'text-indigo-500', hover: 'hover:bg-indigo-50 hover:text-indigo-700' },
  sky: { border: 'border-sky-200', icon: 'text-sky-600', hover: 'hover:bg-sky-50 hover:text-sky-800' },
  amber: { border: 'border-amber-200', icon: 'text-amber-600', hover: 'hover:bg-amber-50 hover:text-amber-800' },
  slate: { border: 'border-slate-200', icon: 'text-slate-500', hover: 'hover:bg-slate-100 hover:text-slate-800' },
}

function shiftBillingMonth(yyyyMm: string, delta: number): string {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(yyyyMm.trim())
  const base = match
    ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1 + delta, 1))
    : new Date(Date.UTC(new Date().getFullYear(), new Date().getMonth() + delta, 1))
  return `${base.getUTCFullYear()}-${String(base.getUTCMonth() + 1).padStart(2, '0')}`
}

export interface MonthPickerProps {
  /** 'YYYY-MM' or 'all' (when allowAll is enabled) */
  value: string
  onChange: (month: string) => void
  tone?: MonthPickerTone
  /** Allows clearing back to 'all' (used by Reports) */
  allowAll?: boolean
  allLabel?: string
  ariaLabel?: string
  className?: string
  /** Optional trailing element inside the pill (e.g. a refresh icon button) */
  trailing?: ReactNode
}

/**
 * Unified native `<input type="month">` picker with 1-tap `<` / `>` prev/next month arrows.
 * Opens the phone's native wheel/month picker on mobile and standard month picker on desktop.
 */
export function MonthPicker({
  value,
  onChange,
  tone = 'indigo',
  allowAll = false,
  allLabel = 'সব মাস',
  ariaLabel = 'Select billing month',
  className = '',
  trailing,
}: MonthPickerProps) {
  const styles = TONE_STYLES[tone]
  const isAll = allowAll && (!value || value === 'all')

  return (
    <div
      className={`inline-flex items-center gap-0.5 rounded-xl border ${styles.border} bg-white px-1 py-0.5 sm:py-1 shadow-2xs shrink-0 ${className}`}
    >
      {!isAll && (
        <button
          type="button"
          onClick={() => onChange(shiftBillingMonth(value, -1))}
          title="Previous month"
          aria-label="Previous month"
          className={`flex size-5 sm:size-6 shrink-0 items-center justify-center rounded-lg text-slate-500 transition ${styles.hover}`}
        >
          <ChevronLeft className="size-3.5" />
        </button>
      )}

      {isAll ? (
        <div className="relative flex flex-1 items-center gap-1 min-w-0 px-1">
          <Calendar className={`size-3.5 shrink-0 ${styles.icon}`} />
          <span className="block truncate py-0.5 text-xs sm:text-sm font-semibold text-slate-800">
            {allLabel}
          </span>
          <input
            aria-label={ariaLabel}
            type="month"
            value=""
            onChange={(e) => {
              if (e.target.value) onChange(e.target.value)
            }}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </div>
      ) : (
        <input
          aria-label={ariaLabel}
          type="month"
          value={value}
          onChange={(e) => {
            if (e.target.value) {
              onChange(e.target.value)
            } else if (allowAll) {
              onChange('all')
            }
          }}
          className="flex-1 w-[114px] sm:w-[136px] min-w-0 cursor-pointer bg-transparent px-0.5 py-0.5 text-[11px] sm:text-sm font-bold text-slate-800 focus:outline-none"
        />
      )}

      {!isAll && (
        <button
          type="button"
          onClick={() => onChange(shiftBillingMonth(value, 1))}
          title="Next month"
          aria-label="Next month"
          className={`flex size-5 sm:size-6 shrink-0 items-center justify-center rounded-lg text-slate-500 transition ${styles.hover}`}
        >
          <ChevronRight className="size-3.5" />
        </button>
      )}

      {allowAll && !isAll && (
        <button
          type="button"
          onClick={() => onChange('all')}
          title={allLabel}
          aria-label={allLabel}
          className="flex size-5 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="size-3" />
        </button>
      )}

      {trailing}
    </div>
  )
}
