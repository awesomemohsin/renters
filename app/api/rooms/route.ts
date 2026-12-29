import { NextResponse } from 'next/server'
import mongoose from 'mongoose'
import { recordActivity } from '@/lib/activity-log'
import { connectToDatabase, isTransactionUnsupportedError } from '@/lib/mongodb'
import { MainMeter } from '@/models/main-meter'
import { Resident } from '@/models/resident'
import { ensureRoomsExist, Room } from '@/models/room'
import { SubMeter } from '@/models/sub-meter'

export async function GET() {
  try {
    await connectToDatabase()
    await ensureRoomsExist()
    const [rooms, activeResidents, pastResidents, subMeters, mainMeters] = await Promise.all([
      Room.find().sort({ roomNumber: 1 }).lean(),
      Resident.find({ status: 'active', roomId: { $ne: null } })
        .select('roomId fullName nickname en phone moveInDate profilePhoto')
        .lean(),
      Resident.find({ status: 'inactive', roomId: { $ne: null } })
        .select('roomId fullName nickname en phone moveInDate moveOutDate profilePhoto')
        .sort({ moveOutDate: -1, updatedAt: -1 })
        .lean(),
      SubMeter.find().select('roomId meterNumber mainMeterId').lean(),
      MainMeter.find().select('name serialNumber').lean(),
    ])

    const mainMeterById = new Map(
      (mainMeters as Array<{ _id: unknown; name?: string; serialNumber?: string }>).map((m) => [
        String(m._id),
        m,
      ]),
    )
    const subMeterByRoomId = new Map(
      (subMeters as Array<{ roomId: unknown; meterNumber?: string; mainMeterId?: unknown }>).map((s) => [
        String(s.roomId),
        s,
      ]),
    )

    type ResRow = {
      _id: unknown
      roomId: unknown
      fullName: string
      nickname?: string
      en?: { fullName?: string; nickname?: string }
      phone?: string
      moveInDate?: string
      moveOutDate?: string | null
      profilePhoto?: { url?: string | null } | null
    }

    const resByRoomId = new Map(
      (activeResidents as ResRow[]).map((r) => [String(r.roomId), r]),
    )
    const pastByRoomId = new Map<string, ResRow[]>()
    for (const pr of pastResidents as ResRow[]) {
      const key = String(pr.roomId)
      const list = pastByRoomId.get(key) || []
      list.push(pr)
      pastByRoomId.set(key, list)
    }

    const enrichedRooms = rooms.map((room) => {
      const roomKey = String(room._id)
      const active = resByRoomId.get(roomKey)
      const sub = subMeterByRoomId.get(roomKey)
      const main = sub?.mainMeterId ? mainMeterById.get(String(sub.mainMeterId)) : null
      const pastList = (pastByRoomId.get(roomKey) || []).map((pr) => ({
        _id: String(pr._id),
        fullName: pr.fullName,
        nickname: pr.nickname || '',
        en: pr.en || null,
        phone: pr.phone || '',
        moveInDate: pr.moveInDate || '',
        moveOutDate: pr.moveOutDate || '',
        photoUrl: pr.profilePhoto?.url || '',
      }))
      return {
        ...room,
        notes: (room as { notes?: string }).notes || '',
        subMeterNumber: sub?.meterNumber || null,
        mainMeterName: main?.name || null,
        mainMeterSerial: main?.serialNumber || null,
        currentResidentId: active ? String(active._id) : null,
        currentResident: active ? active.fullName : room.currentResident,
        currentResidentNickname: active ? active.nickname || '' : room.currentResidentNickname || '',
        currentResidentEn: active?.en || null,
        currentResidentPhone: active?.phone || '',
        currentResidentMoveInDate: active?.moveInDate || '',
        currentResidentPhoto: active?.profilePhoto?.url || '',
        pastResidents: pastList,
      }
    })
    return NextResponse.json({ rooms: enrichedRooms })
  } catch {
    return NextResponse.json({ error: 'Unable to load rooms.' }, { status: 500 })
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json()

    if (body.action === 'bulk_update_rent') {
      const updates = Array.isArray(body.updates) ? body.updates : []
      if (updates.length === 0) {
        return NextResponse.json({ error: 'No rent updates provided.' }, { status: 400 })
      }
      await connectToDatabase()
      let updatedCount = 0
      for (const item of updates) {
        const rm = Number(item?.roomNumber)
        const nextRent = Number(item?.monthlyRent)
        if (!Number.isInteger(rm) || rm < 1 || rm > 26) continue
        if (!Number.isFinite(nextRent) || nextRent < 0) continue
        const roomDoc = await Room.findOneAndUpdate(
          { roomNumber: rm },
          { $set: { monthlyRent: Math.round(nextRent) } },
          { returnDocument: 'after' },
        )
        if (roomDoc) {
          updatedCount++
          await Resident.updateMany(
            { roomId: roomDoc._id, status: 'active' },
            { $set: { monthlyRent: Math.round(nextRent) } },
          )
        }
      }
      if (updatedCount > 0) {
        await recordActivity(request, {
          action: 'bulk_rent_updated',
          category: 'room',
          summary: `Updated monthly rent for ${updatedCount} room(s)`,
        })
      }
      return NextResponse.json({ ok: true, updatedCount })
    }

    const roomNumber = Number(body.roomNumber)
    const monthlyRent = body.monthlyRent === '' || body.monthlyRent == null ? null : Number(body.monthlyRent)
    const status = body.status
    const notes = typeof body.notes === 'string' ? body.notes.trim() : undefined

    if (!Number.isInteger(roomNumber) || roomNumber < 1 || roomNumber > 26) {
      return NextResponse.json({ error: 'Invalid room number.' }, { status: 400 })
    }
    if (!['occupied', 'vacant'].includes(status)) {
      return NextResponse.json({ error: 'Invalid room status.' }, { status: 400 })
    }
    if (monthlyRent !== null && (!Number.isFinite(monthlyRent) || monthlyRent < 0)) {
      return NextResponse.json({ error: 'Monthly rent must be a non-negative number.' }, { status: 400 })
    }

    await connectToDatabase()
    const session = await mongoose.startSession()
    let updatedRoom = null

    try {
      await session.withTransaction(async () => {
        const existingRoom = await Room.findOne({ roomNumber }).session(session)
        if (!existingRoom) {
          throw new Error('ROOM_NOT_FOUND')
        }

        const activeResident = await Resident.findOne({
          roomId: existingRoom._id,
          status: 'active',
        }).session(session)

        if (activeResident && status === 'vacant') {
          throw new Error('CONFLICT_ACTIVE_RESIDENT')
        }

        if (!activeResident && status === 'occupied') {
          throw new Error('CONFLICT_NO_RESIDENT')
        }

        if (activeResident && monthlyRent === null) {
          throw new Error('RENT_REQUIRED_FOR_ACTIVE')
        }

        existingRoom.status = activeResident ? 'occupied' : 'vacant'
        existingRoom.currentResident = activeResident ? activeResident.fullName : null
        existingRoom.monthlyRent = monthlyRent
        if (notes !== undefined) {
          existingRoom.notes = notes
        }
        await existingRoom.save({ session })

        if (activeResident && monthlyRent !== null) {
          activeResident.monthlyRent = monthlyRent
          await activeResident.save({ session })
        }

        updatedRoom = existingRoom.toObject()
      })
    } catch (error) {
      const code = (error as Error).message
      if (code === 'ROOM_NOT_FOUND') {
        return NextResponse.json({ error: 'Room not found.' }, { status: 404 })
      }
      if (code === 'CONFLICT_ACTIVE_RESIDENT') {
        return NextResponse.json(
          { error: 'Cannot mark an occupied room as vacant while an active resident is assigned. Please vacate the resident from their profile.' },
          { status: 409 },
        )
      }
      if (code === 'CONFLICT_NO_RESIDENT') {
        return NextResponse.json(
          { error: 'Cannot mark a vacant room as occupied without an active resident. Please assign a resident from the Residents page.' },
          { status: 409 },
        )
      }
      if (code === 'RENT_REQUIRED_FOR_ACTIVE') {
        return NextResponse.json(
          { error: 'Monthly rent is required while an active resident is assigned to this room.' },
          { status: 400 },
        )
      }
      if (isTransactionUnsupportedError(error)) {
        return NextResponse.json(
          { error: 'MongoDB transactions are not supported by the current database deployment.' },
          { status: 500 },
        )
      }
      throw error
    } finally {
      await session.endSession()
    }

    return NextResponse.json({ room: updatedRoom })
  } catch {
    return NextResponse.json({ error: 'Unable to update room.' }, { status: 500 })
  }
}
