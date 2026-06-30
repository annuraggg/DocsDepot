import crypto from "node:crypto";
import type { Context } from "hono";
import type { Token } from "@shared-types/Token.js";
import ApiCredential from "../models/ApiCredential.js";
import AuditEvent from "../models/AuditEvent.js";
import Certificate from "../models/Certificate.js";
import CertificateTemplate from "../models/CertificateTemplate.js";
import Organization from "../models/Organization.js";
import ReportSubscription from "../models/ReportSubscription.js";
import SecuritySettings from "../models/SecuritySettings.js";
import StoredObject from "../models/StoredObject.js";
import User from "../models/User.js";
import WebhookEndpoint from "../models/WebhookEndpoint.js";
import { recordAuditEvent } from "../services/audit/auditService.js";
import { sendError, sendSuccess } from "../utils/sendResponse.js";

const lifecycleStates = [
  "draft",
  "review",
  "approval",
  "issued",
  "verified",
  "revoked",
  "archived",
] as const;

const slugify = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || `org-${Date.now()}`;

const monthKey = (date: Date) =>
  `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;

const monthLabel = (key: string) => {
  const [yearText, monthText] = key.split("-");
  const year = Number(yearText) || 1970;
  const month = Number(monthText) || 1;
  return new Intl.DateTimeFormat("en", {
    month: "short",
    year: "2-digit",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 1)));
};

const emptyMonthlySeries = (months = 6) => {
  const now = new Date();
  return Array.from({ length: months }, (_unused, index) => {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    date.setUTCMonth(date.getUTCMonth() - (months - index - 1));
    const key = monthKey(date);
    return { key, month: monthLabel(key), issued: 0, submitted: 0, verified: 0 };
  });
};

const getLifecycleState = (certificate: any) => {
  if (certificate.lifecycleState) return certificate.lifecycleState;
  if (certificate.status === "approved") return "issued";
  if (certificate.status === "rejected") return "revoked";
  return "review";
};

const getCertificateDate = (certificate: any) =>
  certificate.issuedAt ||
  certificate.verifiedAt ||
  certificate.updatedAt ||
  certificate.createdAt ||
  new Date();

const getActor = (c: Context) => c.get("user") as Token;

const getOverview = async (c: Context) => {
  try {
    const [
      certificates,
      users,
      organizations,
      templates,
      objects,
      auditEvents,
      apiKeys,
      webhooks,
      reports,
      securitySettings,
    ] = await Promise.all([
      Certificate.find({}).populate("user", "fname lname mid role social").sort({ updatedAt: -1 }).lean(),
      User.find({}).select("fname lname mid role social permissions onboarding createdAt").lean(),
      Organization.find({}).sort({ updatedAt: -1 }).lean(),
      CertificateTemplate.find({}).sort({ updatedAt: -1 }).lean(),
      StoredObject.find({ status: { $ne: "deleted" } }).sort({ updatedAt: -1 }).lean(),
      AuditEvent.find({})
        .populate("actor", "fname lname mid role")
        .sort({ createdAt: -1 })
        .limit(25)
        .lean(),
      ApiCredential.find({}).select("-keyHash").sort({ createdAt: -1 }).lean(),
      WebhookEndpoint.find({}).select("-secretHash").sort({ createdAt: -1 }).lean(),
      ReportSubscription.find({}).sort({ createdAt: -1 }).lean(),
      SecuritySettings.findOne({ scope: "global" }).lean(),
    ]);

    const lifecycleCounts = Object.fromEntries(
      lifecycleStates.map((state) => [state, 0])
    ) as Record<(typeof lifecycleStates)[number], number>;

    const monthly = emptyMonthlySeries();
    const monthlyIndex = new Map(monthly.map((item) => [item.key, item]));
    let verifiedCount = 0;
    let revokedCount = 0;

    certificates.forEach((certificate: any) => {
      const lifecycleState = getLifecycleState(certificate);
      if (lifecycleState in lifecycleCounts) {
        lifecycleCounts[lifecycleState as keyof typeof lifecycleCounts] += 1;
      }
      if (lifecycleState === "verified") verifiedCount += 1;
      if (lifecycleState === "revoked") revokedCount += 1;

      const key = monthKey(new Date(getCertificateDate(certificate)));
      const month = monthlyIndex.get(key);
      if (!month) return;
      month.submitted += 1;
      if (["issued", "verified", "archived"].includes(lifecycleState)) month.issued += 1;
      if (lifecycleState === "verified") month.verified += 1;
    });

    const storageBytes = objects.reduce(
      (sum: number, object: any) => sum + (object.size || 0),
      0
    );

    const storageByPurpose = objects.reduce((acc: Record<string, number>, object: any) => {
      acc[object.purpose] = (acc[object.purpose] || 0) + (object.size || 0);
      return acc;
    }, {});

    const userCounts = users.reduce(
      (acc, user: any) => {
        if (user.role === "A") acc.admins += 1;
        if (user.role === "F") acc.operators += 1;
        if (user.role === "S") acc.recipients += 1;
        return acc;
      },
      { admins: 0, operators: 0, recipients: 0 }
    );

    const totalCertificates = certificates.length;
    const verificationRate =
      totalCertificates > 0 ? Math.round((verifiedCount / totalCertificates) * 1000) / 10 : 0;
    const revocationRate =
      totalCertificates > 0 ? Math.round((revokedCount / totalCertificates) * 1000) / 10 : 0;

    return sendSuccess(c, 200, "Enterprise overview fetched", {
      summary: {
        organizations: organizations.length,
        users: users.length,
        certificates: totalCertificates,
        pendingReviews:
          lifecycleCounts.review + lifecycleCounts.approval + lifecycleCounts.draft,
        issuedCertificates:
          lifecycleCounts.issued + lifecycleCounts.verified + lifecycleCounts.archived,
        verificationRate,
        revocationRate,
        storageBytes,
        templates: templates.length,
        activeApiKeys: apiKeys.filter((key: any) => key.status === "active").length,
        activeWebhooks: webhooks.filter((hook: any) => hook.status === "active").length,
      },
      lifecycleCounts,
      monthly,
      userCounts,
      organizations,
      templates,
      certificates: certificates.slice(0, 100),
      users: users.slice(0, 100),
      storage: {
        objects: objects.slice(0, 100),
        totalBytes: storageBytes,
        byPurpose: Object.entries(storageByPurpose).map(([purpose, bytes]) => ({
          purpose,
          bytes,
        })),
      },
      auditEvents,
      apiKeys,
      webhooks,
      reports,
      securitySettings:
        securitySettings ??
        {
          scope: "global",
          mfaRequired: false,
          passwordRotationDays: 180,
          sessionTimeoutMinutes: 480,
          ipAllowlist: [],
          auditRetentionDays: 2555,
          publicVerificationEnabled: true,
          webhookSigningRequired: true,
        },
    });
  } catch (error) {
    return sendError(c, 500, "Could not fetch enterprise overview", error);
  }
};

const listOrganizations = async (c: Context) => {
  try {
    const organizations = await Organization.find({}).sort({ updatedAt: -1 }).lean();
    return sendSuccess(c, 200, "Organizations fetched", organizations);
  } catch (error) {
    return sendError(c, 500, "Could not fetch organizations", error);
  }
};

const createOrganization = async (c: Context) => {
  try {
    const actor = getActor(c);
    const body = await c.req.json();
    const name = String(body.name || "").trim();
    if (!name) return sendError(c, 400, "Organization name is required");

    const organization = await Organization.create({
      name,
      legalName: String(body.legalName || name).trim(),
      slug: slugify(body.slug || name),
      domain: String(body.domain || "").trim().toLowerCase(),
      type: body.type || "enterprise",
      status: body.status || "active",
      owner: actor?._id || undefined,
      billing: {
        plan: body.plan || "starter",
        seatLimit: Number(body.seatLimit || 25),
        certificateLimit: Number(body.certificateLimit || 1000),
      },
    });

    await recordAuditEvent(c, {
      action: "organization.created",
      entityType: "organization",
      entityId: organization._id.toString(),
      summary: `Created organization ${organization.name}`,
    });

    return sendSuccess(c, 201, "Organization created", organization);
  } catch (error) {
    return sendError(c, 400, "Could not create organization", error);
  }
};

const updateOrganization = async (c: Context) => {
  try {
    const { id } = c.req.param();
    const body = await c.req.json();
    const organization = await Organization.findByIdAndUpdate(
      id,
      {
        name: body.name,
        legalName: body.legalName,
        domain: body.domain,
        type: body.type,
        status: body.status,
        "billing.plan": body.plan,
        "billing.seatLimit": body.seatLimit,
        "billing.certificateLimit": body.certificateLimit,
        "settings.publicVerification": body.publicVerification,
        "settings.requireQrVerification": body.requireQrVerification,
        "settings.retentionYears": body.retentionYears,
      },
      { new: true, runValidators: true }
    );

    if (!organization) return sendError(c, 404, "Organization not found");
    await recordAuditEvent(c, {
      action: "organization.updated",
      entityType: "organization",
      entityId: organization._id.toString(),
      summary: `Updated organization ${organization.name}`,
    });
    return sendSuccess(c, 200, "Organization updated", organization);
  } catch (error) {
    return sendError(c, 400, "Could not update organization", error);
  }
};

const createTemplate = async (c: Context) => {
  try {
    const actor = getActor(c);
    const body = await c.req.json();
    const name = String(body.name || "").trim();
    if (!name) return sendError(c, 400, "Template name is required");

    const template = await CertificateTemplate.create({
      name,
      organization: body.organization || null,
      status: body.status || "draft",
      category: body.category || "completion",
      description: body.description || "",
      design: {
        accentColor: body.accentColor || "#2563eb",
        layout: body.layout || "formal",
      },
      createdBy: actor?._id || undefined,
    });

    await recordAuditEvent(c, {
      action: "template.created",
      entityType: "certificate-template",
      entityId: template._id.toString(),
      summary: `Created certificate template ${template.name}`,
    });

    return sendSuccess(c, 201, "Template created", template);
  } catch (error) {
    return sendError(c, 400, "Could not create template", error);
  }
};

const updateTemplate = async (c: Context) => {
  try {
    const { id } = c.req.param();
    const body = await c.req.json();
    const template = await CertificateTemplate.findByIdAndUpdate(
      id,
      {
        name: body.name,
        organization: body.organization || null,
        status: body.status,
        category: body.category,
        description: body.description,
        "design.accentColor": body.accentColor,
        "design.layout": body.layout,
      },
      { new: true, runValidators: true }
    );
    if (!template) return sendError(c, 404, "Template not found");
    await recordAuditEvent(c, {
      action: "template.updated",
      entityType: "certificate-template",
      entityId: template._id.toString(),
      summary: `Updated certificate template ${template.name}`,
    });
    return sendSuccess(c, 200, "Template updated", template);
  } catch (error) {
    return sendError(c, 400, "Could not update template", error);
  }
};

const createApiKey = async (c: Context) => {
  try {
    const actor = getActor(c);
    const body = await c.req.json();
    const rawKey = `dd_${crypto.randomBytes(24).toString("hex")}`;
    const keyPrefix = rawKey.slice(0, 10);
    const keyHash = crypto.createHash("sha256").update(rawKey).digest("hex");
    const credential = await ApiCredential.create({
      name: String(body.name || "API key").trim(),
      keyPrefix,
      keyHash,
      scopes: Array.isArray(body.scopes) ? body.scopes : undefined,
      createdBy: actor?._id || undefined,
    });

    await recordAuditEvent(c, {
      action: "api-key.created",
      entityType: "api-credential",
      entityId: credential._id.toString(),
      summary: `Created API key ${credential.name}`,
    });

    const response = credential.toObject();
    delete (response as any).keyHash;
    return sendSuccess(c, 201, "API key created", { ...response, secret: rawKey });
  } catch (error) {
    return sendError(c, 400, "Could not create API key", error);
  }
};

const revokeApiKey = async (c: Context) => {
  try {
    const { id } = c.req.param();
    const credential = await ApiCredential.findByIdAndUpdate(
      id,
      { status: "revoked" },
      { new: true }
    ).select("-keyHash");
    if (!credential) return sendError(c, 404, "API key not found");
    await recordAuditEvent(c, {
      action: "api-key.revoked",
      entityType: "api-credential",
      entityId: credential._id.toString(),
      summary: `Revoked API key ${credential.name}`,
    });
    return sendSuccess(c, 200, "API key revoked", credential);
  } catch (error) {
    return sendError(c, 400, "Could not revoke API key", error);
  }
};

const createWebhook = async (c: Context) => {
  try {
    const actor = getActor(c);
    const body = await c.req.json();
    const url = String(body.url || "").trim();
    if (!url.startsWith("https://")) {
      return sendError(c, 400, "Webhook URL must use HTTPS");
    }
    const secret = crypto.randomBytes(24).toString("hex");
    const webhook = await WebhookEndpoint.create({
      name: String(body.name || "Webhook").trim(),
      url,
      events: Array.isArray(body.events) ? body.events : undefined,
      secretHash: crypto.createHash("sha256").update(secret).digest("hex"),
      createdBy: actor?._id || undefined,
    });
    await recordAuditEvent(c, {
      action: "webhook.created",
      entityType: "webhook",
      entityId: webhook._id.toString(),
      summary: `Created webhook ${webhook.name}`,
    });
    const response = webhook.toObject();
    delete (response as any).secretHash;
    return sendSuccess(c, 201, "Webhook created", { ...response, secret });
  } catch (error) {
    return sendError(c, 400, "Could not create webhook", error);
  }
};

const updateWebhook = async (c: Context) => {
  try {
    const { id } = c.req.param();
    const body = await c.req.json();
    const webhook = await WebhookEndpoint.findByIdAndUpdate(
      id,
      {
        name: body.name,
        url: body.url,
        events: body.events,
        status: body.status,
      },
      { new: true, runValidators: true }
    ).select("-secretHash");
    if (!webhook) return sendError(c, 404, "Webhook not found");
    await recordAuditEvent(c, {
      action: "webhook.updated",
      entityType: "webhook",
      entityId: webhook._id.toString(),
      summary: `Updated webhook ${webhook.name}`,
    });
    return sendSuccess(c, 200, "Webhook updated", webhook);
  } catch (error) {
    return sendError(c, 400, "Could not update webhook", error);
  }
};

const createReport = async (c: Context) => {
  try {
    const actor = getActor(c);
    const body = await c.req.json();
    const report = await ReportSubscription.create({
      name: String(body.name || "Lifecycle report").trim(),
      reportType: body.reportType || "certificate-lifecycle",
      cadence: body.cadence || "weekly",
      recipients: Array.isArray(body.recipients) ? body.recipients : [],
      format: body.format || "csv",
      createdBy: actor?._id || undefined,
    });
    await recordAuditEvent(c, {
      action: "report.created",
      entityType: "report-subscription",
      entityId: report._id.toString(),
      summary: `Created report ${report.name}`,
    });
    return sendSuccess(c, 201, "Report created", report);
  } catch (error) {
    return sendError(c, 400, "Could not create report", error);
  }
};

const updateReport = async (c: Context) => {
  try {
    const { id } = c.req.param();
    const body = await c.req.json();
    const report = await ReportSubscription.findByIdAndUpdate(
      id,
      {
        name: body.name,
        reportType: body.reportType,
        cadence: body.cadence,
        recipients: body.recipients,
        format: body.format,
        status: body.status,
      },
      { new: true, runValidators: true }
    );
    if (!report) return sendError(c, 404, "Report not found");
    await recordAuditEvent(c, {
      action: "report.updated",
      entityType: "report-subscription",
      entityId: report._id.toString(),
      summary: `Updated report ${report.name}`,
    });
    return sendSuccess(c, 200, "Report updated", report);
  } catch (error) {
    return sendError(c, 400, "Could not update report", error);
  }
};

const updateSecuritySettings = async (c: Context) => {
  try {
    const actor = getActor(c);
    const body = await c.req.json();
    const settings = await SecuritySettings.findOneAndUpdate(
      { scope: "global" },
      {
        mfaRequired: Boolean(body.mfaRequired),
        passwordRotationDays: Number(body.passwordRotationDays || 180),
        sessionTimeoutMinutes: Number(body.sessionTimeoutMinutes || 480),
        ipAllowlist: Array.isArray(body.ipAllowlist) ? body.ipAllowlist : [],
        auditRetentionDays: Number(body.auditRetentionDays || 2555),
        publicVerificationEnabled: Boolean(body.publicVerificationEnabled),
        webhookSigningRequired: Boolean(body.webhookSigningRequired),
        updatedBy: actor?._id || undefined,
      },
      { new: true, upsert: true, runValidators: true }
    );
    await recordAuditEvent(c, {
      action: "security.updated",
      entityType: "security-settings",
      entityId: settings._id.toString(),
      summary: "Updated security settings",
    });
    return sendSuccess(c, 200, "Security settings updated", settings);
  } catch (error) {
    return sendError(c, 400, "Could not update security settings", error);
  }
};

export default {
  createApiKey,
  createOrganization,
  createReport,
  createTemplate,
  createWebhook,
  getOverview,
  listOrganizations,
  revokeApiKey,
  updateOrganization,
  updateReport,
  updateSecuritySettings,
  updateTemplate,
  updateWebhook,
};
