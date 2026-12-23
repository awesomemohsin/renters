import mongoose, { Schema, type InferSchemaType } from 'mongoose'

const roomSplitSchema = new Schema(
  {
    roomId: { type: Schema.Types.ObjectId, ref: 'Room', required: true },
    percentage: { type: Number, required: true, min: 0, max: 100 },
  },
  { _id: false },
)

const mainMeterSchema = new Schema(
  {
    slotNumber: { type: Number, required: true, unique: true, min: 1, max: 13 },
    meterCategory: {
      type: String,
      enum: ['tenant', 'own_use'],
      default: 'tenant',
      required: true,
    },
    billingMode: {
      type: String,
      enum: ['sub_meter', 'percentage'],
      default: 'sub_meter',
      required: true,
    },
    roomSplitPercentages: {
      type: [roomSplitSchema],
      default: [],
    },
    name: { type: String, required: true, trim: true, minlength: 2 },
    serialNumber: { type: String, default: null, trim: true },
    meterNumber: { type: String, default: null, trim: true },
    location: { type: String, default: '', trim: true },
    description: { type: String, default: '', trim: true },
    assignedRooms: {
      type: [{ type: Schema.Types.ObjectId, ref: 'Room' }],
      default: [],
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
      required: true,
    },
    hasHistoricalReadings: { type: Boolean, default: false },
  },
  { timestamps: true },
)

mainMeterSchema.index(
  { meterNumber: 1 },
  {
    unique: true,
    partialFilterExpression: { meterNumber: { $type: 'string' } },
  },
)

mainMeterSchema.index(
  { assignedRooms: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: 'active',
      'assignedRooms.0': { $exists: true },
    },
  },
)

export type MainMeterDocument = InferSchemaType<typeof mainMeterSchema> & {
  _id: mongoose.Types.ObjectId
}

if (
  mongoose.models.MainMeter &&
  !mongoose.models.MainMeter.schema.path('billingMode')
) {
  delete mongoose.models.MainMeter
}

export const MainMeter =
  mongoose.models.MainMeter || mongoose.model('MainMeter', mainMeterSchema)

export const MAIN_METER_SLOTS: {
  slotNumber: number
  name: string
  serialNumber: string
  meterCategory: 'tenant' | 'own_use'
}[] = [
  { slotNumber: 1, name: 'Main Meter 01', serialNumber: '1117', meterCategory: 'tenant' },
  { slotNumber: 2, name: 'Main Meter 02', serialNumber: '1140', meterCategory: 'tenant' },
  { slotNumber: 3, name: 'Main Meter 03', serialNumber: '1141', meterCategory: 'tenant' },
  { slotNumber: 4, name: 'Main Meter 04', serialNumber: '1520', meterCategory: 'tenant' },
  { slotNumber: 5, name: 'Main Meter 05', serialNumber: '1521', meterCategory: 'tenant' },
  { slotNumber: 6, name: 'Main Meter 06', serialNumber: '1522', meterCategory: 'tenant' },
  { slotNumber: 7, name: 'Main Meter 07', serialNumber: '1523', meterCategory: 'tenant' },
  { slotNumber: 8, name: 'Main Meter 08', serialNumber: '1594', meterCategory: 'tenant' },
  { slotNumber: 9, name: 'Main Meter 09', serialNumber: '1595', meterCategory: 'tenant' },
  { slotNumber: 10, name: 'Main Meter 10', serialNumber: '1596', meterCategory: 'tenant' },
  { slotNumber: 11, name: 'IPS', serialNumber: '1591', meterCategory: 'own_use' },
  { slotNumber: 12, name: 'Kitchen', serialNumber: '1592', meterCategory: 'own_use' },
  { slotNumber: 13, name: 'Motor', serialNumber: '1593', meterCategory: 'own_use' },
]

let mainMetersEnsuredPromise: Promise<void> | null = null

export async function ensureMainMetersExist() {
  if (mainMetersEnsuredPromise) return mainMetersEnsuredPromise
  mainMetersEnsuredPromise = (async () => {
    const count = await MainMeter.estimatedDocumentCount()
    if (count >= 13) return
    const operations = MAIN_METER_SLOTS.map(({ slotNumber, name, serialNumber, meterCategory }) => ({
      updateOne: {
        filter: { slotNumber },
        update: {
          $setOnInsert: {
            slotNumber,
            meterCategory,
            name,
            serialNumber,
            meterNumber: null,
            location: '',
            description: '',
            assignedRooms: [],
            status: 'active',
            hasHistoricalReadings: false,
          },
        },
        upsert: true,
      },
    }))

    await MainMeter.bulkWrite(operations, { ordered: false })
  })().catch((err) => {
    mainMetersEnsuredPromise = null
    throw err
  })
  return mainMetersEnsuredPromise
}

