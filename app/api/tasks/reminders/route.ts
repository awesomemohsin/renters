import { NextResponse } from 'next/server'
import mongoose from 'mongoose'
import { recordActivity } from '@/lib/activity-log'
import { getPreviousBillingMonth } from '@/lib/electricity-calculations'
import { connectToDatabase } from '@/lib/mongodb'
import { MonthlySubMeterReading } from '@/models/monthly-sub-meter-reading'
import { Room } from '@/models/room'
import { WiFiSubscriber } from '@/models/wifi-subscriber'

function getBangladeshDateParts() {
  const bdNow = new Date(Date.now() + 6 * 60 * 60 * 1000)
  const year = bdNow.getUTCFullYear()
  const monthIndex = bdNow.getUTCMonth()
  const day = bdNow.getUTCDate()
  const hour = bdNow.getUTCHours()
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate()
  const currentMonth = `${year}-${String(monthIndex + 1).padStart(2, '0')}`
  const previousMonth = getPreviousBillingMonth(bdNow)
  return { year, monthIndex, day, hour, daysInMonth, currentMonth, previousMonth }
}

export function getNextNightReminderDate(): Date {
  const { year, monthIndex, day, hour } = getBangladeshDateParts()
  // Target 8:30 PM BD (14:30 UTC) — just before the 9:00 PM BD night cron
  // If it's before 8:00 PM BD, remind tonight; otherwise remind tomorrow night
  const targetDay = hour < 20 ? day : day + 1
  const utcMs = Date.UTC(year, monthIndex, targetDay, 20, 30, 0) - 6 * 60 * 60 * 1000
  return new Date(utcMs)
}

export async function GET() {
  try {
    await connectToDatabase()
    const now = new Date()
    const { day, daysInMonth, currentMonth, previousMonth } = getBangladeshDateParts()

    // 1. Pending WiFi router-disconnect confirmations whose remindAt is due
    const pendingWifi = await WiFiSubscriber.find({
      status: 'inactive',
      routerDisconnectStatus: 'pending',
      $or: [
        { routerDisconnectRemindAt: null },
        { routerDisconnectRemindAt: { $lte: now } },
      ],
    })
      .select('roomNumber personName devices routerDisconnectRemindAt')
      .sort({ roomNumber: 1 })
      .lean()

    const wifiDisconnectTasks = pendingWifi.map((sub) => ({
      subscriberId: String(sub._id),
      roomNumber: sub.roomNumber,
      personName: sub.personName,
      macRefs: (sub.devices ?? [])
        .map((d: { macRef?: string }) => d.macRef)
        .filter(Boolean) as string[],
    }))

    // 2. Month-end sub-meter reading task:
    //    - On exact last day of month (30 for 30-day months, 31 for 31-day months, 28/29 for Feb) -> check currentMonth
    //    - On days 1..10 of new month -> keep reminding for previousMonth until all occupied rooms are logged
    let subMeterTask: {
      billingMonth: string
      missing: number
      totalOccupied: number
    } | null = null

    let targetMeterMonth: string | null = null
    if (day === daysInMonth) {
      targetMeterMonth = currentMonth
    } else if (day >= 1 && day <= 10) {
      targetMeterMonth = previousMonth
    }

    if (targetMeterMonth) {
      const [occupiedCount, loggedCount] = await Promise.all([
        Room.countDocuments({ status: 'occupied' }),
        MonthlySubMeterReading.countDocuments({ billingMonth: targetMeterMonth }),
      ])
      const expected = occupiedCount > 0 ? occupiedCount : 26
      const missing = Math.max(0, expected - loggedCount)
      if (missing > 0) {
        subMeterTask = {
          billingMonth: targetMeterMonth,
          missing,
          totalOccupied: expected,
        }
      }
    }

    return NextResponse.json({
      wifiDisconnectTasks,
      subMeterTask,
    })
  } catch {
    return NextResponse.json(
      { error: 'Unable to load reminder tasks.' },
      { status: 500 },
    )
  }
}

export async function POST(request: Request) {
  try {
    await connectToDatabase()
    const body = await request.json()
    const action = typeof body.action === 'string' ? body.action.trim() : ''
    const subscriberId =
      typeof body.subscriberId === 'string' ? body.subscriberId.trim() : ''

    if (!mongoose.isValidObjectId(subscriberId)) {
      return NextResponse.json({ error: 'Invalid subscriber ID.' }, { status: 400 })
    }

    const sub = await WiFiSubscriber.findById(subscriberId)
    if (!sub) {
      return NextResponse.json({ error: 'WiFi subscriber not found.' }, { status: 404 })
    }

    if (action === 'confirm_wifi_disabled') {
      sub.routerDisconnectStatus = 'confirmed'
      sub.routerDisconnectRemindAt = null
      await sub.save()

      await recordActivity(request, {
        action: 'wifi_router_disconnect_confirmed',
        category: 'wifi',
        summary: `Confirmed router WiFi disabled for ${sub.personName} (Room ${sub.roomNumber})`,
        roomNumber: sub.roomNumber,
      })

      return NextResponse.json({ ok: true, status: 'confirmed' })
    }

    if (action === 'snooze_wifi_disabled') {
      const nextRemind = getNextNightReminderDate()
      sub.routerDisconnectStatus = 'pending'
      sub.routerDisconnectRemindAt = nextRemind
      await sub.save()

      return NextResponse.json({
        ok: true,
        status: 'snoozed',
        remindAt: nextRemind.toISOString(),
      })
    }

    return NextResponse.json({ error: 'Invalid action.' }, { status: 400 })
  } catch {
    return NextResponse.json(
      { error: 'Unable to update reminder task.' },
      { status: 500 },
    )
  }
}
