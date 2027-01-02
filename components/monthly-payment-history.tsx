'use client'

import { useMemo, useState } from 'react'
import { ChevronDown, ChevronUp, History, Loader2 } from 'lucide-react'
import { useLanguage } from '@/components/language-provider'
import { formatBillingMonth, formatCurrency, formatRoomNumber } from '@/lib/utils'

export type PaymentHistoryCategory = 'rent' | 'electricity' | 'wifi' | 'advance' | 'all'

export type PaymentHistoryRow = {
  id: string
  roomNumber: number
  personName: string
  date: string
  recordedAt?: string
  sortTime: number
  billAmount: number
  paidAmount: number
  dueAmount: number
  method?: string
  notes?: string
  category?: PaymentHistoryCategory
  onClick?: () => void
}

type MonthlyPaymentHistoryProps = {
  id?: string
  month: string
  title?: string
  items: PaymentHistoryRow[]
  totalCollectedSummary?: number
  loading?: boolean
  open?: boolean
  onOpenChange?: (next: boolean) => void
  showCategoryTabs?: boolean
  accent?: 'sky' | 'indigo' | 'amber'
  className?: string
}

const ACCENT_MAP = {
  sky: {
    border: 'border-sky-200/80',
    iconBg: 'bg-sky-100 text-sky-700',
    pillActive: 'bg-sky-600 text-white border-sky-600',
  },
  indigo: {
    border: 'border-indigo-200/80',
    iconBg: 'bg-indigo-100 text-indigo-700',
    pillActive: 'bg-indigo-600 text-white border-indigo-600',
  },
  amber: {
    border: 'border-amber-200/80',
    iconBg: 'bg-amber-100 text-amber-700',
    pillActive: 'bg-amber-600 text-white border-amber-600',
  },
}

function formatMethodLabel(method: string | undefined, isBn: boolean): string {
  const m = (method || 'Cash').toLowerCase()
  if (m === 'cash') return isBn ? 'নগদ' : 'Cash'
  if (m === 'bkash') return isBn ? 'বিকাশ' : 'bKash'
  if (m === 'nagad') return isBn ? 'নগদ অ্যাপ' : 'Nagad'
  if (m.includes('bank')) return isBn ? 'ব্যাংক' : 'Bank'
  return method || (isBn ? 'নগদ' : 'Cash')
}

function formatShortDate(dateStr: string): string {
  if (!dateStr) return ''
  const parts = dateStr.slice(0, 10).split('-')
  if (parts.length !== 3) return dateStr
  return `${parts[2]}/${parts[1]}/${parts[0].slice(2)}`
}

function formatRecordedTime(iso?: string): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  })
}

/**
 * Shared collapsible "This Month's Collection History" dropdown (latest on top).
 * Used across WiFi, Monthly Bills, and Utilities pages.
 */
