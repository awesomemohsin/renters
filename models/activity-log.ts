import mongoose, { Schema, type InferSchemaType } from 'mongoose'

const activityLogSchema = new Schema(
  {
    actorUsername: { type: String, required: true, trim: true, default: 'owner' },
    actorName: { type: String, required: true, trim: true, default: 'Owner' },
    actorRole: {
      type: String,
      enum: ['owner', 'manager', 'admin'],
      default: 'owner',
      required: true,
    },
    action: { type: String, required: true, trim: true },
    category: {
      type: String,
      enum: ['auth', 'payment', 'resident', 'electricity', 'bill', 'wifi', 'room', 'account'],
      required: true,
    },
    summary: { type: String, required: true, trim: true },
    roomNumber: { type: Number, default: null },
    amount: { type: Number, default: null },
    billingMonth: { type: String, default: '', trim: true },
    ipAddress: { type: String, default: '', trim: true },
    metadata: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
)

activityLogSchema.index({ createdAt: -1 })
activityLogSchema.index({ actorUsername: 1, createdAt: -1 })
activityLogSchema.index({ category: 1, createdAt: -1 })

export type ActivityLogDocument = InferSchemaType<typeof activityLogSchema> & {
  _id: mongoose.Types.ObjectId
}

export const ActivityLog =
  mongoose.models.ActivityLog || mongoose.model('ActivityLog', activityLogSchema)
