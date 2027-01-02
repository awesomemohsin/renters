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
import {
  computeBillCategoryState,
  fromPaisa,
  recalculateResidentBillChain,
  toPaisa,
} from '@/lib/monthly-billing'
import { MonthlyBill } from '@/models/monthly-bill'
import { Payment } from '@/models/payment'
import { Resident } from '@/models/resident'
import { Room } from '@/models/room'

const STRING_FIELDS = [
  'fullName',
  'nickname',
  'partnerName',
  'partnerPhone',
  'partnerNid',
  'spouseName',
  'spouseDateOfBirth',
  'fatherName',
  'motherName',
  'phone',
  'alternativePhone',
  'phoneImei',
  'nidNumber',
  'dateOfBirth',
  'permanentAddress',
  'presentAddress',
  'occupation',
  'emergencyContact',
  'moveInDate',
] as const

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  if (!mongoose.isValidObjectId(id)) {
    return NextResponse.json({ error: 'Invalid resident.' }, { status: 400 })
  }
  try {
    await connectToDatabase()
    const resident = await Resident.findById(id).populate('roomId').lean()
    if (!resident) {
      return NextResponse.json({ error: 'Resident not found.' }, { status: 404 })
    }
    const [rawBills, payments] = await Promise.all([
      MonthlyBill.find({ residentId: id }).sort({ billingMonth: -1 }).lean(),
      Payment.find({ residentId: id }).sort({ paymentDate: -1, createdAt: -1 }).lean(),
    ])
    const bills = rawBills.map((bill: {
      monthlyRent: number
      totalElectricity: number
      wifiCharge: number
      additionalCharges?: { amount: number }[]
      adjustments?: { amount: number; type: 'discount' | 'positive' | 'negative' }[]
      rentPaid?: number
      electricityPaid?: number
      wifiPaid?: number
      otherChargesPaid?: number
    } & Record<string, unknown>) => ({
      ...bill,
      categoryState: computeBillCategoryState(bill),
    }))
    return NextResponse.json({ resident, bills, payments })
  } catch {
    return NextResponse.json({ error: 'Unable to load resident.' }, { status: 500 })
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  if (!mongoose.isValidObjectId(id)) {
    return NextResponse.json({ error: 'Invalid resident.' }, { status: 400 })
  }

  try {
    const body = await request.json()
    await connectToDatabase()

    // Pre-translate any modified bilingual fields outside the MongoDB transaction
    const hasBilingualUpdate =
      body.action !== 'vacate' &&
      ['fullName', 'nickname', 'fatherName', 'motherName', 'spouseName', 'permanentAddress'].some(
        (k) => body[k] !== undefined,
      )
    let translatedPair: Awaited<ReturnType<typeof ensureBilingualResidentFields>> | null = null
    if (hasBilingualUpdate) {
      const existing = await Resident.findById(id)
        .select('fullName nickname fatherName motherName spouseName permanentAddress en')
        .lean()
      if (existing) {
        const pickChanged = (k: 'fullName' | 'nickname' | 'fatherName' | 'motherName' | 'spouseName' | 'permanentAddress') =>
          body[k] !== undefined ? String(body[k] ?? '').trim() : String((existing as Record<string, unknown>)[k] ?? '')
        const existingEn = (existing as { en?: Record<string, string> }).en || {}
        const nextEn: Record<string, string> = {}
        for (const k of ['fullName', 'nickname', 'fatherName', 'motherName', 'spouseName', 'permanentAddress'] as const) {
          if (body[k] === undefined && existingEn[k]) {
            nextEn[k] = existingEn[k]
          }
        }
        translatedPair = await ensureBilingualResidentFields({
          fullName: pickChanged('fullName'),
          nickname: pickChanged('nickname'),
          fatherName: pickChanged('fatherName'),
          motherName: pickChanged('motherName'),
          spouseName: pickChanged('spouseName'),
          permanentAddress: pickChanged('permanentAddress'),
          en: nextEn,
        })
      }
    }

    const session = await mongoose.startSession()
    const blobUrlsToDelete: string[] = []
    let depositSettled = 0
    let refundableDeposit = 0
    try {
      await session.withTransaction(async () => {
        const resident = await Resident.findById(id).session(session)
        if (!resident) {
          throw new Error('RESIDENT_NOT_FOUND')
        }

        if (body.action === 'vacate') {
          if (resident.status === 'inactive') {
            throw new Error('ALREADY_VACATED')
          }

          const today = new Date().toISOString().slice(0, 10)
          const rawMoveOut = typeof body.moveOutDate === 'string' ? body.moveOutDate.trim() : ''
          const moveOutDate = /^\d{4}-\d{2}-\d{2}$/.test(rawMoveOut) ? rawMoveOut : today

          const roomDoc = resident.roomId
            ? await Room.findById(resident.roomId).session(session)
            : null

          // Optional: Settle unpaid bills using securityDeposit before vacating
          const currentDepositPaisa = toPaisa(resident.securityDeposit ?? 0)
          const settleWithDeposit = Boolean(body.settleWithDeposit)
          depositSettled = 0
          refundableDeposit = fromPaisa(currentDepositPaisa)

          if (settleWithDeposit && currentDepositPaisa > 0) {
            const unpaidBills = await MonthlyBill.find({
              residentId: resident._id,
              remainingDue: { $gt: 0 },
            })
              .sort({ billingMonth: 1 })
              .session(session)

            const latestBill = unpaidBills[unpaidBills.length - 1]
            const totalDuePaisa = latestBill ? toPaisa(latestBill.remainingDue) : 0
            const requestedPaisa =
              body.depositUsedAmount !== undefined && Number(body.depositUsedAmount) > 0
                ? toPaisa(body.depositUsedAmount)
                : currentDepositPaisa
            const maxApplyPaisa = Math.min(currentDepositPaisa, requestedPaisa, totalDuePaisa)

            if (maxApplyPaisa > 0 && unpaidBills.length > 0) {
              let remainingApply = maxApplyPaisa
              let totalElecPaisa = 0
              let totalRentPaisa = 0
              let totalWifiPaisa = 0
              let totalOtherPaisa = 0
              const allocDetails: {
                targetBillId: mongoose.Types.ObjectId
                billingMonth: string
                category: 'rent' | 'electricity' | 'wifi' | 'other' | 'advance'
                amount: number
              }[] = []

              for (const bill of unpaidBills) {
                if (remainingApply <= 0) break
                const cat = computeBillCategoryState(bill)

                const elecPay = Math.min(remainingApply, toPaisa(cat.unpaidElectricity))
                if (elecPay > 0) {
                  bill.electricityPaid = fromPaisa(toPaisa(bill.electricityPaid) + elecPay)
                  remainingApply -= elecPay
                  totalElecPaisa += elecPay
                  allocDetails.push({
                    targetBillId: bill._id,
                    billingMonth: bill.billingMonth,
                    category: 'electricity',
                    amount: fromPaisa(elecPay),
                  })
                }

                const rentPay = Math.min(remainingApply, toPaisa(cat.unpaidRent))
                if (rentPay > 0) {
                  bill.rentPaid = fromPaisa(toPaisa(bill.rentPaid) + rentPay)
                  remainingApply -= rentPay
                  totalRentPaisa += rentPay
                  allocDetails.push({
                    targetBillId: bill._id,
                    billingMonth: bill.billingMonth,
                    category: 'rent',
                    amount: fromPaisa(rentPay),
                  })
                }

                const wifiPay = Math.min(remainingApply, toPaisa(cat.unpaidWifi))
                if (wifiPay > 0) {
                  bill.wifiPaid = fromPaisa(toPaisa(bill.wifiPaid) + wifiPay)
                  remainingApply -= wifiPay
                  totalWifiPaisa += wifiPay
                  allocDetails.push({
                    targetBillId: bill._id,
                    billingMonth: bill.billingMonth,
                    category: 'wifi',
                    amount: fromPaisa(wifiPay),
                  })
                }

                const otherPay = Math.min(remainingApply, toPaisa(cat.unpaidOther))
                if (otherPay > 0) {
                  bill.otherChargesPaid = fromPaisa(toPaisa(bill.otherChargesPaid) + otherPay)
                  remainingApply -= otherPay
                  totalOtherPaisa += otherPay
                  allocDetails.push({
                    targetBillId: bill._id,
                    billingMonth: bill.billingMonth,
                    category: 'other',
                    amount: fromPaisa(otherPay),
                  })
                }

                await bill.save({ session })
              }

              const actualAppliedPaisa = maxApplyPaisa - remainingApply
              if (actualAppliedPaisa > 0 && latestBill) {
                await Payment.create(
                  [
                    {
                      residentId: resident._id,
                      roomId: resident.roomId || latestBill.roomId,
                      billId: latestBill._id,
                      residentName: resident.fullName,
                      roomNumber: roomDoc?.roomNumber ?? latestBill.roomNumber,
                      paymentDate: moveOutDate,
                      billingMonth: latestBill.billingMonth,
                      amountReceived: fromPaisa(actualAppliedPaisa),
                      paymentMethod: 'Advance Credit',
                      notes: 'জামানত / সিকিউরিটি ডিপোজিট থেকে সমন্বয় (Vacate Settlement)',
                      rentAllocation: fromPaisa(totalRentPaisa),
                      electricityAllocation: fromPaisa(totalElecPaisa),
                      wifiAllocation: fromPaisa(totalWifiPaisa),
                      otherAllocation: fromPaisa(totalOtherPaisa),
                      previousDueAllocation: 0,
                      advanceAllocation: 0,
                      allocationDetails: allocDetails,
                      status: 'completed',
                    },
                  ],
                  { session },
                )

                await recalculateResidentBillChain(resident._id, session)
                depositSettled = fromPaisa(actualAppliedPaisa)
                refundableDeposit = fromPaisa(Math.max(0, currentDepositPaisa - actualAppliedPaisa))
                resident.securityDeposit = refundableDeposit
              }
            }
          }

          if (resident.roomId) {
            await Room.findByIdAndUpdate(
              resident.roomId,
              { $set: { status: 'vacant', currentResident: null, currentResidentNickname: null } },
              { session, runValidators: true },
            )
          }

          resident.status = 'inactive'
          resident.moveOutDate = moveOutDate
          resident.wifiCharge = 0
          // Historical roomId is preserved intentionally for historical records.

          await resident.save({ session })
        } else {
          for (const key of STRING_FIELDS) {
            if (body[key] !== undefined) {
              resident[key] = typeof body[key] === 'string' ? body[key].trim() : String(body[key] ?? '')
            }
          }

          if (translatedPair) {
            resident.fullName = translatedPair.bn.fullName || resident.fullName
            resident.nickname = translatedPair.bn.nickname
            resident.fatherName = translatedPair.bn.fatherName
            resident.motherName = translatedPair.bn.motherName
            resident.spouseName = translatedPair.bn.spouseName
            resident.permanentAddress = translatedPair.bn.permanentAddress
            resident.en = translatedPair.en
          }

          if (!resident.fullName || resident.fullName.length < 2) {
            throw new Error('INVALID_FULL_NAME')
          }
          if (!resident.phone) {
            throw new Error('INVALID_PHONE')
          }
          if (!resident.moveInDate) {
            throw new Error('INVALID_MOVE_IN_DATE')
          }

          if (body.monthlyRent !== undefined) {
            const rent = body.monthlyRent === '' || body.monthlyRent === null ? NaN : Number(body.monthlyRent)
            if (!Number.isFinite(rent) || rent < 0) {
              throw new Error('INVALID_MONTHLY_RENT')
            }
            resident.monthlyRent = rent
          }

          if (body.securityDeposit !== undefined) {
            if (body.securityDeposit === '' || body.securityDeposit === null) {
              resident.securityDeposit = null
            } else {
              const deposit = Number(body.securityDeposit)
              if (!Number.isFinite(deposit) || deposit < 0) {
                throw new Error('INVALID_SECURITY_DEPOSIT')
              }
              resident.securityDeposit = deposit
            }
          }

          if (body.rentPaymentType !== undefined) {
            resident.rentPaymentType = body.rentPaymentType === 'postpaid' ? 'postpaid' : 'running'
          }

          if (body.wifiCharge !== undefined) {
            if (body.wifiCharge === '' || body.wifiCharge === null) {
              resident.wifiCharge = 0
            } else {
              const wifi = Number(body.wifiCharge)
              if (!Number.isFinite(wifi) || wifi < 0) {
                throw new Error('INVALID_WIFI_CHARGE')
              }
              resident.wifiCharge = wifi
            }
          }

          const trackReplacedBlob = (oldUrl?: string | null, nextDoc?: { url?: string | null } | null) => {
            const nextUrl = nextDoc?.url ?? null
            const rawOldUrl = unwrapBlobUrl(oldUrl)
            const rawNextUrl = unwrapBlobUrl(nextUrl)
            if (isVercelBlobUrl(rawOldUrl) && rawOldUrl !== rawNextUrl) {
              blobUrlsToDelete.push(rawOldUrl)
            }
          }

          if (body.profilePhoto !== undefined) {
            trackReplacedBlob(resident.profilePhoto?.url, body.profilePhoto)
            resident.profilePhoto = body.profilePhoto
          }
          if (body.spousePhoto !== undefined) {
            trackReplacedBlob(resident.spousePhoto?.url, body.spousePhoto)
            resident.spousePhoto = body.spousePhoto
          }
          if (body.nidFront !== undefined) {
            trackReplacedBlob(resident.nidFront?.url, body.nidFront)
            resident.nidFront = body.nidFront
          }
          if (body.nidBack !== undefined) {
            trackReplacedBlob(resident.nidBack?.url, body.nidBack)
            resident.nidBack = body.nidBack
          }
          if (body.otherDocuments !== undefined && Array.isArray(body.otherDocuments)) {
            resident.otherDocuments = body.otherDocuments
          }

          await resident.save({ session })

          if (resident.status === 'active' && resident.roomId) {
            await Room.findByIdAndUpdate(
              resident.roomId,
              {
                $set: {
                  status: 'occupied',
                  currentResident: resident.fullName,
                  currentResidentNickname: resident.nickname || '',
                  monthlyRent: resident.monthlyRent,
                },
              },
              { session, runValidators: true },
            )
          }
        }
      })
    } catch (error) {
      const code = (error as Error).message
      if (code === 'RESIDENT_NOT_FOUND') {
        return NextResponse.json({ error: 'Resident not found.' }, { status: 404 })
      }
      if (code === 'ALREADY_VACATED') {
        return NextResponse.json({ error: 'Resident has already vacated.' }, { status: 400 })
      }
      if (
        code === 'INVALID_FULL_NAME' ||
        code === 'INVALID_PHONE' ||
        code === 'INVALID_MOVE_IN_DATE' ||
        code === 'INVALID_MONTHLY_RENT' ||
        code === 'INVALID_SECURITY_DEPOSIT' ||
        code === 'INVALID_WIFI_CHARGE'
      ) {
        return NextResponse.json({ error: 'Please provide valid resident details.' }, { status: 400 })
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

    // Purge any replaced or deleted images from Vercel Blob storage after DB commit
    const blobToken =
      process.env.BLOB_READ_WRITE_TOKEN?.trim() || process.env.RENTERS_READ_WRITE_TOKEN?.trim() || ''
    if (blobToken && blobUrlsToDelete.length > 0) {
      await Promise.allSettled(blobUrlsToDelete.map((url) => del(url, { token: blobToken })))
    }

    // When vacating a resident, move their active room photos to renters/<roomNumber>/old/<timestamp>
    if (body.action === 'vacate' && blobToken) {
      const vacatedDoc = await Resident.findById(id).populate('roomId')
      if (vacatedDoc) {
        const rmNum = (vacatedDoc.roomId as { roomNumber?: number } | null)?.roomNumber
        const roomFolder = rmNum ? String(rmNum).padStart(2, '0') : 'general'
        const residentFolder = sanitizeBlobFolderName(
          vacatedDoc.en?.fullName || vacatedDoc.fullName,
        )
        const photoFields = ['profilePhoto', 'spousePhoto', 'nidFront', 'nidBack'] as const
        let movedAny = false

        for (const field of photoFields) {
          const rawUrl = unwrapBlobUrl(vacatedDoc[field]?.url)
          if (!isVercelBlobUrl(rawUrl)) continue
          if (rawUrl.includes(`/old/`)) continue

          try {
            const urlObj = new URL(rawUrl)
            const segments = urlObj.pathname.split('/').filter(Boolean)
            const fileName = segments[segments.length - 1] || `${Date.now()}-${field}.jpg`
            const archivePath = residentFolder
              ? `renters/${roomFolder}/old/${residentFolder}/${fileName}`
              : `renters/${roomFolder}/old/${fileName}`
            const isPrivate = rawUrl.includes('.private.blob.')
            const copied = await copy(rawUrl, archivePath, {
              access: isPrivate ? 'private' : 'public',
              token: blobToken,
            })
            const archivedDisplayUrl = copied.url.includes('.private.blob.')
              ? `/api/upload?blob=${encodeURIComponent(copied.url)}`
              : copied.url
            vacatedDoc[field] = {
              url: archivedDisplayUrl,
              name: vacatedDoc[field]?.name ?? fileName,
              unavailable: false,
            }
            movedAny = true
            await del(rawUrl, { token: blobToken }).catch(() => {})
          } catch (moveErr) {
            console.error(`Failed to archive ${field} blob on vacate:`, moveErr)
          }
        }

        if (movedAny) {
          await vacatedDoc.save()
        }
      }
    }

    const updatedResident = await Resident.findById(id).populate('roomId').lean()
    if (updatedResident) {
      const rmNum = (updatedResident.roomId as { roomNumber?: number } | null)?.roomNumber ?? null
      await recordActivity(request, {
        action: body.action === 'vacate' ? 'resident_vacated' : 'resident_updated',
        category: 'resident',
        summary:
          body.action === 'vacate'
            ? `Vacated resident ${updatedResident.fullName}${rmNum ? ` from Room ${rmNum}` : ''}${depositSettled > 0 ? ` (settled ৳${depositSettled} from deposit, refund ৳${refundableDeposit})` : ''}`
            : `Updated profile for ${updatedResident.fullName}${rmNum ? ` (Room ${rmNum})` : ''}`,
        roomNumber: rmNum,
        amount: depositSettled > 0 ? depositSettled : null,
      })
    }
    return NextResponse.json({ resident: updatedResident, depositSettled, refundableDeposit })
  } catch {
    return NextResponse.json({ error: 'Unable to update resident.' }, { status: 500 })
  }
}
