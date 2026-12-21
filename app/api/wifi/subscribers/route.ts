import { NextResponse } from 'next/server'
import mongoose from 'mongoose'
import { recordActivity } from '@/lib/activity-log'
import { connectToDatabase } from '@/lib/mongodb'
import { WiFiSubscriber } from '@/models/wifi-subscriber'

const cleanString = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

function getFloorForRoom(roomNumber: number): number {
  if (roomNumber <= 5) return 1
  if (roomNumber <= 10) return 2
  if (roomNumber <= 15) return 3
  if (roomNumber <= 20) return 4
  return 5
}

export async function GET(request: Request) {
  try {
    await connectToDatabase()
    const url = new URL(request.url)
    const month =
      url.searchParams.get('month')?.trim() || new Date().toISOString().slice(0, 7)

    const raw = await WiFiSubscriber.find()
      .sort({ status: 1, roomNumber: 1, personName: 1 })
      .lean()

    let totalActiveUsers = 0
    let totalDevices = 0
    let totalMonthlyBilled = 0
    let totalCollected = 0
    let totalDue = 0

    const subscribers = raw.map((sub) => {
      const monthPayments = (sub.payments ?? []).filter(
        (p: { billingMonth: string }) => p.billingMonth === month,
      )
      const paidForMonth = monthPayments.reduce(
        (sum: number, p: { amount: number }) => sum + Number(p.amount ?? 0),
        0,
      )
      const expected = sub.status === 'active' ? Number(sub.monthlyCharge ?? 0) : 0
      const dueForMonth = Math.max(0, expected - paidForMonth)
      const paymentStatus: 'paid' | 'partial' | 'unpaid' =
        expected === 0 || dueForMonth === 0
          ? 'paid'
          : paidForMonth > 0
            ? 'partial'
            : 'unpaid'

      if (sub.status === 'active') {
        totalActiveUsers += 1
        totalDevices += Number(sub.deviceCount ?? 1)
        totalMonthlyBilled += expected
        totalCollected += paidForMonth
        totalDue += dueForMonth
      }

      return {
        _id: String(sub._id),
        roomNumber: sub.roomNumber,
        floor: sub.floor,
        personName: sub.personName,
        phone: sub.phone || '',
        monthlyCharge: Number(sub.monthlyCharge ?? 0),
        deviceCount: Number(sub.deviceCount ?? 1),
        devices: (sub.devices ?? []).map((d: { label?: string; macRef?: string }) => ({
          label: d.label || '',
          macRef: d.macRef || '',
        })),
        status: sub.status as 'active' | 'inactive',
        notes: sub.notes || '',
        paidForMonth,
        dueForMonth,
        paymentStatus,
        monthPayments,
      }
    })

    return NextResponse.json({
      month,
      summary: {
        totalActiveUsers,
        totalDevices,
        totalMonthlyBilled,
        totalCollected,
        totalDue,
      },
      subscribers,
    })
  } catch {
    return NextResponse.json(
      { error: 'Unable to load WiFi subscribers.' },
      { status: 500 },
    )
  }
}

