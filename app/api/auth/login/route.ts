import { NextResponse } from 'next/server'
import { recordActivity } from '@/lib/activity-log'
import {
  checkAccountRateLimit,
  checkLoginRateLimit,
  createSessionToken,
  DEFAULT_SESSION_MAX_AGE,
  REMEMBER_ME_SESSION_MAX_AGE,
  getClientIp,
  recordFailedAccountLogin,
  recordFailedLogin,
  resetAccountRateLimit,
  resetLoginRateLimit,
  SESSION_COOKIE_NAME,
  verifyAdminPassword,
  verifyPasswordScrypt,
  verifyTurnstileToken,
} from '@/lib/auth'
import { verifyTotpCode } from '@/lib/totp'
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
    const totpCode = typeof body.totpCode === 'string' ? body.totpCode.trim() : ''
    const rememberMe = Boolean(body.rememberMe)
    const turnstileToken = typeof body.turnstileToken === 'string' ? body.turnstileToken : undefined

    if (!password) {
      return NextResponse.json(
        { error: 'Password is required.' },
        { status: 400 },
      )
    }

    // Per-username lockout check (stops distributed brute-force across rotating IPs)
    if (rawUsername) {
      const accountRate = await checkAccountRateLimit(rawUsername)
      if (!accountRate.allowed) {
        await recordActivity(request, {
          actor: { username: rawUsername, displayName: rawUsername, role: 'guest' },
          action: 'login_failed',
          category: 'auth',
          summary: `Blocked locked-out login attempt for @${rawUsername} from ${ip}`,
          metadata: { ip, reason: 'account_locked' },
        })
        return NextResponse.json(
          {
            error: `Account temporarily locked due to repeated failed attempts. Try again in ${accountRate.retryAfterSeconds} seconds.`,
          },
          {
            status: 429,
            headers: {
              'Retry-After': String(accountRate.retryAfterSeconds ?? 900),
            },
          },
        )
      }
    }

    // Cloudflare Turnstile verification (active when TURNSTILE_SECRET_KEY is configured)
    const turnstileOk = await verifyTurnstileToken(turnstileToken, ip)
    if (!turnstileOk) {
      await recordActivity(request, {
        actor: { username: rawUsername || 'unknown', displayName: rawUsername || 'Unknown', role: 'guest' },
        action: 'login_failed',
        category: 'auth',
        summary: `Failed anti-bot verification for @${rawUsername || 'unknown'} from ${ip}`,
        metadata: { ip, reason: 'turnstile_failed' },
      })
      return NextResponse.json(
        { error: 'Human verification failed. Please complete the security check and try again.' },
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
    let failureReason = 'invalid_credentials'

    if (rawUsername) {
      const dbUser = await User.findOne({ username: rawUsername })
      if (dbUser) {
        if (dbUser.status !== 'active') {
          await recordActivity(request, {
            actor: { username: rawUsername, displayName: dbUser.displayName, role: dbUser.role },
            action: 'login_failed',
            category: 'auth',
            summary: `Disabled account @${rawUsername} attempted sign-in from ${ip}`,
            metadata: { ip, reason: 'account_disabled' },
          })
          return NextResponse.json(
            { error: 'This account has been disabled. Contact the building owner.' },
            { status: 403 },
          )
        }
        const ok = await verifyPasswordScrypt(password, dbUser.passwordHash)
        if (ok) {
          // Check TOTP 2FA if enabled for this account
          if (dbUser.totpEnabled && dbUser.totpSecret) {
            if (!totpCode) {
              return NextResponse.json({
                requires2FA: true,
                message: 'Enter the 6-digit code from your Authenticator app.',
              })
            }
            const totpOk = verifyTotpCode(dbUser.totpSecret, totpCode)
            if (!totpOk) {
              failureReason = 'invalid_2fa_code'
            } else {
              dbUser.lastLoginAt = new Date()
              await dbUser.save()
              authenticatedActor = {
                role: dbUser.role === 'owner' ? 'owner' : 'manager',
                userId: String(dbUser._id),
                username: dbUser.username,
                displayName: dbUser.displayName,
              }
            }
          } else {
            dbUser.lastLoginAt = new Date()
            await dbUser.save()
            authenticatedActor = {
              role: dbUser.role === 'owner' ? 'owner' : 'manager',
              userId: String(dbUser._id),
              username: dbUser.username,
              displayName: dbUser.displayName,
            }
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
      const [ipFail, acctFail] = await Promise.all([
        recordFailedLogin(ip),
        rawUsername
          ? recordFailedAccountLogin(rawUsername)
          : Promise.resolve<{ locked: boolean; attempts: number; retryAfterSeconds?: number }>({
              locked: false,
              attempts: 0,
            }),
      ])

      await recordActivity(request, {
        actor: {
          username: rawUsername || 'unknown',
          displayName: rawUsername || 'Unknown',
          role: 'guest',
        },
        action: 'login_failed',
        category: 'auth',
        summary:
          failureReason === 'invalid_2fa_code'
            ? `Failed 2FA code for @${rawUsername || 'unknown'} from ${ip} (attempt #${ipFail.attempts})`
            : `Failed login attempt for @${rawUsername || 'unknown'} from ${ip} (attempt #${ipFail.attempts})`,
        metadata: {
          ip,
          reason: failureReason,
          ipAttempts: ipFail.attempts,
          accountAttempts: acctFail.attempts,
          locked: ipFail.locked || acctFail.locked,
        },
      })

      const retrySec = Math.max(ipFail.retryAfterSeconds ?? 0, acctFail.retryAfterSeconds ?? 0)
      if (ipFail.locked || acctFail.locked) {
        return NextResponse.json(
          {
            error: `Too many failed attempts. Locked for ${retrySec || 900} seconds.`,
          },
          {
            status: 429,
            headers: {
              'Retry-After': String(retrySec || 900),
            },
          },
        )
      }

      return NextResponse.json(
        {
          error:
            failureReason === 'invalid_2fa_code'
              ? 'Invalid 6-digit authenticator code. Please try again.'
              : 'Invalid username or password.',
        },
        { status: 401 },
      )
    }

    // Success: reset rate limit attempts for both IP and username
    await Promise.all([
      resetLoginRateLimit(ip),
      resetAccountRateLimit(authenticatedActor.username),
    ])
    const sessionMaxAge = rememberMe ? REMEMBER_ME_SESSION_MAX_AGE : DEFAULT_SESSION_MAX_AGE
    const token = await createSessionToken(authenticatedActor, sessionMaxAge)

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
      maxAge: sessionMaxAge,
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
