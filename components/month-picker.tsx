'use client'

import type { ReactNode } from 'react'
import { Calendar, X } from 'lucide-react'

export type MonthPickerTone = 'indigo' | 'sky' | 'amber' | 'slate'

const TONE_STYLES: Record<MonthPickerTone, { border: string; icon: string }> = {
  indigo: { border: 'border-indigo-200/80', icon: 'text-indigo-500' },
  sky: { border: 'border-sky-200', icon: 'text-sky-600' },
  amber: { border: 'border-amber-200', icon: 'text-amber-600' },
  slate: { border: 'border-slate-200', icon: 'text-slate-500' },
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
 * Unified native `<input type="month">` picker.
 * Opens the phone's native wheel/month picker on mobile and standard month picker on desktop,
 * without restricting selection to previously generated months.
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
      className={`inline-flex items-center gap-1 rounded-xl border ${styles.border} bg-white px-2 py-1 shadow-2xs ${className}`}
    >
      <Calendar className={`size-3.5 shrink-0 ${styles.icon}`} />

      {isAll ? (
        <div className="relative flex-1 min-w-0">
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
          className="min-w-0 flex-1 cursor-pointer bg-transparent py-0.5 text-xs sm:text-sm font-bold text-slate-800 focus:outline-none"
        />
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
