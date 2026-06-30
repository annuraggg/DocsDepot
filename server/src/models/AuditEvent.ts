import mongoose from "mongoose";

const auditEventSchema = new mongoose.Schema(
  {
    actor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: false,
      index: true,
    },
    actorRole: { type: String, required: false },
    action: { type: String, required: true, index: true },
    entityType: { type: String, required: true, index: true },
    entityId: { type: String, required: true, index: true },
    summary: { type: String, required: true },
    metadata: { type: Map, of: mongoose.Schema.Types.Mixed, default: {} },
    ipAddress: { type: String, required: false },
    userAgent: { type: String, required: false },
  },
  { timestamps: true }
);

auditEventSchema.index({ entityType: 1, entityId: 1, createdAt: -1 });

const AuditEvent = mongoose.model("AuditEvent", auditEventSchema);

export default AuditEvent;
