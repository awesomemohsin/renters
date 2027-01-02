'use client'

import { useEffect, useState } from 'react'
import { AlertTriangle, Wallet } from 'lucide-react'
import { useLanguage } from '@/components/language-provider'
import { ModalDialog } from '@/components/modal-dialog'
import { formatCurrency, formatRoomNumber } from '@/lib/utils'

export type VacateSettlementPayload = {
  moveOutDate: string
  settleWithDeposit: boolean
}

type VacateResidentModalProps = {
  open: boolean
  residentName: string
  roomNumber?: number | null
  securityDeposit: number
  totalDue: number
  busy?: boolean
  onClose: () => void
  onConfirm: (payload: VacateSettlementPayload) => void | Promise<void>
}

/**
 * Shared Vacate Resident Modal with automatic Security Deposit settlement calculator.
 * Used from both Home Dashboard Room Drawer and Resident Full Profile page.
 */
export function VacateResidentModal({
  open,
  residentName,
  roomNumber,
  securityDeposit,
  totalDue,
  busy = false,
  onClose,
  onConfirm,
}: VacateResidentModalProps) {
  const { lang } = useLanguage()
  const isBn = lang === 'bn'
  const [moveOutDate, setMoveOutDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [settleWithDeposit, setSettleWithDeposit] = useState(true)

  const deposit = Math.max(0, Number(securityDeposit || 0))
  const due = Math.max(0, Number(totalDue || 0))
  const canSettle = deposit > 0 && due > 0

  useEffect(() => {
    if (open) {
      setMoveOutDate(new Date().toISOString().slice(0, 10))
      setSettleWithDeposit(deposit > 0 && due > 0)
    }
  }, [open, deposit, due])

  const applied = canSettle && settleWithDeposit ? Math.min(deposit, due) : 0
  const refundToRenter = Math.max(0, deposit - applied)
  const remainingDueAfter = Math.max(0, due - applied)

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      preventClose={busy}
      maxWidth="sm"
      zIndexClass="z-[75]"
      borderClass="border-rose-200"
      icon={
        <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-600">
          <AlertTriangle className="size-4" />
        </div>
      }
      title={isBn ? 'ভাড়াটিয়া রুম ছাড়ার হিসাব' : 'Vacate Room & Settlement'}
      subtitle={
        roomNumber != null
          ? `${residentName} · ${isBn ? `রুম ${formatRoomNumber(roomNumber)}` : `Room ${formatRoomNumber(roomNumber)}`}`
          : residentName
      }
    >
      <div className="mt-3 space-y-3">
        <p className="text-xs leading-relaxed text-slate-600">
          {isBn
            ? 'রুম খালি করলে ভাড়াটিয়ার পুরনো বিল, পেমেন্ট ও ছবি স্থায়ীভাবে ইতিহাসে সংরক্ষিত থাকবে।'
            : 'All past bills, payments, and photos will remain preserved permanently in room history.'}
        </p>

        {/* Move-out Date */}
        <label className="block text-[11px] font-bold text-slate-700">
          {isBn ? 'রুম ছাড়ার তারিখ' : 'Move-out Date'}
          <input
            type="date"
            value={moveOutDate}
            onChange={(e) => setMoveOutDate(e.target.value)}
            className="mt-1 h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900"
          />
        </label>

        {/* Security Deposit vs Unpaid Due Settlement Box */}
        {(deposit > 0 || due > 0) && (
          <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3 space-y-2.5 text-xs">
            <div className="flex items-center gap-1.5 font-extrabold text-indigo-950">
              <Wallet className="size-3.5 text-indigo-600" />
              <span>{isBn ? 'জামানত ও বকেয়ার চূড়ান্ত হিসাব' : 'Deposit & Due Settlement'}</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-emerald-200/70 bg-white px-2.5 py-1.5">
                <p className="text-[10px] font-semibold text-slate-500">
                  {isBn ? 'জমা জামানত' : 'Security Deposit'}
                </p>
                <p className="text-sm font-extrabold text-emerald-700">{formatCurrency(deposit)}</p>
              </div>
              <div className="rounded-lg border border-rose-200/70 bg-white px-2.5 py-1.5">
                <p className="text-[10px] font-semibold text-slate-500">
                  {isBn ? 'মোট বকেয়া' : 'Total Unpaid Due'}
                </p>
                <p className="text-sm font-extrabold text-rose-600">{formatCurrency(due)}</p>
              </div>
            </div>

            {canSettle && (
              <label className="flex items-start gap-2 rounded-lg border border-indigo-200 bg-white px-2.5 py-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settleWithDeposit}
                  onChange={(e) => setSettleWithDeposit(e.target.checked)}
                  className="mt-0.5 size-4 rounded border-indigo-300 text-indigo-600"
                />
                <span className="text-[11px] font-bold text-slate-800 leading-snug">
                  {isBn
                    ? `জামানত থেকে ${formatCurrency(Math.min(deposit, due))} বকেয়া অটো কাটাকাটি (Settle) করুন`
                    : `Auto-settle ${formatCurrency(Math.min(deposit, due))} unpaid due from Security Deposit`}
                </span>
              </label>
            )}

            <div className="rounded-lg bg-white/90 border border-slate-200/80 px-2.5 py-2 space-y-1 text-[11px]">
              {applied > 0 && (
                <div className="flex justify-between">
                  <span className="text-slate-500">{isBn ? 'জামানত থেকে কাটা হবে:' : 'Settled from deposit:'}</span>
                  <span className="font-bold text-indigo-700">-{formatCurrency(applied)}</span>
                </div>
              )}
              {refundToRenter > 0 && (
                <div className="flex justify-between">
                  <span className="text-slate-600 font-semibold">
                    {isBn ? 'ভাড়াটিয়াকে ফেরত (Refund):' : 'Refund to renter:'}
                  </span>
                  <span className="font-extrabold text-emerald-700">{formatCurrency(refundToRenter)}</span>
                </div>
              )}
              {remainingDueAfter > 0 && (
                <div className="flex justify-between">
                  <span className="text-slate-600 font-semibold">
                    {isBn ? 'কাটার পরও বকেয়া থাকবে:' : 'Remaining due after:'}
                  </span>
                  <span className="font-extrabold text-rose-600">{formatCurrency(remainingDueAfter)}</span>
                </div>
              )}
              {applied > 0 && refundToRenter === 0 && remainingDueAfter === 0 && (
                <p className="font-bold text-emerald-700 text-center">
                  {isBn ? '✓ সম্পূর্ণ হিসাব পরিশোধ (৳০ বাকি, ৳০ ফেরত)' : '✓ Fully settled (৳0 due, ৳0 refund)'}
                </p>
              )}
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white py-2 text-xs sm:text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {isBn ? 'বাতিল' : 'Cancel'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onConfirm({ moveOutDate, settleWithDeposit: canSettle && settleWithDeposit })}
            className="rounded-xl bg-rose-600 hover:bg-rose-700 py-2 text-xs sm:text-sm font-bold text-white shadow-xs transition disabled:opacity-50"
          >
            {busy
              ? isBn
                ? 'খালি হচ্ছে...'
                : 'Vacating...'
              : isBn
                ? 'নিশ্চিত ও খালি করুন'
                : 'Confirm Vacate'}
          </button>
        </div>
      </div>
    </ModalDialog>
  )
}
