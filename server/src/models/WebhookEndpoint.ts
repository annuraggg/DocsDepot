import mongoose from "mongoose";

const webhookEndpointSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    url: { type: String, required: true, trim: true },
    events: {
      type: [String],
      default: ["certificate.issued", "certificate.revoked", "certificate.verified"],
    },
    status: {
      type: String,
      enum: ["active", "paused", "failed"],
      default: "active",
      index: true,
    },
    secretHash: { type: String, required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: false },
    lastDeliveryAt: { type: Date, required: false },
    failureCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

const WebhookEndpoint = mongoose.model("WebhookEndpoint", webhookEndpointSchema);

export default WebhookEndpoint;
