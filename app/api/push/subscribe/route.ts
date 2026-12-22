import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { connectToDatabase } from '@/lib/mongodb'
import { SESSION_COOKIE_NAME, verifySessionToken } from '@/lib/session'
import { isWebPushConfigured, sendPushToSubscriptions } from '@/lib/web-push'
import { PushSubscriptionModel } from '@/models/push-subscription'

async function getSessionUsername(): Promise<string> {
  const cookieStore = await cookies()
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value
  const { valid, payload } = await verifySessionToken(token)
  return valid && payload?.username ? payload.username : 'owner'
}

export async function GET(request: Request) {
  try {
    await connectToDatabase()
    const url = new URL(request.url)
    const endpoint = url.searchParams.get('endpoint')?.trim() || ''

    const [totalCount, existing] = await Promise.all([
      PushSubscriptionModel.countDocuments({ enabled: true }),
      endpoint ? PushSubscriptionModel.findOne({ endpoint, enabled: true }).lean() : null,
    ])

    return NextResponse.json({
      configured: isWebPushConfigured(),
      publicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '',
      subscribed: Boolean(existing),
      subscriptionCount: totalCount,
    })
  } catch {
    return NextResponse.json({ error: 'Unable to check push status.' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  try {
    await connectToDatabase()
    const body = await request.json()
    const action = typeof body.action === 'string' ? body.action : 'subscribe'
    const username = await getSessionUsername()

    if (action === 'unsubscribe') {
      const endpoint = typeof body.endpoint === 'string' ? body.endpoint.trim() : ''
      if (endpoint) {
        await PushSubscriptionModel.deleteOne({ endpoint })
      }
      return NextResponse.json({ ok: true, subscribed: false })
    }

    if (action === 'test') {
      if (!isWebPushConfigured()) {
        return NextResponse.json({ error: 'Web Push VAPID keys are not configured.' }, { status: 400 })
      }
      const endpoint = typeof body.endpoint === 'string' ? body.endpoint.trim() : ''
      const query = endpoint ? { endpoint, enabled: true } : { username, enabled: true }
      const subs = await PushSubscriptionModel.find(query).lean()
      if (subs.length === 0) {
        return NextResponse.json({ error: 'Enable notifications on this device first.' }, { status: 400 })
      }
      const result = await sendPushToSubscriptions(
        subs as Array<{ _id: unknown; endpoint: string; keys: { p256dh: string; auth: string } }>,
        {
          title: 'Renters রিমাইন্ডার চালু আছে',
          body: 'প্রতি মাসের ১২-১৫ (ওয়াইফাই/ভাড়া), ২০-২২ (মেইন মিটার বিল) ও ৩০/৩১ তারিখে (সাব-মিটার রিডিং) নোটিফিকেশন পাবেন।',
          url: '/utilities',
          tag: 'renters-test',
        },
      )
      return NextResponse.json({ ok: true, ...result })
    }

    // Default: subscribe
    const sub = body.subscription
    if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) {
      return NextResponse.json({ error: 'Invalid push subscription payload.' }, { status: 400 })
    }

    await PushSubscriptionModel.findOneAndUpdate(
      { endpoint: String(sub.endpoint) },
      {
        $set: {
          endpoint: String(sub.endpoint),
          keys: {
            p256dh: String(sub.keys.p256dh),
            auth: String(sub.keys.auth),
          },
          username,
          userAgent: request.headers.get('user-agent') || '',
          enabled: true,
        },
      },
      { upsert: true, new: true },
    )

    return NextResponse.json({ ok: true, subscribed: true })
  } catch {
    return NextResponse.json({ error: 'Unable to save push subscription.' }, { status: 500 })
  }
}
