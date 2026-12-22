import { NextResponse } from 'next/server'
import { getPreviousBillingMonth } from '@/lib/electricity-calculations'
import { connectToDatabase } from '@/lib/mongodb'
import { isWebPushConfigured, sendPushToSubscriptions, type PushPayload } from '@/lib/web-push'
import { computeWiFiSubscriberLedger } from '@/lib/wifi-billing'
import { MonthlyMainMeterBill } from '@/models/monthly-main-meter-bill'
import { MonthlySubMeterReading } from '@/models/monthly-sub-meter-reading'
import { PushSubscriptionModel } from '@/models/push-subscription'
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
  // Protect cron endpoint with CRON_SECRET when configured
  const secret = process.env.CRON_SECRET
  if (secret) {
    const authHeader = request.headers.get('authorization') || ''
    const url = new URL(request.url)
    const querySecret = url.searchParams.get('secret') || ''
    if (authHeader !== `Bearer ${secret}` && querySecret !== secret) {
      return NextResponse.json({ error: 'Unauthorized cron request.' }, { status: 401 })
    }
  }

  if (!isWebPushConfigured()) {
    return NextResponse.json({ skipped: true, reason: 'VAPID keys not configured' })
  }

  try {
    await connectToDatabase()
    const subs = await PushSubscriptionModel.find({ enabled: true }).lean()
    if (subs.length === 0) {
      return NextResponse.json({ ok: true, sent: 0, reason: 'No active push subscribers' })
    }

    const { day, daysInMonth, currentMonth, previousMonth } = getBangladeshDateParts()
    const reminders: PushPayload[] = []

    // 1. 30th / Last day of month (28/29/30/31): Log room sub-meter readings
    if (day === 30 || day === daysInMonth) {
      const loggedCount = await MonthlySubMeterReading.countDocuments({ billingMonth: currentMonth })
      const missing = Math.max(0, 26 - loggedCount)
      if (missing > 0) {
        reminders.push({
          title: 'সাব-মিটার রিডিং লগ করুন ⚡',
          body: `${currentMonth} মাসের ${missing}টি রুমের সাব-মিটার রিডিং এখনো বাকি আছে। ট্যাপ করে এন্ট্রি করুন।`,
          url: '/utilities',
          tag: `submeter-${currentMonth}-${day}`,
        })
      }
    }

    // 2. 12th – 15th of month: Collect Wi-Fi bills & rent
    if (day >= 12 && day <= 15) {
      const wifiSubs = await WiFiSubscriber.find({ status: 'active' }).lean()
      let unpaidWifiCount = 0
      for (const s of wifiSubs) {
        const ledger = computeWiFiSubscriberLedger(
          {
            monthlyCharge: Number(s.monthlyCharge ?? 0),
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

    // 3. 20th – 22nd of month: Record previous month's Main Meter bills & generate monthly bills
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
