'use client'

import { AlertTriangle } from 'lucide-react'
import { useLanguage } from '@/components/language-provider'
import { ModalDialog } from '@/components/modal-dialog'

type ConfirmDialogProps = {
  open: boolean
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  tone?: 'danger' | 'primary' | 'amber'
  busy?: boolean
  onConfirm: () => void | Promise<void>
  onCancel: () => void
}

const CONFIRM_BTN: Record<'danger' | 'primary' | 'amber', string> = {
  danger: 'bg-rose-600 hover:bg-rose-700 text-white',
  primary: 'bg-indigo-600 hover:bg-indigo-700 text-white',
  amber: 'bg-amber-600 hover:bg-amber-700 text-white',
}

const ICON_BG: Record<'danger' | 'primary' | 'amber', string> = {
  danger: 'bg-rose-100 text-rose-600',
  primary: 'bg-indigo-100 text-indigo-600',
  amber: 'bg-amber-100 text-amber-600',
}

/**
 * Centered, branded confirmation modal replacing raw `window.confirm()`.
 * Automatically supports Android/phone Back button via `ModalDialog`.
 */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  tone = 'danger',
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const { lang } = useLanguage()
  const isBn = lang === 'bn'

  return (
    <ModalDialog
      open={open}
      onClose={onCancel}
      preventClose={busy}
      maxWidth="sm"
      zIndexClass="z-[75]"
      borderClass={tone === 'danger' ? 'border-rose-200' : 'border-slate-200'}
      icon={
        <div className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${ICON_BG[tone]}`}>
          <AlertTriangle className="size-4" />
        </div>
      }
      title={title}
    >
      <p className="mt-3 text-xs sm:text-sm leading-relaxed text-slate-600">{message}</p>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          className="rounded-xl border border-slate-200 bg-white py-2 text-xs sm:text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {cancelLabel || (isBn ? 'বাতিল' : 'Cancel')}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void onConfirm()}
          className={`rounded-xl py-2 text-xs sm:text-sm font-bold shadow-xs transition disabled:opacity-50 ${CONFIRM_BTN[tone]}`}
        >
          {busy
            ? isBn
              ? 'অপেক্ষা করুন...'
              : 'Working...'
            : confirmLabel || (isBn ? 'নিশ্চিত করুন' : 'Confirm')}
        </button>
      </div>
    </ModalDialog>
  )
}
