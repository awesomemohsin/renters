import mongoose, { Schema, type InferSchemaType } from 'mongoose'

const pushSubscriptionSchema = new Schema(
  {
    endpoint: { type: String, required: true, unique: true, trim: true },
    keys: {
      p256dh: { type: String, required: true, trim: true },
      auth: { type: String, required: true, trim: true },
    },
    username: { type: String, default: 'owner', trim: true },
    userAgent: { type: String, default: '', trim: true },
    enabled: { type: Boolean, default: true },
  },
  { timestamps: true },
)

export type PushSubscriptionDocument = InferSchemaType<typeof pushSubscriptionSchema> & {
  _id: mongoose.Types.ObjectId
}

export const PushSubscriptionModel =
  mongoose.models.PushSubscription ||
  mongoose.model('PushSubscription', pushSubscriptionSchema)
