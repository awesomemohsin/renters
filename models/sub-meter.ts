import mongoose, { Schema, type InferSchemaType } from 'mongoose'
import { ensureRoomsExist, Room } from '@/models/room'

const subMeterSchema = new Schema(
  {
    roomId: { type: Schema.Types.ObjectId, ref: 'Room', required: true },
    roomNumber: { type: Number, required: true, min: 1, max: 26 },
    meterNumber: { type: String, default: null, trim: true },
    location: { type: String, default: '', trim: true },
    installationDate: { type: String, default: '' },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
      required: true,
    },
    description: { type: String, default: '', trim: true },
    defaultAdjustmentType: {
      type: String,
      enum: ['per_unit', 'none', 'fixed', 'round_10'],
      default: 'per_unit',
      required: true,
    },
    defaultAdjustmentValue: {
      type: Number,
      default: 1,
      min: 0,
    },
    defaultRoundToTen: {
      type: Boolean,
      default: false,
    },
    hasHistoricalReadings: { type: Boolean, default: false },
  },
  { timestamps: true },
)

subMeterSchema.index(
  { roomId: 1, status: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'active' },
  },
)

subMeterSchema.index(
  { meterNumber: 1 },
  {
    unique: true,
    partialFilterExpression: { meterNumber: { $type: 'string' } },
  },
)

export type SubMeterDocument = InferSchemaType<typeof subMeterSchema> & {
  _id: mongoose.Types.ObjectId
}

if (
  mongoose.models.SubMeter &&
  !mongoose.models.SubMeter.schema.path('defaultAdjustmentValue')
) {
  delete mongoose.models.SubMeter
}

export const SubMeter =
  mongoose.models.SubMeter || mongoose.model('SubMeter', subMeterSchema)

let subMetersEnsuredPromise: Promise<void> | null = null

export async function ensureSubMetersExist() {
  if (subMetersEnsuredPromise) return subMetersEnsuredPromise
  subMetersEnsuredPromise = (async () => {
    await ensureRoomsExist()
    const count = await SubMeter.estimatedDocumentCount()
    if (count >= 26) return
    const rooms = await Room.find().sort({ roomNumber: 1 }).lean()
    const existing = await SubMeter.find({
      roomId: { $in: rooms.map((room) => room._id) },
    })
      .select('roomId')
      .lean()

    const existingRoomIds = new Set(existing.map((item) => String(item.roomId)))
    const missingRooms = rooms.filter((room) => !existingRoomIds.has(String(room._id)))

    if (missingRooms.length === 0) return

    const operations = missingRooms.map((room) => ({
      updateOne: {
        filter: { roomId: room._id },
        update: {
          $setOnInsert: {
            roomId: room._id,
            roomNumber: room.roomNumber,
            meterNumber: null,
            location: '',
            installationDate: '',
            status: 'active',
            description: '',
            hasHistoricalReadings: false,
          },
        },
        upsert: true,
      },
    }))

    await SubMeter.bulkWrite(operations, { ordered: false })
  })().catch((err) => {
    subMetersEnsuredPromise = null
    throw err
  })
  return subMetersEnsuredPromise
}

