import * as webpush from 'web-push'
import { PushSubscriptionModel } from '@/models/push-subscription'

export type PushActionButton = {
  action: string
  title: string
}

export type PushPayload = {
  title: string
  body: string
  url?: string
  tag?: string
  actions?: PushActionButton[]
  meta?: Record<string, string>
}

let vapidConfigured = false

export function isWebPushConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY &&
      process.env.VAPID_PRIVATE_KEY,
  )
}

function ensureVapid() {
  if (vapidConfigured) return
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  const privateKey = process.env.VAPID_PRIVATE_KEY
  const subject = process.env.VAPID_SUBJECT || 'mailto:mohsindude5@gmail.com'
  if (publicKey && privateKey) {
    webpush.setVapidDetails(subject, publicKey, privateKey)
    vapidConfigured = true
  }
}

export async function sendPushToSubscriptions(
  subscriptions: Array<{ _id: unknown; endpoint: string; keys: { p256dh: string; auth: string } }>,
  payload: PushPayload,
) {
  if (!isWebPushConfigured() || subscriptions.length === 0) {
    return { sent: 0, failed: 0, removed: 0 }
  }
  ensureVapid()

  const body = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url || '/',
    tag: payload.tag || 'renters-reminder',
    icon: '/logo.png',
    badge: '/logo.png',
    ...(payload.actions ? { actions: payload.actions } : {}),
    ...(payload.meta ? { meta: payload.meta } : {}),
  })

  let sent = 0
  let failed = 0
  let removed = 0

  await Promise.all(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth },
          },
          body,
        )
        sent += 1
      } catch (err: unknown) {
        const statusCode = (err as { statusCode?: number })?.statusCode
        if (statusCode === 404 || statusCode === 410) {
          await PushSubscriptionModel.deleteOne({ _id: sub._id }).catch(() => {})
          removed += 1
        } else {
          failed += 1
        }
      }
    }),
  )

  return { sent, failed, removed }
}
