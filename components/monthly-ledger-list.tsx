'use client'

import { useCallback, useEffect, useState } from 'react'
import { ChevronDown, Home, Loader2, RotateCcw, Wifi, Zap } from 'lucide-react'
import { useLanguage } from '@/components/language-provider'
import { formatBillingMonth, formatCurrency } from '@/lib/utils'

type LedgerNoteItem = {
  id?: string
  date: string
  method: string
  amount: number
  notes: string
}

type CategoryMonthLedger = {
  billingMonth: string
  previousDue: number
  previousAdvance?: number
  monthBill: number
  total: number
  paid: number
  due: number
  units?: number
  payments: LedgerNoteItem[]
}

type CombinedMonthLedger = {
  billingMonth: string
  rent: CategoryMonthLedger | null
  electricity: CategoryMonthLedger | null
  wifi: CategoryMonthLedger | null
}

type MonthlyLedgerListProps = {
  residentId?: string
  wifiSubscriberId?: string
  area: 'rent' | 'electricity' | 'wifi' | 'all'
  refreshKey?: number
  compact?: boolean
  onReversePayment?: (paymentId: string, amount: number, date: string) => void | Promise<void>
}

function FormulaLine({
  row,
  isBn,
  onReversePayment,
}: {
  row: CategoryMonthLedger
  isBn: boolean
  onReversePayment?: (paymentId: string, amount: number, date: string) => void | Promise<void>
}) {
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-[10.5px] sm:text-xs font-medium text-slate-600">
        <span>
          {isBn ? 'পূর্বের' : 'Prev'}{' '}
          <strong className="text-slate-800">{formatCurrency(row.previousDue)}</strong>
        </span>
        <span className="text-slate-400">+</span>
        <span>
          {isBn ? 'বিল' : 'Bill'}{' '}
          <strong className="text-slate-800">
            {formatCurrency(row.monthBill)}
            {typeof row.units === 'number' && row.units > 0 ? ` (${row.units}u)` : ''}
          </strong>
        </span>
        {(row.previousAdvance ?? 0) > 0 && (
          <>
            <span className="text-slate-400">−</span>
            <span>
              {isBn ? 'অগ্রিম' : 'Adv'}{' '}
              <strong className="text-indigo-700">{formatCurrency(row.previousAdvance ?? 0)}</strong>
            </span>
          </>
        )}
        <span className="text-slate-400">=</span>
        <span>
          {isBn ? 'মোট' : 'Total'}{' '}
          <strong className="text-slate-900">{formatCurrency(row.total)}</strong>
        </span>
        <span className="text-slate-400">−</span>
        <span>
          {isBn ? 'জমা' : 'Paid'}{' '}
          <strong className="text-emerald-700">{formatCurrency(row.paid)}</strong>
        </span>
        <span className="text-slate-400">=</span>
        <span>
          {isBn ? 'বাকি' : 'Due'}{' '}
          <strong className={row.due > 0 ? 'text-rose-600' : 'text-emerald-700'}>
            {formatCurrency(row.due)}
          </strong>
        </span>
      </div>

      {row.payments.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {row.payments.map((p, idx) => (
            <span
              key={idx}
              className="inline-flex items-center gap-1 rounded-md bg-emerald-50/80 border border-emerald-100 px-1.5 py-0.5 text-[10px] text-emerald-900"
            >
              <span className="font-semibold">{p.date}</span>
              <span>· {p.method}</span>
              <span className="font-bold">{formatCurrency(p.amount)}</span>
              {p.notes && <span className="text-slate-600">({p.notes})</span>}
              {onReversePayment && p.id && (
                <button
                  type="button"
                  title={isBn ? 'পেমেন্ট বাতিল (Undo)' : 'Undo payment'}
                  onClick={() => onReversePayment(p.id!, p.amount, p.date)}
                  className="ml-0.5 rounded p-0.5 text-rose-500 hover:bg-rose-100"
                >
                  <RotateCcw className="size-2.5" />
                </button>
              )}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

export function MonthlyLedgerList({
  residentId,
  wifiSubscriberId,
  area,
  refreshKey = 0,
  compact = false,
  onReversePayment,
}: MonthlyLedgerListProps) {
  const { lang } = useLanguage()
  const isBn = lang === 'bn'
  const [singleItems, setSingleItems] = useState<CategoryMonthLedger[]>([])
  const [combinedItems, setCombinedItems] = useState<CombinedMonthLedger[]>([])
  const [totalCount, setTotalCount] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)

  const buildUrl = useCallback(
    (offset: number, limit: number) => {
      const params = new URLSearchParams()
      if (residentId) params.set('residentId', residentId)
      if (wifiSubscriberId) params.set('wifiSubscriberId', wifiSubscriberId)
      params.set('area', area)
      params.set('offset', String(offset))
      params.set('limit', String(limit))
      return `/api/ledger?${params.toString()}`
    },
    [residentId, wifiSubscriberId, area],
  )

  useEffect(() => {
    let cancelled = false
    async function loadInitial() {
      if (!residentId && !wifiSubscriberId) {
        setLoading(false)
        return
      }
      setLoading(true)
      try {
        const res = await fetch(buildUrl(0, 3))
        if (!res.ok) return
        const data = await res.json()
        if (cancelled) return
        if (area === 'all') {
          setCombinedItems(Array.isArray(data.items) ? data.items : [])
        } else {
          setSingleItems(Array.isArray(data.items) ? data.items : [])
        }
        setTotalCount(Number(data.totalCount ?? 0))
        setHasMore(Boolean(data.hasMore))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    loadInitial()
    return () => {
      cancelled = true
    }
  }, [buildUrl, area, residentId, wifiSubscriberId, refreshKey])

  const handleSeeMore = async () => {
    if (loadingMore || !hasMore) return
    const currentOffset = area === 'all' ? combinedItems.length : singleItems.length
    setLoadingMore(true)
    try {
      const res = await fetch(buildUrl(currentOffset, 20))
      if (!res.ok) return
      const data = await res.json()
      if (area === 'all') {
        setCombinedItems((prev) => [...prev, ...(Array.isArray(data.items) ? data.items : [])])
      } else {
        setSingleItems((prev) => [...prev, ...(Array.isArray(data.items) ? data.items : [])])
      }
      setTotalCount(Number(data.totalCount ?? 0))
      setHasMore(Boolean(data.hasMore))
    } finally {
      setLoadingMore(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-1.5 py-3 text-xs text-slate-400">
        <Loader2 className="size-3.5 animate-spin" />
        {isBn ? 'হিসাব লোড হচ্ছে...' : 'Loading history...'}
      </div>
    )
  }

  const isEmpty = area === 'all' ? combinedItems.length === 0 : singleItems.length === 0

  if (isEmpty) {
    return (
      <p className="py-2 text-center text-[11px] text-slate-400">
        {isBn ? 'এখনো কোনো মাসিক হিসাব নেই।' : 'No monthly payment history yet.'}
      </p>
    )
  }

  const shownCount = area === 'all' ? combinedItems.length : singleItems.length
  const remainingCount = Math.max(0, totalCount - shownCount)

  return (
    <div className="space-y-1.5">
      {area === 'all'
        ? combinedItems.map((monthItem) => (
            <div
              key={monthItem.billingMonth}
              className="rounded-xl border border-slate-200/90 bg-slate-50/60 p-2.5 space-y-2"
            >
              <div className="flex items-center justify-between border-b border-slate-200/70 pb-1">
                <span className="text-xs sm:text-sm font-extrabold text-slate-900">
                  {formatBillingMonth(monthItem.billingMonth)}
                </span>
                <span className="text-[10px] font-mono text-slate-400">
                  {monthItem.billingMonth}
                </span>
              </div>

              {!monthItem.rent && !monthItem.electricity && (
                <p className="rounded-lg bg-slate-100/80 px-2.5 py-1 text-[10.5px] font-medium text-slate-500">
                  {isBn
                    ? 'এই মাসের ভাড়া ও বিদ্যুৎ বিল এখনো তৈরি হয়নি।'
                    : 'Rent & electricity bills not generated for this month yet.'}
                </p>
              )}

              {monthItem.rent && (
                <div className="rounded-lg bg-white border border-indigo-100 px-2.5 py-1.5 space-y-0.5">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-700">
                      <Home className="size-3" /> {isBn ? 'ভাড়া' : 'Rent'}
                    </span>
                    <span
                      className={`text-[10px] font-bold ${
                        monthItem.rent.due > 0 ? 'text-rose-600' : 'text-emerald-700'
                      }`}
                    >
                      {monthItem.rent.due > 0
                        ? `${isBn ? 'বাকি' : 'Due'} ${formatCurrency(monthItem.rent.due)}`
                        : isBn
                          ? 'পরিশোধিত'
                          : 'Paid'}
                    </span>
                  </div>
                  <FormulaLine row={monthItem.rent} isBn={isBn} />
                </div>
              )}

              {monthItem.electricity && (
                <div className="rounded-lg bg-white border border-amber-100 px-2.5 py-1.5 space-y-0.5">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700">
                      <Zap className="size-3" /> {isBn ? 'বিদ্যুৎ' : 'Electricity'}
                    </span>
                    <span
                      className={`text-[10px] font-bold ${
                        monthItem.electricity.due > 0 ? 'text-rose-600' : 'text-emerald-700'
                      }`}
                    >
                      {monthItem.electricity.due > 0
                        ? `${isBn ? 'বাকি' : 'Due'} ${formatCurrency(monthItem.electricity.due)}`
                        : isBn
                          ? 'পরিশোধিত'
                          : 'Paid'}
                    </span>
                  </div>
                  <FormulaLine row={monthItem.electricity} isBn={isBn} />
                </div>
              )}

              {monthItem.wifi && (
                <div className="rounded-lg bg-white border border-sky-100 px-2.5 py-1.5 space-y-0.5">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-700">
                      <Wifi className="size-3" /> {isBn ? 'ওয়াইফাই' : 'WiFi'}
                    </span>
                    <span
                      className={`text-[10px] font-bold ${
                        monthItem.wifi.due > 0 ? 'text-rose-600' : 'text-emerald-700'
                      }`}
                    >
                      {monthItem.wifi.due > 0
                        ? `${isBn ? 'বাকি' : 'Due'} ${formatCurrency(monthItem.wifi.due)}`
                        : isBn
                          ? 'পরিশোধিত'
                          : 'Paid'}
                    </span>
                  </div>
                  <FormulaLine row={monthItem.wifi} isBn={isBn} />
                </div>
              )}
            </div>
          ))
        : singleItems.map((row) => (
            <div
              key={row.billingMonth}
              className={`rounded-xl border bg-white ${compact ? 'px-2.5 py-1.5' : 'px-3 py-2'} ${
                row.due > 0 ? 'border-rose-100' : 'border-emerald-100'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-0.5">
                <span className="text-[11px] sm:text-xs font-extrabold text-slate-900">
                  {formatBillingMonth(row.billingMonth)}
                </span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-bold ${
                    row.due > 0
                      ? 'bg-rose-50 text-rose-700 border border-rose-200'
                      : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  }`}
                >
                  {row.due > 0
                    ? `${isBn ? 'বাকি' : 'Due'} ${formatCurrency(row.due)}`
                    : isBn
                      ? 'পরিশোধিত'
                      : 'Paid'}
                </span>
              </div>
              <FormulaLine row={row} isBn={isBn} onReversePayment={onReversePayment} />
            </div>
          ))}

      {hasMore && (
        <button
          type="button"
          disabled={loadingMore}
          onClick={handleSeeMore}
          className="w-full flex items-center justify-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50/50 hover:bg-indigo-50 py-1.5 text-[11px] font-bold text-indigo-700 transition disabled:opacity-50"
        >
          {loadingMore ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <ChevronDown className="size-3.5" />
          )}
          {isBn
            ? `আরও দেখুন (${Math.min(20, remainingCount)} মাস বাকি আরও ${remainingCount})`
            : `See more (${Math.min(20, remainingCount)} of ${remainingCount} more)`}
        </button>
      )}
    </div>
  )
}
