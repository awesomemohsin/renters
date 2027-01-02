'use client'

import { formatRoomNumber } from '@/lib/utils'

type ResidentAvatarProps = {
  photoUrl?: string | null
  roomNumber?: number | null
  name?: string | null
  size?: 'sm' | 'md' | 'lg'
  shape?: 'rounded' | 'circle'
  tone?: 'indigo' | 'sky' | 'slate'
  className?: string
}

const SIZE_MAP = {
  sm: 'size-8 sm:size-9 text-xs',
  md: 'size-8 sm:size-10 text-xs',
  lg: 'size-11 text-sm',
}

const SHAPE_MAP = {
  rounded: 'rounded-xl sm:rounded-2xl',
  circle: 'rounded-full',
}

const TONE_MAP = {
  indigo: {
    border: 'border-2 border-indigo-100',
    fallback: 'bg-gradient-to-br from-indigo-600 to-violet-600 text-white',
  },
  sky: {
    border: 'border border-sky-200',
    fallback: 'bg-gradient-to-br from-sky-500 to-indigo-600 text-white',
  },
  slate: {
    border: 'border border-slate-200',
    fallback: 'bg-slate-500 text-white',
  },
}

export function ResidentAvatar({
  photoUrl,
  roomNumber,
  name,
  size = 'md',
  shape = 'rounded',
  tone = 'indigo',
  className = '',
}: ResidentAvatarProps) {
  const sizeCls = SIZE_MAP[size]
  const shapeCls = SHAPE_MAP[shape]
  const toneStyle = TONE_MAP[tone]

  if (photoUrl) {
    return (
      <img
        src={photoUrl}
        alt={name || 'Resident'}
        loading="lazy"
        decoding="async"
        className={`${sizeCls} ${shapeCls} ${toneStyle.border} object-cover shadow-xs shrink-0 ${className}`}
      />
    )
  }

  return (
    <span
      className={`flex ${sizeCls} ${shapeCls} ${toneStyle.fallback} items-center justify-center font-extrabold shadow-xs shrink-0 ${className}`}
    >
      {roomNumber != null ? formatRoomNumber(roomNumber) : '—'}
    </span>
  )
}
