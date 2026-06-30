import mongoose from "mongoose";

const organizationSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, index: true },
    legalName: { type: String, trim: true, default: "" },
    slug: { type: String, required: true, unique: true, index: true },
    domain: { type: String, trim: true, lowercase: true, default: "" },
    type: {
      type: String,
      enum: [
        "university",
        "school",
        "training-provider",
        "corporate",
        "government",
        "ngo",
        "bootcamp",
        "enterprise",
      ],
      default: "enterprise",
      index: true,
    },
    status: {
      type: String,
      enum: ["active", "trial", "suspended", "archived"],
      default: "active",
      index: true,
    },
    logoObject: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "StoredObject",
      default: null,
    },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: false },
    billing: {
      plan: {
        type: String,
        enum: ["starter", "growth", "enterprise"],
        default: "starter",
      },
      seatLimit: { type: Number, default: 25 },
      certificateLimit: { type: Number, default: 1000 },
    },
    settings: {
      publicVerification: { type: Boolean, default: true },
      requireQrVerification: { type: Boolean, default: true },
      retentionYears: { type: Number, default: 7 },
      allowedEmailDomains: { type: [String], default: [] },
    },
  },
  { timestamps: true }
);

organizationSchema.index({ status: 1, type: 1 });

const Organization = mongoose.model("Organization", organizationSchema);

export default Organization;
