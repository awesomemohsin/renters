import { copy, del } from '@vercel/blob'
import { NextResponse } from 'next/server'
import mongoose from 'mongoose'
import { recordActivity } from '@/lib/activity-log'
import { connectToDatabase, isTransactionUnsupportedError } from '@/lib/mongodb'
import { sanitizeBlobFolderName } from '@/lib/resident-i18n'
import { Resident } from '@/models/resident'
import { Room } from '@/models/room'

const isVercelBlobUrl = (url?: string | null): url is string =>
  typeof url === 'string' &&
  /^https:\/\/[^/]+\.(?:public|private)\.blob\.vercel-storage\.com\//i.test(url)

const unwrapBlobUrl = (url?: string | null): string => {
  if (!url) return ''
  if (url.startsWith('/api/upload?')) {
    try {
      const parsed = new URL(url, 'http://localhost')
      return parsed.searchParams.get('blob')?.trim() || ''
    } catch {
      return ''
    }
  }
  return url
}

async function relocateResidentBlobs(residentId: string, newRoomNumber: number, blobToken: string) {
  const doc = await Resident.findById(residentId)
  if (!doc || !newRoomNumber) return
  const roomFolder = String(newRoomNumber).padStart(2, '0')
  const residentFolder = sanitizeBlobFolderName(doc.en?.fullName || doc.fullName)
  const fields: Array<['profilePhoto' | 'spousePhoto' | 'nidFront' | 'nidBack', string]> = [
    ['profilePhoto', 'renter-photo'],
    ['spousePhoto', 'spouse-photo'],
    ['nidFront', 'nid-front'],
    ['nidBack', 'nid-back'],
  ]
  let movedAny = false
  for (const [field, prefix] of fields) {
    const rawUrl = unwrapBlobUrl(doc[field]?.url)
    if (!isVercelBlobUrl(rawUrl) || rawUrl.includes('/old/')) continue
    try {
      const urlObj = new URL(rawUrl)
      const extMatch = urlObj.pathname.match(/\.([a-zA-Z0-9]+)$/)
      const ext = (extMatch?.[1] || 'jpg').toLowerCase()
      const targetPath = residentFolder
        ? `renters/${roomFolder}/${residentFolder}/${prefix}-room${roomFolder}-${Date.now()}.${ext}`
        : `renters/${roomFolder}/${prefix}-room${roomFolder}-${Date.now()}.${ext}`
      if (decodeURIComponent(urlObj.pathname).startsWith(`/${targetPath.split('/').slice(0, -1).join('/')}/`)) {
        continue
      }
      const isPrivate = rawUrl.includes('.private.blob.')
      const copied = await copy(rawUrl, targetPath, {
        access: isPrivate ? 'private' : 'public',
        token: blobToken,
      })
      const nextUrl = copied.url.includes('.private.blob.')
        ? `/api/upload?blob=${encodeURIComponent(copied.url)}`
        : copied.url
      doc[field] = {
        url: nextUrl,
        name: doc[field]?.name || `${prefix}-room${roomFolder}.${ext}`,
        unavailable: false,
      }
      movedAny = true
      await del(rawUrl, { token: blobToken }).catch(() => {})
    } catch (err) {
      console.error(`Failed to relocate ${field} on room shift:`, err)
    }
  }
  if (movedAny) {
    await doc.save()
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params
  if (!mongoose.isValidObjectId(id)) {
    return NextResponse.json({ error: 'Invalid resident ID.' }, { status: 400 })
  }

  try {
    const body = await request.json()
    const targetRoomId = String(body.targetRoomId || '').trim()
    const shiftDate = String(body.shiftDate || '').trim() || new Date().toISOString().slice(0, 10)
    const notes = String(body.notes || '').trim()
    const customRent = Number(body.newMonthlyRent)
    const allowSwap = Boolean(body.allowSwap)

    if (!mongoose.isValidObjectId(targetRoomId)) {
      return NextResponse.json(
        { error: 'Please select a valid destination room.' },
        { status: 400 },
      )
    }

    await connectToDatabase()

    const session = await mongoose.startSession()

    try {
      let resultData = {
        residentName: '',
        oldRoomNumber: 0,
        newRoomNumber: 0,
        newRent: 0,
        swappedWithName: '',
        swappedResidentId: '',
      }

      const executeShift = async (s: mongoose.ClientSession | null) => {
        const queryOpts = s ? { session: s } : {}

        const resident = await Resident.findById(id, null, queryOpts)
        if (!resident) {
          throw new Error('RESIDENT_NOT_FOUND')
        }
        if (resident.status !== 'active') {
          throw new Error('RESIDENT_NOT_ACTIVE')
        }

        const oldRoomId = resident.roomId ? String(resident.roomId) : null
        if (oldRoomId && oldRoomId === targetRoomId) {
          throw new Error('SAME_ROOM')
        }

        const newRoom = await Room.findById(targetRoomId, null, queryOpts)
        if (!newRoom) {
          throw new Error('TARGET_ROOM_NOT_FOUND')
        }

        const existingOccupant = await Resident.findOne(
          {
            roomId: newRoom._id,
            status: 'active',
            _id: { $ne: resident._id },
          },
          null,
          queryOpts,
        )

        if (existingOccupant && !allowSwap) {
          throw new Error(`ROOM_OCCUPIED:${newRoom.roomNumber}:${existingOccupant.fullName}`)
        }

        const oldRoom = oldRoomId ? await Room.findById(oldRoomId, null, queryOpts) : null
        if (existingOccupant && !oldRoom) {
          throw new Error(`ROOM_OCCUPIED:${newRoom.roomNumber}:${existingOccupant.fullName}`)
        }

        const oldRoomNumber = oldRoom?.roomNumber || 0
        const oldRoomFloor = oldRoom?.floor || 0

        const newMonthlyRent =
          !Number.isNaN(customRent) && customRent > 0
            ? customRent
            : newRoom.monthlyRent || resident.monthlyRent || 0

        const appendHistory = (
          doc: typeof resident,
          fromRoomId: mongoose.Types.ObjectId | null,
          fromNum: number,
          fromFl: number,
          toRoom: typeof newRoom,
          toRent: number,
          reasonText: string,
        ) => {
          const hist = Array.isArray(doc.roomHistory) ? [...doc.roomHistory] : []
          if (fromRoomId && fromNum > 0) {
            if (hist.length === 0) {
              hist.push({
                roomId: fromRoomId,
                roomNumber: fromNum,
                floor: fromFl,
                monthlyRent: doc.monthlyRent,
                fromDate: doc.moveInDate || shiftDate,
                toDate: shiftDate,
                reason: 'Initial tenancy before room shift',
              })
            } else {
              const lastEntry = hist[hist.length - 1]
              if (lastEntry && !lastEntry.toDate) {
                lastEntry.toDate = shiftDate
              }
            }
          }
          hist.push({
            roomId: toRoom._id,
            roomNumber: toRoom.roomNumber,
            floor: toRoom.floor,
            monthlyRent: toRent,
            fromDate: shiftDate,
            toDate: null,
            reason: reasonText,
          })
          doc.roomHistory = hist
        }

        if (existingOccupant && oldRoom) {
          // Atomic swap: temporarily clear resident.roomId to avoid unique partial index collision
          const otherNewRent = oldRoom.monthlyRent || existingOccupant.monthlyRent || 0

          resident.roomId = null
          await resident.save(queryOpts)

          appendHistory(
            existingOccupant,
            newRoom._id,
            newRoom.roomNumber,
            newRoom.floor,
            oldRoom,
            otherNewRent,
            notes || `Swapped room with ${resident.fullName} (Room ${oldRoomNumber})`,
          )
          existingOccupant.roomId = oldRoom._id
          existingOccupant.monthlyRent = otherNewRent
          await existingOccupant.save(queryOpts)

          appendHistory(
            resident,
            oldRoom._id,
            oldRoomNumber,
            oldRoomFloor,
            newRoom,
            newMonthlyRent,
            notes || `Swapped room with ${existingOccupant.fullName} (Room ${newRoom.roomNumber})`,
          )
          resident.roomId = newRoom._id
          resident.monthlyRent = newMonthlyRent
          await resident.save(queryOpts)

          oldRoom.status = 'occupied'
          oldRoom.currentResident = existingOccupant.fullName
          oldRoom.currentResidentNickname = existingOccupant.nickname || ''
          await oldRoom.save(queryOpts)

          newRoom.status = 'occupied'
          newRoom.currentResident = resident.fullName
          newRoom.currentResidentNickname = resident.nickname || ''
          if (newMonthlyRent > 0) newRoom.monthlyRent = newMonthlyRent
          await newRoom.save(queryOpts)

          resultData = {
            residentName: resident.fullName,
            oldRoomNumber,
            newRoomNumber: newRoom.roomNumber,
            newRent: newMonthlyRent,
            swappedWithName: existingOccupant.fullName,
            swappedResidentId: String(existingOccupant._id),
          }
        } else {
          // Standard move to a vacant room
          if (oldRoom) {
            oldRoom.status = 'vacant'
            oldRoom.currentResident = null
            oldRoom.currentResidentNickname = null
            await oldRoom.save(queryOpts)
          }

          appendHistory(
            resident,
            oldRoom ? oldRoom._id : null,
            oldRoomNumber,
            oldRoomFloor,
            newRoom,
            newMonthlyRent,
            notes || `Shifted from Room ${oldRoomNumber || 'N/A'}`,
          )
          resident.roomId = newRoom._id
          resident.monthlyRent = newMonthlyRent
          await resident.save(queryOpts)

          newRoom.status = 'occupied'
          newRoom.currentResident = resident.fullName
          newRoom.currentResidentNickname = resident.nickname || ''
          if (newMonthlyRent > 0) newRoom.monthlyRent = newMonthlyRent
          await newRoom.save(queryOpts)

          resultData = {
            residentName: resident.fullName,
            oldRoomNumber,
            newRoomNumber: newRoom.roomNumber,
            newRent: newMonthlyRent,
            swappedWithName: '',
            swappedResidentId: '',
          }
        }
      }

      try {
        await session.withTransaction(async () => {
          await executeShift(session)
        })
      } catch (txErr) {
        if (isTransactionUnsupportedError(txErr)) {
          await executeShift(null)
        } else {
          throw txErr
        }
      }

      // Relocate Vercel Blob photos to the new room folder(s) after DB commit
      const blobToken =
        process.env.BLOB_READ_WRITE_TOKEN?.trim() || process.env.RENTERS_READ_WRITE_TOKEN?.trim() || ''
      if (blobToken) {
        await relocateResidentBlobs(id, resultData.newRoomNumber, blobToken)
        if (resultData.swappedResidentId && resultData.oldRoomNumber > 0) {
          await relocateResidentBlobs(resultData.swappedResidentId, resultData.oldRoomNumber, blobToken)
        }
      }

      await recordActivity(request, {
        action: resultData.swappedWithName ? 'room_swapped' : 'room_shifted',
        category: 'resident',
        summary: resultData.swappedWithName
          ? `Swapped ${resultData.residentName} (Room ${resultData.oldRoomNumber}) ↔ ${resultData.swappedWithName} (Room ${resultData.newRoomNumber})`
          : `Shifted ${resultData.residentName} from Room ${resultData.oldRoomNumber || 'N/A'} to Room ${resultData.newRoomNumber}`,
        roomNumber: resultData.newRoomNumber,
      })

      return NextResponse.json({
        ok: true,
        message: resultData.swappedWithName
          ? `Swapped ${resultData.residentName} (Room ${resultData.oldRoomNumber}) with ${resultData.swappedWithName} (Room ${resultData.newRoomNumber}).`
          : `Successfully shifted ${resultData.residentName} from Room ${resultData.oldRoomNumber || 'N/A'} to Room ${resultData.newRoomNumber}. Outstanding dues carry forward automatically.`,
        data: resultData,
      })
    } finally {
      await session.endSession()
    }
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err)
    if (errorMsg === 'RESIDENT_NOT_FOUND') {
      return NextResponse.json({ error: 'Resident not found.' }, { status: 404 })
    }
    if (errorMsg === 'RESIDENT_NOT_ACTIVE') {
      return NextResponse.json(
        { error: 'Cannot shift an inactive or vacated renter.' },
        { status: 400 },
      )
    }
    if (errorMsg === 'SAME_ROOM') {
      return NextResponse.json(
        { error: 'Renter is already in this room. Please select a different room.' },
        { status: 400 },
      )
    }
    if (errorMsg.startsWith('ROOM_OCCUPIED:')) {
      const [, roomNum, occupantName] = errorMsg.split(':')
      return NextResponse.json(
        {
          error: `Room ${roomNum} is already occupied by ${occupantName}.`,
        },
        { status: 400 },
      )
    }

    console.error('Room shift error:', err)
    return NextResponse.json(
      { error: 'An unexpected error occurred while shifting rooms.' },
      { status: 500 },
    )
  }
}
