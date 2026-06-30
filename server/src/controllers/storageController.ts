import type { Context } from "hono";
import { type Token } from "@shared-types/Token.js";
import StoredObject from "../models/StoredObject.js";
import {
  type CompleteUploadInput,
  type CreateSignedUploadInput,
  completeUpload,
  createSignedUpload,
  deleteObject,
  getSignedDownloadUrl,
} from "../services/storage/objectStorage.js";
import type {
  StorageOwnerType,
  StoragePurpose,
} from "../services/storage/storagePolicy.js";
import { sendError, sendSuccess } from "../utils/sendResponse.js";

const storagePurposes = new Set<StoragePurpose>([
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
]);

const ownerTypes = new Set<StorageOwnerType>([
  "user",
  "organization",
  "house",
  "certificate",
  "system",
]);

const asRecord = (value: unknown): Record<string, string> | undefined => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }

  return Object.fromEntries(
    Object.entries(value).filter((entry): entry is [string, string] => {
      const [, item] = entry;
      return typeof item === "string";
    })
  );
};

const getCurrentUser = (c: Context): Token => c.get("user") as Token;

const createUploadUrl = async (c: Context) => {
  try {
    const user = getCurrentUser(c);
    const body = await c.req.json();

    if (!storagePurposes.has(body.purpose)) {
      return sendError(c, 400, "Unsupported storage purpose");
    }

    if (!ownerTypes.has(body.ownerType)) {
      return sendError(c, 400, "Unsupported storage owner type");
    }

    const metadata = asRecord(body.metadata);
    const uploadInput: CreateSignedUploadInput = {
      purpose: body.purpose,
      ownerType: body.ownerType,
      ownerId: String(body.ownerId || user._id),
      originalName: String(body.originalName || ""),
      contentType: String(body.contentType || ""),
      size: Number(body.size),
      uploadedBy: user._id,
      visibility: body.visibility === "public" ? "public" : "private",
    };

    if (metadata) {
      uploadInput.metadata = metadata;
    }

    const result = await createSignedUpload(uploadInput);

    return sendSuccess(c, 201, "Signed upload URL created", result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Upload failed";
    return sendError(c, 400, message);
  }
};

const markUploadComplete = async (c: Context) => {
  try {
    const user = getCurrentUser(c);
    const { objectId, checksumSha256 } = await c.req.json();
    const completeInput: CompleteUploadInput = {
      objectId: String(objectId || ""),
      uploadedBy: user._id,
    };

    if (typeof checksumSha256 === "string") {
      completeInput.checksumSha256 = checksumSha256;
    }

    const object = await completeUpload(completeInput);

    return sendSuccess(c, 200, "Upload completed", object);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not complete upload";
    return sendError(c, 400, message);
  }
};

const createDownloadUrl = async (c: Context) => {
  try {
    const { objectId } = c.req.param();
    if (!objectId) {
      return sendError(c, 400, "Object ID is required");
    }

    const expiresIn = Number(c.req.query("expiresIn") || 0) || undefined;
    const downloadUrl = expiresIn
      ? await getSignedDownloadUrl(objectId, expiresIn)
      : await getSignedDownloadUrl(objectId);
    return sendSuccess(c, 200, "Signed download URL created", { downloadUrl });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not create download URL";
    return sendError(c, 404, message);
  }
};

const removeObject = async (c: Context) => {
  try {
    const user = getCurrentUser(c);
    const { objectId } = c.req.param();
    if (!objectId) {
      return sendError(c, 400, "Object ID is required");
    }

    const object = await deleteObject(objectId, user._id);
    return sendSuccess(c, 200, "Object deleted", object);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Delete failed";
    return sendError(c, 400, message);
  }
};

const listObjects = async (c: Context) => {
  try {
    const user = getCurrentUser(c);
    const purpose = c.req.query("purpose");
    const query: Record<string, unknown> = {
      uploadedBy: user._id,
      status: { $ne: "deleted" },
    };

    if (purpose && storagePurposes.has(purpose as StoragePurpose)) {
      query["purpose"] = purpose;
    }

    const objects = await StoredObject.find(query)
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    return sendSuccess(c, 200, "Objects fetched", objects);
  } catch (error) {
    return sendError(c, 500, "Could not fetch stored objects", error);
  }
};

export default {
  createDownloadUrl,
  createUploadUrl,
  listObjects,
  markUploadComplete,
  removeObject,
};
