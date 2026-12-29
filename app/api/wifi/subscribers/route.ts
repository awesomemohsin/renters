import { NextResponse } from 'next/server'
import mongoose from 'mongoose'
import { recordActivity } from '@/lib/activity-log'
import { connectToDatabase } from '@/lib/mongodb'
import { computeWiFiSubscriberLedger, nextMonthStr, prevMonthStr } from '@/lib/wifi-billing'
import { Resident } from '@/models/resident'
import { Room } from '@/models/room'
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

    const [raw, activeResidents, allRooms] = await Promise.all([
      WiFiSubscriber.find()
        .sort({ status: 1, roomNumber: 1, personName: 1 })
        .lean(),
      Resident.find({ status: 'active', roomId: { $ne: null } })
        .populate('roomId', 'roomNumber')
        .select('fullName nickname phone roomId profilePhoto')
        .lean(),
      Room.find().select('roomNumber floor').lean(),
    ])

    const roomFloorMap = new Map<number, number>(
      allRooms.map((r) => [Number(r.roomNumber), Number(r.floor)]),
    )

    const roomResidents: Record<
      string,
      { fullName: string; nickname: string; phone: string; profilePhotoUrl: string | null }
    > = {}
    for (const res of activeResidents) {
      const rm = (res.roomId as { roomNumber?: number } | null)?.roomNumber
      if (rm) {
        const photoUrl = (res.profilePhoto as { url?: string | null } | null)?.url || null
        roomResidents[String(rm)] = {
          fullName: res.fullName || '',
          nickname: res.nickname || '',
          phone: res.phone || '',
          profilePhotoUrl: photoUrl,
        }
      }
    }

    let totalActiveUsers = 0
    let totalDevices = 0
    let totalMonthlyBilled = 0
    let totalCollected = 0
    let totalDue = 0

    const subscribers = raw.map((sub) => {
      const ledger = computeWiFiSubscriberLedger(
        {
          monthlyCharge: Number(sub.monthlyCharge ?? 0),
          initialDue: Number((sub as { initialDue?: number }).initialDue ?? 0),
          status: sub.status as 'active' | 'inactive',
          startMonth: (sub as { startMonth?: string | null }).startMonth ?? null,
          endMonth: (sub as { endMonth?: string | null }).endMonth ?? null,
          createdAt: sub.createdAt as Date | string | undefined,
          chargeHistory: (sub as { chargeHistory?: { fromMonth: string; monthlyCharge: number }[] }).chargeHistory ?? [],
          payments: sub.payments ?? [],
          adjustments: (sub as { adjustments?: { billingMonth: string; amount: number; date: string; notes?: string }[] }).adjustments ?? [],
        },
        month,
      )

      const monthPayments = (sub.payments ?? []).filter(
        (p: { billingMonth: string }) => p.billingMonth === month,
      )

      if (sub.status === 'active') {
        totalActiveUsers += 1
        totalDevices += Number(sub.deviceCount ?? 1)
      }
      totalMonthlyBilled += ledger.monthCharge
      totalCollected += ledger.paidForMonth
      totalDue += ledger.dueForMonth

      return {
        _id: String(sub._id),
        roomNumber: sub.roomNumber,
        floor: roomFloorMap.get(sub.roomNumber) ?? sub.floor,
        personName: sub.personName,
        phone: sub.phone || '',
        profilePhotoUrl: roomResidents[String(sub.roomNumber)]?.profilePhotoUrl ?? null,
        monthlyCharge: ledger.monthCharge || Number(sub.monthlyCharge ?? 0),
        currentPlanCharge: Number(sub.monthlyCharge ?? 0),
        initialDue: Number((sub as { initialDue?: number }).initialDue ?? 0),
        startMonth: (sub as { startMonth?: string | null }).startMonth ?? null,
        endMonth: (sub as { endMonth?: string | null }).endMonth ?? null,
        deviceCount: Number(sub.deviceCount ?? 1),
        devices: (sub.devices ?? []).map((d: { label?: string; macRef?: string }) => ({
          label: d.label || '',
          macRef: d.macRef || '',
        })),
        status: sub.status as 'active' | 'inactive',
        routerDisconnectStatus:
          ((sub as { routerDisconnectStatus?: string }).routerDisconnectStatus as
            | 'none'
            | 'pending'
            | 'confirmed') || 'none',
        routerDisconnectRemindAt:
          (sub as { routerDisconnectRemindAt?: Date | string | null }).routerDisconnectRemindAt ?? null,
        notes: sub.notes || '',
        previousDue: ledger.previousDue,
        previousAdvance: ledger.previousAdvance,
        monthCharge: ledger.monthCharge,
        totalPayable: ledger.totalPayable,
        paidForMonth: ledger.paidForMonth,
        adjustedForMonth: ledger.adjustedForMonth,
        dueForMonth: ledger.dueForMonth,
        paymentStatus: ledger.paymentStatus,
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
      roomResidents,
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
      const initialDue = Math.max(0, Number(body.initialDue ?? 0) || 0)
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

      const roomDoc = await Room.findOne({ roomNumber }).select('floor').lean()
      const floor = roomDoc?.floor ?? getFloorForRoom(roomNumber)

      if (action === 'update') {
        const id = cleanString(body.id)
        if (!mongoose.isValidObjectId(id)) {
          return NextResponse.json({ error: 'Invalid WiFi user ID.' }, { status: 400 })
        }
        const sub = await WiFiSubscriber.findById(id)
        if (!sub) {
          return NextResponse.json({ error: 'WiFi user not found.' }, { status: 404 })
        }
        const effectiveMonth =
          cleanString(body.effectiveMonth) || new Date().toISOString().slice(0, 7)

        // Preserve historical rate before applying new monthlyCharge from effectiveMonth forward
        const existingStart =
          sub.startMonth ||
          (sub.createdAt ? new Date(sub.createdAt).toISOString().slice(0, 7) : effectiveMonth)
        if (!sub.startMonth) sub.startMonth = existingStart
        if (!Array.isArray(sub.chargeHistory) || sub.chargeHistory.length === 0) {
          sub.chargeHistory = [
            { fromMonth: existingStart, monthlyCharge: Number(sub.monthlyCharge ?? 0) },
          ]
        }
        // Always upsert effectiveMonth rate in chargeHistory (so changing timing from next month -> this month also works cleanly)
        const sortedHist = [...sub.chargeHistory].sort((a: { fromMonth: string }, b: { fromMonth: string }) =>
          a.fromMonth.localeCompare(b.fromMonth),
        )
        const existingAtOrBefore = sortedHist
          .filter((h: { fromMonth: string }) => h.fromMonth <= effectiveMonth)
          .pop()
        const currentEffectiveRate = existingAtOrBefore
          ? Number(existingAtOrBefore.monthlyCharge)
          : Number(sub.monthlyCharge ?? 0)

        if (currentEffectiveRate !== monthlyCharge || body.forceEffectiveMonth) {
          // Drop any future overrides after effectiveMonth so the new rate cleanly applies forward
          sub.chargeHistory = sub.chargeHistory.filter(
            (h: { fromMonth: string }) => h.fromMonth <= effectiveMonth,
          )
          const idx = sub.chargeHistory.findIndex(
            (h: { fromMonth: string }) => h.fromMonth === effectiveMonth,
          )
          if (idx >= 0) {
            sub.chargeHistory[idx].monthlyCharge = monthlyCharge
          } else {
            sub.chargeHistory.push({ fromMonth: effectiveMonth, monthlyCharge })
          }
        }

        // Discontinuation handling: stop future billing after effectiveMonth, preserve past dues
        if (sub.status === 'active' && status === 'inactive') {
          sub.endMonth = cleanString(body.endMonth) || effectiveMonth
        } else if (status === 'active') {
          sub.endMonth = null
        }

        sub.roomNumber = roomNumber
        sub.floor = floor
        sub.personName = personName
        sub.phone = phone
        sub.monthlyCharge = monthlyCharge
        if (body.initialDue !== undefined) {
          sub.initialDue = initialDue
        }
        sub.deviceCount = deviceCount
        sub.devices = devices
        sub.status = status
        sub.notes = notes
        await sub.save()

        await recordActivity(request, {
          action: 'wifi_user_updated',
          category: 'wifi',
          summary: `Updated WiFi user ${personName} (Room ${roomNumber}) — ${deviceCount} device(s), ৳${monthlyCharge}/mo (effective ${effectiveMonth})`,
          roomNumber,
          amount: monthlyCharge,
        })

        return NextResponse.json({ subscriber: sub })
      }

      const existingActiveForRoom = await WiFiSubscriber.findOne({
        roomNumber,
        status: 'active',
      })
        .select('personName')
        .lean()
      if (existingActiveForRoom) {
        return NextResponse.json(
          {
            error: `Room ${String(roomNumber).padStart(2, '0')} already has an active WiFi user (${existingActiveForRoom.personName}). Edit it to add more devices.`,
          },
          { status: 409 },
        )
      }

      const startMonth =
        cleanString(body.startMonth) ||
        cleanString(body.effectiveMonth) ||
        new Date().toISOString().slice(0, 7)

      const created = await WiFiSubscriber.create({
        roomNumber,
        floor,
        personName,
        phone,
        monthlyCharge,
        initialDue,
        startMonth,
        endMonth: status === 'inactive' ? startMonth : null,
        chargeHistory: [{ fromMonth: startMonth, monthlyCharge }],
        deviceCount,
        devices,
        status,
        notes,
        payments: [],
        adjustments: [],
      })

      await recordActivity(request, {
        action: 'wifi_user_added',
        category: 'wifi',
        summary: `Added WiFi user ${personName} (Room ${roomNumber}) — ${deviceCount} device(s), ৳${monthlyCharge}/mo${initialDue > 0 ? `, prev due ৳${initialDue}` : ''}`,
        roomNumber,
        amount: monthlyCharge,
      })

      return NextResponse.json({ subscriber: created }, { status: 201 })
    }

    if (action === 'disable') {
      const id = cleanString(body.id)
      const billingMonth =
        cleanString(body.billingMonth) || new Date().toISOString().slice(0, 7)
      const includeCurrentMonth = Boolean(body.includeCurrentMonth)

      if (!mongoose.isValidObjectId(id)) {
        return NextResponse.json({ error: 'Invalid WiFi user ID.' }, { status: 400 })
      }
      const sub = await WiFiSubscriber.findById(id)
      if (!sub) {
        return NextResponse.json({ error: 'WiFi user not found.' }, { status: 404 })
      }

      const existingStart =
        sub.startMonth ||
        (sub.createdAt ? new Date(sub.createdAt).toISOString().slice(0, 7) : billingMonth)
      if (!sub.startMonth) sub.startMonth = existingStart
      if (!Array.isArray(sub.chargeHistory) || sub.chargeHistory.length === 0) {
        sub.chargeHistory = [
          { fromMonth: existingStart, monthlyCharge: Number(sub.monthlyCharge ?? 0) },
        ]
      }

      sub.status = 'inactive'
      sub.endMonth = includeCurrentMonth ? billingMonth : prevMonthStr(billingMonth)
      sub.routerDisconnectStatus = 'pending'
      sub.routerDisconnectRemindAt = new Date()
      await sub.save()

      await recordActivity(request, {
        action: 'wifi_user_disabled',
        category: 'wifi',
        summary: `Disabled WiFi for ${sub.personName} (Room ${sub.roomNumber}) — ${
          includeCurrentMonth ? `included ${billingMonth} bill` : `skipped ${billingMonth} bill`
        }`,
        roomNumber: sub.roomNumber,
        billingMonth,
      })

      return NextResponse.json({ subscriber: sub })
    }

    if (action === 'enable') {
      const id = cleanString(body.id)
      const billingMonth =
        cleanString(body.billingMonth) || new Date().toISOString().slice(0, 7)

      if (!mongoose.isValidObjectId(id)) {
        return NextResponse.json({ error: 'Invalid WiFi user ID.' }, { status: 400 })
      }
      const sub = await WiFiSubscriber.findById(id)
      if (!sub) {
        return NextResponse.json({ error: 'WiFi user not found.' }, { status: 404 })
      }

      const existingStart =
        sub.startMonth ||
        (sub.createdAt ? new Date(sub.createdAt).toISOString().slice(0, 7) : billingMonth)
      if (!sub.startMonth) sub.startMonth = existingStart
      if (!Array.isArray(sub.chargeHistory) || sub.chargeHistory.length === 0) {
        sub.chargeHistory = [
          { fromMonth: existingStart, monthlyCharge: Number(sub.monthlyCharge ?? 0) },
        ]
      }

      // If there were disabled months between previous endMonth and billingMonth, keep gap months at ৳0
      if (sub.endMonth) {
        const gapStart = nextMonthStr(sub.endMonth)
        if (gapStart < billingMonth) {
          const gapIdx = sub.chargeHistory.findIndex(
            (h: { fromMonth: string }) => h.fromMonth === gapStart,
          )
          if (gapIdx >= 0) {
            sub.chargeHistory[gapIdx].monthlyCharge = 0
          } else {
            sub.chargeHistory.push({ fromMonth: gapStart, monthlyCharge: 0 })
          }
          const resumeIdx = sub.chargeHistory.findIndex(
            (h: { fromMonth: string }) => h.fromMonth === billingMonth,
          )
          if (resumeIdx >= 0) {
            sub.chargeHistory[resumeIdx].monthlyCharge = Number(sub.monthlyCharge ?? 0)
          } else {
            sub.chargeHistory.push({
              fromMonth: billingMonth,
              monthlyCharge: Number(sub.monthlyCharge ?? 0),
            })
          }
        }
      }

      sub.status = 'active'
      sub.endMonth = null
      sub.routerDisconnectStatus = 'none'
      sub.routerDisconnectRemindAt = null
      await sub.save()

      await recordActivity(request, {
        action: 'wifi_user_enabled',
        category: 'wifi',
        summary: `Re-enabled WiFi for ${sub.personName} (Room ${sub.roomNumber}) from ${billingMonth}`,
        roomNumber: sub.roomNumber,
        billingMonth,
      })

      return NextResponse.json({ subscriber: sub })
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

      // Support Due (default) vs Adjustment (discount write-off) on partial WiFi payments
      const remainingAction: 'due' | 'adjustment' =
        body.remainingAction === 'adjustment' ? 'adjustment' : 'due'
      let adjustedDiscount = 0

      if (remainingAction === 'adjustment') {
        const postLedger = computeWiFiSubscriberLedger(
          {
            monthlyCharge: Number(sub.monthlyCharge ?? 0),
            initialDue: Number((sub as { initialDue?: number }).initialDue ?? 0),
            status: sub.status as 'active' | 'inactive',
            startMonth: sub.startMonth ?? null,
            endMonth: sub.endMonth ?? null,
            createdAt: sub.createdAt,
            chargeHistory: sub.chargeHistory ?? [],
            payments: sub.payments ?? [],
            adjustments: sub.adjustments ?? [],
          },
          billingMonth,
        )
        if (postLedger.dueForMonth > 0) {
          adjustedDiscount = postLedger.dueForMonth
          sub.adjustments.push({
            billingMonth,
            amount: adjustedDiscount,
            date: paidDate,
            notes: notes || `WiFi discount adjustment of ৳${adjustedDiscount}`,
            recordedAt: new Date(),
          })
        }
      }

      await sub.save()

      await recordActivity(request, {
        action: 'wifi_payment_collected',
        category: 'wifi',
        summary: `Collected ৳${amount} WiFi bill from ${sub.personName} (Room ${sub.roomNumber}) for ${billingMonth} via ${method}${adjustedDiscount > 0 ? ` + ৳${adjustedDiscount} discount adjustment` : ''}`,
        roomNumber: sub.roomNumber,
        amount,
        billingMonth,
      })

      return NextResponse.json({ subscriber: sub }, { status: 201 })
    }

    if (action === 'reverse_payment') {
      const id = cleanString(body.id)
      const paymentId = cleanString(body.paymentId)
      if (!mongoose.isValidObjectId(id) || !mongoose.isValidObjectId(paymentId)) {
        return NextResponse.json({ error: 'Invalid WiFi user or payment ID.' }, { status: 400 })
      }
      const sub = await WiFiSubscriber.findById(id)
      if (!sub) {
        return NextResponse.json({ error: 'WiFi user not found.' }, { status: 404 })
      }
      const targetPay = sub.payments.id(paymentId)
      if (!targetPay) {
        return NextResponse.json({ error: 'Payment record not found.' }, { status: 404 })
      }
      const removedAmount = Number(targetPay.amount ?? 0)
      const removedMonth = targetPay.billingMonth
      sub.payments.pull(paymentId)
      await sub.save()

      await recordActivity(request, {
        action: 'wifi_payment_reversed',
        category: 'wifi',
        summary: `Reversed ৳${removedAmount} WiFi payment for ${sub.personName} (Room ${sub.roomNumber}, ${removedMonth})`,
        roomNumber: sub.roomNumber,
        amount: removedAmount,
        billingMonth: removedMonth,
      })

      return NextResponse.json({ subscriber: sub })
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
