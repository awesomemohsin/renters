import mongoose, { Schema, type InferSchemaType } from 'mongoose'

const userSchema = new Schema(
  {
    username: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      minlength: 2,
      maxlength: 40,
    },
    displayName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    role: {
      type: String,
      enum: ['owner', 'manager'],
      default: 'manager',
      required: true,
    },
    passwordHash: {
      type: String,
      required: true,
    },
    totpEnabled: {
      type: Boolean,
      default: false,
      required: true,
    },
    totpSecret: {
      type: String,
      default: null,
    },
    totpPendingSecret: {
      type: String,
      default: null,
    },
    status: {
      type: String,
      enum: ['active', 'disabled'],
      default: 'active',
      required: true,
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true },
)

export type UserDocument = InferSchemaType<typeof userSchema> & {
  _id: mongoose.Types.ObjectId
}

export const User = mongoose.models.User || mongoose.model('User', userSchema)
