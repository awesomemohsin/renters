import { NextResponse } from 'next/server'
import { getPreviousBillingMonth } from '@/lib/electricity-calculations'
import { connectToDatabase } from '@/lib/mongodb'
import { isWebPushConfigured, sendPushToSubscriptions, type PushPayload } from '@/lib/web-push'
import { computeWiFiSubscriberLedger } from '@/lib/wifi-billing'
import { MonthlyMainMeterBill } from '@/models/monthly-main-meter-bill'
import { MonthlySubMeterReading } from '@/models/monthly-sub-meter-reading'
import { PushSubscriptionModel } from '@/models/push-subscription'
import { Room } from '@/models/room'
import { WiFiSubscriber } from '@/models/wifi-subscriber'

function getBangladeshDateParts() {
  // Bangladesh Standard Time = UTC+6
  const bdNow = new Date(Date.now() + 6 * 60 * 60 * 1000)
  const year = bdNow.getUTCFullYear()
  const monthIndex = bdNow.getUTCMonth() // 0..11
  const day = bdNow.getUTCDate()
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate()
  const currentMonth = `${year}-${String(monthIndex + 1).padStart(2, '0')}`
  const previousMonth = getPreviousBillingMonth(bdNow)
  return { year, day, daysInMonth, currentMonth, previousMonth }
}

