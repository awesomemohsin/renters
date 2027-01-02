'use client'

import { useEffect } from 'react'
import { CheckCircle2, X } from 'lucide-react'

type AutoDismissBannerProps = {
  message: string
  onClear: () => void
  durationMs?: number
  variant?: 'success' | 'error'
  className?: string
}

export function AutoDismissBanner({
  message,
  onClear,
  durationMs = 3000,
  variant = 'success',
  className = '',
}: AutoDismissBannerProps) {
  useEffect(() => {
    if (!message || variant === 'error' || durationMs <= 0) return
    const timer = window.setTimeout(onClear, durationMs)
    return () => window.clearTimeout(timer)
  }, [message, onClear, durationMs, variant])

  if (!message) return null

  const styles =
    variant === 'error'
      ? 'border-rose-200 bg-rose-50 text-rose-700'
      : 'border-emerald-200 bg-emerald-50 text-emerald-800'

  return (
    <div
      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${styles} ${className}`}
    >
      <span className="inline-flex items-center gap-1.5 min-w-0">
        {variant === 'success' && <CheckCircle2 className="size-3.5 shrink-0" />}
        <span className="break-words">{message}</span>
      </span>
      <button
        type="button"
        onClick={onClear}
        aria-label="Dismiss"
        className="shrink-0 opacity-75 hover:opacity-100"
      >
        <X className="size-3.5" />
      </button>
    </div>
  )
}
