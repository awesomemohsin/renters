'use client'

import type { FormEvent } from 'react'
import { useLanguage } from '@/components/language-provider'
import { ModalDialog } from '@/components/modal-dialog'
import { PaymentFormControls, type StandardPaymentMethod } from '@/components/payment-form-controls'
import { Button } from '@/components/ui/button'
import { formatBillingMonth, formatRoomNumber } from '@/lib/utils'

type WifiPayModalProps = {
  open: boolean
  roomNumber: number
  personName: string
  selectedMonth: string
  dueAmount: number
  amount: string
  onAmountChange: (val: string) => void
  remainingAction: 'due' | 'adjustment'
  onRemainingActionChange: (val: 'due' | 'adjustment') => void
  method: StandardPaymentMethod
  onMethodChange: (val: StandardPaymentMethod) => void
  date: string
  onDateChange: (val: string) => void
  notes: string
  onNotesChange: (val: string) => void
  error?: string
  saving?: boolean
  onClose: () => boolean | void
  onSubmit: (e: FormEvent) => void
}

/**
 * Standalone WiFi Bill Collection Modal built on shared `ModalDialog` + `PaymentFormControls`.
 */
export function WifiPayModal({
  open,
  roomNumber,
  personName,
  selectedMonth,
  dueAmount,
  amount,
  onAmountChange,
  remainingAction,
  onRemainingActionChange,
  method,
  onMethodChange,
  date,
  onDateChange,
  notes,
  onNotesChange,
  error,
  saving = false,
  onClose,
  onSubmit,
}: WifiPayModalProps) {
  const { lang } = useLanguage()

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      zIndexClass="z-[60]"
      borderClass="border-sky-100"
      customUnsavedGuard
      title={lang === 'bn' ? 'ওয়াইফাই বিল জমা নিন' : 'Collect WiFi Bill'}
      subtitle={`${lang === 'bn' ? 'রুম' : 'Room'} ${formatRoomNumber(roomNumber)} · ${personName} · ${formatBillingMonth(selectedMonth)}`}
    >
      <div className="mt-3 space-y-3">
        <PaymentFormControls
          amount={amount}
          onAmountChange={onAmountChange}
          dueAmount={dueAmount}
          remainingAction={remainingAction}
          onRemainingActionChange={onRemainingActionChange}
          method={method}
          onMethodChange={onMethodChange}
          date={date}
          onDateChange={onDateChange}
          notes={notes}
          onNotesChange={onNotesChange}
          saving={saving}
          accent="sky"
          formId="wifi-card-pay-form"
          onSubmit={onSubmit}
        />

        {error && <p className="text-xs font-semibold text-rose-600">{error}</p>}

        <Button
          type="submit"
          form="wifi-card-pay-form"
          disabled={saving}
          className="w-full py-2.5"
        >
          {saving
            ? lang === 'bn'
              ? 'সেভ হচ্ছে...'
              : 'Saving...'
            : `${lang === 'bn' ? 'জমা নিশ্চিত করুন' : 'Confirm Collection'}${amount ? ` · ৳${Number(amount).toLocaleString()}` : ''}`}
        </Button>
      </div>
    </ModalDialog>
  )
}