export async function GET(request: Request) {
  // Protect cron endpoint with CRON_SECRET (fail closed in production if unset)
  const secret = process.env.CRON_SECRET?.trim()
  const url = new URL(request.url)
  if (!secret && process.env.NODE_ENV === 'production') {
    return NextResponse.json({ error: 'CRON_SECRET is not configured.' }, { status: 500 })
  }
  if (secret) {
    const authHeader = request.headers.get('authorization') || ''
    const querySecret = url.searchParams.get('secret') || ''
    if (authHeader !== `Bearer ${secret}` && querySecret !== secret) {
      return NextResponse.json({ error: 'Unauthorized cron request.' }, { status: 401 })
    }
  }

  if (!isWebPushConfigured()) {
    return NextResponse.json({ skipped: true, reason: 'VAPID keys not configured' })
  }

  const slot = url.searchParams.get('slot') || 'all' // 'morning' | 'night' | 'all'

  try {
    await connectToDatabase()
    const subs = await PushSubscriptionModel.find({ enabled: true }).lean()
    if (subs.length === 0) {
      return NextResponse.json({ ok: true, sent: 0, reason: 'No active push subscribers' })
    }

    const now = new Date()
    const { day, daysInMonth, currentMonth, previousMonth } = getBangladeshDateParts()
    const reminders: PushPayload[] = []

    // 1. Sub-meter unit entry reminder:
    //    - Exact last day of month (30 for 30-day months, 31 for 31-day months, 28/29 for Feb) for currentMonth
    //    - Days 1..10 of next month for previousMonth — keeps reminding until all occupied rooms are logged!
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
        reminders.push({
          title: 'সাব-মিটার ইউনিট এন্ট্রি করুন ⚡',
          body: `${targetMeterMonth} মাসের ${missing}টি রুমের সাব-মিটার ইউনিট এখনো এন্ট্রি করা হয়নি। সম্পন্ন না হওয়া পর্যন্ত রিমাইন্ডার আসবে।`,
          url: '/utilities',
          tag: `submeter-${targetMeterMonth}-${day}-${slot}`,
        })
      }
    }

    // 2. Pending WiFi Router-Disconnect Confirmation Tasks (runs on night slot & all):
    //    Asks if the user actually disabled that person's WiFi on the router; stops once confirmed.
    if (slot === 'night' || slot === 'all') {
      const pendingDisconnects = await WiFiSubscriber.find({
        status: 'inactive',
        routerDisconnectStatus: 'pending',
        $or: [
          { routerDisconnectRemindAt: null },
          { routerDisconnectRemindAt: { $lte: now } },
        ],
      })
        .select('roomNumber personName devices')
        .lean()

      for (const w of pendingDisconnects) {
        const macs = (w.devices ?? [])
          .map((d: { macRef?: string }) => d.macRef)
          .filter(Boolean)
          .join(', ')
        const roomLabel = String(w.roomNumber).padStart(2, '0')
        reminders.push({
          title: `ওয়াইফাই বন্ধ করেছেন? (রুম ${roomLabel}) 📶`,
          body: `${w.personName}-এর ওয়াইফাই কি রাউটার থেকে বন্ধ করা হয়েছে?${macs ? ` MAC: ${macs}` : ''}`,
          url: '/wifi',
          tag: `wifi-disconnect-${String(w._id)}`,
          actions: [
            { action: 'wifi_confirmed', title: '✓ বন্ধ করেছি' },
            { action: 'wifi_later', title: '⏰ পরে মনে করান' },
          ],
          meta: {
            subscriberId: String(w._id),
          },
        })
      }
    }

    // 3. Morning-only recurring billing reminders
    if (slot === 'morning' || slot === 'all') {
      // 12th – 15th of month: Collect Wi-Fi bills & rent
      if (day >= 12 && day <= 15) {
        const wifiSubs = await WiFiSubscriber.find({ status: 'active' }).lean()
        let unpaidWifiCount = 0
        for (const s of wifiSubs) {
          const ledger = computeWiFiSubscriberLedger(
            {
              monthlyCharge: Number(s.monthlyCharge ?? 0),
              initialDue: Number((s as { initialDue?: number }).initialDue ?? 0),
              status: s.status as 'active' | 'inactive',
              startMonth: (s as { startMonth?: string | null }).startMonth ?? null,
              endMonth: (s as { endMonth?: string | null }).endMonth ?? null,
              createdAt: s.createdAt as Date | string | undefined,
              chargeHistory: (s as { chargeHistory?: { fromMonth: string; monthlyCharge: number }[] }).chargeHistory ?? [],
              payments: (s.payments ?? []) as { billingMonth: string; amount: number; paidDate: string; method: string }[],
              adjustments: (s as { adjustments?: { billingMonth: string; amount: number; date: string; notes?: string }[] }).adjustments ?? [],
            },
            currentMonth,
          )
          if (ledger.dueForMonth > 0) unpaidWifiCount += 1
        }
        reminders.push({
          title: 'ওয়াইফাই ও ভাড়া বিল কালেক্ট করুন 📶',
          body:
            unpaidWifiCount > 0
              ? `${currentMonth} মাসের ${unpaidWifiCount} জন ওয়াইফাই ইউজারের বিল বাকি আছে। কালেক্ট করতে ট্যাপ করুন।`
              : `${currentMonth} মাসের ওয়াইফাই ও বাড়ি ভাড়া কালেকশন চেক করুন।`,
          url: '/wifi',
          tag: `wifi-${currentMonth}-${day}`,
        })
      }

      // 20th – 22nd of month: Record previous month's Main Meter bills
      if (day >= 20 && day <= 22) {
        const loggedMainBills = await MonthlyMainMeterBill.countDocuments({ billingMonth: previousMonth })
        const missingMain = Math.max(0, 13 - loggedMainBills)
        if (missingMain > 0) {
          reminders.push({
            title: 'মেইন মিটারের বিল দিন ⚡',
            body: `${previousMonth} মাসের ${missingMain}টি মেইন মিটারের বিল এখনো এন্ট্রি করা হয়নি। ট্যাপ করে লগ করুন।`,
            url: '/utilities',
            tag: `mainbill-${previousMonth}-${day}`,
          })
        }
      }
    }

    const results = []
    for (const payload of reminders) {
      const res = await sendPushToSubscriptions(
        subs as Array<{ _id: unknown; endpoint: string; keys: { p256dh: string; auth: string } }>,
        payload,
      )
      results.push({ tag: payload.tag, ...res })
    }

    return NextResponse.json({
      ok: true,
      slot,
      bdDate: { currentMonth, day, daysInMonth },
      remindersTriggered: reminders.length,
      results,
    })
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Cron reminder failed.' },
      { status: 500 },
    )
  }
}
