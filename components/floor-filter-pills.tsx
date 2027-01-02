'use client'

import { useLanguage } from '@/components/language-provider'

type FloorFilterPillsProps = {
  value: number
  onChange: (floor: number) => void
  accent?: 'indigo' | 'sky'
  compact?: boolean
  className?: string
}

export function FloorFilterPills({
  value,
  onChange,
  accent = 'indigo',
  compact = false,
  className = '',
}: FloorFilterPillsProps) {
  const { lang } = useLanguage()
  const isBn = lang === 'bn'

  const activeCls =
    accent === 'sky'
      ? 'bg-gradient-to-r from-sky-500 to-indigo-600 text-white shadow-xs'
      : 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-xs'

  const inactiveCls =
    accent === 'sky'
      ? 'bg-white border border-sky-100 text-slate-600 hover:bg-sky-50'
      : 'bg-slate-100 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700'

  return (
    <div className={`grid grid-cols-6 gap-1 ${compact ? '' : 'sm:flex sm:gap-1.5'} ${className}`}>
      {[0, 1, 2, 3, 4, 5].map((fl) => (
        <button
          key={fl}
          type="button"
          onClick={() => onChange(fl)}
          className={`rounded-full font-bold text-center whitespace-nowrap transition ${
            compact
              ? 'px-1 py-1 text-[10.5px]'
              : 'px-1 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-semibold'
          } ${value === fl ? activeCls : inactiveCls}`}
        >
          {fl === 0 ? (isBn ? 'সব' : 'All') : isBn ? `${fl} তলা` : `F${fl}`}
        </button>
      ))}
    </div>
  )
}
