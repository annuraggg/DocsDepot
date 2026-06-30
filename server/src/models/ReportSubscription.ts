import mongoose from "mongoose";

const reportSubscriptionSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    reportType: {
      type: String,
      enum: ["certificate-lifecycle", "verification", "storage", "audit"],
      default: "certificate-lifecycle",
      index: true,
    },
    cadence: {
      type: String,
      enum: ["daily", "weekly", "monthly"],
      default: "weekly",
    },
    recipients: { type: [String], default: [] },
    format: { type: String, enum: ["csv", "pdf"], default: "csv" },
    status: {
      type: String,
      enum: ["active", "paused"],
      default: "active",
      index: true,
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: false },
    lastRunAt: { type: Date, required: false },
  },
  { timestamps: true }
);

const ReportSubscription = mongoose.model(
  "ReportSubscription",
  reportSubscriptionSchema
);

export default ReportSubscription;
