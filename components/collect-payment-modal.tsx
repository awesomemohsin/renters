'use client'

import { useEffect, useState } from 'react'
import { CheckCircle2, DollarSign, Sparkles, X } from 'lucide-react'
import { useLanguage } from '@/components/language-provider'
import { UnsavedChangesDialog } from '@/components/unsaved-changes-dialog'
import { Button } from '@/components/ui/button'
import { useModalBackHandler } from '@/lib/use-modal-back-handler'
import { formatBillingMonth, formatCurrency, formatRoomNumber, roundMoney } from '@/lib/utils'

export type CollectibleBillTarget = {
  billId: string
  billingMonth: string
  residentId: string
  residentName: string
  roomNumber: number
  floor: number
  rentDue: number
  electricityDue: number
  wifiDue: number
  otherDue: number
  previousDueRemaining: number
  totalPayable: number
  totalPaid: number
  remainingDue: number
}

export function CollectPaymentModal({
  target,
  onClose,
  onSuccess,
}: {
  target: CollectibleBillTarget | null
  onClose: () => void
  onSuccess: () => void
}) {
  const { lang } = useLanguage()
  const isBn = lang === 'bn'

  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [amountReceived, setAmountReceived] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'Bank' | 'Mobile Banking' | 'Other'>('Cash')
  const [transactionReference, setTransactionReference] = useState('')
  const [notes, setNotes] = useState('')

  const [rentAllocation, setRentAllocation] = useState('0')
  const [electricityAllocation, setElectricityAllocation] = useState('0')
  const [wifiAllocation, setWifiAllocation] = useState('0')
  const [otherAllocation, setOtherAllocation] = useState('0')
  const [previousDueAllocation, setPreviousDueAllocation] = useState('0')
  const [advanceAllocation, setAdvanceAllocation] = useState('0')
  const [confirmAdvance, setConfirmAdvance] = useState(false)

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [showUnsavedConfirm, setShowUnsavedConfirm] = useState(false)

  const hasUnsaved = amountReceived.trim() !== '' && Number(amountReceived) > 0 && !submitting

  const requestClose = () => {
    if (hasUnsaved) {
      setShowUnsavedConfirm(true)
      return false
    }
    onClose()
  }

  useModalBackHandler(Boolean(target), requestClose)

  useEffect(() => {
    if (!target) return
    setPaymentDate(new Date().toISOString().slice(0, 10))
    setAmountReceived('')
    setPaymentMethod('Cash')
    setTransactionReference('')
    setNotes('')
    setRentAllocation('0')
    setElectricityAllocation('0')
    setWifiAllocation('0')
    setOtherAllocation('0')
    setPreviousDueAllocation('0')
    setAdvanceAllocation('0')
    setConfirmAdvance(false)
    setError('')
  }, [target])

  if (!target) return null

  const numAmount = roundMoney(amountReceived)
  const numRent = roundMoney(rentAllocation)
  const numElec = roundMoney(electricityAllocation)
  const numWifi = roundMoney(wifiAllocation)
  const numOther = roundMoney(otherAllocation)
  const numPrev = roundMoney(previousDueAllocation)
  const numAdv = roundMoney(advanceAllocation)

  const sumAllocated = roundMoney(numRent + numElec + numWifi + numOther + numPrev + numAdv)
  const difference = roundMoney(numAmount - sumAllocated)

  const fillFullDue = () => {
    setAmountReceived(String(target.remainingDue))
    setRentAllocation(String(target.rentDue))
    setElectricityAllocation(String(target.electricityDue))
    setWifiAllocation(String(target.wifiDue))
    setOtherAllocation(String(target.otherDue))
    setPreviousDueAllocation(String(target.previousDueRemaining))
    setAdvanceAllocation('0')
    setConfirmAdvance(false)
    setError('')
  }

  const distributeAmountReceived = () => {
    let remaining = roundMoney(Math.max(0, Number(amountReceived || 0)))
    const prev = roundMoney(Math.min(target.previousDueRemaining, remaining))
    remaining = roundMoney(remaining - prev)
    const rent = roundMoney(Math.min(target.rentDue, remaining))
    remaining = roundMoney(remaining - rent)
    const elec = roundMoney(Math.min(target.electricityDue, remaining))
    remaining = roundMoney(remaining - elec)
    const wifi = roundMoney(Math.min(target.wifiDue, remaining))
    remaining = roundMoney(remaining - wifi)
    const other = roundMoney(Math.min(target.otherDue, remaining))
    remaining = roundMoney(remaining - other)
    const adv = roundMoney(Math.max(0, remaining))

    setPreviousDueAllocation(String(prev))
    setRentAllocation(String(rent))
    setElectricityAllocation(String(elec))
    setWifiAllocation(String(wifi))
    setOtherAllocation(String(other))
    setAdvanceAllocation(String(adv))
    if (adv <= 0) setConfirmAdvance(false)
    setError('')
  }

  const clearAllocations = () => {
    setRentAllocation('0')
    setElectricityAllocation('0')
    setWifiAllocation('0')
    setOtherAllocation('0')
    setPreviousDueAllocation('0')
    setAdvanceAllocation('0')
    setConfirmAdvance(false)
    setError('')
  }

  const submitPayment = async (event: React.FormEvent) => {
    event.preventDefault()
    setError('')

    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      setError(isBn ? 'টাকার পরিমাণ ০-এর বেশি হতে হবে।' : 'Amount received must be greater than 0.')
      return
    }
    if (numRent < 0 || numElec < 0 || numWifi < 0 || numOther < 0 || numPrev < 0 || numAdv < 0) {
      setError(isBn ? 'বণ্টনের পরিমাণ ঋণাত্মক হতে পারবে না।' : 'Payment allocations cannot be negative.')
      return
    }
    if (Math.abs(difference) > 0.001) {
      setError(
        isBn
          ? `মোট বণ্টন (${formatCurrency(sumAllocated)}) এবং প্রাপ্ত টাকা (${formatCurrency(numAmount)}) সমান হতে হবে।`
          : `Sum of manual allocations (${formatCurrency(sumAllocated)}) must equal Amount Received (${formatCurrency(numAmount)}).`,
      )
      return
    }
    if (numAdv > 0 && !confirmAdvance) {
      setError(
        isBn
          ? 'অতিরিক্ত টাকা অ্যাডভান্স হিসেবে জমা করার চেকবক্সে টিক দিন।'
          : 'Please confirm recording the excess allocation as Advance Credit.',
      )
      return
    }

    setSubmitting(true)
    try {
      const response = await fetch('/api/monthly-bills/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          billId: target.billId,
          paymentDate,
          amountReceived: numAmount,
          paymentMethod,
          transactionReference,
          notes,
          rentAllocation: numRent,
          electricityAllocation: numElec,
          wifiAllocation: numWifi,
          otherAllocation: numOther,
          previousDueAllocation: numPrev,
          advanceAllocation: numAdv,
          confirmAdvance,
        }),
      })
      const data = await response.json()
      if (!response.ok) {
        setError(data.error ?? (isBn ? 'পেমেন্ট সেভ করা যায়নি।' : 'Failed to record payment.'))
      } else {
        onSuccess()
        onClose()
      }
    } catch {
      setError(isBn ? 'নেটওয়ার্ক ত্রুটি, আবার চেষ্টা করুন।' : 'Network error while recording payment.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      data-custom-unsaved-guard="true"
      onClick={requestClose}
      className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-slate-950/45 backdrop-blur-xs p-2.5 sm:p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="collect-payment-title"
        onClick={(e) => e.stopPropagation()}
        className="my-auto w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white p-3.5 sm:p-6 shadow-xl"
      >
        <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5 sm:pb-3.5">
          <div className="min-w-0">
            <p className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">
              {isBn ? 'পেমেন্ট আদায়' : 'Payment collection'} · {formatBillingMonth(target.billingMonth)}
            </p>
            <h3 id="collect-payment-title" className="mt-0.5 text-base sm:text-xl font-bold text-slate-950 truncate">
              {target.residentName} · {isBn ? `রুম ${formatRoomNumber(target.roomNumber)}` : `Room ${formatRoomNumber(target.roomNumber)}`}
            </h3>
            <p className="mt-0.5 text-[11px] sm:text-xs text-slate-500">
              {isBn ? 'মোট:' : 'Total:'}{' '}
              <span className="font-semibold text-slate-800">{formatCurrency(target.totalPayable)}</span>
              {' · '}
              {isBn ? 'জমা:' : 'Paid:'}{' '}
              <span className="font-semibold text-emerald-700">{formatCurrency(target.totalPaid)}</span>
              {' · '}
              {isBn ? 'বাকি:' : 'Due:'}{' '}
              <span className="font-semibold text-rose-600">{formatCurrency(target.remainingDue)}</span>
            </p>
          </div>
          <Button variant="ghost" size="icon" aria-label="Close" onClick={requestClose} className="shrink-0">
            <X className="size-4" />
          </Button>
        </div>

        <form onSubmit={submitPayment} className="mt-3.5 sm:mt-5 space-y-3.5 sm:space-y-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
            <label className="col-span-2 sm:col-span-1 flex flex-col gap-1 text-[11px] sm:text-xs font-semibold text-slate-700">
              {isBn ? 'প্রাপ্ত টাকা (৳) *' : 'Amount Received (৳) *'}
              <input
                required
                min="0.01"
                step="0.01"
                type="number"
                inputMode="decimal"
                value={amountReceived}
                onChange={(e) => setAmountReceived(e.target.value)}
                className="h-9 rounded-lg border border-indigo-200 bg-indigo-50/40 px-2.5 text-sm font-bold text-slate-950"
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] sm:text-xs font-semibold text-slate-700">
              {isBn ? 'তারিখ *' : 'Payment Date *'}
              <input
                required
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="h-9 rounded-lg border border-slate-200 px-2 text-xs sm:text-sm font-normal"
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] sm:text-xs font-semibold text-slate-700">
              {isBn ? 'মাধ্যম *' : 'Method *'}
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)}
                className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs sm:text-sm font-normal"
              >
                <option value="Cash">{isBn ? 'নগদ (Cash)' : 'Cash'}</option>
                <option value="Mobile Banking">{isBn ? 'বিকাশ / নগদ' : 'Mobile Banking'}</option>
                <option value="Bank">{isBn ? 'ব্যাংক' : 'Bank'}</option>
                <option value="Other">{isBn ? 'অন্যান্য' : 'Other'}</option>
              </select>
            </label>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-2.5">
              <div>
                <p className="text-[11px] sm:text-xs font-bold text-slate-800">
                  {isBn ? 'খাতভিত্তিক বণ্টন' : 'Category Allocation'}
                </p>
                <p className="text-[10.5px] text-slate-500">
                  {isBn
                    ? `${formatCurrency(numAmount)} কোন খাতে কত যাবে নির্বাচন করুন।`
                    : `Specify how ${formatCurrency(numAmount)} applies to each category.`}
                </p>
              </div>
              <div className="flex flex-wrap gap-1">
                <Button type="button" variant="outline" size="xs" onClick={distributeAmountReceived}>
                  <Sparkles className="size-3" /> {isBn ? 'অটো ভাগ' : 'Auto Split'}
                </Button>
                <Button type="button" variant="outline" size="xs" onClick={fillFullDue}>
                  {isBn ? 'পুরো বাকি' : 'Full Due'}
                </Button>
                <Button type="button" variant="ghost" size="xs" onClick={clearAllocations}>
                  {isBn ? 'মুছুন' : 'Clear'}
                </Button>
              </div>
            </div>

            <div className="mt-2.5 grid grid-cols-2 gap-2 sm:gap-3">
              <label className="flex flex-col gap-1 rounded-lg border border-slate-200 bg-white p-2 sm:p-3 text-[11px]">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-slate-800 truncate">{isBn ? 'ভাড়া' : 'Rent'}</span>
                  <span className="text-[10px] text-slate-500 shrink-0">
                    {isBn ? 'বাকি' : 'Due'}: {formatCurrency(target.rentDue)}
                  </span>
                </div>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={rentAllocation}
                  onChange={(e) => setRentAllocation(e.target.value)}
                  className="h-8 rounded border border-slate-200 px-2 text-xs sm:text-sm font-semibold"
                />
              </label>

              <label className="flex flex-col gap-1 rounded-lg border border-slate-200 bg-white p-2 sm:p-3 text-[11px]">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-slate-800 truncate">{isBn ? 'বিদ্যুৎ' : 'Electricity'}</span>
                  <span className="text-[10px] text-slate-500 shrink-0">
                    {isBn ? 'বাকি' : 'Due'}: {formatCurrency(target.electricityDue)}
                  </span>
                </div>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={electricityAllocation}
                  onChange={(e) => setElectricityAllocation(e.target.value)}
                  className="h-8 rounded border border-slate-200 px-2 text-xs sm:text-sm font-semibold"
                />
              </label>

              <label className="flex flex-col gap-1 rounded-lg border border-slate-200 bg-white p-2 sm:p-3 text-[11px]">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-slate-800 truncate">{isBn ? 'ওয়াইফাই' : 'WiFi'}</span>
                  <span className="text-[10px] text-slate-500 shrink-0">
                    {isBn ? 'বাকি' : 'Due'}: {formatCurrency(target.wifiDue)}
                  </span>
                </div>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={wifiAllocation}
                  onChange={(e) => setWifiAllocation(e.target.value)}
                  className="h-8 rounded border border-slate-200 px-2 text-xs sm:text-sm font-semibold"
                />
              </label>

              <label className="flex flex-col gap-1 rounded-lg border border-slate-200 bg-white p-2 sm:p-3 text-[11px]">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-slate-800 truncate">{isBn ? 'অন্যান্য চার্জ' : 'Other'}</span>
                  <span className="text-[10px] text-slate-500 shrink-0">
                    {isBn ? 'বাকি' : 'Due'}: {formatCurrency(target.otherDue)}
                  </span>
                </div>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={otherAllocation}
                  onChange={(e) => setOtherAllocation(e.target.value)}
                  className="h-8 rounded border border-slate-200 px-2 text-xs sm:text-sm font-semibold"
                />
              </label>

              <label className="flex flex-col gap-1 rounded-lg border border-slate-200 bg-white p-2 sm:p-3 text-[11px]">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-slate-800 truncate">{isBn ? 'পূর্বের বকেয়া' : 'Prev Due'}</span>
                  <span className="text-[10px] text-slate-500 shrink-0">
                    {isBn ? 'বাকি' : 'Due'}: {formatCurrency(target.previousDueRemaining)}
                  </span>
                </div>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={previousDueAllocation}
                  onChange={(e) => setPreviousDueAllocation(e.target.value)}
                  className="h-8 rounded border border-slate-200 px-2 text-xs sm:text-sm font-semibold"
                />
              </label>

              <label className="flex flex-col gap-1 rounded-lg border border-slate-200 bg-white p-2 sm:p-3 text-[11px]">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-slate-800 truncate">{isBn ? 'অ্যাডভান্স' : 'Advance'}</span>
                  <span className="text-[10px] text-slate-500 shrink-0">
                    {isBn ? 'ভবিষ্যৎ জমা' : 'Credit'}
                  </span>
                </div>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={advanceAllocation}
                  onChange={(e) => setAdvanceAllocation(e.target.value)}
                  className="h-8 rounded border border-slate-200 px-2 text-xs sm:text-sm font-semibold"
                />
              </label>
            </div>

            {numAdv > 0 && (
              <label className="mt-2.5 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-900">
                <input
                  type="checkbox"
                  checked={confirmAdvance}
                  onChange={(e) => setConfirmAdvance(e.target.checked)}
                  className="size-4 rounded border-amber-300"
                />
                <span>
                  {isBn ? (
                    <>
                      <strong>{formatCurrency(numAdv)}</strong> {target.residentName}-এর অ্যাডভান্স ব্যালেন্সে জমা করার নিশ্চিতকরণ।
                    </>
                  ) : (
                    <>
                      Confirm recording <strong>{formatCurrency(numAdv)}</strong> as Advance Credit on {target.residentName}&apos;s balance.
                    </>
                  )}
                </span>
              </label>
            )}

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5 rounded-lg bg-white px-2.5 py-2 text-[11px]">
              <div className="flex items-center gap-3">
                <span>
                  {isBn ? 'প্রাপ্ত:' : 'Received:'}{' '}
                  <strong className="text-slate-900">{formatCurrency(numAmount)}</strong>
                </span>
                <span>
                  {isBn ? 'বণ্টন:' : 'Allocated:'}{' '}
                  <strong className="text-slate-900">{formatCurrency(sumAllocated)}</strong>
                </span>
              </div>
              <span
                className={`font-semibold ${
                  Math.abs(difference) < 0.001 ? 'text-emerald-600' : 'text-rose-600'
                }`}
              >
                {Math.abs(difference) < 0.001 ? (
                  <span className="inline-flex items-center gap-1">
                    <CheckCircle2 className="size-3.5" /> {isBn ? 'সমান' : 'Balanced'}
                  </span>
                ) : (
                  `${isBn ? 'পার্থক্য:' : 'Diff:'} ${formatCurrency(difference)}`
                )}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:gap-3">
            <label className="flex flex-col gap-1 text-[11px] sm:text-xs font-semibold text-slate-700">
              {isBn ? 'রেফারেন্স' : 'Reference'}
              <input
                type="text"
                placeholder={isBn ? 'বিকাশ TrxID / রসিদ নং' : 'Receipt #, bKash TrxID...'}
                value={transactionReference}
                onChange={(e) => setTransactionReference(e.target.value)}
                className="h-9 rounded-lg border border-slate-200 px-2.5 text-xs sm:text-sm font-normal"
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] sm:text-xs font-semibold text-slate-700">
              {isBn ? 'নোট' : 'Notes'}
              <input
                type="text"
                placeholder={isBn ? 'পেমেন্ট নোট' : 'Payment note'}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="h-9 rounded-lg border border-slate-200 px-2.5 text-xs sm:text-sm font-normal"
              />
            </label>
          </div>

          {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}

          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:justify-end border-t border-slate-100 pt-3">
            <Button type="button" variant="outline" onClick={onClose} className="w-full sm:w-auto text-xs sm:text-sm">
              {isBn ? 'বাতিল' : 'Cancel'}
            </Button>
            <Button type="submit" disabled={submitting} className="w-full sm:w-auto text-xs sm:text-sm">
              <DollarSign data-icon="inline-start" className="size-3.5" />
              {submitting
                ? isBn
                  ? 'সেভ হচ্ছে...'
                  : 'Recording...'
                : `${isBn ? 'জমা করুন' : 'Record'} (${formatCurrency(numAmount)})`}
            </Button>
          </div>
        </form>
      </div>

      <UnsavedChangesDialog
        open={showUnsavedConfirm}
        amountLabel={amountReceived}
        saving={submitting}
        onSave={async () => {
          setShowUnsavedConfirm(false)
          await submitPayment({ preventDefault: () => {} } as React.FormEvent)
        }}
        onDiscard={() => {
          setShowUnsavedConfirm(false)
          setAmountReceived('')
          onClose()
        }}
        onCancel={() => setShowUnsavedConfirm(false)}
      />
    </div>
  )
}
