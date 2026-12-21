import { NextResponse } from 'next/server'
import { getRequestActor, recordActivity } from '@/lib/activity-log'
import { SESSION_COOKIE_NAME } from '@/lib/auth'

export async function POST(request: Request) {
  try {
    const actor = await getRequestActor(request)
    await recordActivity(request, {
      actor,
      action: 'logout',
      category: 'auth',
      summary: `${actor.displayName} (@${actor.username}) signed out`,
    })
  } catch {
    // Do not block sign-out if logging fails
  }

  const response = NextResponse.json({
    success: true,
    message: 'Signed out successfully.',
  })

  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: '',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
    expires: new Date(0),
  })

  return response
}
