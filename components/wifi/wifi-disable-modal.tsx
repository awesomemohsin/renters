'use client'

import { WifiOff } from 'lucide-react'
import { useLanguage } from '@/components/language-provider'
import { ModalDialog } from '@/components/modal-dialog'
import { Button } from '@/components/ui/button'
import { formatBillingMonth, formatCurrency, formatRoomNumber } from '@/lib/utils'

type WifiDisableModalProps = {
  open: boolean
  roomNumber: number
  personName: string
  selectedMonth: string
  previousDue: number
  planCharge: number
  paidNow: number
  adjustedNow: number
  disabling: boolean
  onClose: () => void
  onConfirm: (includeCurrentMonth: boolean) => void
}

export function WifiDisableModal({
  open,
  roomNumber,
  personName,
  selectedMonth,
  previousDue,
  planCharge,
  paidNow,
  adjustedNow,
  disabling,
  onClose,
  onConfirm,
}: WifiDisableModalProps) {
  const { lang } = useLanguage()
  const dueIfInclude = Math.max(0, previousDue + planCharge - paidNow - adjustedNow)
  const dueIfSkip = Math.max(0, previousDue - paidNow - adjustedNow)

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      preventClose={disabling}
      zIndexClass="z-[65]"
      borderClass="border-amber-200"
      title={lang === 'bn' ? 'ওয়াইফাই বন্ধ করুন' : 'Disable WiFi'}
      subtitle={`${lang === 'bn' ? 'রুম' : 'Room'} ${formatRoomNumber(roomNumber)} · ${personName} · ${formatBillingMonth(selectedMonth)}`}
      icon={
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
          <WifiOff className="size-4" />
        </span>
      }
    >
      <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-slate-100 bg-slate-50 p-2.5 text-center">
        <div>
          <p className="text-[10.5px] font-semibold text-slate-500">
            {lang === 'bn' ? 'পূর্বের বকেয়া' : 'Previous Due'}
          </p>
          <p className="text-sm font-extrabold text-rose-600">{formatCurrency(previousDue)}</p>
        </div>
        <div>
          <p className="text-[10.5px] font-semibold text-slate-500">
            {lang === 'bn' ? 'এই মাসের বিল' : 'This Month Bill'}
          </p>
          <p className="text-sm font-extrabold text-slate-900">{formatCurrency(planCharge)}</p>
        </div>
      </div>

      <p className="mt-3 text-xs text-slate-600 leading-relaxed">
        {lang === 'bn'
          ? 'বন্ধ করার সময় এই মাসের ওয়াইফাই বিল কি যোগ করবেন নাকি বাদ দেবেন? পূর্বের বকেয়া পরিশোধ না হওয়া পর্যন্ত রেকর্ডে থাকবে।'
          : 'Should this month’s WiFi bill be added or skipped? Any previous due will remain until paid.'}
      </p>

      <div className="mt-3.5 space-y-2">
        <button
          type="button"
          disabled={disabling}
          onClick={() => onConfirm(true)}
          className="w-full rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 px-3 py-2.5 text-left transition disabled:opacity-50"
        >
          <span className="block text-xs sm:text-sm font-bold text-amber-950">
            {lang === 'bn'
              ? 'এই মাসের বিল যোগ করে বন্ধ করুন'
              : "Add this month's bill & Disable"}
          </span>
          <span className="block text-[11px] font-medium text-amber-800/80 mt-0.5">
            {lang === 'bn'
              ? `মোট বকেয়া থাকবে: ${formatCurrency(dueIfInclude)} (পরের মাস থেকে আর বিল যোগ হবে না)`
              : `Total due kept: ${formatCurrency(dueIfInclude)} (no future bills)`}
          </span>
        </button>

        <button
          type="button"
          disabled={disabling}
          onClick={() => onConfirm(false)}
          className="w-full rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 px-3 py-2.5 text-left transition disabled:opacity-50"
        >
          <span className="block text-xs sm:text-sm font-bold text-rose-950">
            {lang === 'bn'
              ? 'এই মাসের বিল বাদ দিয়ে বন্ধ করুন'
              : "Skip this month's bill & Disable"}
          </span>
          <span className="block text-[11px] font-medium text-rose-800/80 mt-0.5">
            {lang === 'bn'
              ? `শুধু পূর্বের বকেয়া থাকবে: ${formatCurrency(dueIfSkip)} (এই মাসের বিল ৳0)`
              : `Only previous due kept: ${formatCurrency(dueIfSkip)} (this month ৳0)`}
          </span>
        </button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabling}
          onClick={onClose}
          className="w-full"
        >
          {lang === 'bn' ? 'বাতিল' : 'Cancel'}
        </Button>
      </div>
    </ModalDialog>
  )
}
