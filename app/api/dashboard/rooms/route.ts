import { NextResponse } from 'next/server'
import { connectToDatabase } from '@/lib/mongodb'
import { ensureRoomsExist, Room } from '@/models/room'
import { Resident } from '@/models/resident'
import { ensureSubMetersExist, SubMeter } from '@/models/sub-meter'
import { MonthlySubMeterReading } from '@/models/monthly-sub-meter-reading'
import { MonthlyElectricityAllocation } from '@/models/monthly-electricity-allocation'
import { WiFiSubscriber } from '@/models/wifi-subscriber'
import { MonthlyBill } from '@/models/monthly-bill'
import { Payment } from '@/models/payment'
import { getPreviousBillingMonth, isValidBillingMonth } from '@/lib/electricity-calculations'
import { computeWiFiSubscriberLedger, type WiFiSubscriberLedgerInput } from '@/lib/wifi-billing'

const ceilTaka = (v: unknown) => {
  const n = Number(v ?? 0)
  return !Number.isFinite(n) || n <= 0 ? 0 : Math.ceil(n - 1e-9)
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url)
    const monthParam = url.searchParams.get('month')?.trim()
    const currentMonth = new Date().toISOString().slice(0, 7)

    await connectToDatabase()
    await Promise.all([ensureRoomsExist(), ensureSubMetersExist()])

    const billMonths = (await MonthlyBill.distinct('billingMonth')) as string[]
    let billingMonth: string
    if (monthParam && monthParam !== 'auto' && isValidBillingMonth(monthParam)) {
      billingMonth = monthParam
    } else {
      const sortedBillMonths = [...billMonths].filter(isValidBillingMonth).sort().reverse()
      billingMonth = sortedBillMonths[0] || getPreviousBillingMonth()
    }

    const [
      rooms,
      allResidents,
      subMeters,
      readings,
      priorReadings,
      allocations,
      wifiSubscribers,
      bills,
      readingMonths,
    ] = await Promise.all([
      Room.find().select('roomNumber floor status monthlyRent currentResident currentResidentNickname').sort({ roomNumber: 1 }).lean(),
      Resident.find()
        .select('fullName nickname en phone alternativePhone email nidNumber profilePhoto partnerName spouseName partnerPhone partnerNid permanentAddress nidFront nidBack moveInDate moveOutDate rentPaymentType advanceBalance securityDeposit monthlyRent roomId status')
        .sort({ createdAt: -1 })
        .lean(),
      SubMeter.find().select('roomId roomNumber meterNumber initialReading').sort({ roomNumber: 1 }).lean(),
      MonthlySubMeterReading.find({ billingMonth })
        .select('roomId previousReading currentReading consumption readingDate status')
        .lean(),
      MonthlySubMeterReading.aggregate([
        { $match: { billingMonth: { $lt: billingMonth } } },
        { $sort: { billingMonth: -1 } },
        { $group: { _id: '$roomId', roomId: { $first: '$roomId' }, currentReading: { $first: '$currentReading' } } },
      ]),
      MonthlyElectricityAllocation.find({ billingMonth })
        .select('roomId consumption mainMeterShare additionalCharge finalElectricityAmount status')
        .lean(),
      WiFiSubscriber.find({ status: 'active' })
        .select('roomNumber monthlyCharge deviceCount startMonth endMonth createdAt status chargeHistory payments adjustments')
        .lean(),
      MonthlyBill.find({ billingMonth }).select('-revisionHistory').lean(),
      MonthlySubMeterReading.distinct('billingMonth'),
    ])

    // Distinct billing months available for dropdown (always include previous & current month)
    const previousMonth = getPreviousBillingMonth()
    const allMonthsSet = new Set<string>([
      billingMonth,
      currentMonth,
      previousMonth,
      ...(readingMonths as string[]),
      ...(billMonths as string[]),
    ])
    const availableMonths = Array.from(allMonthsSet).sort().reverse()

    // Group active residents and past residents by roomId
    const residentByRoomId = new Map<string, (typeof allResidents)[number]>()
    const pastResidentsByRoomId = new Map<string, Array<(typeof allResidents)[number]>>()

    for (const r of allResidents) {
      if (!r.roomId) continue
      const roomIdStr = String(r.roomId)
      if (r.status === 'active') {
        residentByRoomId.set(roomIdStr, r)
      } else {
        const list = pastResidentsByRoomId.get(roomIdStr) || []
        list.push(r)
        pastResidentsByRoomId.set(roomIdStr, list)
      }
    }
    const subMeterByRoomId = new Map(subMeters.map((s) => [String(s.roomId), s]))
    const readingByRoomId = new Map(readings.map((r) => [String(r.roomId), r]))
    const allocByRoomId = new Map(allocations.map((a) => [String(a.roomId), a]))
    const wifiByRoomNumber = new Map<
      number,
      {
        subscriberId: string
        monthlyCharge: number
        previousDue: number
        paidThisMonth: number
        remainingDue: number
        deviceCount: number
        count: number
      }
    >()
    for (const sub of wifiSubscribers) {
      const state = computeWiFiSubscriberLedger(sub as unknown as WiFiSubscriberLedgerInput, billingMonth)
      const cur = wifiByRoomNumber.get(sub.roomNumber) ?? {
        subscriberId: String(sub._id),
        monthlyCharge: 0,
        previousDue: 0,
        paidThisMonth: 0,
        remainingDue: 0,
        deviceCount: 0,
        count: 0,
      }
      cur.monthlyCharge += ceilTaka(state.monthCharge || sub.monthlyCharge)
      cur.previousDue += ceilTaka(state.previousDue)
      cur.paidThisMonth += ceilTaka(state.paidForMonth)
      cur.remainingDue += ceilTaka(state.dueForMonth)
      cur.deviceCount += Number(sub.deviceCount ?? 1)
      cur.count += 1
      wifiByRoomNumber.set(sub.roomNumber, cur)
    }
    const billByRoomId = new Map(bills.map((b) => [String(b.roomId), b]))

    // Find latest prior reading for rooms that don't have a reading this month
    const latestPriorReadingByRoomId = new Map<string, number>()
    for (const pr of priorReadings) {
      const key = String(pr.roomId)
      if (!latestPriorReadingByRoomId.has(key)) {
        latestPriorReadingByRoomId.set(key, pr.currentReading)
      }
    }

    let totalBilled = 0
    let totalCollected = 0
    let totalDue = 0
    let totalUnits = 0
    let readingsCount = 0

    const roomSummaries = rooms.map((room) => {
      const roomIdStr = String(room._id)
      const resident = residentByRoomId.get(roomIdStr) || null
      const subMeter = subMeterByRoomId.get(roomIdStr) || null
      const reading = readingByRoomId.get(roomIdStr) || null
      const allocation = allocByRoomId.get(roomIdStr) || null
      const bill = billByRoomId.get(roomIdStr) || null

      const roomWifi = wifiByRoomNumber.get(room.roomNumber)
      const wifiInfo = roomWifi
        ? {
            hasConfig: true,
            subscriberId: roomWifi.subscriberId,
            status: 'active',
            monthlyCharge: roomWifi.monthlyCharge,
            previousDue: roomWifi.previousDue,
            paidThisMonth: roomWifi.paidThisMonth,
            remainingDue: roomWifi.remainingDue,
            deviceCount: roomWifi.deviceCount,
          }
        : null

      // Estimate or actual previous reading
      const initialReading = subMeter?.initialReading ?? 0
      const baselinePrevious = latestPriorReadingByRoomId.get(roomIdStr) ?? initialReading
      const effectivePreviousReading = reading ? reading.previousReading : baselinePrevious

      if (reading) {
        readingsCount++
        totalUnits += reading.consumption
      }

      if (bill) {
        totalBilled += bill.totalPayable
        totalCollected += bill.totalPaid
        totalDue += bill.remainingDue
      }

      return {
        _id: roomIdStr,
        roomNumber: room.roomNumber,
        floor: room.floor,
        status: resident ? 'occupied' : 'vacant',
        monthlyRent: resident?.monthlyRent ?? room.monthlyRent ?? null,
        resident: resident
          ? {
              _id: String(resident._id),
              fullName: resident.fullName,
              nickname: resident.nickname || '',
              en: resident.en || null,
              phone: resident.phone,
              email: resident.email,
              nidNumber: resident.nidNumber || '',
              photoUrl: resident.profilePhoto?.url || '',
              partnerName: resident.spouseName || resident.partnerName || '',
              partnerPhone: resident.alternativePhone || resident.partnerPhone || '',
              partnerNid: resident.partnerNid || '',
              permanentAddress: resident.permanentAddress || '',
              nidFrontUrl: resident.nidFront?.url || '',
              nidBackUrl: resident.nidBack?.url || '',
              moveInDate: resident.moveInDate || '',
              rentPaymentType: resident.rentPaymentType === 'postpaid' ? 'postpaid' : 'running',
              advanceBalance: Number(resident.advanceBalance ?? 0),
              securityDeposit: Number(resident.securityDeposit ?? 0),
              roomHistory: resident.roomHistory || [],
              status: resident.status,
            }
          : null,
        pastResidents: (pastResidentsByRoomId.get(roomIdStr) || []).map((pr) => ({
          _id: String(pr._id),
          fullName: pr.fullName,
          nickname: pr.nickname || '',
          en: pr.en || null,
          phone: pr.phone,
          nidNumber: pr.nidNumber || '',
          photoUrl: pr.profilePhoto?.url || '',
          partnerName: pr.partnerName || pr.spouseName || '',
          permanentAddress: pr.permanentAddress || '',
          moveInDate: pr.moveInDate || '',
          moveOutDate: pr.moveOutDate || '',
          status: pr.status,
        })),
        subMeter: subMeter
          ? {
              _id: String(subMeter._id),
              meterNumber: subMeter.meterNumber,
              initialReading: subMeter.initialReading,
            }
          : null,
        reading: reading
          ? {
              _id: String(reading._id),
              previousReading: reading.previousReading,
              currentReading: reading.currentReading,
              consumption: reading.consumption,
              readingDate: reading.readingDate,
              status: reading.status,
            }
          : null,
        baselinePreviousReading: effectivePreviousReading,
        electricityAllocation: allocation
          ? {
              status: allocation.status,
              mainMeterShare: ceilTaka(allocation.mainMeterShare),
              additionalCharge: ceilTaka(allocation.additionalCharge),
              finalElectricityAmount: ceilTaka(allocation.finalElectricityAmount),
            }
          : null,
        wifi: wifiInfo,
        bill: bill
          ? {
              _id: String(bill._id),
              billingMonth: bill.billingMonth,
              status: bill.status,
              monthlyRent: ceilTaka(bill.monthlyRent),
              rentPaymentType: bill.rentPaymentType === 'postpaid' ? 'postpaid' : 'running',
              rentForMonth: bill.rentForMonth || bill.billingMonth,
              rentPaid: ceilTaka(bill.rentPaid),
              electricityUnits: bill.electricityUnits,
              totalElectricity: ceilTaka(bill.totalElectricity),
              electricityPaid: ceilTaka(bill.electricityPaid),
              wifiCharge: ceilTaka(bill.wifiCharge),
              wifiPaid: ceilTaka(bill.wifiPaid),
              totalPayable: ceilTaka(bill.totalPayable),
              totalPaid: ceilTaka(bill.totalPaid),
              remainingDue: ceilTaka(bill.remainingDue),
              previousOutstanding: ceilTaka(bill.previousOutstanding),
              previousOutstandingPaid: ceilTaka(bill.previousOutstandingPaid),
              previousRentDue: ceilTaka(
                Array.isArray(bill.previousOutstandingBreakdown)
                  ? bill.previousOutstandingBreakdown.reduce(
                      (s: number, p: { unpaidRent?: number }) => s + Number(p.unpaidRent ?? 0),
                      0,
                    )
                  : 0,
              ),
              previousElectricityDue: ceilTaka(
                Array.isArray(bill.previousOutstandingBreakdown)
                  ? bill.previousOutstandingBreakdown.reduce(
                      (s: number, p: { unpaidElectricity?: number }) => s + Number(p.unpaidElectricity ?? 0),
                      0,
                    )
                  : 0,
              ),
            }
          : null,
      }
    })

    const occupiedCount = roomSummaries.filter((r) => r.status === 'occupied').length

    return NextResponse.json({
      billingMonth,
      availableMonths,
      summary: {
        totalRooms: rooms.length,
        occupiedCount,
        vacantCount: rooms.length - occupiedCount,
        readingsCount,
        totalBilled,
        totalCollected,
        totalDue,
        totalUnits,
      },
      rooms: roomSummaries,
    })
  } catch (error) {
    console.error('Dashboard rooms error:', error)
    return NextResponse.json(
      { error: 'Unable to load dashboard room summaries.' },
      { status: 500 },
    )
  }
}
