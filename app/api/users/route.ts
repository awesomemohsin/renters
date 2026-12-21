import { NextResponse } from 'next/server'
import mongoose from 'mongoose'
import { getRequestActor, recordActivity } from '@/lib/activity-log'
import { hashPasswordScrypt } from '@/lib/password'
import { connectToDatabase } from '@/lib/mongodb'
import { User } from '@/models/user'

const cleanString = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

export async function GET() {
  try {
    await connectToDatabase()
    const users = await User.find()
      .select('-passwordHash')
      .sort({ createdAt: 1 })
      .lean()

    return NextResponse.json({ users })
  } catch {
    return NextResponse.json({ error: 'Unable to load user accounts.' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  try {
    const actor = await getRequestActor(request)
    if (actor.role !== 'owner' && actor.role !== 'admin') {
      return NextResponse.json(
        { error: 'Only an owner account can create new login accounts.' },
        { status: 403 },
      )
    }

    const body = await request.json()
    const username = cleanString(body.username).toLowerCase().replace(/[^a-z0-9._-]/g, '')
    const displayName = cleanString(body.displayName)
    const password = typeof body.password === 'string' ? body.password : ''
    const role = body.role === 'owner' ? 'owner' : 'manager'

    if (username.length < 2) {
      return NextResponse.json(
        { error: 'Username must be at least 2 characters (letters, numbers, ., _, -).' },
        { status: 400 },
      )
    }
    if (displayName.length < 2) {
      return NextResponse.json(
        { error: 'Display name must be at least 2 characters.' },
        { status: 400 },
      )
    }
    if (password.length < 4) {
      return NextResponse.json(
        { error: 'Password must be at least 4 characters.' },
        { status: 400 },
      )
    }

    await connectToDatabase()

    const existing = await User.findOne({ username }).lean()
    if (existing) {
      return NextResponse.json(
        { error: `Username "@${username}" already exists.` },
        { status: 409 },
      )
    }

    const passwordHash = await hashPasswordScrypt(password)
    const created = await User.create({
      username,
      displayName,
      role,
      passwordHash,
      status: 'active',
    })

    await recordActivity(request, {
      actor,
      action: 'account_created',
      category: 'account',
      summary: `Created ${role} account ${displayName} (@${username})`,
      metadata: { targetUsername: username, targetRole: role },
    })

    return NextResponse.json(
      {
        user: {
          _id: String(created._id),
          username: created.username,
          displayName: created.displayName,
          role: created.role,
          status: created.status,
          lastLoginAt: created.lastLoginAt,
          createdAt: created.createdAt,
        },
      },
      { status: 201 },
    )
  } catch {
    return NextResponse.json({ error: 'Unable to create account.' }, { status: 500 })
  }
}

export async function PATCH(request: Request) {
  try {
    const actor = await getRequestActor(request)
    if (actor.role !== 'owner' && actor.role !== 'admin') {
      return NextResponse.json(
        { error: 'Only an owner account can modify user accounts.' },
        { status: 403 },
      )
    }

    const body = await request.json()
    const userId = cleanString(body.userId)
    if (!mongoose.isValidObjectId(userId)) {
      return NextResponse.json({ error: 'Invalid user ID.' }, { status: 400 })
    }

    await connectToDatabase()
    const user = await User.findById(userId)
    if (!user) {
      return NextResponse.json({ error: 'Account not found.' }, { status: 404 })
    }

    const changes: string[] = []
    if (body.displayName !== undefined) {
      const nextName = cleanString(body.displayName)
      if (nextName.length >= 2) {
        user.displayName = nextName
        changes.push('name')
      }
    }
    if (body.role === 'owner' || body.role === 'manager') {
      user.role = body.role
      changes.push(`role=${body.role}`)
    }
    if (body.status === 'active' || body.status === 'disabled') {
      user.status = body.status
      changes.push(`status=${body.status}`)
    }
    if (typeof body.password === 'string' && body.password.length > 0) {
      if (body.password.length < 4) {
        return NextResponse.json(
          { error: 'New password must be at least 4 characters.' },
          { status: 400 },
        )
      }
      user.passwordHash = await hashPasswordScrypt(body.password)
      changes.push('password reset')
    }

    await user.save()

    await recordActivity(request, {
      actor,
      action: 'account_updated',
      category: 'account',
      summary: `Updated account @${user.username} (${changes.join(', ') || 'saved'})`,
      metadata: { targetUsername: user.username, changes },
    })

    return NextResponse.json({
      user: {
        _id: String(user._id),
        username: user.username,
        displayName: user.displayName,
        role: user.role,
        status: user.status,
        lastLoginAt: user.lastLoginAt,
        createdAt: user.createdAt,
      },
    })
  } catch {
    return NextResponse.json({ error: 'Unable to update account.' }, { status: 500 })
  }
}
