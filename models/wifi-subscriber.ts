import mongoose, { Schema, type InferSchemaType } from 'mongoose'

const wifiDeviceRefSchema = new Schema(
  {
    label: { type: String, default: '', trim: true },
    macRef: { type: String, default: '', trim: true, uppercase: true },
  },
  { _id: false },
)

const wifiPaymentRecordSchema = new Schema(
  {
    billingMonth: {
      type: String,
      required: true,
      trim: true,
      match: /^\d{4}-(0[1-9]|1[0-2])$/,
    },
    amount: { type: Number, required: true, min: 0 },
    paidDate: { type: String, required: true, trim: true },
    method: { type: String, default: 'Cash', trim: true },
    notes: { type: String, default: '', trim: true },
    recordedAt: { type: Date, default: Date.now },
  },
  { _id: true },
)

const wifiChargeHistorySchema = new Schema(
  {
    fromMonth: {
      type: String,
      required: true,
      trim: true,
      match: /^\d{4}-(0[1-9]|1[0-2])$/,
    },
    monthlyCharge: { type: Number, required: true, min: 0 },
  },
  { _id: false },
)

const wifiAdjustmentSchema = new Schema(
  {
    billingMonth: {
      type: String,
      required: true,
      trim: true,
      match: /^\d{4}-(0[1-9]|1[0-2])$/,
    },
    amount: { type: Number, required: true, min: 0 },
    date: { type: String, required: true, trim: true },
    notes: { type: String, default: '', trim: true },
    recordedAt: { type: Date, default: Date.now },
  },
  { _id: true },
)

const wifiSubscriberSchema = new Schema(
  {
    roomNumber: { type: Number, required: true, min: 1, max: 26 },
    floor: { type: Number, required: true, min: 1, max: 5 },
    personName: { type: String, required: true, trim: true },
    phone: { type: String, default: '', trim: true },
    monthlyCharge: { type: Number, required: true, min: 0, default: 0 },
    initialDue: { type: Number, default: 0, min: 0 },
    startMonth: {
      type: String,
      default: () => new Date().toISOString().slice(0, 7),
      trim: true,
    },
    endMonth: {
      type: String,
      default: null,
      trim: true,
    },
    chargeHistory: { type: [wifiChargeHistorySchema], default: [] },
    deviceCount: { type: Number, required: true, min: 1, default: 1 },
    devices: { type: [wifiDeviceRefSchema], default: [] },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
      required: true,
    },
    routerDisconnectStatus: {
      type: String,
      enum: ['none', 'pending', 'confirmed'],
      default: 'none',
    },
    routerDisconnectRemindAt: {
      type: Date,
      default: null,
    },
    notes: { type: String, default: '', trim: true },
    payments: { type: [wifiPaymentRecordSchema], default: [] },
    adjustments: { type: [wifiAdjustmentSchema], default: [] },
  },
  { timestamps: true },
)

wifiSubscriberSchema.index({ roomNumber: 1, status: 1 })

export type WiFiSubscriberDocument = InferSchemaType<typeof wifiSubscriberSchema> & {
  _id: mongoose.Types.ObjectId
}

if (
  mongoose.models.WiFiSubscriber &&
  (!mongoose.models.WiFiSubscriber.schema.path('startMonth') ||
    !mongoose.models.WiFiSubscriber.schema.path('adjustments') ||
    !mongoose.models.WiFiSubscriber.schema.path('initialDue') ||
    !mongoose.models.WiFiSubscriber.schema.path('routerDisconnectStatus'))
) {
  delete mongoose.models.WiFiSubscriber
}

export const WiFiSubscriber =
  mongoose.models.WiFiSubscriber ||
  mongoose.model('WiFiSubscriber', wifiSubscriberSchema)
