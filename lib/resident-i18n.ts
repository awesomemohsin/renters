export type ResidentEnFields = {
  fullName?: string
  nickname?: string
  fatherName?: string
  motherName?: string
  spouseName?: string
  permanentAddress?: string
}

export function pickLocalized(
  lang: 'bn' | 'en',
  bnValue?: string | null,
  enValue?: string | null,
): string {
  const bn = typeof bnValue === 'string' ? bnValue.trim() : ''
  const en = typeof enValue === 'string' ? enValue.trim() : ''
  return lang === 'en' ? en || bn : bn || en
}

export function getResidentName(
  lang: 'bn' | 'en',
  resident?: { fullName?: string | null; en?: { fullName?: string | null } | null } | null,
): string {
  if (!resident) return ''
  return pickLocalized(lang, resident.fullName, resident.en?.fullName)
}

export function getResidentNickname(
  lang: 'bn' | 'en',
  resident?: { nickname?: string | null; en?: { nickname?: string | null } | null } | null,
): string {
  if (!resident) return ''
  return pickLocalized(lang, resident.nickname, resident.en?.nickname)
}

export function sanitizeBlobFolderName(name?: string | null): string {
  return String(name || '')
    .replace(/[\\/?#%:*"<>|\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
}
