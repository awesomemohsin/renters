'use client'

import type { FormEvent, RefObject } from 'react'
import { useLanguage } from '@/components/language-provider'
import { formatCurrency } from '@/lib/utils'

export type StandardPaymentMethod = 'Cash' | 'bKash' | 'Nagad' | 'Bank'

type PaymentFormControlsProps = {
  amount: string
  onAmountChange: (val: string) => void
  amountInputRef?: RefObject<HTMLInputElement | null>
  dueAmount: number
  dueLabel?: string
  remainingAction: 'due' | 'adjustment'
  onRemainingActionChange: (val: 'due' | 'adjustment') => void
  method: StandardPaymentMethod
  onMethodChange: (val: StandardPaymentMethod) => void
  date: string
  onDateChange: (val: string) => void
  notes: string
  onNotesChange: (val: string) => void
  saving?: boolean
  accent?: 'sky' | 'indigo'
  /** Isolates the amount input in its own <form> so Android Gboard shows Go/Submit instead of Next (→|) */
  formId?: string
  onSubmit?: (e: FormEvent) => void
}

export function PaymentFormControls({
  amount,
  onAmountChange,
  amountInputRef,
  dueAmount,
  dueLabel,
  remainingAction,
  onRemainingActionChange,
  method,
  onMethodChange,
  date,
  onDateChange,
  notes,
  onNotesChange,
  saving = false,
  accent = 'sky',
  formId,
  onSubmit,
}: PaymentFormControlsProps) {
  const { lang } = useLanguage()
  const isBn = lang === 'bn'
  const numAmt = Number(amount)
  const showPartialBox = dueAmount > 0 && numAmt > 0 && numAmt < dueAmount

  const ringCls =
    accent === 'sky'
      ? 'border-sky-300 focus:border-sky-600'
      : 'border-indigo-200 focus:border-indigo-600'

  const activeMethodCls =
    accent === 'sky'
      ? 'border-sky-600 bg-gradient-to-r from-sky-500 to-indigo-600 text-white'
      : 'border-indigo-600 bg-gradient-to-r from-indigo-600 to-violet-600 text-white'

  return (
    <div className="space-y-2.5">
      <div>
        <div className="flex items-center justify-between mb-1">
          <label className="text-[11px] font-bold text-slate-700">
            {isBn ? 'টাকার পরিমাণ (৳)' : 'Amount (BDT)'}
          </label>
          {dueAmount > 0 && (
            <button
              type="button"
              onClick={() => onAmountChange(String(dueAmount))}
              className="text-[11px] font-bold text-sky-600 hover:underline"
            >
              {dueLabel || (isBn ? 'বাকি:' : 'Due:')} {formatCurrency(dueAmount)}
            </button>
          )}
        </div>
        {onSubmit ? (
          <form id={formId} onSubmit={onSubmit}>
            <input
              ref={amountInputRef}
              type="number"
              required
              min="1"
              inputMode="numeric"
              enterKeyHint="go"
              value={amount}
              onChange={(e) => onAmountChange(e.target.value)}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.keyCode === 13) && !saving) {
                  e.preventDefault()
                  e.currentTarget.form?.requestSubmit()
                }
              }}
              placeholder={isBn ? 'টাকা লিখুন...' : 'Enter amount...'}
              className={`w-full rounded-xl border-2 bg-white px-3 py-2 text-base font-extrabold text-slate-950 focus:outline-none ${ringCls}`}
            />
          </form>
        ) : (
          <input
            ref={amountInputRef}
            type="number"
            required
            min="1"
            inputMode="numeric"
            enterKeyHint="go"
            value={amount}
            onChange={(e) => onAmountChange(e.target.value)}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.keyCode === 13) && !saving) {
                e.preventDefault()
                e.currentTarget.form?.requestSubmit()
              }
            }}
            placeholder={isBn ? 'টাকা লিখুন...' : 'Enter amount...'}
            className={`w-full rounded-xl border-2 bg-white px-3 py-2 text-base font-extrabold text-slate-950 focus:outline-none ${ringCls}`}
          />
        )}

        {showPartialBox && (
          <div className="mt-1.5 space-y-1 rounded-xl border border-amber-200 bg-amber-50/70 px-2 py-1.5">
            <p className="text-[10.5px] font-bold text-amber-950">
              {isBn
                ? `অবশিষ্ট ৳${(dueAmount - numAmt).toLocaleString()} কীভাবে রাখবেন?`
                : `Remaining ৳${(dueAmount - numAmt).toLocaleString()}:`}
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onRemainingActionChange('due')}
                className={`rounded-lg border px-2 py-1 text-left transition ${
                  remainingAction === 'due'
                    ? 'border-indigo-600 bg-indigo-600 text-white'
                    : 'border-slate-200 bg-white text-slate-700'
                }`}
              >
                <span className="block text-[11px] font-bold leading-tight">
                  {isBn ? 'বকেয়া (Due)' : 'Due (Default)'}
                </span>
                <span
                  className={`block text-[9.5px] leading-tight ${
                    remainingAction === 'due' ? 'text-indigo-100' : 'text-slate-500'
                  }`}
                >
                  {isBn ? 'পরের মাসে যোগ হবে' : 'Carry next month'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onRemainingActionChange('adjustment')}
                className={`rounded-lg border px-2 py-1 text-left transition ${
                  remainingAction === 'adjustment'
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'border-slate-200 bg-white text-slate-700'
                }`}
              >
                <span className="block text-[11px] font-bold leading-tight">
                  {isBn ? 'অ্যাডজাস্টমেন্ট' : 'Adjustment'}
                </span>
                <span
                  className={`block text-[9.5px] leading-tight ${
                    remainingAction === 'adjustment' ? 'text-emerald-100' : 'text-slate-500'
                  }`}
                >
                  {isBn ? 'ডিসকাউন্ট (৳0 বাকি)' : 'Discount (৳0 due)'}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-4 gap-1.5">
        {(['Cash', 'bKash', 'Nagad', 'Bank'] as const).map((m) => {
          const label = isBn
            ? m === 'Cash'
              ? 'নগদ'
              : m === 'bKash'
                ? 'বিকাশ'
                : m === 'Nagad'
                  ? 'নগদ অ্যাপ'
                  : 'ব্যাংক'
            : m
          return (
            <button
              key={m}
              type="button"
              onClick={() => onMethodChange(m)}
              className={`rounded-xl border py-1.5 text-[11px] font-bold transition ${
                method === m
                  ? activeMethodCls
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-sky-50'
              }`}
            >
              {label}
            </button>
          )
        })}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <input
          type="date"
          value={date}
          onChange={(e) => onDateChange(e.target.value)}
          className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs"
        />
        <input
          type="text"
          value={notes}
          onChange={(e) => onNotesChange(e.target.value)}
          placeholder={isBn ? 'নোট' : 'Note'}
          className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs"
        />
      </div>
    </div>
  )
}
