'use client'

import { AlertTriangle } from 'lucide-react'
import { useLanguage } from '@/components/language-provider'
import { Button } from '@/components/ui/button'

type UnsavedChangesDialogProps = {
  open: boolean
  amountLabel?: string
  saving?: boolean
  onSave: () => void | Promise<void>
  onDiscard: () => void
  onCancel: () => void
}

export function UnsavedChangesDialog({
  open,
  amountLabel,
  saving = false,
  onSave,
  onDiscard,
  onCancel,
}: UnsavedChangesDialogProps) {
  const { lang } = useLanguage()
  const isBn = lang === 'bn'

  if (!open) return null

  return (
    <div
      role="presentation"
      onClick={onCancel}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="unsaved-changes-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-3xl border border-amber-200 bg-white p-5 shadow-2xl space-y-4"
      >
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
            <AlertTriangle className="size-5" />
          </div>
          <div>
            <h3 id="unsaved-changes-title" className="text-base font-extrabold text-slate-950">
              {isBn ? 'অসংরক্ষিত তথ্য' : 'Unsaved Changes'}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              {isBn
                ? `আপনি${amountLabel ? ` ৳${amountLabel}` : ''} টাকার পরিমাণ লিখেছেন কিন্তু এখনো সেভ করেননি। কী করতে চান?`
                : `You have entered a collection amount${amountLabel ? ` (৳${amountLabel})` : ''} that has not been saved. What would you like to do?`}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <Button
            type="button"
            disabled={saving}
            onClick={onSave}
            className="w-full py-2.5 text-xs sm:text-sm font-bold"
          >
            {saving
              ? isBn
                ? 'সেভ হচ্ছে...'
                : 'Saving...'
              : isBn
                ? 'সেভ করুন (Save Changes)'
                : 'Save Changes'}
          </Button>
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={onDiscard}
              className="w-full border-rose-200 text-rose-700 hover:bg-rose-50 hover:text-rose-800 text-xs font-bold"
            >
              {isBn ? 'বাদ দিন (Discard)' : 'Discard Changes'}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={onCancel}
              className="w-full text-xs font-bold"
            >
              {isBn ? 'ফিরে যান (Cancel)' : 'Cancel'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
