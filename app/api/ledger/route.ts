import { NextResponse } from 'next/server'
import mongoose from 'mongoose'
import { connectToDatabase } from '@/lib/mongodb'
import { computeBillCategoryState } from '@/lib/monthly-billing'
import { computeWiFiSubscriberLedger, nextMonthStr } from '@/lib/wifi-billing'
import { MonthlyBill } from '@/models/monthly-bill'
import { Payment } from '@/models/payment'
import { Resident } from '@/models/resident'
import '@/models/room'
import { WiFiSubscriber } from '@/models/wifi-subscriber'

export type LedgerNoteItem = {
  id?: string
  date: string
  method: string
  amount: number
  notes: string
}

export type CategoryMonthLedger = {
  billingMonth: string
  previousDue: number
  previousAdvance?: number
  monthBill: number
  total: number
  paid: number
  due: number
  units?: number
  payments: LedgerNoteItem[]
}

export type CombinedMonthLedger = {
  billingMonth: string
  rent: CategoryMonthLedger | null
  electricity: CategoryMonthLedger | null
  wifi: CategoryMonthLedger | null
}

function getCurrentBdMonth(): string {
  const bdNow = new Date(Date.now() + 6 * 60 * 60 * 1000)
  return `${bdNow.getUTCFullYear()}-${String(bdNow.getUTCMonth() + 1).padStart(2, '0')}`
}

function ceilTaka(v: number): number {
  const n = Number(v || 0)
  if (!Number.isFinite(n) || n <= 0) return 0
  return Math.ceil(n - 1e-9)
}

