import type { Context } from "hono";
import type { Token } from "@shared-types/Token.js";
import AuditEvent from "../../models/AuditEvent.js";
import logger from "../../utils/logger.js";

interface AuditInput {
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  metadata?: Record<string, unknown>;
}

const recordAuditEvent = async (c: Context, input: AuditInput) => {
  try {
    const user = c.get("user") as Token;
    await AuditEvent.create({
      actor: user?._id || undefined,
      actorRole: user?.role || undefined,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      summary: input.summary,
      metadata: input.metadata ?? {},
      ipAddress:
        c.req.header("cf-connecting-ip") ||
        c.req.header("x-forwarded-for") ||
        c.req.header("x-real-ip") ||
        undefined,
      userAgent: c.req.header("user-agent") || undefined,
    });
  } catch (error) {
    logger.warn(`Audit event failed: ${input.action} ${input.entityType}:${input.entityId}`);
  }
};

export type { AuditInput };
export { recordAuditEvent };
