'use client'

import { Search, X } from 'lucide-react'

type SearchInputProps = {
  value: string
  onChange: (value: string) => void
  placeholder: string
  className?: string
  inputClassName?: string
}

/**
 * Shared rounded search input with magnifying glass icon and 1-tap clear button.
 */
export function SearchInput({
  value,
  onChange,
  placeholder,
  className = '',
  inputClassName = '',
}: SearchInputProps) {
  return (
    <div className={`relative ${className}`}>
      <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-indigo-400" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`h-8 w-full rounded-full border border-indigo-100 bg-white pl-7 pr-7 text-xs placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none ${inputClassName}`}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Clear search"
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="size-3" />
        </button>
      )}
    </div>
  )
}
