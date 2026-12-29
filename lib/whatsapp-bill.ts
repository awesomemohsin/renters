import { formatBillingMonth, formatRoomNumber } from '@/lib/utils'

export function normalizeBdWhatsAppPhone(phone?: string | null): string | null {
  if (!phone) return null
  const digits = phone.replace(/\D/g, '')
  if (!digits) return null
  if (digits.startsWith('880') && digits.length >= 13) return digits
  if (digits.startsWith('0') && digits.length === 11) return `88${digits}`
  if (digits.length === 10 && digits.startsWith('1')) return `880${digits}`
  return digits.length >= 10 ? digits : null
}

export function buildWhatsAppBillUrl(params: {
  phone?: string | null
  name: string
  roomNumber: number
  billingMonth: string
  rentDue?: number
  electricityDue?: number
  electricityUnits?: number
  wifiDue?: number
  previousDue?: number
  totalDue: number
  lang: 'bn' | 'en'
}): string | null {
  const waPhone = normalizeBdWhatsAppPhone(params.phone)
  if (!waPhone) return null

  const rm = formatRoomNumber(params.roomNumber)
  const monthLabel = formatBillingMonth(params.billingMonth)
  const isBn = params.lang === 'bn'
  const parts: string[] = []

  if ((params.rentDue ?? 0) > 0) {
    parts.push(
      isBn
        ? `ভাড়া ৳${Math.round(params.rentDue!).toLocaleString()}`
        : `Rent ৳${Math.round(params.rentDue!).toLocaleString()}`,
    )
  }
  if ((params.electricityDue ?? 0) > 0) {
    const unitStr = params.electricityUnits ? ` (${params.electricityUnits}u)` : ''
    parts.push(
      isBn
        ? `বিদ্যুৎ ৳${Math.round(params.electricityDue!).toLocaleString()}${unitStr}`
        : `Electricity ৳${Math.round(params.electricityDue!).toLocaleString()}${unitStr}`,
    )
  }
  if ((params.wifiDue ?? 0) > 0) {
    parts.push(
      isBn
        ? `ওয়াইফাই ৳${Math.round(params.wifiDue!).toLocaleString()}`
        : `WiFi ৳${Math.round(params.wifiDue!).toLocaleString()}`,
    )
  }
  if ((params.previousDue ?? 0) > 0 && parts.length === 0) {
    parts.push(
      isBn
        ? `পূর্বের বকেয়া ৳${Math.round(params.previousDue!).toLocaleString()}`
        : `Previous Due ৳${Math.round(params.previousDue!).toLocaleString()}`,
    )
  }

  const breakdown = parts.length > 0 ? `${parts.join(' + ')} = ` : ''
  const totalStr = `৳${Math.round(params.totalDue).toLocaleString()}`

  const text = isBn
    ? `আসসালামু আলাইকুম ${params.name}, রুম ${rm} (${monthLabel})-এর বিল:\n${breakdown}মোট বকেয়া ${totalStr}।\nধন্যবাদ!`
    : `Assalamu Alaikum ${params.name}, Room ${rm} (${monthLabel}) bill:\n${breakdown}Total Due ${totalStr}.\nThank you!`

  return `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`
}
