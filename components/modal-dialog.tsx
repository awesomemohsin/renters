'use client'

import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { useModalBackHandler } from '@/lib/use-modal-back-handler'

type ModalDialogProps = {
  open: boolean
  onClose: () => boolean | void
  title?: ReactNode
  subtitle?: ReactNode
  icon?: ReactNode
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl'
  zIndexClass?: string
  borderClass?: string
  preventClose?: boolean
  customUnsavedGuard?: boolean
  children: ReactNode
}

const WIDTH_MAP = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-2xl',
}

export function ModalDialog({
  open,
  onClose,
  title,
  subtitle,
  icon,
  maxWidth = 'md',
  zIndexClass = 'z-50',
  borderClass = 'border-slate-200/80',
  preventClose = false,
  customUnsavedGuard = false,
  children,
}: ModalDialogProps) {
  useModalBackHandler(open, () => {
    if (preventClose) return false
    return onClose()
  })

  if (!open) return null

  return (
    <div
      role="presentation"
      data-custom-unsaved-guard={customUnsavedGuard ? 'true' : undefined}
      onClick={() => !preventClose && onClose()}
      className={`fixed inset-0 ${zIndexClass} flex items-center justify-center bg-slate-950/45 backdrop-blur-xs p-3 sm:p-4`}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${WIDTH_MAP[maxWidth]} max-h-[92vh] overflow-y-auto rounded-2xl sm:rounded-3xl bg-white p-4 sm:p-5 shadow-2xl border ${borderClass}`}
      >
        {(title || icon) && (
          <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-100">
            <div className="flex items-center gap-2.5 min-w-0">
              {icon}
              <div className="min-w-0">
                {title && (
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-950 truncate">
                    {title}
                  </h3>
                )}
                {subtitle && (
                  <p className="text-[11px] text-slate-500 truncate">{subtitle}</p>
                )}
              </div>
            </div>
            <button
              type="button"
              disabled={preventClose}
              onClick={onClose}
              aria-label="Close"
              className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 shrink-0 disabled:opacity-40"
            >
              <X className="size-4" />
            </button>
          </div>
        )}
        {children}
      </div>
    </div>
  )
}
