import { copy, del } from '@vercel/blob'
import { NextResponse } from 'next/server'
import mongoose from 'mongoose'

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
import { recordActivity } from '@/lib/activity-log'
import { ensureBilingualResidentFields } from '@/lib/gemini-translate'
import { sanitizeBlobFolderName } from '@/lib/resident-i18n'
import { connectToDatabase, isTransactionUnsupportedError } from '@/lib/mongodb'
import { computeBillCategoryState, fromPaisa, toPaisa } from '@/lib/monthly-billing'
import { escapeRegex } from '@/lib/utils'
import { MonthlyBill } from '@/models/monthly-bill'
import { Resident } from '@/models/resident'
import { Room, ensureRoomsExist } from '@/models/room'

const cleanString = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

export async function GET(request: Request) {
  try {
    await connectToDatabase()
    await ensureRoomsExist()
    const url = new URL(request.url)
    const search = url.searchParams.get('search')?.trim()
    const floor = Number(url.searchParams.get('floor') || 0)
    const status = url.searchParams.get('status')
    const monthParam = url.searchParams.get('month')?.trim()
    const query: Record<string, unknown> = {}

    if (search) {
      const safeSearch = escapeRegex(search)
      query.$or = [
        { fullName: { $regex: safeSearch, $options: 'i' } },
        { nickname: { $regex: safeSearch, $options: 'i' } },
        { phone: { $regex: safeSearch, $options: 'i' } },
      ]
    }
    if (status === 'active' || status === 'inactive') {
      query.status = status
    }

    const [residents, rooms] = await Promise.all([
      Resident.find(query)
        .select('-roomHistory -otherDocuments')
        .populate('roomId', 'roomNumber floor status monthlyRent')
        .sort({ createdAt: -1 })
        .lean(),
      Room.find().select('roomNumber floor status monthlyRent currentResident currentResidentNickname').sort({ roomNumber: 1 }).lean(),
    ])
    const filtered = floor
      ? residents.filter((resident: { roomId?: { floor?: number } | null }) => resident.roomId?.floor === floor)
      : residents

    // Fetch latest monthly bill (or specific month if provided) for each resident using $group or month filter
    const residentIds = filtered.map((r: { _id: mongoose.Types.ObjectId }) => r._id)
    const billSelect =
      'residentId billingMonth monthlyRent totalElectricity wifiCharge additionalCharges adjustments rentPaid electricityPaid wifiPaid otherChargesPaid previousOutstanding previousOutstandingPaid totalPayable totalPaid remainingDue status isLocked'
    const allBills =
      residentIds.length === 0
        ? []
        : monthParam && /^\d{4}-(0[1-9]|1[0-2])$/.test(monthParam)
          ? await MonthlyBill.find({ residentId: { $in: residentIds }, billingMonth: monthParam })
              .select(billSelect)
              .lean()
          : await MonthlyBill.aggregate([
              { $match: { residentId: { $in: residentIds } } },
              { $sort: { billingMonth: -1 } },
              { $group: { _id: '$residentId', doc: { $first: '$$ROOT' } } },
              { $replaceRoot: { newRoot: '$doc' } },
              {
                $project: {
                  residentId: 1,
                  billingMonth: 1,
                  monthlyRent: 1,
                  totalElectricity: 1,
                  wifiCharge: 1,
                  additionalCharges: 1,
                  adjustments: 1,
                  rentPaid: 1,
                  electricityPaid: 1,
                  wifiPaid: 1,
                  otherChargesPaid: 1,
                  previousOutstanding: 1,
                  previousOutstandingPaid: 1,
                  totalPayable: 1,
                  totalPaid: 1,
                  remainingDue: 1,
                  status: 1,
                  isLocked: 1,
                },
              },
            ])

    const latestBillByResidentId = new Map<string, (typeof allBills)[number]>()
    for (const bill of allBills) {
      const key = String(bill.residentId)
      if (!latestBillByResidentId.has(key)) {
        latestBillByResidentId.set(key, bill)
      }
    }

    const enrichedResidents = filtered.map((resident: {
      _id: mongoose.Types.ObjectId
      monthlyRent: number
      wifiCharge?: number
      advanceBalance?: number
    } & Record<string, unknown>) => {
      const bill = latestBillByResidentId.get(String(resident._id))
      if (!bill) {
        return {
          ...resident,
          wifiCharge: Number(resident.wifiCharge || 0),
          advanceBalance: Number(resident.advanceBalance || 0),
          billingSummary: null,
        }
      }
      const cat = computeBillCategoryState(bill)
      const previousDueRemaining = fromPaisa(
        Math.max(0, toPaisa(bill.previousOutstanding) - toPaisa(bill.previousOutstandingPaid)),
      )
      return {
        ...resident,
        wifiCharge: Number(resident.wifiCharge || 0),
        advanceBalance: Number(resident.advanceBalance || 0),
        billingSummary: {
          billId: String(bill._id),
          billingMonth: bill.billingMonth,
          monthlyRent: bill.monthlyRent,
          rentDue: cat.unpaidRent,
          electricityDue: cat.unpaidElectricity,
          wifiDue: cat.unpaidWifi,
          otherDue: cat.unpaidOther,
          previousOutstanding: bill.previousOutstanding,
          previousDueRemaining,
          totalPayable: bill.totalPayable,
          totalPaid: bill.totalPaid,
          remainingDue: bill.remainingDue,
          status: bill.status,
          isLocked: Boolean(bill.isLocked),
        },
      }
    })

    const hasFilters = Boolean(search || status === 'active' || status === 'inactive')
    const [totalResidents, activeResidentsCount] = hasFilters
      ? await Promise.all([
          Resident.countDocuments(),
          Resident.countDocuments({ status: 'active' }),
        ])
      : [
          residents.length,
          residents.filter((r: { status?: string }) => r.status === 'active').length,
        ]
    const vacantRoomsCount = rooms.filter((r: { status?: string }) => r.status === 'vacant').length

    return NextResponse.json({
      residents: enrichedResidents,
      rooms,
      summary: {
        total: totalResidents,
        active: activeResidentsCount,
        vacant: vacantRoomsCount,
      },
    })
  } catch {
    return NextResponse.json({ error: 'Unable to load residents.' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const fullName = cleanString(body.fullName)
    const nickname = cleanString(body.nickname)
    const phone = cleanString(body.phone)
    const nidNumber = cleanString(body.nidNumber)
    const moveInDate = cleanString(body.moveInDate) || new Date().toISOString().slice(0, 10)
    const roomId = cleanString(body.roomId)
    const photoUrl = cleanString(body.photoUrl || body.profilePhoto?.url)
    const spousePhotoUrl = cleanString(body.spousePhotoUrl || body.spousePhoto?.url)
    const partnerName = cleanString(body.partnerName || body.spouseName)
    const partnerPhone = cleanString(body.partnerPhone)
    const partnerNid = cleanString(body.partnerNid)
    const permanentAddress = cleanString(body.permanentAddress)
    const nidFrontUrl = cleanString(body.nidFrontUrl || body.nidFront?.url)
    const nidBackUrl = cleanString(body.nidBackUrl || body.nidBack?.url)
    const hasMonthlyRent = body.monthlyRent !== '' && body.monthlyRent !== null && body.monthlyRent !== undefined
    const monthlyRent = hasMonthlyRent ? Number(body.monthlyRent) : NaN
    const hasSecurityDeposit = body.securityDeposit !== '' && body.securityDeposit !== null && body.securityDeposit !== undefined
    const securityDeposit = hasSecurityDeposit ? Number(body.securityDeposit) : null
    const hasWifiCharge = body.wifiCharge !== '' && body.wifiCharge !== null && body.wifiCharge !== undefined
    const wifiCharge = hasWifiCharge ? Number(body.wifiCharge) : 0

    if (!fullName || !phone || !roomId || !hasMonthlyRent) {
      return NextResponse.json({ error: 'Please complete all required fields.' }, { status: 400 })
    }
    if (fullName.length < 2) {
      return NextResponse.json({ error: 'Full name must be at least 2 characters.' }, { status: 400 })
    }
    if (!mongoose.isValidObjectId(roomId)) {
      return NextResponse.json({ error: 'Choose a valid room.' }, { status: 400 })
    }
    if (!Number.isFinite(monthlyRent) || monthlyRent < 0) {
      return NextResponse.json({ error: 'Monthly rent must be a non-negative number.' }, { status: 400 })
    }
    if (securityDeposit !== null && (!Number.isFinite(securityDeposit) || securityDeposit < 0)) {
      return NextResponse.json({ error: 'Security deposit must be a non-negative number.' }, { status: 400 })
    }
    if (!Number.isFinite(wifiCharge) || wifiCharge < 0) {
      return NextResponse.json({ error: 'WiFi charge must be a non-negative number.' }, { status: 400 })
    }

    await connectToDatabase()
    await ensureRoomsExist()

    const bilingual = await ensureBilingualResidentFields({
      fullName,
      nickname,
      fatherName: cleanString(body.fatherName),
      motherName: cleanString(body.motherName),
      spouseName: partnerName || cleanString(body.spouseName),
      permanentAddress,
      en: body.en && typeof body.en === 'object' ? body.en : null,
    })

    const session = await mongoose.startSession()
    let createdResidentId: mongoose.Types.ObjectId | null = null

    try {
      await session.withTransaction(async () => {
        const existingActive = await Resident.findOne({ roomId, status: 'active' }).session(session)
        if (existingActive) {
          throw new Error('ROOM_OCCUPIED')
        }

        const room = await Room.findOneAndUpdate(
          { _id: roomId, status: 'vacant' },
          {
            $set: {
              status: 'occupied',
              currentResident: bilingual.bn.fullName || fullName,
              currentResidentNickname: bilingual.bn.nickname || nickname || '',
              monthlyRent,
            },
          },
          { returnDocument: 'after', session, runValidators: true },
        )
        if (!room) {
          throw new Error('ROOM_OCCUPIED')
        }

        const [created] = await Resident.create(
          [
            {
              fullName: bilingual.bn.fullName || fullName,
              nickname: bilingual.bn.nickname || nickname,
              partnerName,
              partnerPhone,
              partnerNid,
              spouseName: bilingual.bn.spouseName || partnerName || cleanString(body.spouseName),
              spouseDateOfBirth: cleanString(body.spouseDateOfBirth),
              fatherName: bilingual.bn.fatherName,
              motherName: bilingual.bn.motherName,
              phone,
              alternativePhone: cleanString(body.alternativePhone),
              phoneImei: cleanString(body.phoneImei),
              nidNumber,
              dateOfBirth: cleanString(body.dateOfBirth),
              permanentAddress: bilingual.bn.permanentAddress,
              en: bilingual.en,
              presentAddress: cleanString(body.presentAddress),
              occupation: cleanString(body.occupation),
              emergencyContact: cleanString(body.emergencyContact),
              roomId: room._id,
              monthlyRent,
              rentPaymentType: body.rentPaymentType === 'postpaid' ? 'postpaid' : 'running',
              wifiCharge,
              advanceBalance: 0,
              securityDeposit,
              moveInDate,
              moveOutDate: null,
              status: 'active',
              profilePhoto: photoUrl
                ? { url: photoUrl, name: `${fullName}-photo`, unavailable: false }
                : { unavailable: true },
              spousePhoto: spousePhotoUrl
                ? { url: spousePhotoUrl, name: `${fullName}-spouse-photo`, unavailable: false }
                : { unavailable: true },
              nidFront: nidFrontUrl
                ? { url: nidFrontUrl, name: `${fullName}-nid-front`, unavailable: false }
                : { unavailable: true },
              nidBack: nidBackUrl
                ? { url: nidBackUrl, name: `${fullName}-nid-back`, unavailable: false }
                : { unavailable: true },
            },
          ],
          { session },
        )
        createdResidentId = created._id
      })
    } catch (error) {
      if ((error as Error).message === 'ROOM_OCCUPIED' || (error as { code?: number }).code === 11000) {
        return NextResponse.json({ error: 'That room is already occupied.' }, { status: 409 })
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

    // If any photo was uploaded before room selection (stored in renters/general/), relocate it cleanly to renters/<roomNumber>/<type>-room<roomNumber>-<timestamp>.<ext>
    const blobToken =
      process.env.BLOB_READ_WRITE_TOKEN?.trim() || process.env.RENTERS_READ_WRITE_TOKEN?.trim() || ''
    if (blobToken && createdResidentId) {
      const createdDoc = await Resident.findById(createdResidentId).populate('roomId')
      const rmNum = (createdDoc?.roomId as { roomNumber?: number } | null)?.roomNumber
      if (createdDoc && rmNum) {
        const roomFolder = String(rmNum).padStart(2, '0')
        const residentFolder = sanitizeBlobFolderName(
          createdDoc.en?.fullName || createdDoc.fullName,
        )
        const fieldMap: Array<['profilePhoto' | 'spousePhoto' | 'nidFront' | 'nidBack', string]> = [
          ['profilePhoto', 'renter-photo'],
          ['spousePhoto', 'spouse-photo'],
          ['nidFront', 'nid-front'],
          ['nidBack', 'nid-back'],
        ]
        let movedAny = false
        for (const [field, prefix] of fieldMap) {
          const rawUrl = unwrapBlobUrl(createdDoc[field]?.url)
          if (!isVercelBlobUrl(rawUrl)) continue
          const pathname = new URL(rawUrl).pathname
          const expectedDir = residentFolder
            ? `/renters/${roomFolder}/${residentFolder}/`
            : `/renters/${roomFolder}/`
          if (pathname.startsWith(expectedDir) || decodeURIComponent(pathname).startsWith(expectedDir)) continue
          try {
            const extMatch = pathname.match(/\.([a-zA-Z0-9]+)$/)
            const ext = (extMatch?.[1] || 'jpg').toLowerCase()
            const targetPath = residentFolder
              ? `renters/${roomFolder}/${residentFolder}/${prefix}-room${roomFolder}-${Date.now()}.${ext}`
              : `renters/${roomFolder}/${prefix}-room${roomFolder}-${Date.now()}.${ext}`
            const isPrivate = rawUrl.includes('.private.blob.')
            const copied = await copy(rawUrl, targetPath, {
              access: isPrivate ? 'private' : 'public',
              token: blobToken,
            })
            const nextDisplayUrl = copied.url.includes('.private.blob.')
              ? `/api/upload?blob=${encodeURIComponent(copied.url)}`
              : copied.url
            createdDoc[field] = {
              url: nextDisplayUrl,
              name: `${prefix}-room${roomFolder}.${ext}`,
              unavailable: false,
            }
            movedAny = true
            await del(rawUrl, { token: blobToken }).catch(() => {})
          } catch (moveErr) {
            console.error(`Failed to relocate ${field} from general to room ${roomFolder}:`, moveErr)
          }
        }
        if (movedAny) {
          await createdDoc.save()
        }
      }
    }

    const populatedResident = await Resident.findById(createdResidentId).populate('roomId').lean()
    const assignedRoomNum = (populatedResident?.roomId as { roomNumber?: number } | null)?.roomNumber ?? null
    await recordActivity(request, {
      action: 'resident_added',
      category: 'resident',
      summary: `Added resident ${fullName}${nickname ? ` (${nickname})` : ''}${assignedRoomNum ? ` to Room ${assignedRoomNum}` : ''} — Rent ৳${monthlyRent}`,
      roomNumber: assignedRoomNum,
      amount: monthlyRent,
    })
    return NextResponse.json({ resident: populatedResident }, { status: 201 })
  } catch {
    return NextResponse.json({ error: 'Unable to create resident.' }, { status: 500 })
  }
}
