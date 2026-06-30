import mongoose from "mongoose";

const certificateTemplateSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, index: true },
    organization: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Organization",
      required: false,
      default: null,
      index: true,
    },
    status: {
      type: String,
      enum: ["draft", "active", "archived"],
      default: "draft",
      index: true,
    },
    category: {
      type: String,
      enum: ["completion", "achievement", "compliance", "training", "identity"],
      default: "completion",
    },
    description: { type: String, trim: true, default: "" },
    fields: {
      type: [
        {
          key: { type: String, required: true },
          label: { type: String, required: true },
          required: { type: Boolean, default: true },
        },
      ],
      default: [
        { key: "recipientName", label: "Recipient name", required: true },
        { key: "programName", label: "Program name", required: true },
        { key: "issueDate", label: "Issue date", required: true },
      ],
    },
    design: {
      accentColor: { type: String, default: "#2563eb" },
      layout: {
        type: String,
        enum: ["formal", "compact", "credential"],
        default: "formal",
      },
    },
    assetObject: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "StoredObject",
      default: null,
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: false },
  },
  { timestamps: true }
);

certificateTemplateSchema.index({ organization: 1, status: 1 });

const CertificateTemplate = mongoose.model(
  "CertificateTemplate",
  certificateTemplateSchema
);

export default CertificateTemplate;
