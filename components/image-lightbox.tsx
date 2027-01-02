'use client'

import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { useModalBackHandler } from '@/lib/use-modal-back-handler'

type ImageLightboxProps = {
  src: string | null
  title?: string
  headerActions?: ReactNode
  onClose: () => void
}

/**
 * Shared fullscreen image lightbox with automatic phone Back-button support.
 */
export function ImageLightbox({ src, title, headerActions, onClose }: ImageLightboxProps) {
  useModalBackHandler(Boolean(src), onClose)

  if (!src) return null

  return (
    <div
      role="presentation"
      onClick={onClose}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/85 backdrop-blur-xs p-3 sm:p-6"
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="relative max-h-[92vh] max-w-3xl w-full overflow-hidden rounded-2xl bg-white p-2.5 sm:p-3 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-2 px-1 pb-2">
          <span className="text-xs sm:text-sm font-bold text-slate-800 truncate">
            {title || 'Preview'}
          </span>
          <div className="flex items-center gap-1 shrink-0">
            {headerActions}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="flex size-8 items-center justify-center rounded-full bg-slate-100 text-slate-700 hover:bg-slate-200 transition"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>
        <div className="flex items-center justify-center overflow-auto max-h-[82vh] rounded-xl bg-slate-950/5">
          <img
            src={src}
            alt={title || 'Preview'}
            className="max-h-[80vh] w-auto max-w-full rounded-xl object-contain"
          />
        </div>
      </div>
    </div>
  )
}
