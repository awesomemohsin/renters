import { NextResponse } from 'next/server'
import { connectToDatabase } from '@/lib/mongodb'
import { ActivityLog } from '@/models/activity-log'

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export async function GET(request: Request) {
  try {
    await connectToDatabase()
    const url = new URL(request.url)
    const category = url.searchParams.get('category')?.trim() || 'all'
    const actor = url.searchParams.get('actor')?.trim() || 'all'
    const search = url.searchParams.get('search')?.trim() || ''
    const limitParam = Number(url.searchParams.get('limit') || 100)
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 10), 500) : 100

    const query: Record<string, unknown> = {}
    if (category && category !== 'all') {
      query.category = category
    }
    if (actor && actor !== 'all') {
      query.actorUsername = actor
    }
    if (search) {
      const safe = escapeRegex(search)
      query.$or = [
        { summary: { $regex: safe, $options: 'i' } },
        { actorName: { $regex: safe, $options: 'i' } },
        { actorUsername: { $regex: safe, $options: 'i' } },
        { action: { $regex: safe, $options: 'i' } },
      ]
    }

    const [logs, totalCount, distinctActors] = await Promise.all([
      ActivityLog.find(query).sort({ createdAt: -1 }).limit(limit).lean(),
      ActivityLog.countDocuments(query),
      ActivityLog.distinct('actorUsername'),
    ])

    return NextResponse.json({
      logs,
      totalCount,
      actors: distinctActors.sort(),
    })
  } catch {
    return NextResponse.json({ error: 'Unable to load activity logs.' }, { status: 500 })
  }
}
