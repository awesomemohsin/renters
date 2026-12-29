export type WiFiChargeHistoryEntry = {
  fromMonth: string
  monthlyCharge: number
}

export type WiFiAdjustmentEntry = {
  billingMonth: string
  amount: number
  date: string
  notes?: string
}

export type WiFiPaymentEntry = {
  billingMonth: string
  amount: number
  paidDate: string
  method: string
  notes?: string
}

export type WiFiSubscriberLedgerInput = {
  monthlyCharge: number
  initialDue?: number | null
  status: 'active' | 'inactive'
  startMonth?: string | null
  endMonth?: string | null
  createdAt?: Date | string | null
  chargeHistory?: WiFiChargeHistoryEntry[]
  payments?: WiFiPaymentEntry[]
  adjustments?: WiFiAdjustmentEntry[]
}

export type WiFiMonthLedger = {
  billingMonth: string
  previousDue: number
  previousAdvance: number
  monthCharge: number
  totalPayable: number
  paidForMonth: number
  adjustedForMonth: number
  dueForMonth: number
  advanceAfterMonth: number
  paymentStatus: 'paid' | 'partial' | 'unpaid'
}

export function nextMonthStr(ym: string): string {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(Date.UTC(y, m, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

export function prevMonthStr(ym: string): string {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 2, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

function roundMoney(v: number): number {
  const num = Number(v || 0)
  if (!Number.isFinite(num)) return 0
  return num >= 0 ? Math.ceil(num - 1e-9) : Math.floor(num + 1e-9)
}

export function getEffectiveWiFiChargeForMonth(
  sub: WiFiSubscriberLedgerInput,
  month: string,
  effectiveStartMonth: string,
): number {
  if (month < effectiveStartMonth) return 0
  if (sub.endMonth && month > sub.endMonth) return 0
  if (sub.status === 'inactive' && !sub.endMonth) return 0

  const history = [...(sub.chargeHistory ?? [])]
    .filter((h) => Boolean(h?.fromMonth))
    .sort((a, b) => a.fromMonth.localeCompare(b.fromMonth))

  if (history.length === 0) {
    return Math.max(0, Number(sub.monthlyCharge ?? 0))
  }

  let matched = history[0].monthlyCharge
  for (const h of history) {
    if (h.fromMonth <= month) {
      matched = h.monthlyCharge
    } else {
      break
    }
  }
  return Math.max(0, Number(matched ?? 0))
}

/**
 * Computes exact running-month WiFi ledger up to `targetMonth`, including:
 * - Rate history (monthly charge changes apply from their effective month forward, never altering prior months)
 * - Automatic previous unpaid due carry-forward
 * - Advance payment carry-forward (deducted once)
 * - Discount adjustments (write-offs that do NOT carry forward)
 * - Discontinuation (`endMonth`: stops new bills after `endMonth` while preserving outstanding due & allowing post-discontinuation payments)
 */
export function computeWiFiSubscriberLedger(
  sub: WiFiSubscriberLedgerInput,
  targetMonth: string,
): WiFiMonthLedger {
  const payments = sub.payments ?? []
  const adjustments = sub.adjustments ?? []
  const history = sub.chargeHistory ?? []

  // Determine earliest active month
  const candidateMonths: string[] = []
  if (sub.startMonth && /^\d{4}-\d{2}$/.test(sub.startMonth)) {
    candidateMonths.push(sub.startMonth)
  } else if (sub.createdAt) {
    const dt = new Date(sub.createdAt)
    if (!Number.isNaN(dt.getTime())) {
      candidateMonths.push(dt.toISOString().slice(0, 7))
    }
  }
  for (const h of history) {
    if (h.fromMonth && /^\d{4}-\d{2}$/.test(h.fromMonth)) candidateMonths.push(h.fromMonth)
  }
  for (const p of payments) {
    if (p.billingMonth && /^\d{4}-\d{2}$/.test(p.billingMonth)) candidateMonths.push(p.billingMonth)
  }
  for (const a of adjustments) {
    if (a.billingMonth && /^\d{4}-\d{2}$/.test(a.billingMonth)) candidateMonths.push(a.billingMonth)
  }

  const effectiveStartMonth =
    candidateMonths.length > 0 ? candidateMonths.sort()[0] : targetMonth

  if (targetMonth < effectiveStartMonth) {
    return {
      billingMonth: targetMonth,
      previousDue: 0,
      previousAdvance: 0,
      monthCharge: 0,
      totalPayable: 0,
      paidForMonth: 0,
      adjustedForMonth: 0,
      dueForMonth: 0,
      advanceAfterMonth: 0,
      paymentStatus: 'paid',
    }
  }

  // Group payments and adjustments by month
  const paidByMonth = new Map<string, number>()
  for (const p of payments) {
    paidByMonth.set(
      p.billingMonth,
      roundMoney((paidByMonth.get(p.billingMonth) ?? 0) + Number(p.amount ?? 0)),
    )
  }

  const adjByMonth = new Map<string, number>()
  for (const a of adjustments) {
    adjByMonth.set(
      a.billingMonth,
      roundMoney((adjByMonth.get(a.billingMonth) ?? 0) + Number(a.amount ?? 0)),
    )
  }

  // Walk month-by-month from effectiveStartMonth through targetMonth (safety cap: 120 months)
  let runningBalance = Math.max(0, roundMoney(Number(sub.initialDue ?? 0))) // positive = unpaid due, negative = advance credit
  let cursor = effectiveStartMonth
  let lastResult: WiFiMonthLedger = {
    billingMonth: targetMonth,
    previousDue: 0,
    previousAdvance: 0,
    monthCharge: 0,
    totalPayable: 0,
    paidForMonth: 0,
    adjustedForMonth: 0,
    dueForMonth: 0,
    advanceAfterMonth: 0,
    paymentStatus: 'paid',
  }

  for (let steps = 0; steps < 120 && cursor <= targetMonth; steps++) {
    const previousDue = runningBalance > 0 ? roundMoney(runningBalance) : 0
    const previousAdvance = runningBalance < 0 ? roundMoney(-runningBalance) : 0
    const monthCharge = getEffectiveWiFiChargeForMonth(sub, cursor, effectiveStartMonth)
    const grossPayable = roundMoney(previousDue + monthCharge)
    const totalPayable = roundMoney(Math.max(0, grossPayable - previousAdvance))
    const paidForMonth = roundMoney(paidByMonth.get(cursor) ?? 0)
    const adjustedForMonth = roundMoney(adjByMonth.get(cursor) ?? 0)

    // Ending balance: positive = remaining due carried forward; negative = remaining advance carried forward
    runningBalance = roundMoney(runningBalance + monthCharge - paidForMonth - adjustedForMonth)

    const dueForMonth = runningBalance > 0 ? roundMoney(runningBalance) : 0
    const advanceAfterMonth = runningBalance < 0 ? roundMoney(-runningBalance) : 0

    const paymentStatus: 'paid' | 'partial' | 'unpaid' =
      dueForMonth <= 0
        ? 'paid'
        : paidForMonth > 0 || adjustedForMonth > 0 || previousAdvance > 0
          ? 'partial'
          : 'unpaid'

    lastResult = {
      billingMonth: cursor,
      previousDue,
      previousAdvance,
      monthCharge,
      totalPayable,
      paidForMonth,
      adjustedForMonth,
      dueForMonth,
      advanceAfterMonth,
      paymentStatus,
    }

    cursor = nextMonthStr(cursor)
  }

  return lastResult
}
