'use client'

import { Banknote, Home, Wallet, Zap } from 'lucide-react'
import { useLanguage } from '@/components/language-provider'
import type { QuickActionMode } from '@/components/quick-collect-modal'

type QuickCollectBarProps = {
  onSelect: (mode: QuickActionMode) => void
  className?: string
}

/**
 * Shared 4-button 1-tap collection bar (Rent, Electricity, All Bills, Advance)
 * used on both Home Dashboard and Monthly Bills pages.
 */
export function QuickCollectBar({ onSelect, className = '' }: QuickCollectBarProps) {
  const { lang, t } = useLanguage()
  const isBn = lang === 'bn'

  const actions = [
    {
      mode: 'rent' as QuickActionMode,
      label: t('collectRent'),
      icon: Home,
      cardCls:
        'border-emerald-200 bg-gradient-to-br from-emerald-50 to-teal-50/80 hover:from-emerald-100 hover:to-teal-100 text-emerald-950 shadow-emerald-500/10',
      iconCls: 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-emerald-500/30',
    },
    {
      mode: 'electricity' as QuickActionMode,
      label: t('collectElectricity'),
      icon: Zap,
      cardCls:
        'border-amber-200 bg-gradient-to-br from-amber-50 to-orange-50/80 hover:from-amber-100 hover:to-orange-100 text-amber-950 shadow-amber-500/10',
      iconCls: 'bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-amber-500/30',
    },
    {
      mode: 'all' as QuickActionMode,
      label: t('collectAll'),
      icon: Banknote,
      cardCls:
        'border-indigo-200 bg-gradient-to-br from-indigo-50 to-violet-50/80 hover:from-indigo-100 hover:to-violet-100 text-indigo-950 shadow-indigo-500/10',
      iconCls: 'bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-indigo-500/30',
    },
    {
      mode: 'advance' as QuickActionMode,
      label: isBn ? 'বিদ্যুৎ অগ্রিম' : 'Elec Advance',
      icon: Wallet,
      cardCls:
        'border-teal-200 bg-gradient-to-br from-teal-50 to-amber-50/60 hover:from-teal-100 hover:to-amber-100/70 text-teal-950 shadow-teal-500/10',
      iconCls: 'bg-gradient-to-br from-teal-500 to-amber-500 text-white shadow-teal-500/30',
    },
  ]

  return (
    <div className={`grid grid-cols-4 gap-1.5 sm:gap-3 ${className}`}>
      {actions.map((btn) => {
        const Icon = btn.icon
        return (
          <button
            key={btn.mode}
            type="button"
            onClick={() => onSelect(btn.mode)}
            className={`group flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2.5 rounded-2xl border px-1.5 py-2.5 sm:p-3.5 text-center shadow-sm transition-all active:scale-95 ${btn.cardCls}`}
          >
            <div
              className={`flex size-8 sm:size-9 shrink-0 items-center justify-center rounded-xl shadow-sm transition group-hover:scale-105 ${btn.iconCls}`}
            >
              <Icon className="size-4 sm:size-[18px]" />
            </div>
            <span className="text-[11px] sm:text-xs font-bold leading-snug">{btn.label}</span>
          </button>
        )
      })}
    </div>
  )
}
