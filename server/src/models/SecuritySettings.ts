import mongoose from "mongoose";

const securitySettingsSchema = new mongoose.Schema(
  {
    scope: { type: String, default: "global", unique: true, index: true },
    mfaRequired: { type: Boolean, default: false },
    passwordRotationDays: { type: Number, default: 180 },
    sessionTimeoutMinutes: { type: Number, default: 480 },
    ipAllowlist: { type: [String], default: [] },
    auditRetentionDays: { type: Number, default: 2555 },
    publicVerificationEnabled: { type: Boolean, default: true },
    webhookSigningRequired: { type: Boolean, default: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: false },
  },
  { timestamps: true }
);

const SecuritySettings = mongoose.model(
  "SecuritySettings",
  securitySettingsSchema
);

export default SecuritySettings;
