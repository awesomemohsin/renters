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

const wifiSubscriberSchema = new Schema(
  {
    roomNumber: { type: Number, required: true, min: 1, max: 26 },
    floor: { type: Number, required: true, min: 1, max: 5 },
    personName: { type: String, required: true, trim: true },
    phone: { type: String, default: '', trim: true },
    monthlyCharge: { type: Number, required: true, min: 0, default: 0 },
    deviceCount: { type: Number, required: true, min: 1, default: 1 },
    devices: { type: [wifiDeviceRefSchema], default: [] },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
      required: true,
    },
    notes: { type: String, default: '', trim: true },
    payments: { type: [wifiPaymentRecordSchema], default: [] },
  },
  { timestamps: true },
)

wifiSubscriberSchema.index({ roomNumber: 1, status: 1 })

export type WiFiSubscriberDocument = InferSchemaType<typeof wifiSubscriberSchema> & {
  _id: mongoose.Types.ObjectId
}

export const WiFiSubscriber =
  mongoose.models.WiFiSubscriber ||
  mongoose.model('WiFiSubscriber', wifiSubscriberSchema)
