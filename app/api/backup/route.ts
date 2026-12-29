import { NextResponse } from 'next/server'
import { getRequestActor, recordActivity } from '@/lib/activity-log'
import { connectToDatabase } from '@/lib/mongodb'
import { MainMeter } from '@/models/main-meter'
import { MonthlyBill } from '@/models/monthly-bill'
import {
  MonthlyElectricityAllocation,
  MonthlyElectricityCycle,
} from '@/models/monthly-electricity-allocation'
import { MonthlyMainMeterBill } from '@/models/monthly-main-meter-bill'
import { MonthlySubMeterReading } from '@/models/monthly-sub-meter-reading'
import { Payment } from '@/models/payment'
import { Resident } from '@/models/resident'
import { Room } from '@/models/room'
import { SubMeter } from '@/models/sub-meter'
import { WiFiSubscriber } from '@/models/wifi-subscriber'

export async function GET(request: Request) {
  try {
    const actor = await getRequestActor(request)
    if (actor.role !== 'owner' && actor.role !== 'admin') {
      return NextResponse.json(
        { error: 'Only an owner account can download a full backup.' },
        { status: 403 },
      )
    }

    await connectToDatabase()

    const [
      rooms,
      residents,
      monthlyBills,
      payments,
      wifiSubscribers,
      mainMeters,
      subMeters,
      subMeterReadings,
      mainMeterBills,
      electricityCycles,
      electricityAllocations,
    ] = await Promise.all([
      Room.find().sort({ roomNumber: 1 }).lean(),
      Resident.find().sort({ createdAt: -1 }).lean(),
      MonthlyBill.find().sort({ billingMonth: -1, roomNumber: 1 }).lean(),
      Payment.find().sort({ paymentDate: -1, createdAt: -1 }).lean(),
      WiFiSubscriber.find().sort({ roomNumber: 1 }).lean(),
      MainMeter.find().sort({ meterNumber: 1 }).lean(),
      SubMeter.find().sort({ roomNumber: 1 }).lean(),
      MonthlySubMeterReading.find().sort({ billingMonth: -1, roomNumber: 1 }).lean(),
      MonthlyMainMeterBill.find().sort({ billingMonth: -1 }).lean(),
      MonthlyElectricityCycle.find().sort({ billingMonth: -1 }).lean(),
      MonthlyElectricityAllocation.find().sort({ billingMonth: -1, roomNumber: 1 }).lean(),
    ])

    const exportedAt = new Date().toISOString()
    const dateStamp = exportedAt.slice(0, 10)
    const payload = {
      app: 'Renters',
      exportedAt,
      counts: {
        rooms: rooms.length,
        residents: residents.length,
        monthlyBills: monthlyBills.length,
        payments: payments.length,
        wifiSubscribers: wifiSubscribers.length,
        mainMeters: mainMeters.length,
        subMeters: subMeters.length,
        subMeterReadings: subMeterReadings.length,
        mainMeterBills: mainMeterBills.length,
        electricityCycles: electricityCycles.length,
        electricityAllocations: electricityAllocations.length,
      },
      data: {
        rooms,
        residents,
        monthlyBills,
        payments,
        wifiSubscribers,
        mainMeters,
        subMeters,
        subMeterReadings,
        mainMeterBills,
        electricityCycles,
        electricityAllocations,
      },
    }

    await recordActivity(request, {
      actor,
      action: 'data_backup_exported',
      category: 'account',
      summary: `Exported full JSON backup (${residents.length} residents, ${monthlyBills.length} bills, ${payments.length} payments, ${wifiSubscribers.length} WiFi users)`,
    })

    return new Response(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="renters-backup-${dateStamp}.json"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch {
    return NextResponse.json(
      { error: 'Unable to export backup.' },
      { status: 500 },
    )
  }
}
