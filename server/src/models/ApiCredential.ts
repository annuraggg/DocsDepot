import mongoose from "mongoose";

const apiCredentialSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    keyPrefix: { type: String, required: true, unique: true, index: true },
    keyHash: { type: String, required: true },
    scopes: {
      type: [String],
      default: ["certificates:read", "verification:read"],
    },
    status: {
      type: String,
      enum: ["active", "revoked"],
      default: "active",
      index: true,
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: false },
    lastUsedAt: { type: Date, required: false },
    expiresAt: { type: Date, required: false },
  },
  { timestamps: true }
);

const ApiCredential = mongoose.model("ApiCredential", apiCredentialSchema);

export default ApiCredential;
