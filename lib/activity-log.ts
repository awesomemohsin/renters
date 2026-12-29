import { connectToDatabase } from '@/lib/mongodb'
import { getClientIp } from '@/lib/rate-limit'
import { SESSION_COOKIE_NAME, verifySessionToken } from '@/lib/session'
import { ActivityLog } from '@/models/activity-log'

export type RequestActor = {
  userId?: string
  username: string
  displayName: string
  role: 'owner' | 'manager' | 'admin' | 'guest'
}

export async function getRequestActor(request: Request): Promise<RequestActor> {
  try {
    const cookieHeader = request.headers.get('cookie') || ''
    const cookies = Object.fromEntries(
      cookieHeader.split(';').map((c) => {
        const [k, ...v] = c.trim().split('=')
        return [k, v.join('=')]
      }),
    )
    const token = cookies[SESSION_COOKIE_NAME]
    const verification = await verifySessionToken(token)
    if (verification.valid && verification.payload) {
      return {
        userId: verification.payload.userId,
        username: verification.payload.username || 'owner',
        displayName: verification.payload.displayName || 'Owner',
        role: verification.payload.role || 'owner',
      }
    }
  } catch {
    // Fallback
  }
  return {
    username: 'anonymous',
    displayName: 'Anonymous',
    role: 'guest',
  }
}

export async function recordActivity(
  request: Request | null,
  params: {
    actor?: RequestActor
    action: string
    category: 'auth' | 'payment' | 'resident' | 'electricity' | 'bill' | 'wifi' | 'room' | 'account'
    summary: string
    roomNumber?: number | null
    amount?: number | null
    billingMonth?: string
    metadata?: Record<string, unknown>
  },
): Promise<void> {
  try {
    await connectToDatabase()
    const actor = params.actor ?? (request ? await getRequestActor(request) : { username: 'system', displayName: 'System', role: 'owner' as const })
    const ipAddress = request ? getClientIp(request) : ''

    await ActivityLog.create({
      actorUsername: actor.username,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: params.action,
      category: params.category,
      summary: params.summary,
      roomNumber: params.roomNumber ?? null,
      amount: params.amount ?? null,
      billingMonth: params.billingMonth ?? '',
      ipAddress,
      metadata: params.metadata ?? {},
    })
  } catch (err) {
    console.error('[ActivityLog] Failed to record activity:', err)
  }
}
