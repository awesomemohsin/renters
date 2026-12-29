import { NextResponse } from 'next/server'
import mongoose from 'mongoose'
import { recordActivity } from '@/lib/activity-log'
import { connectToDatabase, isTransactionUnsupportedError } from '@/lib/mongodb'
import {
  computeBillCategoryState,
  ensureBillingCollectionsExist,
  fromPaisa,
  recalculateResidentBillChain,
  toPaisa,
} from '@/lib/monthly-billing'
import { MonthlyBill } from '@/models/monthly-bill'
import { MonthlyElectricityAllocation } from '@/models/monthly-electricity-allocation'
import { Payment } from '@/models/payment'
import { Resident } from '@/models/resident'
import { Room } from '@/models/room'

const cleanString = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : ''

export async function GET(request: Request) {
  try {
    await connectToDatabase()
    const url = new URL(request.url)
    const residentId = url.searchParams.get('residentId')?.trim()
    const billId = url.searchParams.get('billId')?.trim()
    const billingMonth = url.searchParams.get('month')?.trim()

    const query: Record<string, unknown> = {}
    if (residentId) {
      if (!mongoose.isValidObjectId(residentId)) {
        return NextResponse.json({ error: 'Invalid resident ID.' }, { status: 400 })
      }
      query.residentId = residentId
    }
    if (billId) {
      if (!mongoose.isValidObjectId(billId)) {
        return NextResponse.json({ error: 'Invalid bill ID.' }, { status: 400 })
      }
      query.billId = billId
    }
    if (billingMonth) {
      query.billingMonth = billingMonth
    }

    const maxLimit = !residentId && !billId && !billingMonth ? 200 : 1000
    const [payments, bills] = await Promise.all([
      Payment.find(query).sort({ createdAt: -1 }).limit(maxLimit).lean(),
      residentId
        ? MonthlyBill.find({ residentId }).sort({ billingMonth: -1 }).lean()
        : Promise.resolve([]),
    ])

    return NextResponse.json({ payments, bills })
  } catch {
    return NextResponse.json(
      { error: 'Unable to load payment records.' },
      { status: 500 },
    )
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const action = body.action

    await connectToDatabase()
    await ensureBillingCollectionsExist()

    // =========================================================================
    // BULK RENT COLLECTION (Fill-All / Save-All for multiple rooms in 1 request)
    // =========================================================================
    if (action === 'batch_collect_rent') {
      const billingMonth = cleanString(body.billingMonth) || new Date().toISOString().slice(0, 7)
      const paymentDate = cleanString(body.paymentDate) || new Date().toISOString().slice(0, 10)
      const paymentMethod = cleanString(body.paymentMethod) || 'Cash'
      const rawEntries = Array.isArray(body.entries) ? body.entries : []

      const validEntries = rawEntries
        .map((e: { residentId?: unknown; roomId?: unknown; billId?: unknown; amount?: unknown }) => ({
          residentId: cleanString(e?.residentId),
          roomId: cleanString(e?.roomId),
          billId: cleanString(e?.billId),
          amount: Number(e?.amount ?? 0),
        }))
        .filter(
          (e: { residentId: string; amount: number }) =>
            mongoose.isValidObjectId(e.residentId) && Number.isFinite(e.amount) && e.amount > 0,
        )

      if (validEntries.length === 0) {
        return NextResponse.json(
          { error: 'Enter at least one room with rent amount greater than 0.' },
          { status: 400 },
        )
      }

      const residentIds = validEntries.map((e: { residentId: string }) => new mongoose.Types.ObjectId(e.residentId))
      const [residents, existingBills, allocations] = await Promise.all([
        Resident.find({ _id: { $in: residentIds } }).populate('roomId').lean(),
        MonthlyBill.find({ billingMonth, residentId: { $in: residentIds } }),
        MonthlyElectricityAllocation.find({ billingMonth }).lean(),
      ])

      const residentMap = new Map(residents.map((r) => [String(r._id), r]))
      const billByResidentId = new Map(existingBills.map((b) => [String(b.residentId), b]))
      const allocByRoomId = new Map(allocations.map((a) => [String(a.roomId), a]))

      let savedCount = 0
      let totalCollected = 0

      for (const entry of validEntries) {
        const resDoc = residentMap.get(entry.residentId) as
          | {
              _id: mongoose.Types.ObjectId
              fullName: string
              phone?: string
              monthlyRent: number
              rentPaymentType?: 'running' | 'postpaid'
              roomId?: { _id: mongoose.Types.ObjectId; roomNumber: number; floor: number } | null
            }
          | undefined
        if (!resDoc || !resDoc.roomId) continue

        let bill = billByResidentId.get(entry.residentId)
        if (!bill) {
          const roomObj = resDoc.roomId
          const alloc = allocByRoomId.get(String(roomObj._id))
          const monthlyRent = Number(resDoc.monthlyRent ?? 0)
          const totalElectricity = alloc ? Number(alloc.finalElectricityAmount ?? 0) : 0
          const currentMonthTotal = fromPaisa(toPaisa(monthlyRent) + toPaisa(totalElectricity))
          bill = await MonthlyBill.create({
            billingMonth,
            residentId: resDoc._id,
            roomId: roomObj._id,
            residentName: resDoc.fullName,
            residentPhone: resDoc.phone || '',
            roomNumber: roomObj.roomNumber,
            floor: roomObj.floor,
            monthlyRent,
            rentPaymentType: resDoc.rentPaymentType === 'postpaid' ? 'postpaid' : 'running',
            rentForMonth: billingMonth,
            electricityAllocationId: alloc?._id ?? null,
            electricityUnits: alloc ? Number(alloc.consumption ?? 0) : 0,
            electricityMainMeterShare: alloc ? Number(alloc.mainMeterShare ?? 0) : 0,
            electricityAdditionalCharge: alloc ? Number(alloc.additionalCharge ?? 0) : 0,
            totalElectricity,
            wifiCharge: 0,
            currentMonthTotal,
            currentMonthPaid: 0,
            currentMonthUnpaid: currentMonthTotal,
            totalPayable: currentMonthTotal,
            totalPaid: 0,
            remainingDue: currentMonthTotal,
            status: currentMonthTotal > 0 ? 'unpaid' : 'paid',
          })
          billByResidentId.set(entry.residentId, bill)
        }

        const catState = computeBillCategoryState(bill)
        const payPaisa = toPaisa(entry.amount)
        const unpaidRentPaisa = toPaisa(catState.unpaidRent)
        const appliedRentPaisa = Math.min(payPaisa, unpaidRentPaisa)
        const overflowPaisa = Math.max(0, payPaisa - appliedRentPaisa)

        bill.rentPaid = fromPaisa(toPaisa(bill.rentPaid) + appliedRentPaisa)
        const newState = computeBillCategoryState(bill)
        bill.currentMonthTotal = newState.currentMonthTotal
        bill.currentMonthPaid = newState.currentMonthPaid
        bill.currentMonthUnpaid = newState.currentMonthUnpaid
        bill.totalPayable = fromPaisa(toPaisa(bill.previousOutstanding) + toPaisa(newState.currentMonthTotal))
        bill.totalPaid = fromPaisa(toPaisa(bill.previousOutstandingPaid) + toPaisa(newState.currentMonthPaid))
        bill.remainingDue = fromPaisa(Math.max(0, toPaisa(bill.totalPayable) - toPaisa(bill.totalPaid)))
        bill.status =
          bill.remainingDue <= 0 ? 'paid' : bill.totalPaid > 0 ? 'partially_paid' : 'unpaid'
        await bill.save()

        const allocationDetails: Array<{
          targetBillId: mongoose.Types.ObjectId | null
          targetBillingMonth: string
          category: 'rent' | 'electricity' | 'wifi' | 'other' | 'advance'
          amount: number
        }> = []
        if (appliedRentPaisa > 0) {
          allocationDetails.push({
            targetBillId: bill._id,
            targetBillingMonth: billingMonth,
            category: 'rent',
            amount: fromPaisa(appliedRentPaisa),
          })
        }
        if (overflowPaisa > 0) {
          await Resident.updateOne(
            { _id: resDoc._id },
            { $inc: { advanceBalance: fromPaisa(overflowPaisa) } },
          )
          allocationDetails.push({
            targetBillId: null,
            targetBillingMonth: billingMonth,
            category: 'advance',
            amount: fromPaisa(overflowPaisa),
          })
        }

        await Payment.create({
          billId: bill._id,
          residentId: resDoc._id,
          roomId: bill.roomId,
          residentName: bill.residentName,
          roomNumber: bill.roomNumber,
          billingMonth,
          amountReceived: entry.amount,
          paymentDate,
          paymentMethod,
          notes: 'Bulk rent collection',
          rentAllocation: fromPaisa(appliedRentPaisa),
          electricityAllocation: 0,
          wifiAllocation: 0,
          otherAllocation: 0,
          previousDueAllocation: 0,
          advanceAllocation: fromPaisa(overflowPaisa),
          allocationDetails,
          status: 'completed',
        })

        await recalculateResidentBillChain(resDoc._id)
        savedCount += 1
        totalCollected = fromPaisa(toPaisa(totalCollected) + payPaisa)
      }

      await recordActivity(request, {
        action: 'bulk_rent_collected',
        category: 'payment',
        summary: `Bulk collected rent for ${savedCount} room(s) (${billingMonth}) — total ৳${totalCollected} via ${paymentMethod}`,
        amount: totalCollected,
        billingMonth,
      })

      return NextResponse.json({ ok: true, savedCount, totalCollected }, { status: 201 })
    }

    const session = await mongoose.startSession()
    let createdOrUpdatedPaymentId: mongoose.Types.ObjectId | null = null

    try {
      await session.withTransaction(async () => {
        // =====================================================================
        // CONTROLLED PAYMENT REVERSAL / CORRECTION
        // =====================================================================
        if (action === 'reverse') {
          const paymentId = cleanString(body.paymentId)
          const reason = cleanString(body.reason)

          if (!mongoose.isValidObjectId(paymentId)) {
            throw new Error('INVALID_PAYMENT_ID')
          }
          if (reason.length < 3) {
            throw new Error('REVERSAL_REASON_REQUIRED')
          }

          const payment = await Payment.findById(paymentId).session(session)
          if (!payment) {
            throw new Error('PAYMENT_NOT_FOUND')
          }
          if (payment.status === 'reversed') {
            throw new Error('ALREADY_REVERSED')
          }

          const resident = await Resident.findById(payment.residentId).session(session)
          const originBill = await MonthlyBill.findById(payment.billId).session(session)

          for (const detail of payment.allocationDetails) {
            const amountPaisa = toPaisa(detail.amount)
            if (detail.category === 'advance') {
              if (resident) {
                const currentAdvPaisa = toPaisa(
                  (resident as { advanceBalance?: number }).advanceBalance ?? 0,
                )
                if (currentAdvPaisa < amountPaisa) {
                  throw new Error('ADVANCE_ALREADY_USED')
                }
                ;(resident as { advanceBalance?: number }).advanceBalance = fromPaisa(
                  currentAdvPaisa - amountPaisa,
                )
              }
            } else {
              const targetBill = await MonthlyBill.findById(detail.targetBillId).session(
                session,
              )
              if (targetBill) {
                if (detail.category === 'rent') {
                  targetBill.rentPaid = fromPaisa(
                    Math.max(0, toPaisa(targetBill.rentPaid) - amountPaisa),
                  )
                } else if (detail.category === 'electricity') {
                  targetBill.electricityPaid = fromPaisa(
                    Math.max(0, toPaisa(targetBill.electricityPaid) - amountPaisa),
                  )
                } else if (detail.category === 'wifi') {
                  targetBill.wifiPaid = fromPaisa(
                    Math.max(0, toPaisa(targetBill.wifiPaid) - amountPaisa),
                  )
                } else if (detail.category === 'other') {
                  targetBill.otherChargesPaid = fromPaisa(
                    Math.max(0, toPaisa(targetBill.otherChargesPaid) - amountPaisa),
                  )
                }

                if (
                  originBill &&
                  String(targetBill._id) !== String(originBill._id)
                ) {
                  originBill.previousOutstandingPaid = fromPaisa(
                    Math.max(
                      0,
                      toPaisa(originBill.previousOutstandingPaid ?? 0) - amountPaisa,
                    ),
                  )
                }

                await targetBill.save({ session })
              }
            }
          }

          if (payment.paymentMethod === 'Advance Credit' && resident && originBill) {
            const restoredPaisa = toPaisa(payment.amountReceived)
            ;(resident as { advanceBalance?: number }).advanceBalance = fromPaisa(
              toPaisa((resident as { advanceBalance?: number }).advanceBalance ?? 0) +
                restoredPaisa,
            )
            originBill.advanceApplied = fromPaisa(
              Math.max(0, toPaisa(originBill.advanceApplied ?? 0) - restoredPaisa),
            )
          }

          if (originBill) {
            originBill.revisionHistory.push({
              timestamp: new Date(),
              action: 'payment_reversed',
              reason: `Reversed payment of ৳${payment.amountReceived}: ${reason}`,
              previousTotalPayable: originBill.totalPayable,
              newTotalPayable: originBill.totalPayable,
            })
            await originBill.save({ session })
          }

          if (resident) {
            await resident.save({ session })
          }

          payment.status = 'reversed'
          payment.reversedAt = new Date()
          payment.reversalReason = reason
          payment.revisionHistory.push({
            timestamp: new Date(),
            action: 'reversed',
            reason,
          })
          await payment.save({ session })

          await recalculateResidentBillChain(payment.residentId, session)
          createdOrUpdatedPaymentId = payment._id
          return
        }

        // =====================================================================
        // DIRECT ADVANCE PAYMENT / DEPOSIT (WITH OR WITHOUT BILL)
        // =====================================================================
        if (
          action === 'record_advance' ||
          body.paymentType === 'advance' ||
          Boolean(body.isAdvance) ||
          (!body.billId && body.residentId)
        ) {
          const residentId = cleanString(body.residentId)
          if (!mongoose.isValidObjectId(residentId)) {
            throw new Error('INVALID_RESIDENT_ID')
          }
          const rawAmount = Number(body.amountReceived ?? body.amount)
          if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
            throw new Error('ZERO_PAYMENT_AMOUNT')
          }

          const rawMethod = cleanString(body.paymentMethod || 'Cash').toLowerCase()
          let normalizedMethod: 'Cash' | 'Bank' | 'Mobile Banking' | 'Other' = 'Cash'
          if (
            ['bkash', 'nagad', 'rocket', 'upay', 'mobile banking', 'mobile_banking'].includes(
              rawMethod,
            )
          ) {
            normalizedMethod = 'Mobile Banking'
          } else if (['bank', 'bank_transfer', 'bank transfer'].includes(rawMethod)) {
            normalizedMethod = 'Bank'
          } else if (rawMethod === 'cash') {
            normalizedMethod = 'Cash'
          } else {
            normalizedMethod = 'Other'
          }

          const paymentDate =
            cleanString(body.paymentDate) || new Date().toISOString().slice(0, 10)
          const notes = cleanString(body.notes) || 'Advance payment deposit'
          const transactionReference = cleanString(body.transactionReference)

          const resident = await Resident.findById(residentId).session(session)
          if (!resident) {
            throw new Error('RESIDENT_NOT_FOUND')
          }

          const amountPaisa = toPaisa(rawAmount)
          ;(resident as { advanceBalance?: number }).advanceBalance = fromPaisa(
            toPaisa((resident as { advanceBalance?: number }).advanceBalance ?? 0) +
              amountPaisa,
          )
          await resident.save({ session })

          const roomId =
            resident.roomId ??
            (body.roomId && mongoose.isValidObjectId(body.roomId)
              ? new mongoose.Types.ObjectId(body.roomId)
              : null)
          let roomNumber = 0
          if (roomId) {
            const rm = await Room.findById(roomId).session(session)
            if (rm) roomNumber = rm.roomNumber
          }

          const billingMonth =
            cleanString(body.billingMonth) || new Date().toISOString().slice(0, 7)

          const [advPayment] = await Payment.create(
            [
              {
                residentId: resident._id,
                roomId: roomId || resident._id,
                billId: null,
                residentName: resident.fullName,
                roomNumber,
                paymentDate,
                billingMonth,
                amountReceived: rawAmount,
                paymentMethod: normalizedMethod,
                transactionReference,
                notes,
                rentAllocation: 0,
                electricityAllocation: 0,
                wifiAllocation: 0,
                otherAllocation: 0,
                previousDueAllocation: 0,
                advanceAllocation: rawAmount,
                allocationDetails: [
                  {
                    targetBillId: null,
                    billingMonth,
                    category: 'advance',
                    amount: rawAmount,
                  },
                ],
                status: 'completed',
              },
            ],
            { session },
          )

          createdOrUpdatedPaymentId = advPayment._id
          return
        }

        // =====================================================================
        // COLLECT BILL PAYMENT WITH MANUAL OR AUTO ALLOCATION
        // =====================================================================
        const billId = cleanString(body.billId)
        if (!mongoose.isValidObjectId(billId)) {
          throw new Error('INVALID_BILL_ID')
        }

        const paymentDate =
          cleanString(body.paymentDate) || new Date().toISOString().slice(0, 10)
        const rawMethod = cleanString(body.paymentMethod || 'Cash').toLowerCase()
        let paymentMethod: 'Cash' | 'Bank' | 'Mobile Banking' | 'Other' = 'Cash'
        if (
          ['bkash', 'nagad', 'rocket', 'upay', 'mobile banking', 'mobile_banking'].includes(
            rawMethod,
          )
        ) {
          paymentMethod = 'Mobile Banking'
        } else if (['bank', 'bank_transfer', 'bank transfer'].includes(rawMethod)) {
          paymentMethod = 'Bank'
        } else if (rawMethod === 'cash') {
          paymentMethod = 'Cash'
        } else {
          paymentMethod = 'Other'
        }

        const transactionReference = cleanString(body.transactionReference)
        const notes = cleanString(body.notes)
        const recordExcessAsAdvance = Boolean(
          body.recordExcessAsAdvance || (body.confirmAdvance ?? true),
        )

        if (transactionReference) {
          const duplicate = await Payment.findOne({
            transactionReference,
            status: 'completed',
          }).session(session)
          if (duplicate) {
            throw new Error('DUPLICATE_TRANSACTION_REFERENCE')
          }
        }

        const bill = await MonthlyBill.findById(billId).session(session)
        if (!bill) {
          throw new Error('BILL_NOT_FOUND')
        }

        const catState = computeBillCategoryState(bill)

        const rawAmountReceived = Number(body.amountReceived ?? body.amount)
        if (!Number.isFinite(rawAmountReceived) || rawAmountReceived <= 0) {
          throw new Error('ZERO_PAYMENT_AMOUNT')
        }

        let rentAllocNum = Number(body.rentAllocation ?? 0)
        let elecAllocNum = Number(body.electricityAllocation ?? 0)
        let wifiAllocNum = Number(body.wifiAllocation ?? 0)
        let otherAllocNum = Number(body.otherAllocation ?? 0)
        let prevDueAllocNum = Number(body.previousDueAllocation ?? 0)
        let advanceAllocNum = Number(body.advanceAllocation ?? 0)

        const hasExplicitAllocations =
          rentAllocNum > 0 ||
          elecAllocNum > 0 ||
          wifiAllocNum > 0 ||
          otherAllocNum > 0 ||
          prevDueAllocNum > 0 ||
          advanceAllocNum > 0

        // Auto-allocate if user did not pass specific line-item breakdowns
        if (!hasExplicitAllocations) {
          let remainingPaisa = toPaisa(rawAmountReceived)

          // 1. Rent
          const rentDuePaisa = toPaisa(catState.unpaidRent)
          const rentApplyPaisa = Math.min(remainingPaisa, rentDuePaisa)
          rentAllocNum = fromPaisa(rentApplyPaisa)
          remainingPaisa -= rentApplyPaisa

          // 2. Electricity
          const elecDuePaisa = toPaisa(catState.unpaidElectricity)
          const elecApplyPaisa = Math.min(remainingPaisa, elecDuePaisa)
          elecAllocNum = fromPaisa(elecApplyPaisa)
          remainingPaisa -= elecApplyPaisa

          // 3. WiFi
          const wifiDuePaisa = toPaisa(catState.unpaidWifi)
          const wifiApplyPaisa = Math.min(remainingPaisa, wifiDuePaisa)
          wifiAllocNum = fromPaisa(wifiApplyPaisa)
          remainingPaisa -= wifiApplyPaisa

          // 4. Other
          const otherDuePaisa = toPaisa(catState.unpaidOther)
          const otherApplyPaisa = Math.min(remainingPaisa, otherDuePaisa)
          otherAllocNum = fromPaisa(otherApplyPaisa)
          remainingPaisa -= otherApplyPaisa

          // 5. Previous Outstanding Dues
          if (remainingPaisa > 0) {
            const priorBills = await MonthlyBill.find({
              residentId: bill.residentId,
              billingMonth: { $lt: bill.billingMonth },
            })
              .sort({ billingMonth: 1 })
              .session(session)

            const availablePriorPaisa = priorBills.reduce(
              (sum, p) =>
                sum + toPaisa(computeBillCategoryState(p).currentMonthUnpaid),
              0,
            )
            const prevApplyPaisa = Math.min(remainingPaisa, availablePriorPaisa)
            prevDueAllocNum = fromPaisa(prevApplyPaisa)
            remainingPaisa -= prevApplyPaisa
          }

          // 6. Excess is stored as Advance Credit
          if (remainingPaisa > 0) {
            advanceAllocNum = fromPaisa(remainingPaisa)
          }
        }

        const amountReceivedNum = rawAmountReceived
        const nums = [
          amountReceivedNum,
          rentAllocNum,
          elecAllocNum,
          wifiAllocNum,
          otherAllocNum,
          prevDueAllocNum,
          advanceAllocNum,
        ]
        if (nums.some((n) => !Number.isFinite(n) || n < 0)) {
          throw new Error('NEGATIVE_OR_INVALID_AMOUNT')
        }

        const amountReceivedPaisa = toPaisa(amountReceivedNum)
        let rentAllocPaisa = toPaisa(rentAllocNum)
        let elecAllocPaisa = toPaisa(elecAllocNum)
        let wifiAllocPaisa = toPaisa(wifiAllocNum)
        const otherAllocPaisa = toPaisa(otherAllocNum)
        const prevDueAllocPaisa = toPaisa(prevDueAllocNum)
        let advanceAllocPaisa = toPaisa(advanceAllocNum)

        const totalAllocatedPaisa =
          rentAllocPaisa +
          elecAllocPaisa +
          wifiAllocPaisa +
          otherAllocPaisa +
          prevDueAllocPaisa +
          advanceAllocPaisa

        if (totalAllocatedPaisa !== amountReceivedPaisa) {
          throw new Error('ALLOCATION_MISMATCH')
        }

        // Seamless Advance Payment Support:
        // If recordExcessAsAdvance is true and the tenant pays more than current category due
        // (e.g. paying Electricity in advance before the bill is generated), route the excess into advance credit!
        if (recordExcessAsAdvance) {
          const unpaidRentPaisa = toPaisa(catState.unpaidRent)
          if (rentAllocPaisa > unpaidRentPaisa) {
            advanceAllocPaisa += rentAllocPaisa - unpaidRentPaisa
            rentAllocPaisa = unpaidRentPaisa
          }
          const unpaidElecPaisa = toPaisa(catState.unpaidElectricity)
          if (elecAllocPaisa > unpaidElecPaisa) {
            advanceAllocPaisa += elecAllocPaisa - unpaidElecPaisa
            elecAllocPaisa = unpaidElecPaisa
          }
          const unpaidWifiPaisa = toPaisa(catState.unpaidWifi)
          if (wifiAllocPaisa > unpaidWifiPaisa) {
            advanceAllocPaisa += wifiAllocPaisa - unpaidWifiPaisa
            wifiAllocPaisa = unpaidWifiPaisa
          }
        }

        if (advanceAllocPaisa > 0 && !recordExcessAsAdvance) {
          throw new Error('ADVANCE_CONFIRMATION_REQUIRED')
        }

        if (rentAllocPaisa > toPaisa(catState.unpaidRent)) {
          throw new Error('EXCEEDS_RENT_DUE')
        }
        if (elecAllocPaisa > toPaisa(catState.unpaidElectricity)) {
          throw new Error('EXCEEDS_ELECTRICITY_DUE')
        }
        if (wifiAllocPaisa > toPaisa(catState.unpaidWifi)) {
          throw new Error('EXCEEDS_WIFI_DUE')
        }
        if (otherAllocPaisa > toPaisa(catState.unpaidOther)) {
          throw new Error('EXCEEDS_OTHER_DUE')
        }

        // Load prior unpaid bills for previousDueAllocation
        const priorBills = await MonthlyBill.find({
          residentId: bill.residentId,
          billingMonth: { $lt: bill.billingMonth },
        })
          .sort({ billingMonth: 1 })
          .session(session)

        const availablePriorPaisa = priorBills.reduce(
          (sum, p) => sum + toPaisa(computeBillCategoryState(p).currentMonthUnpaid),
          0,
        )

        if (prevDueAllocPaisa > availablePriorPaisa) {
          throw new Error('EXCEEDS_PREVIOUS_DUE')
        }

        const allocationDetails: {
          targetBillId: mongoose.Types.ObjectId
          billingMonth: string
          category: 'rent' | 'electricity' | 'wifi' | 'other' | 'advance'
          amount: number
        }[] = []

        // 1. Apply current bill category allocations
        if (rentAllocPaisa > 0) {
          bill.rentPaid = fromPaisa(toPaisa(bill.rentPaid) + rentAllocPaisa)
          allocationDetails.push({
            targetBillId: bill._id,
            billingMonth: bill.billingMonth,
            category: 'rent',
            amount: fromPaisa(rentAllocPaisa),
          })
        }
        if (elecAllocPaisa > 0) {
          bill.electricityPaid = fromPaisa(
            toPaisa(bill.electricityPaid) + elecAllocPaisa,
          )
          allocationDetails.push({
            targetBillId: bill._id,
            billingMonth: bill.billingMonth,
            category: 'electricity',
            amount: fromPaisa(elecAllocPaisa),
          })
        }
        if (wifiAllocPaisa > 0) {
          bill.wifiPaid = fromPaisa(toPaisa(bill.wifiPaid) + wifiAllocPaisa)
          allocationDetails.push({
            targetBillId: bill._id,
            billingMonth: bill.billingMonth,
            category: 'wifi',
            amount: fromPaisa(wifiAllocPaisa),
          })
        }
        if (otherAllocPaisa > 0) {
          bill.otherChargesPaid = fromPaisa(
            toPaisa(bill.otherChargesPaid) + otherAllocPaisa,
          )
          allocationDetails.push({
            targetBillId: bill._id,
            billingMonth: bill.billingMonth,
            category: 'other',
            amount: fromPaisa(otherAllocPaisa),
          })
        }

        // 2. Apply previousDueAllocation across prior unpaid bills in chronological FIFO order, preserving original billingMonth and category
        if (prevDueAllocPaisa > 0) {
          let remainingToAllocatePaisa = prevDueAllocPaisa

          for (const pBill of priorBills) {
            if (remainingToAllocatePaisa <= 0) break
            const pState = computeBillCategoryState(pBill)

            const categories: {
              name: 'rent' | 'electricity' | 'wifi' | 'other'
              unpaidPaisa: number
              paidField: 'rentPaid' | 'electricityPaid' | 'wifiPaid' | 'otherChargesPaid'
            }[] = [
              {
                name: 'rent',
                unpaidPaisa: toPaisa(pState.unpaidRent),
                paidField: 'rentPaid',
              },
              {
                name: 'electricity',
                unpaidPaisa: toPaisa(pState.unpaidElectricity),
                paidField: 'electricityPaid',
              },
              {
                name: 'wifi',
                unpaidPaisa: toPaisa(pState.unpaidWifi),
                paidField: 'wifiPaid',
              },
              {
                name: 'other',
                unpaidPaisa: toPaisa(pState.unpaidOther),
                paidField: 'otherChargesPaid',
              },
            ]

            let pBillModified = false
            for (const cat of categories) {
              if (remainingToAllocatePaisa <= 0 || cat.unpaidPaisa <= 0) continue
              const applyPaisa = Math.min(cat.unpaidPaisa, remainingToAllocatePaisa)
              pBill[cat.paidField] = fromPaisa(
                toPaisa(pBill[cat.paidField]) + applyPaisa,
              )
              remainingToAllocatePaisa -= applyPaisa
              pBillModified = true

              allocationDetails.push({
                targetBillId: pBill._id,
                billingMonth: pBill.billingMonth,
                category: cat.name,
                amount: fromPaisa(applyPaisa),
              })
            }

            if (pBillModified) {
              await pBill.save({ session })
            }
          }

          bill.previousOutstandingPaid = fromPaisa(
            toPaisa(bill.previousOutstandingPaid ?? 0) + prevDueAllocPaisa,
          )
        }

        // 3. Apply advance credit allocation if any
        if (advanceAllocPaisa > 0) {
          const resident = await Resident.findById(bill.residentId).session(session)
          if (!resident) {
            throw new Error('RESIDENT_NOT_FOUND')
          }
          ;(resident as { advanceBalance?: number }).advanceBalance = fromPaisa(
            toPaisa((resident as { advanceBalance?: number }).advanceBalance ?? 0) +
              advanceAllocPaisa,
          )
          await resident.save({ session })

          allocationDetails.push({
            targetBillId: bill._id,
            billingMonth: bill.billingMonth,
            category: 'advance',
            amount: fromPaisa(advanceAllocPaisa),
          })
        }

        // 4. Optional Remaining Amount Adjustment (Discount / Write-off instead of carrying forward as Due)
        const remainingAction: 'due' | 'adjustment' =
          body.remainingAction === 'adjustment' ? 'adjustment' : 'due'
        const adjustmentCategory: 'electricity' | 'rent' | 'all' =
          body.adjustmentCategory === 'rent'
            ? 'rent'
            : body.adjustmentCategory === 'all'
              ? 'all'
              : 'electricity'

        if (remainingAction === 'adjustment') {
          const postPayState = computeBillCategoryState(bill)
          const elecRemaining = toPaisa(postPayState.unpaidElectricity)
          const rentRemaining = toPaisa(postPayState.unpaidRent)

          if ((adjustmentCategory === 'electricity' || adjustmentCategory === 'all') && elecRemaining > 0) {
            const adjAmount = fromPaisa(elecRemaining)
            bill.adjustments.push({
              type: 'discount',
              targetCategory: 'electricity',
              description: 'Electricity Bill Adjustment (Discount)',
              amount: adjAmount,
              date: paymentDate,
              notes: notes || `Adjusted remaining ৳${adjAmount} electricity balance as discount`,
            })
            bill.revisionHistory.push({
              timestamp: new Date(),
              action: 'electricity_adjustment_discount',
              reason: `Adjusted remaining electricity balance of ৳${adjAmount} as discount (not carried forward)`,
              previousTotalPayable: bill.totalPayable,
              newTotalPayable: fromPaisa(Math.max(0, toPaisa(bill.totalPayable) - elecRemaining)),
            })
          }

          if ((adjustmentCategory === 'rent' || adjustmentCategory === 'all') && rentRemaining > 0) {
            const adjAmount = fromPaisa(rentRemaining)
            bill.adjustments.push({
              type: 'discount',
              targetCategory: 'rent',
              description: 'Rent Adjustment (Discount)',
              amount: adjAmount,
              date: paymentDate,
              notes: notes || `Adjusted remaining ৳${adjAmount} rent balance as discount`,
            })
          }
        }

        await bill.save({ session })

        const [createdPayment] = await Payment.create(
          [
            {
              residentId: bill.residentId,
              roomId: bill.roomId,
              billId: bill._id,
              residentName: bill.residentName,
              roomNumber: bill.roomNumber,
              paymentDate,
              billingMonth: bill.billingMonth,
              amountReceived: fromPaisa(amountReceivedPaisa),
              paymentMethod,
              transactionReference,
              notes,
              rentAllocation: fromPaisa(rentAllocPaisa),
              electricityAllocation: fromPaisa(elecAllocPaisa),
              wifiAllocation: fromPaisa(wifiAllocPaisa),
              otherAllocation: fromPaisa(otherAllocPaisa),
              previousDueAllocation: fromPaisa(prevDueAllocPaisa),
              advanceAllocation: fromPaisa(advanceAllocPaisa),
              allocationDetails,
              status: 'completed',
            },
          ],
          { session },
        )

        createdOrUpdatedPaymentId = createdPayment._id
        await recalculateResidentBillChain(bill.residentId, session)
      })
    } catch (error) {
      const code = (error as Error).message
      if (code === 'BILL_NOT_FOUND' || code === 'PAYMENT_NOT_FOUND' || code === 'RESIDENT_NOT_FOUND') {
        return NextResponse.json({ error: 'Record not found.' }, { status: 404 })
      }
      if (code === 'INVALID_BILL_ID' || code === 'INVALID_PAYMENT_ID') {
        return NextResponse.json({ error: 'Invalid identifier.' }, { status: 400 })
      }
      if (code === 'INVALID_PAYMENT_METHOD') {
        return NextResponse.json(
          { error: 'Please select a valid payment method.' },
          { status: 400 },
        )
      }
      if (code === 'DUPLICATE_TRANSACTION_REFERENCE') {
        return NextResponse.json(
          { error: 'A completed payment with this transaction reference already exists.' },
          { status: 409 },
        )
      }
      if (code === 'NEGATIVE_OR_INVALID_AMOUNT' || code === 'ZERO_PAYMENT_AMOUNT') {
        return NextResponse.json(
          { error: 'Payment and allocation amounts must be non-negative numbers, and amount received must be greater than zero.' },
          { status: 400 },
        )
      }
      if (code === 'ALLOCATION_MISMATCH') {
        return NextResponse.json(
          {
            error:
              'Total allocated amount across categories must exactly equal the total amount received.',
          },
          { status: 400 },
        )
      }
      if (code === 'ADVANCE_CONFIRMATION_REQUIRED') {
        return NextResponse.json(
          {
            error:
              'Overpayment allocation requires explicit confirmation to record the excess amount as an advance credit.',
          },
          { status: 400 },
        )
      }
      if (code === 'EXCEEDS_RENT_DUE') {
        return NextResponse.json(
          { error: 'Rent allocation cannot exceed the remaining unpaid rent.' },
          { status: 400 },
        )
      }
      if (code === 'EXCEEDS_ELECTRICITY_DUE') {
        return NextResponse.json(
          {
            error:
              'Electricity allocation cannot exceed the remaining unpaid electricity charge.',
          },
          { status: 400 },
        )
      }
      if (code === 'EXCEEDS_WIFI_DUE') {
        return NextResponse.json(
          { error: 'WiFi allocation cannot exceed the remaining unpaid WiFi charge.' },
          { status: 400 },
        )
      }
      if (code === 'EXCEEDS_OTHER_DUE') {
        return NextResponse.json(
          {
            error:
              'Other charges allocation cannot exceed the remaining unpaid additional charges.',
          },
          { status: 400 },
        )
      }
      if (code === 'EXCEEDS_PREVIOUS_DUE') {
        return NextResponse.json(
          {
            error:
              'Previous due allocation cannot exceed the remaining previous outstanding balance.',
          },
          { status: 400 },
        )
      }
      if (code === 'REVERSAL_REASON_REQUIRED') {
        return NextResponse.json(
          { error: 'Please provide a reason (at least 3 characters) to reverse a payment.' },
          { status: 400 },
        )
      }
      if (code === 'ALREADY_REVERSED') {
        return NextResponse.json(
          { error: 'This payment has already been reversed.' },
          { status: 409 },
        )
      }
      if (code === 'ADVANCE_ALREADY_USED') {
        return NextResponse.json(
          {
            error:
              'Cannot reverse this advance payment because the advance credit has already been applied to a bill.',
          },
          { status: 409 },
        )
      }
      if (
        (error as { code?: number }).code === 112 ||
        (error as Error).name === 'VersionError'
      ) {
        return NextResponse.json(
          {
            error:
              'Concurrent payment detected for this bill. Please refresh and verify the updated balance.',
          },
          { status: 409 },
        )
      }
      if (isTransactionUnsupportedError(error)) {
        return NextResponse.json(
          {
            error:
              'MongoDB transactions are not supported by the current database deployment.',
          },
          { status: 500 },
        )
      }
      throw error
    } finally {
      await session.endSession()
    }

    const payment = await Payment.findById(createdOrUpdatedPaymentId).lean()
    const rawBill = payment ? await MonthlyBill.findById(payment.billId).lean() : null
    const resident = payment ? await Resident.findById(payment.residentId).lean() : null
    const residentAdvanceBalance = Number(
      (resident as { advanceBalance?: number } | null)?.advanceBalance ?? 0,
    )

    let bill = null
    if (rawBill) {
      const catState = computeBillCategoryState(rawBill)
      const remainingPreviousDue = fromPaisa(
        Math.max(
          0,
          toPaisa(rawBill.previousOutstanding) -
            toPaisa(rawBill.previousOutstandingPaid ?? 0),
        ),
      )
      bill = {
        ...rawBill,
        categoryState: catState,
        categoryDue: {
          rentDue: catState.unpaidRent,
          electricityDue: catState.unpaidElectricity,
          wifiDue: catState.unpaidWifi,
          otherDue: catState.unpaidOther,
          previousDue: remainingPreviousDue,
        },
        residentAdvanceBalance,
      }
    }

    if (payment) {
      const act =
        action === 'reverse'
          ? 'payment_reversed'
          : action === 'record_advance'
            ? 'advance_recorded'
            : 'payment_collected'
      const summary =
        action === 'reverse'
          ? `Reversed payment of ৳${payment.amountReceived} for ${payment.residentName} (Room ${payment.roomNumber})`
          : action === 'record_advance'
            ? `Recorded ৳${payment.amountReceived} advance for ${payment.residentName} (Room ${payment.roomNumber}) via ${payment.paymentMethod}`
            : `Collected ৳${payment.amountReceived} from ${payment.residentName} (Room ${payment.roomNumber}) via ${payment.paymentMethod}`
      await recordActivity(request, {
        action: act,
        category: 'payment',
        summary,
        roomNumber: payment.roomNumber ?? null,
        amount: payment.amountReceived ?? null,
        billingMonth: payment.billingMonth ?? '',
      })
    }

    return NextResponse.json(
      { payment, bill, residentAdvanceBalance },
      { status: action === 'reverse' ? 200 : 201 },
    )
  } catch {
    return NextResponse.json(
      { error: 'Unable to process payment transaction.' },
      { status: 500 },
    )
  }
}