export function MonthlyPaymentHistory({
  id,
  month,
  title,
  items,
  totalCollectedSummary,
  loading = false,
  open: controlledOpen,
  onOpenChange,
  showCategoryTabs = false,
  accent = 'indigo',
  className = '',
}: MonthlyPaymentHistoryProps) {
  const { lang } = useLanguage()
  const isBn = lang === 'bn'
  const [internalOpen, setInternalOpen] = useState(false)
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'rent' | 'electricity' | 'advance'>('all')
  const [visibleCount, setVisibleCount] = useState(15)

  const isOpen = controlledOpen !== undefined ? controlledOpen : internalOpen
  const toggleOpen = () => {
    const next = !isOpen
    if (onOpenChange) onOpenChange(next)
    else setInternalOpen(next)
  }

  const sortedItems = useMemo(() => {
    const list = showCategoryTabs && categoryFilter !== 'all'
      ? items.filter((item) => item.category === categoryFilter)
      : items
    return [...list].sort(
      (a, b) => b.sortTime - a.sortTime || b.date.localeCompare(a.date),
    )
  }, [items, showCategoryTabs, categoryFilter])

  const computedTotal = useMemo(
    () => sortedItems.reduce((sum, item) => sum + Number(item.paidAmount || 0), 0),
    [sortedItems],
  )

  const headerTotal =
    totalCollectedSummary !== undefined && (!isOpen || (categoryFilter === 'all' && items.length === 0))
      ? totalCollectedSummary
      : computedTotal

  const styles = ACCENT_MAP[accent]
  const shown = sortedItems.slice(0, visibleCount)

  return (
    <section
      id={id}
      aria-label="Monthly collection history"
      className={`rounded-2xl border ${styles.border} bg-white shadow-2xs overflow-hidden ${className}`}
    >
      <button
        type="button"
        onClick={toggleOpen}
        className="w-full flex items-center justify-between gap-2 px-3 py-2.5 sm:px-4 sm:py-3 text-left hover:bg-slate-50/70 transition"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className={`flex size-8 shrink-0 items-center justify-center rounded-xl ${styles.iconBg}`}>
            <History className="size-4" />
          </span>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">
              {title || (isBn ? 'এই মাসের আদায় হিস্ট্রি' : 'Monthly Collection History')}
            </h3>
            <p className="text-[11px] font-medium text-slate-500 truncate">
              {month ? formatBillingMonth(month) : ''}
              {items.length > 0 && ` · ${items.length}${isBn ? 'টি জমা' : ' payments'}`}
              {' · '}
              <span className="font-bold text-emerald-700">
                {isBn ? 'মোট আদায় ' : 'Collected '}
                {formatCurrency(headerTotal)}
              </span>
            </p>
          </div>
        </div>
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600">
          {isOpen ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
        </span>
      </button>

      {isOpen && (
        <div className="border-t border-slate-100 px-3 py-2.5 sm:px-4 sm:py-3 space-y-2.5">
          {showCategoryTabs && (
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', bn: 'সব', en: 'All' },
                  { id: 'rent', bn: 'ভাড়া', en: 'Rent' },
                  { id: 'electricity', bn: 'বিদ্যুৎ', en: 'Electricity' },
                  { id: 'advance', bn: 'বিদ্যুৎ অগ্রিম', en: 'Elec Advance' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setCategoryFilter(tab.id)
                    setVisibleCount(15)
                  }}
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition ${
                    categoryFilter === tab.id
                      ? styles.pillActive
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {isBn ? tab.bn : tab.en}
                </button>
              ))}
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-6 text-xs font-semibold text-slate-500">
              <Loader2 className="size-4 animate-spin text-indigo-500" />
              {isBn ? 'হিস্ট্রি লোড হচ্ছে...' : 'Loading history...'}
            </div>
          ) : shown.length === 0 ? (
            <p className="py-5 text-center text-xs text-slate-500">
              {isBn ? 'এই মাসে এখনো কোনো আদায় রেকর্ড নেই।' : 'No payments recorded for this month yet.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {shown.map((row) => (
                <div
                  key={row.id}
                  onClick={row.onClick}
                  className={`py-2 flex items-start justify-between gap-2 ${
                    row.onClick ? 'cursor-pointer hover:bg-slate-50/70 rounded-lg px-1.5 -mx-1.5 transition' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-slate-900 px-1.5 py-0.5 text-[10px] font-extrabold text-white shrink-0">
                        {isBn ? `রুম ${formatRoomNumber(row.roomNumber)}` : `R${formatRoomNumber(row.roomNumber)}`}
                      </span>
                      <span className="text-xs font-bold text-slate-900 truncate">{row.personName}</span>
                      <span className="rounded-full border border-slate-200 bg-slate-50 px-1.5 py-0.2 text-[9.5px] font-semibold text-slate-600">
                        {formatMethodLabel(row.method, isBn)}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-slate-500">
                      <span>
                        {formatShortDate(row.date)}
                        {row.recordedAt && formatRecordedTime(row.recordedAt)
                          ? ` · ${formatRecordedTime(row.recordedAt)}`
                          : ''}
                      </span>
                      {row.billAmount > 0 && (
                        <span>
                          {isBn ? 'বিল:' : 'Bill:'}{' '}
                          <strong className="text-slate-700">{formatCurrency(row.billAmount)}</strong>
                        </span>
                      )}
                      <span>
                        {isBn ? 'বাকি:' : 'Due:'}{' '}
                        <strong className={row.dueAmount > 0 ? 'text-rose-600' : 'text-emerald-700'}>
                          {formatCurrency(row.dueAmount)}
                        </strong>
                      </span>
                      {row.notes && (
                        <span className="truncate max-w-[180px] text-slate-400">· {row.notes}</span>
                      )}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-xs sm:text-sm font-extrabold text-emerald-700">
                      +{formatCurrency(row.paidAmount)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {sortedItems.length > visibleCount && (
            <button
              type="button"
              onClick={() => setVisibleCount((c) => c + 20)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 transition"
            >
              {isBn
                ? `আরও দেখুন (${sortedItems.length - visibleCount}টি বাকি)`
                : `See more (${sortedItems.length - visibleCount} remaining)`}
            </button>
          )}
        </div>
      )}
    </section>
  )
}
