import { NextResponse } from 'next/server'
import mongoose from 'mongoose'
import { recordActivity } from '@/lib/activity-log'
import { getPreviousBillingMonth, isValidBillingMonth } from '@/lib/electricity-calculations'
import { connectToDatabase, isTransactionUnsupportedError } from '@/lib/mongodb'
import {
  computeBillCategoryState,
  ensureBillingCollectionsExist,
  getMonthlyBillingWorkspace,
  recalculateResidentBillChain,
  toPaisa,
  fromPaisa,
} from '@/lib/monthly-billing'
import { MonthlyBill } from '@/models/monthly-bill'
import {
  MonthlyElectricityAllocation,
  MonthlyElectricityCycle,
} from '@/models/monthly-electricity-allocation'
import { Payment } from '@/models/payment'
import { Resident } from '@/models/resident'
import { ensureRoomsExist } from '@/models/room'

export async function GET(request: Request) {
  try {
    const url = new URL(request.url)
    const monthParam = url.searchParams.get('month')?.trim()

    await connectToDatabase()
    await ensureRoomsExist()

    let billingMonth: string
    if (monthParam && monthParam !== 'auto') {
      if (!isValidBillingMonth(monthParam)) {
        return NextResponse.json(
          { error: 'Invalid billing month format. Expected YYYY-MM.' },
          { status: 400 },
        )
      }
      billingMonth = monthParam
    } else {
      const billMonths = (await MonthlyBill.distinct('billingMonth')) as string[]
      const sorted = [...billMonths].filter(isValidBillingMonth).sort().reverse()
      billingMonth = sorted[0] || getPreviousBillingMonth()
    }

    const workspace = await getMonthlyBillingWorkspace(billingMonth)
    return NextResponse.json(workspace)
  } catch {
    return NextResponse.json(
      { error: 'Unable to load monthly billing workspace.' },
      { status: 500 },
    )
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const billingMonth =
      typeof body.billingMonth === 'string' ? body.billingMonth.trim() : ''
    const allowUnfinalizedElectricity = Boolean(body.allowUnfinalizedElectricity)
    const targetResidentId =
      typeof body.residentId === 'string' && body.residentId.trim()
        ? body.residentId.trim()
        : null
    const rawOverrides = body.wifiCharges ?? body.wifiOverrides
    const wifiOverrides: Record<string, number> =
      rawOverrides && typeof rawOverrides === 'object'
        ? rawOverrides
        : {}

    if (!isValidBillingMonth(billingMonth)) {
      return NextResponse.json(
        { error: 'Invalid billing month format. Expected YYYY-MM.' },
        { status: 400 },
      )
    }

    await connectToDatabase()
    await ensureRoomsExist()
    await ensureBillingCollectionsExist()

    const session = await mongoose.startSession()
    let generatedCount = 0
    let skippedCount = 0

    try {
      await session.withTransaction(async () => {
        generatedCount = 0
        skippedCount = 0
        const residentQuery: Record<string, unknown> =
          targetResidentId && mongoose.isValidObjectId(targetResidentId)
            ? { _id: new mongoose.Types.ObjectId(targetResidentId) }
            : {
                $or: [
                  { status: 'active' },
                  { moveOutDate: { $gte: `${billingMonth}-01` } },
                ],
              }
        const activeResidents = await Resident.find(residentQuery)
          .populate('roomId')
          .session(session)
        const billQuery: Record<string, unknown> = { billingMonth }
        if (targetResidentId && mongoose.isValidObjectId(targetResidentId)) {
          billQuery.residentId = new mongoose.Types.ObjectId(targetResidentId)
        }
        const existingBills = await MonthlyBill.find(billQuery)
          .session(session)
          .lean()
        const electricityCycle = await MonthlyElectricityCycle.findOne({
          billingMonth,
        })
          .session(session)
          .lean()
        const allocations = await MonthlyElectricityAllocation.find({
          billingMonth,
        })
          .session(session)
          .lean()

        if (activeResidents.length === 0) {
          throw new Error('NO_ACTIVE_RESIDENTS')
        }

        const existingResidentIds = new Set(
          existingBills.map((b) => String(b.residentId)),
        )
        skippedCount = existingBills.length
        const residentsToGenerate = activeResidents.filter(
          (res: {
            _id: mongoose.Types.ObjectId
            moveInDate?: string
            moveOutDate?: string | null
          }) => {
            if (existingResidentIds.has(String(res._id))) return false
            const moveInMonth = (res.moveInDate || '').slice(0, 7)
            if (moveInMonth && moveInMonth > billingMonth) return false
            const moveOutMonth = (res.moveOutDate || '').slice(0, 7)
            if (moveOutMonth && moveOutMonth < billingMonth) return false
            return true
          },
        )

        if (residentsToGenerate.length === 0) {
          throw new Error('ALL_BILLS_ALREADY_EXIST')
        }

        const allocByRoomId = new Map(
          allocations.map((a) => [String(a.roomId), a]),
        )

        // Check for missing rooms or missing finalized electricity allocations
        const missingRoomNames: string[] = []
        const missingElecRooms: number[] = []

        for (const res of residentsToGenerate) {
          const roomObj = res.roomId as unknown as {
            _id: mongoose.Types.ObjectId
            roomNumber: number
            floor: number
          } | null
          if (!roomObj || !roomObj._id) {
            missingRoomNames.push(res.fullName)
            continue
          }
          const alloc = allocByRoomId.get(String(roomObj._id))
          if (!alloc || alloc.status !== 'finalized') {
            missingElecRooms.push(roomObj.roomNumber)
          }
        }

        if (missingRoomNames.length > 0) {
          throw new Error(`RESIDENT_MISSING_ROOM:${missingRoomNames.join(', ')}`)
        }

        if (
          (electricityCycle?.status !== 'finalized' ||
            missingElecRooms.length > 0) &&
          !allowUnfinalizedElectricity
        ) {
          const roomLabels = missingElecRooms
            .sort((a, b) => a - b)
            .map((n) => `Room ${String(n).padStart(2, '0')}`)
            .join(', ')
          throw new Error(
            `ELECTRICITY_NOT_FINALIZED:${roomLabels || 'All rooms'}`,
          )
        }

        for (const res of residentsToGenerate) {
          const roomObj = res.roomId as unknown as {
            _id: mongoose.Types.ObjectId
            roomNumber: number
            floor: number
          }
          let effectiveRoomId = roomObj?._id
          let effectiveRoomNumber = roomObj?.roomNumber ?? 0
          let effectiveFloor = roomObj?.floor ?? 0
          let effectiveRent = res.monthlyRent

          const history = (
            res as {
              roomHistory?: Array<{
                roomId: mongoose.Types.ObjectId
                roomNumber: number
                floor: number
                monthlyRent: number
                fromDate: string
                toDate?: string | null
              }>
            }
          ).roomHistory
          if (Array.isArray(history) && history.length > 0) {
            const matchingHistory = history.find((h) => {
              const fromMonth = (h.fromDate || '').slice(0, 7)
              const toMonth = h.toDate ? h.toDate.slice(0, 7) : '9999-12'
              return fromMonth <= billingMonth && toMonth >= billingMonth
            })
            if (matchingHistory) {
              effectiveRoomId = new mongoose.Types.ObjectId(
                String(matchingHistory.roomId),
              )
              effectiveRoomNumber = matchingHistory.roomNumber
              effectiveFloor = matchingHistory.floor
              effectiveRent = matchingHistory.monthlyRent
            }
          }

          const roomIdStr = String(effectiveRoomId)
          const resIdStr = String(res._id)
          const alloc = allocByRoomId.get(roomIdStr)

          const hasUsableAllocation = Boolean(
            alloc && (alloc.status === 'finalized' || allowUnfinalizedElectricity),
          )
          const electricityUnits = hasUsableAllocation ? (alloc?.consumption ?? 0) : 0
          const electricityMainMeterShare = hasUsableAllocation
            ? Math.ceil(Math.max(0, alloc?.mainMeterShare ?? 0) - 1e-9)
            : 0
          const electricityAdditionalCharge = hasUsableAllocation
            ? Math.ceil(Math.max(0, alloc?.additionalCharge ?? 0) - 1e-9)
            : 0
          const totalElectricity = hasUsableAllocation
            ? Math.ceil(Math.max(0, alloc?.finalElectricityAmount ?? 0) - 1e-9)
            : 0

          // WiFi is managed completely separately in the standalone WiFi module (/wifi)
          const wifiCharge = 0

          const rentPaymentType: 'running' | 'postpaid' =
            (res as { rentPaymentType?: string }).rentPaymentType === 'postpaid'
              ? 'postpaid'
              : 'running'

          // Determine which month's rent this bill covers
          const getPrevMonth = (ym: string) => {
            const [y, m] = ym.split('-').map(Number)
            const d = new Date(Date.UTC(y, m - 2, 1))
            return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
          }
          const rentForMonth =
            rentPaymentType === 'postpaid' ? getPrevMonth(billingMonth) : billingMonth

          // If resident pays after 1 month of stay (postpaid) and moved in this very month,
          // no rent is due yet on this month's bill (they pay next month after completing 1 month).
          const moveInMonth = (res.moveInDate || '').slice(0, 7)
          if (rentPaymentType === 'postpaid' && moveInMonth && moveInMonth >= billingMonth) {
            effectiveRent = 0
          }

          const [createdBill] = await MonthlyBill.create(
            [
              {
                billingMonth,
                residentId: res._id,
                roomId: effectiveRoomId,
                residentName: res.fullName,
                residentPhone: res.phone,
                roomNumber: effectiveRoomNumber,
                floor: effectiveFloor,
                monthlyRent: effectiveRent,
                rentPaymentType,
                rentForMonth,
                electricityAllocationId:
                  hasUsableAllocation && alloc ? alloc._id : null,
                electricityUnits,
                electricityMainMeterShare,
                electricityAdditionalCharge,
                totalElectricity,
                wifiCharge,
                additionalCharges: [],
                adjustments: [],
                generatedAt: new Date(),
              },
            ],
            { session },
          )

          await recalculateResidentBillChain(res._id, session)

          // Auto-deduct any recorded advance payment ONCE when the bill is generated
          const availAdvPaisa = toPaisa((res as { advanceBalance?: number }).advanceBalance ?? 0)
          if (availAdvPaisa > 0) {
            const freshBill = await MonthlyBill.findById(createdBill._id).session(session)
            if (freshBill && toPaisa(freshBill.remainingDue) > 0) {
              const applyTotalPaisa = Math.min(availAdvPaisa, toPaisa(freshBill.remainingDue))
              if (applyTotalPaisa > 0) {
                const catState = computeBillCategoryState(freshBill)
                let left = applyTotalPaisa

                // Priority: Electricity -> Previous Due -> Rent
                const elecApply = Math.min(left, toPaisa(catState.unpaidElectricity))
                freshBill.electricityPaid = fromPaisa(toPaisa(freshBill.electricityPaid) + elecApply)
                left -= elecApply

                let prevApply = 0
                const advAllocationDetails: {
                  targetBillId: mongoose.Types.ObjectId
                  billingMonth: string
                  category: 'rent' | 'electricity' | 'wifi' | 'other' | 'advance'
                  amount: number
                }[] = []
                if (elecApply > 0) {
                  advAllocationDetails.push({
                    targetBillId: freshBill._id,
                    billingMonth,
                    category: 'electricity',
                    amount: fromPaisa(elecApply),
                  })
                }
                if (left > 0 && toPaisa(freshBill.previousOutstanding) > 0) {
                  prevApply = Math.min(left, toPaisa(freshBill.previousOutstanding))
                  const priorBills = await MonthlyBill.find({
                    residentId: res._id,
                    billingMonth: { $lt: billingMonth },
                  })
                    .sort({ billingMonth: 1 })
                    .session(session)

                  let prevRem = prevApply
                  for (const pBill of priorBills) {
                    if (prevRem <= 0) break
                    const pState = computeBillCategoryState(pBill)
                    const pElec = Math.min(prevRem, toPaisa(pState.unpaidElectricity))
                    if (pElec > 0) {
                      pBill.electricityPaid = fromPaisa(toPaisa(pBill.electricityPaid) + pElec)
                      prevRem -= pElec
                      advAllocationDetails.push({
                        targetBillId: pBill._id,
                        billingMonth: pBill.billingMonth,
                        category: 'electricity',
                        amount: fromPaisa(pElec),
                      })
                    }
                    const pRent = Math.min(prevRem, toPaisa(pState.unpaidRent))
                    if (pRent > 0) {
                      pBill.rentPaid = fromPaisa(toPaisa(pBill.rentPaid) + pRent)
                      prevRem -= pRent
                      advAllocationDetails.push({
                        targetBillId: pBill._id,
                        billingMonth: pBill.billingMonth,
                        category: 'rent',
                        amount: fromPaisa(pRent),
                      })
                    }
                    await pBill.save({ session })
                  }
                  freshBill.previousOutstandingPaid = fromPaisa(
                    toPaisa(freshBill.previousOutstandingPaid ?? 0) + (prevApply - prevRem),
                  )
                  prevApply -= prevRem
                  left -= prevApply
                }

                const rentApply = Math.min(left, toPaisa(catState.unpaidRent))
                if (rentApply > 0) {
                  freshBill.rentPaid = fromPaisa(toPaisa(freshBill.rentPaid) + rentApply)
                  left -= rentApply
                  advAllocationDetails.push({
                    targetBillId: freshBill._id,
                    billingMonth,
                    category: 'rent',
                    amount: fromPaisa(rentApply),
                  })
                }

                const actualAppliedPaisa = applyTotalPaisa - left
                if (actualAppliedPaisa > 0) {
                  // Find original advance payment date for clear audit trail
                  const lastAdvPmt = await Payment.findOne({
                    residentId: res._id,
                    advanceAllocation: { $gt: 0 },
                    status: 'completed',
                  })
                    .sort({ paymentDate: -1, createdAt: -1 })
                    .session(session)
                    .lean()
                  const origDateLabel = lastAdvPmt?.paymentDate
                    ? ` (paid ${lastAdvPmt.paymentDate})`
                    : ''

                  ;(res as { advanceBalance?: number }).advanceBalance = fromPaisa(
                    Math.max(0, availAdvPaisa - actualAppliedPaisa),
                  )
                  await res.save({ session })

                  freshBill.advanceApplied = fromPaisa(
                    toPaisa(freshBill.advanceApplied ?? 0) + actualAppliedPaisa,
                  )
                  await freshBill.save({ session })

                  await Payment.create(
                    [
                      {
                        residentId: res._id,
                        roomId: effectiveRoomId,
                        billId: freshBill._id,
                        residentName: res.fullName,
                        roomNumber: effectiveRoomNumber,
                        billingMonth,
                        paymentDate: new Date().toISOString().slice(0, 10),
                        amountReceived: fromPaisa(actualAppliedPaisa),
                        paymentMethod: 'Advance Credit',
                        transactionReference: '',
                        notes: `Auto-adjusted advance payment${origDateLabel}`,
                        rentAllocation: fromPaisa(rentApply),
                        electricityAllocation: fromPaisa(elecApply),
                        wifiAllocation: 0,
                        otherAllocation: 0,
                        previousDueAllocation: fromPaisa(prevApply),
                        advanceAllocation: 0,
                        allocationDetails: advAllocationDetails,
                        status: 'completed',
                      },
                    ],
                    { session },
                  )

                  await recalculateResidentBillChain(res._id, session)
                }
              }
            }
          }

          generatedCount += 1
        }
      })
    } catch (error) {
      const msg = (error as Error).message
      if (msg === 'NO_ACTIVE_RESIDENTS') {
        return NextResponse.json(
          { error: 'No active residents found to generate monthly bills.' },
          { status: 400 },
        )
      }
      if (msg === 'ALL_BILLS_ALREADY_EXIST') {
        return NextResponse.json(
          {
            error: `Monthly bills for all active residents have already been generated for ${billingMonth}.`,
          },
          { status: 409 },
        )
      }
      if (msg === 'INVALID_WIFI_CHARGE') {
        return NextResponse.json(
          { error: 'WiFi charge must be a non-negative number.' },
          { status: 400 },
        )
      }
      if (msg.startsWith('RESIDENT_MISSING_ROOM:')) {
        const names = msg.split(':')[1]
        return NextResponse.json(
          {
            error: `Cannot generate bills because active resident(s) have no assigned room: ${names}.`,
          },
          { status: 400 },
        )
      }
      if (msg.startsWith('ELECTRICITY_NOT_FINALIZED:')) {
        const roomsList = msg.split(':')[1]
        return NextResponse.json(
          {
            error: `Electricity allocations for ${billingMonth} are not finalized (${roomsList}). Finalize electricity on the Utilities page first, or confirm generation without finalized electricity.`,
          },
          { status: 400 },
        )
      }
      if ((error as { code?: number }).code === 11000) {
        return NextResponse.json(
          { error: 'Duplicate monthly bill detected for this resident and month.' },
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

    const workspace = await getMonthlyBillingWorkspace(billingMonth)
    await recordActivity(request, {
      action: 'monthly_bills_generated',
      category: 'bill',
      summary: `Generated ${generatedCount} monthly bill(s) for ${billingMonth}`,
      billingMonth,
    })
    return NextResponse.json(
      { ...workspace, workspace, generatedCount, skippedCount },
      { status: 201 },
    )
  } catch {
    return NextResponse.json(
      { error: 'Unable to generate monthly bills.' },
      { status: 500 },
    )
  }
}

