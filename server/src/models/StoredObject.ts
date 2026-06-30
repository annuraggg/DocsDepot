import mongoose from "mongoose";

const storedObjectSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, index: true },
    provider: { type: String, enum: ["r2"], required: true, default: "r2" },
    bucket: { type: String, required: true },
    purpose: {
      type: String,
      enum: [
        "certificate",
        "supporting-document",
        "organization-logo",
        "user-avatar",
        "template-asset",
        "generated-pdf",
        "export-report",
        "bulk-import",
        "backup",
        "house-logo",
        "house-banner",
      ],
      required: true,
      index: true,
    },
    ownerType: {
      type: String,
      enum: ["user", "organization", "house", "certificate", "system"],
      required: true,
      index: true,
    },
    ownerId: { type: String, required: true, index: true },
    originalName: { type: String, required: true },
    contentType: { type: String, required: true },
    size: { type: Number, required: true },
    checksumSha256: { type: String, required: false },
    version: { type: Number, required: true, default: 1 },
    metadata: { type: Map, of: String, default: {} },
    visibility: {
      type: String,
      enum: ["private", "public"],
      default: "private",
      required: true,
    },
    status: {
      type: String,
      enum: ["pending", "uploaded", "deleted"],
      default: "pending",
      required: true,
      index: true,
    },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    deletedAt: { type: Date, required: false },
    deletedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: false,
    },
  },
  { timestamps: true }
);

storedObjectSchema.index({ ownerType: 1, ownerId: 1, purpose: 1, status: 1 });

const StoredObject = mongoose.model("StoredObject", storedObjectSchema);

export default StoredObject;
