'use client'

import type { FormEvent } from 'react'
import { useLanguage } from '@/components/language-provider'
import { ModalDialog } from '@/components/modal-dialog'
import { Button } from '@/components/ui/button'
import { formatBillingMonth, formatCurrency } from '@/lib/utils'

type FinalizeSummary = {
  roomsWithCompletedReadings: number
  totalSubMeterConsumption: number
  totalMainMeterBills: number
  totalAdditionalCharges: number
  totalElectricityAmountDistributed: number
}

type FinalizeMonthModalProps = {
  open: boolean
  selectedMonth: string
  appliedRate: number
  summary: FinalizeSummary
  autoGenerateBills: boolean
  onAutoGenerateChange: (val: boolean) => void
  finalizing: boolean
  onClose: () => void
  onConfirm: () => void
}

export function FinalizeMonthModal({
  open,
  selectedMonth,
  appliedRate,
  summary,
  autoGenerateBills,
  onAutoGenerateChange,
  finalizing,
  onClose,
  onConfirm,
}: FinalizeMonthModalProps) {
  const { lang } = useLanguage()
  const isBn = lang === 'bn'

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      preventClose={finalizing}
      maxWidth="lg"
      subtitle={isBn ? 'চূড়ান্ত নিশ্চিতকরণ' : 'Step 5 confirmation'}
      title={
        isBn
          ? `${formatBillingMonth(selectedMonth)} ফাইনাল করুন`
          : `Finalize ${formatBillingMonth(selectedMonth)}`
      }
    >
      <p className="mt-3 text-xs sm:text-sm text-slate-600">
        {isBn ? (
          <>
            নিচের মাসিক হিসাবটি যাচাই করুন। ফাইনাল করলে{' '}
            <span className="font-semibold text-slate-900">{formatBillingMonth(selectedMonth)}</span>-এর রিডিং, মেইন বিল ও রুমের হিসাব স্থায়ীভাবে লক হয়ে যাবে।
          </>
        ) : (
          <>
            Please verify the monthly summary below. Once finalized, readings, bills, and allocations for{' '}
            <span className="font-medium text-slate-900">{formatBillingMonth(selectedMonth)}</span> will be locked as permanent historical records.
          </>
        )}
      </p>

      <dl className="mt-4 space-y-2.5 rounded-xl bg-slate-50 p-3.5 text-xs sm:text-sm">
        <div className="flex justify-between">
          <dt className="text-slate-500">
            {isBn ? 'রিডিং সম্পন্ন রুম' : 'Rooms with completed readings'}
          </dt>
          <dd className="font-semibold text-slate-900">
            {summary.roomsWithCompletedReadings} / 26
          </dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-slate-500">{isBn ? 'মোট বিদ্যুৎ ব্যবহার' : 'Total consumption'}</dt>
          <dd className="font-semibold text-slate-900">
            {summary.totalSubMeterConsumption} {isBn ? 'ইউনিট' : 'units'}
          </dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-slate-500">{isBn ? 'মোট মেইন মিটার বিল' : 'Total main meter bills'}</dt>
          <dd className="font-semibold text-slate-900">
            {formatCurrency(summary.totalMainMeterBills)}
          </dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-slate-500">
            {isBn
              ? `মোট অতিরিক্ত চার্জ (৳${appliedRate}/ইউনিট)`
              : `Total additional charges (৳${appliedRate}/u)`}
          </dt>
          <dd className="font-semibold text-slate-900">
            {formatCurrency(summary.totalAdditionalCharges)}
          </dd>
        </div>
        <div className="flex justify-between border-t border-slate-200 pt-2.5 text-sm sm:text-base">
          <dt className="font-semibold text-slate-900">
            {isBn ? 'চূড়ান্ত মোট বিদ্যুৎ বিল' : 'Final electricity distributed'}
          </dt>
          <dd className="font-semibold text-emerald-700">
            {formatCurrency(summary.totalElectricityAmountDistributed)}
          </dd>
        </div>
      </dl>

      <label className="mt-3.5 flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/60 px-3 py-2 text-xs font-semibold text-indigo-950 cursor-pointer">
        <input
          type="checkbox"
          checked={autoGenerateBills}
          onChange={(e) => onAutoGenerateChange(e.target.checked)}
          className="size-4 rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500"
        />
        <span>
          {isBn
            ? 'সাথে সাথে এই মাসের সকল ভাড়াটিয়ার মাসিক বিলও তৈরি করুন (১ ক্লিকে)'
            : 'Also auto-generate all monthly bills right after finalizing'}
        </span>
      </label>

      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose} disabled={finalizing}>
          {isBn ? 'বাতিল' : 'Cancel'}
        </Button>
        <Button onClick={onConfirm} disabled={finalizing}>
          {finalizing
            ? isBn
              ? 'ফাইনাল হচ্ছে...'
              : 'Finalizing...'
            : isBn
              ? 'নিশ্চিত ও ফাইনাল করুন'
              : 'Confirm & Finalize'}
        </Button>
      </div>
    </ModalDialog>
  )
}

type ReopenMonthModalProps = {
  open: boolean
  selectedMonth: string
  reason: string
  onReasonChange: (val: string) => void
  reopening: boolean
  onClose: () => void
  onSubmit: (e: FormEvent) => void
}

export function ReopenMonthModal({
  open,
  selectedMonth,
  reason,
  onReasonChange,
  reopening,
  onClose,
  onSubmit,
}: ReopenMonthModalProps) {
  const { lang } = useLanguage()
  const isBn = lang === 'bn'

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      preventClose={reopening}
      maxWidth="md"
      subtitle={isBn ? 'সংশোধনের জন্য আনলক' : 'Controlled correction'}
      title={
        isBn
          ? `${formatBillingMonth(selectedMonth)} আনলক করুন`
          : `Reopen ${formatBillingMonth(selectedMonth)}`
      }
    >
      <form onSubmit={onSubmit} className="mt-3 flex flex-col gap-4">
        <p className="text-xs leading-5 text-slate-600">
          {isBn
            ? 'ফাইনাল করা মাস আনলক করলে বর্তমান হিসাব ও আপনার সংশোধনের কারণ অডিট লগে সংরক্ষিত থাকবে।'
            : 'Reopening a finalized month records an audit trail entry with the current financial snapshot and your reason for correction.'}
        </p>

        <label className="flex flex-col gap-2 text-xs sm:text-sm font-medium">
          {isBn ? 'সংশোধনের কারণ *' : 'Reason for correction *'}
          <input
            required
            minLength={3}
            type="text"
            value={reason}
            onChange={(e) => onReasonChange(e.target.value)}
            placeholder={isBn ? 'যেমন: রুম ০৪-এর রিডিং সংশোধন' : 'e.g. Corrected meter reading on Room 04'}
            className="h-10 rounded-md border border-slate-200 px-3 font-normal"
          />
        </label>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={reopening}>
            {isBn ? 'বাতিল' : 'Cancel'}
          </Button>
          <Button type="submit" disabled={reopening || reason.trim().length < 3}>
            {reopening
              ? isBn
                ? 'আনলক হচ্ছে...'
                : 'Reopening...'
              : isBn
                ? 'নিশ্চিত ও আনলক করুন'
                : 'Confirm & Unlock'}
          </Button>
        </div>
      </form>
    </ModalDialog>
  )
}