export async function POST(request: Request) {
  try {
    await connectToDatabase()
    const body = await request.json()
    const action = cleanString(body.action) || 'add'

    if (action === 'add' || action === 'update') {
      const roomNumber = Number(body.roomNumber)
      const personName = cleanString(body.personName)
      const phone = cleanString(body.phone)
      const monthlyCharge = Number(body.monthlyCharge ?? 0)
      const deviceCount = Math.max(1, Math.floor(Number(body.deviceCount ?? 1)))
      const status: 'active' | 'inactive' =
        body.status === 'inactive' ? 'inactive' : 'active'
      const notes = cleanString(body.notes)

      if (!Number.isInteger(roomNumber) || roomNumber < 1 || roomNumber > 26) {
        return NextResponse.json({ error: 'Select a valid room (1–26).' }, { status: 400 })
      }
      if (personName.length < 2) {
        return NextResponse.json({ error: 'Person name is required.' }, { status: 400 })
      }
      if (!Number.isFinite(monthlyCharge) || monthlyCharge < 0) {
        return NextResponse.json({ error: 'Monthly charge must be 0 or more.' }, { status: 400 })
      }

      const rawDevices = Array.isArray(body.devices) ? body.devices : []
      const devices = rawDevices
        .slice(0, deviceCount)
        .map((d: { label?: unknown; macRef?: unknown }, idx: number) => ({
          label: cleanString(d?.label) || `Device ${idx + 1}`,
          macRef: cleanString(d?.macRef).toUpperCase(),
        }))
        .filter((d: { label: string; macRef: string }) => d.macRef.length > 0 || d.label.length > 0)

      const floor = getFloorForRoom(roomNumber)

      if (action === 'update') {
        const id = cleanString(body.id)
        if (!mongoose.isValidObjectId(id)) {
          return NextResponse.json({ error: 'Invalid WiFi user ID.' }, { status: 400 })
        }
        const sub = await WiFiSubscriber.findById(id)
        if (!sub) {
          return NextResponse.json({ error: 'WiFi user not found.' }, { status: 404 })
        }
        sub.roomNumber = roomNumber
        sub.floor = floor
        sub.personName = personName
        sub.phone = phone
        sub.monthlyCharge = monthlyCharge
        sub.deviceCount = deviceCount
        sub.devices = devices
        sub.status = status
        sub.notes = notes
        await sub.save()

        await recordActivity(request, {
          action: 'wifi_user_updated',
          category: 'wifi',
          summary: `Updated WiFi user ${personName} (Room ${roomNumber}) — ${deviceCount} device(s), ৳${monthlyCharge}/mo`,
          roomNumber,
          amount: monthlyCharge,
        })

        return NextResponse.json({ subscriber: sub })
      }

      const created = await WiFiSubscriber.create({
        roomNumber,
        floor,
        personName,
        phone,
        monthlyCharge,
        deviceCount,
        devices,
        status,
        notes,
        payments: [],
      })

      await recordActivity(request, {
        action: 'wifi_user_added',
        category: 'wifi',
        summary: `Added WiFi user ${personName} (Room ${roomNumber}) — ${deviceCount} device(s), ৳${monthlyCharge}/mo`,
        roomNumber,
        amount: monthlyCharge,
      })

      return NextResponse.json({ subscriber: created }, { status: 201 })
    }

    if (action === 'collect_payment') {
      const id = cleanString(body.id)
      const billingMonth =
        cleanString(body.billingMonth) || new Date().toISOString().slice(0, 7)
      const amount = Number(body.amount)
      const method = cleanString(body.method) || 'Cash'
      const paidDate =
        cleanString(body.paidDate) || new Date().toISOString().slice(0, 10)
      const notes = cleanString(body.notes)

      if (!mongoose.isValidObjectId(id)) {
        return NextResponse.json({ error: 'Invalid WiFi user ID.' }, { status: 400 })
      }
      if (!Number.isFinite(amount) || amount <= 0) {
        return NextResponse.json({ error: 'Enter a valid payment amount.' }, { status: 400 })
      }

      const sub = await WiFiSubscriber.findById(id)
      if (!sub) {
        return NextResponse.json({ error: 'WiFi user not found.' }, { status: 404 })
      }

      sub.payments.push({
        billingMonth,
        amount,
        paidDate,
        method,
        notes,
        recordedAt: new Date(),
      })
      await sub.save()

      await recordActivity(request, {
        action: 'wifi_payment_collected',
        category: 'wifi',
        summary: `Collected ৳${amount} WiFi bill from ${sub.personName} (Room ${sub.roomNumber}) for ${billingMonth} via ${method}`,
        roomNumber: sub.roomNumber,
        amount,
        billingMonth,
      })

      return NextResponse.json({ subscriber: sub }, { status: 201 })
    }

    if (action === 'delete') {
      const id = cleanString(body.id)
      if (!mongoose.isValidObjectId(id)) {
        return NextResponse.json({ error: 'Invalid WiFi user ID.' }, { status: 400 })
      }
      const deleted = await WiFiSubscriber.findByIdAndDelete(id)
      if (deleted) {
        await recordActivity(request, {
          action: 'wifi_user_removed',
          category: 'wifi',
          summary: `Removed WiFi user ${deleted.personName} (Room ${deleted.roomNumber})`,
          roomNumber: deleted.roomNumber,
        })
      }
      return NextResponse.json({ success: true })
    }

    return NextResponse.json({ error: 'Invalid action.' }, { status: 400 })
  } catch {
    return NextResponse.json(
      { error: 'Unable to process WiFi request.' },
      { status: 500 },
    )
  }
}
