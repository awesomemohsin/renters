'use client'

import { AlertTriangle } from 'lucide-react'
import { useLanguage } from '@/components/language-provider'
import { Button } from '@/components/ui/button'
import { useModalBackHandler } from '@/lib/use-modal-back-handler'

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

  useModalBackHandler(open, () => {
    if (saving) return false
    onCancel()
  })

  if (!open) return null

  return (
    <div
      role="presentation"
      data-unsaved-dialog="true"
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4"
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
              {isBn ? 'সেভ করা হয়নি' : 'Unsaved Changes'}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              {amountLabel
                ? isBn
                  ? `আপনি ৳${amountLabel} টাকার পরিমাণ লিখেছেন কিন্তু এখনো সেভ করেননি। নিচের যেকোনো একটি অপশন বেছে নিন।`
                  : `You have entered ৳${amountLabel} that has not been saved yet. Choose an option below.`
                : isBn
                  ? 'আপনি তথ্য লিখেছেন কিন্তু এখনো সেভ করেননি। বের হওয়ার আগে নিচের যেকোনো একটি অপশন বেছে নিন।'
                  : 'You have unsaved changes in this form. Choose an option below before leaving.'}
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
                ? 'সেভ করুন'
                : 'Save Changes'}
          </Button>
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={onCancel}
              className="w-full border-indigo-200 text-indigo-700 hover:bg-indigo-50 hover:text-indigo-800 text-xs font-bold"
            >
              {isBn ? 'আরও এডিট করুন' : 'Edit More'}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={onDiscard}
              className="w-full border-rose-200 text-rose-700 hover:bg-rose-50 hover:text-rose-800 text-xs font-bold"
            >
              {isBn ? 'সেভ করবো না' : "Don't Save"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
