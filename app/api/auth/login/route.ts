import { NextResponse } from 'next/server'
import { recordActivity } from '@/lib/activity-log'
import {
  checkLoginRateLimit,
  createSessionToken,
  DEFAULT_SESSION_MAX_AGE,
  getClientIp,
  recordFailedLogin,
  resetLoginRateLimit,
  SESSION_COOKIE_NAME,
  verifyAdminPassword,
  verifyPasswordScrypt,
} from '@/lib/auth'
import { connectToDatabase } from '@/lib/mongodb'
import { User } from '@/models/user'

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request)
    const rateCheck = await checkLoginRateLimit(ip)

    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          error: `Too many failed login attempts. Please try again in ${rateCheck.retryAfterSeconds} seconds.`,
        },
        {
          status: 429,
          headers: {
            'Retry-After': String(rateCheck.retryAfterSeconds ?? 900),
          },
        },
      )
    }

    const body = await request.json().catch(() => ({}))
    const rawUsername = typeof body.username === 'string' ? body.username.trim().toLowerCase() : ''
    const password = typeof body.password === 'string' ? body.password : ''

    if (!password) {
      return NextResponse.json(
        { error: 'Password is required.' },
        { status: 400 },
      )
    }

    await connectToDatabase()

    let authenticatedActor: {
      role: 'owner' | 'manager' | 'admin'
      userId?: string
      username: string
      displayName: string
    } | null = null

    if (rawUsername) {
      const dbUser = await User.findOne({ username: rawUsername })
      if (dbUser) {
        if (dbUser.status !== 'active') {
          return NextResponse.json(
            { error: 'This account has been disabled. Contact the building owner.' },
            { status: 403 },
          )
        }
        const ok = await verifyPasswordScrypt(password, dbUser.passwordHash)
        if (ok) {
          dbUser.lastLoginAt = new Date()
          await dbUser.save()
          authenticatedActor = {
            role: dbUser.role === 'owner' ? 'owner' : 'manager',
            userId: String(dbUser._id),
            username: dbUser.username,
            displayName: dbUser.displayName,
          }
        }
      } else if (rawUsername === 'owner' || rawUsername === 'admin') {
        // Master env password fallback for 'owner' / 'admin'
        const ok = await verifyAdminPassword(password)
        if (ok) {
          authenticatedActor = {
            role: 'owner',
            username: rawUsername,
            displayName: 'Owner',
          }
        }
      }
    } else {
      // Blank username: allow master env owner password
      const ok = await verifyAdminPassword(password)
      if (ok) {
        authenticatedActor = {
          role: 'owner',
          username: 'owner',
          displayName: 'Owner',
        }
      }
    }

    if (!authenticatedActor) {
      const failStatus = await recordFailedLogin(ip)
      if (failStatus.locked) {
        return NextResponse.json(
          {
            error: `Too many failed attempts. Account locked for ${failStatus.retryAfterSeconds} seconds.`,
          },
          {
            status: 429,
            headers: {
              'Retry-After': String(failStatus.retryAfterSeconds ?? 900),
            },
          },
        )
      }

      return NextResponse.json(
        { error: 'Invalid username or password.' },
        { status: 401 },
      )
    }

    // Success: reset rate limit attempts for this IP
    await resetLoginRateLimit(ip)
    const token = await createSessionToken(authenticatedActor)

    await recordActivity(request, {
      actor: authenticatedActor,
      action: 'login',
      category: 'auth',
      summary: `${authenticatedActor.displayName} (@${authenticatedActor.username}) signed in`,
    })

    const response = NextResponse.json({
      success: true,
      message: 'Authentication successful.',
      user: {
        username: authenticatedActor.username,
        displayName: authenticatedActor.displayName,
        role: authenticatedActor.role,
      },
    })

    const isProduction = process.env.NODE_ENV === 'production'

    response.cookies.set({
      name: SESSION_COOKIE_NAME,
      value: token,
      httpOnly: true,
      secure: isProduction,
      sameSite: 'lax',
      path: '/',
      maxAge: DEFAULT_SESSION_MAX_AGE,
    })

    return response
  } catch (error) {
    console.error('Login route error:', error)
    return NextResponse.json(
      { error: 'Authentication service temporarily unavailable. Please try again later.' },
      { status: 503 },
    )
  }
}
