import { NextResponse } from 'next/server'
import { getRequestActor, recordActivity } from '@/lib/activity-log'
import { connectToDatabase } from '@/lib/mongodb'
import { verifyPasswordScrypt } from '@/lib/password'
import { buildOtpAuthUrl, generateTotpSecret, verifyTotpCode } from '@/lib/totp'
import { User } from '@/models/user'

export async function GET(request: Request) {
  try {
    const actor = await getRequestActor(request)
    if (!actor.username) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    await connectToDatabase()
    const user = await User.findOne({ username: actor.username })
      .select('username displayName role totpEnabled')
      .lean()

    if (!user) {
      return NextResponse.json({
        totpEnabled: false,
        canConfigure2FA: false,
        username: actor.username,
      })
    }

    return NextResponse.json({
      totpEnabled: Boolean(user.totpEnabled),
      canConfigure2FA: true,
      username: user.username,
    })
  } catch {
    return NextResponse.json({ error: 'Unable to load 2FA status.' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  try {
    const actor = await getRequestActor(request)
    if (!actor.username) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json().catch(() => ({}))
    const action = typeof body.action === 'string' ? body.action : ''

    await connectToDatabase()
    const user = await User.findOne({ username: actor.username })
    if (!user) {
      return NextResponse.json(
        { error: '2FA is only available for database user accounts.' },
        { status: 400 },
      )
    }

    if (action === 'setup') {
      const secret = generateTotpSecret()
      user.totpPendingSecret = secret
      await user.save()

      const otpauthUrl = buildOtpAuthUrl(user.username, secret, 'Renters')
      return NextResponse.json({
        secret,
        otpauthUrl,
      })
    }

    if (action === 'enable') {
      const code = typeof body.code === 'string' ? body.code.trim() : ''
      if (!user.totpPendingSecret) {
        return NextResponse.json(
          { error: 'Please start 2FA setup first.' },
          { status: 400 },
        )
      }
      const valid = verifyTotpCode(user.totpPendingSecret, code)
      if (!valid) {
        return NextResponse.json(
          { error: 'Invalid 6-digit code. Check your Authenticator app and try again.' },
          { status: 400 },
        )
      }

      user.totpSecret = user.totpPendingSecret
      user.totpPendingSecret = null
      user.totpEnabled = true
      await user.save()

      await recordActivity(request, {
        actor,
        action: '2fa_enabled',
        category: 'auth',
        summary: `${user.displayName} (@${user.username}) enabled 2FA (Authenticator app)`,
      })

      return NextResponse.json({ success: true, totpEnabled: true })
    }

    if (action === 'disable') {
      const password = typeof body.password === 'string' ? body.password : ''
      const ok = await verifyPasswordScrypt(password, user.passwordHash)
      if (!ok) {
        return NextResponse.json(
          { error: 'Current password is incorrect.' },
          { status: 401 },
        )
      }

      user.totpEnabled = false
      user.totpSecret = null
      user.totpPendingSecret = null
      await user.save()

      await recordActivity(request, {
        actor,
        action: '2fa_disabled',
        category: 'auth',
        summary: `${user.displayName} (@${user.username}) disabled 2FA`,
      })

      return NextResponse.json({ success: true, totpEnabled: false })
    }

    return NextResponse.json({ error: 'Invalid 2FA action.' }, { status: 400 })
  } catch {
    return NextResponse.json({ error: 'Unable to update 2FA settings.' }, { status: 500 })
  }
}
