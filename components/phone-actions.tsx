'use client'

import { MessageCircle, Phone } from 'lucide-react'

function toWhatsAppDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('880') && digits.length >= 13) return digits
  if (digits.startsWith('01') && digits.length === 11) return `88${digits}`
  if (digits.startsWith('1') && digits.length === 10) return `880${digits}`
  return digits
}

type PhoneActionsProps = {
  phone?: string | null
  className?: string
  compact?: boolean
}

export function PhoneActions({ phone, className = '', compact = false }: PhoneActionsProps) {
  const clean = typeof phone === 'string' ? phone.trim() : ''
  if (!clean) return <span>—</span>

  const telHref = `tel:${clean.replace(/[^\d+]/g, '')}`
  const waDigits = toWhatsAppDigits(clean)
  const waHref = waDigits ? `https://wa.me/${waDigits}` : ''

  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>
      <a
        href={telHref}
        onClick={(e) => e.stopPropagation()}
        title="Call"
        className={`inline-flex items-center gap-1 font-mono text-slate-700 hover:text-indigo-700 hover:underline transition ${
          compact ? 'text-[10.5px]' : 'text-xs'
        }`}
      >
        <Phone className={compact ? 'size-2.5 text-emerald-600 shrink-0' : 'size-3 text-emerald-600 shrink-0'} />
        <span>{clean}</span>
      </a>
      {waHref && (
        <a
          href={waHref}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          title="WhatsApp"
          aria-label={`WhatsApp ${clean}`}
          className={`inline-flex items-center justify-center rounded-md border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition shrink-0 ${
            compact ? 'p-0.5' : 'p-1'
          }`}
        >
          <MessageCircle className={compact ? 'size-2.5' : 'size-3'} />
        </a>
      )}
    </span>
  )
}