export async function GET(request: Request) {
  try {
    await connectToDatabase()
    const url = new URL(request.url)
    const residentId = url.searchParams.get('residentId')?.trim() || ''
    const wifiSubscriberId = url.searchParams.get('wifiSubscriberId')?.trim() || ''
    const area = (url.searchParams.get('area')?.trim() || 'all') as
      | 'rent'
      | 'electricity'
      | 'wifi'
      | 'all'
    const offset = Math.max(0, Number(url.searchParams.get('offset') || 0) || 0)
    const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit') || 3) || 3))

    const rentByMonth = new Map<string, CategoryMonthLedger>()
    const elecByMonth = new Map<string, CategoryMonthLedger>()
    const wifiByMonth = new Map<string, CategoryMonthLedger>()

    let roomNumberForWifi: number | null = null

    // 1. Rent & Electricity from MonthlyBill + exact Payment.allocationDetails
    if (residentId && mongoose.isValidObjectId(residentId)) {
      const [residentDoc, bills, payments] = await Promise.all([
        Resident.findById(residentId).populate('roomId', 'roomNumber').select('roomId').lean(),
        area === 'wifi'
          ? Promise.resolve([])
          : MonthlyBill.find({ residentId })
              .select(
                'billingMonth monthlyRent rentPaid totalElectricity electricityUnits electricityPaid wifiCharge wifiPaid additionalCharges otherChargesPaid adjustments previousOutstandingBreakdown',
              )
              .sort({ billingMonth: 1 })
              .lean(),
        area === 'wifi'
          ? Promise.resolve([])
          : Payment.find({ residentId, status: 'completed' })
              .select(
                'billingMonth paymentDate paymentMethod amountReceived transactionReference notes rentAllocation electricityAllocation previousDueAllocation allocationDetails',
              )
              .sort({ paymentDate: 1, createdAt: 1 })
              .lean(),
      ])

      const roomObj = residentDoc?.roomId as { roomNumber?: number } | null | undefined
      if (roomObj?.roomNumber) {
        roomNumberForWifi = roomObj.roomNumber
      }

      if (area !== 'wifi') {
        const rentPaysByMonth = new Map<string, LedgerNoteItem[]>()
        const elecPaysByMonth = new Map<string, LedgerNoteItem[]>()
        // Track exact paid amounts per billingMonth using Payment.allocationDetails when available
        const rentPaidInMonth = new Map<string, number>()
        const elecPaidInMonth = new Map<string, number>()

        for (const p of payments) {
          const bm = p.billingMonth
          const noteText =
            (typeof p.notes === 'string' && p.notes.trim()) ||
            (typeof p.transactionReference === 'string' && p.transactionReference.trim()) ||
            ''
          const details = Array.isArray(p.allocationDetails)
            ? (p.allocationDetails as Array<{ category?: string; amount?: number }>)
            : []

          let rentForThisPayment = 0
          let elecForThisPayment = 0

          if (details.length > 0) {
            for (const d of details) {
              const amt = Number(d.amount ?? 0)
              if (amt <= 0) continue
              if (d.category === 'rent') rentForThisPayment += amt
              else if (d.category === 'electricity') elecForThisPayment += amt
            }
          } else {
            rentForThisPayment = Number(p.rentAllocation ?? 0)
            elecForThisPayment = Number(p.electricityAllocation ?? 0)
            const prevAmt = Number(p.previousDueAllocation ?? 0)
            if (prevAmt > 0 && elecForThisPayment === 0) {
              rentForThisPayment += prevAmt
            }
          }

          if (rentForThisPayment > 0) {
            rentPaidInMonth.set(bm, (rentPaidInMonth.get(bm) ?? 0) + rentForThisPayment)
            const arr = rentPaysByMonth.get(bm) ?? []
            arr.push({
              date: p.paymentDate,
              method: p.paymentMethod || 'Cash',
              amount: ceilTaka(rentForThisPayment),
              notes: noteText,
            })
            rentPaysByMonth.set(bm, arr)
          }

          if (elecForThisPayment > 0) {
            elecPaidInMonth.set(bm, (elecPaidInMonth.get(bm) ?? 0) + elecForThisPayment)
            const arr = elecPaysByMonth.get(bm) ?? []
            arr.push({
              date: p.paymentDate,
              method: p.paymentMethod || 'Cash',
              amount: ceilTaka(elecForThisPayment),
              notes: noteText,
            })
            elecPaysByMonth.set(bm, arr)
          }
        }

        // Walk chronologically oldest -> newest so carried previousDue is exact and never double-counted
        let runningRentDue = 0
        let runningElecDue = 0

        for (const bill of bills) {
          const bm = bill.billingMonth
          const catState = computeBillCategoryState(
            bill as Parameters<typeof computeBillCategoryState>[0],
          )

          const rentPrev = runningRentDue
          const elecPrev = runningElecDue

          const rentBill = ceilTaka(catState.rentCap)
          const elecBill = ceilTaka(catState.electricityCap)

          const rentTotal = rentPrev + rentBill
          const elecTotal = elecPrev + elecBill

          // Prefer exact payment records for this month; fallback to bill.rentPaid/electricityPaid if legacy data has no Payment docs
          const rentPaid =
            rentPaidInMonth.has(bm)
              ? ceilTaka(rentPaidInMonth.get(bm) ?? 0)
              : ceilTaka(Number(bill.rentPaid ?? 0))
          const elecPaid =
            elecPaidInMonth.has(bm)
              ? ceilTaka(elecPaidInMonth.get(bm) ?? 0)
              : ceilTaka(Number(bill.electricityPaid ?? 0))

          const rentDue = Math.max(0, rentTotal - rentPaid)
          const elecDue = Math.max(0, elecTotal - elecPaid)

          runningRentDue = rentDue
          runningElecDue = elecDue

          if (area === 'rent' || area === 'all') {
            rentByMonth.set(bm, {
              billingMonth: bm,
              previousDue: rentPrev,
              monthBill: rentBill,
              total: rentTotal,
              paid: rentPaid,
              due: rentDue,
              payments: rentPaysByMonth.get(bm) ?? [],
            })
          }

          if (area === 'electricity' || area === 'all') {
            elecByMonth.set(bm, {
              billingMonth: bm,
              previousDue: elecPrev,
              monthBill: elecBill,
              total: elecTotal,
              paid: elecPaid,
              due: elecDue,
              units: Number(bill.electricityUnits ?? 0),
              payments: elecPaysByMonth.get(bm) ?? [],
            })
          }
        }
      }
    }

    // 2. WiFi month-by-month ledger
    if (area === 'wifi' || area === 'all') {
      let wifiSub = null
      if (wifiSubscriberId && mongoose.isValidObjectId(wifiSubscriberId)) {
        wifiSub = await WiFiSubscriber.findById(wifiSubscriberId).lean()
      } else if (roomNumberForWifi !== null) {
        wifiSub = await WiFiSubscriber.findOne({ roomNumber: roomNumberForWifi })
          .sort({ status: 1, updatedAt: -1 })
          .lean()
      }

      if (wifiSub) {
        const currentBdMonth = getCurrentBdMonth()
        const candidateStarts: string[] = []
        const rawStart = (wifiSub as { startMonth?: string | null }).startMonth
        if (rawStart && /^\d{4}-\d{2}$/.test(rawStart)) candidateStarts.push(rawStart)
        if (wifiSub.createdAt) {
          const dt = new Date(wifiSub.createdAt as Date | string)
          if (!Number.isNaN(dt.getTime())) candidateStarts.push(dt.toISOString().slice(0, 7))
        }
        const chargeHist =
          (wifiSub as { chargeHistory?: { fromMonth: string; monthlyCharge: number }[] })
            .chargeHistory ?? []
        for (const h of chargeHist) {
          if (h.fromMonth && /^\d{4}-\d{2}$/.test(h.fromMonth)) candidateStarts.push(h.fromMonth)
        }
        const subPayments = (wifiSub.payments ?? []) as {
          _id?: unknown
          billingMonth: string
          amount: number
          paidDate: string
          method: string
          notes?: string
        }[]
        for (const p of subPayments) {
          if (p.billingMonth && /^\d{4}-\d{2}$/.test(p.billingMonth)) {
            candidateStarts.push(p.billingMonth)
          }
        }

        const startMonth = candidateStarts.length > 0 ? candidateStarts.sort()[0] : currentBdMonth
        const latestPayMonth = subPayments
          .map((p) => p.billingMonth)
          .filter((m) => /^\d{4}-\d{2}$/.test(m))
          .sort()
          .pop()
        const endMonth =
          latestPayMonth && latestPayMonth > currentBdMonth ? latestPayMonth : currentBdMonth

        const subInput = {
          monthlyCharge: Number(wifiSub.monthlyCharge ?? 0),
          initialDue: Number((wifiSub as { initialDue?: number }).initialDue ?? 0),
          status: wifiSub.status as 'active' | 'inactive',
          startMonth: rawStart ?? null,
          endMonth: (wifiSub as { endMonth?: string | null }).endMonth ?? null,
          createdAt: wifiSub.createdAt as Date | string | undefined,
          chargeHistory: chargeHist,
          payments: subPayments,
          adjustments:
            (wifiSub as {
              adjustments?: { billingMonth: string; amount: number; date: string; notes?: string }[]
            }).adjustments ?? [],
        }

        let cursor = startMonth
        for (let i = 0; i < 120 && cursor <= endMonth; i++) {
          const st = computeWiFiSubscriberLedger(subInput, cursor)
          const monthPays = subPayments
            .filter((p) => p.billingMonth === cursor)
            .map((p) => ({
              id: p._id ? String(p._id) : undefined,
              date: p.paidDate,
              method: p.method || 'Cash',
              amount: ceilTaka(p.amount),
              notes: p.notes || '',
            }))

          wifiByMonth.set(cursor, {
            billingMonth: cursor,
            previousDue: st.previousDue,
            previousAdvance: st.previousAdvance,
            monthBill: st.monthCharge,
            total: st.totalPayable,
            paid: st.paidForMonth,
            due: st.dueForMonth,
            payments: monthPays,
          })
          cursor = nextMonthStr(cursor)
        }
      }
    }

    // 3. Build sorted (latest-first) paginated response
    if (area === 'all') {
      const allMonths = Array.from(
        new Set([
          ...rentByMonth.keys(),
          ...elecByMonth.keys(),
          ...wifiByMonth.keys(),
        ]),
      ).sort((a, b) => b.localeCompare(a))

      const sliced: CombinedMonthLedger[] = allMonths.slice(offset, offset + limit).map((bm) => ({
        billingMonth: bm,
        rent: rentByMonth.get(bm) ?? null,
        electricity: elecByMonth.get(bm) ?? null,
        wifi: wifiByMonth.get(bm) ?? null,
      }))

      return NextResponse.json({
        area,
        items: sliced,
        totalCount: allMonths.length,
        hasMore: offset + sliced.length < allMonths.length,
      })
    }

    const sourceMap =
      area === 'rent' ? rentByMonth : area === 'electricity' ? elecByMonth : wifiByMonth
    const sortedItems = Array.from(sourceMap.values()).sort((a, b) =>
      b.billingMonth.localeCompare(a.billingMonth),
    )
    const sliced = sortedItems.slice(offset, offset + limit)

    return NextResponse.json({
      area,
      items: sliced,
      totalCount: sortedItems.length,
      hasMore: offset + sliced.length < sortedItems.length,
    })
  } catch {
    return NextResponse.json(
      { error: 'Unable to load payment history.' },
      { status: 500 },
    )
  }
}
