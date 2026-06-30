import crypto from "node:crypto";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import mongoose from "mongoose";
import { getStorageConfig } from "../../config/storage.js";
import StoredObject from "../../models/StoredObject.js";
import logger from "../../utils/logger.js";
import {
  getExtension,
  sanitizePathSegment,
  storagePolicies,
  validateStorageObject,
  type StorageOwnerType,
  type StoragePurpose,
} from "./storagePolicy.js";

interface CreateSignedUploadInput {
  purpose: StoragePurpose;
  ownerType: StorageOwnerType;
  ownerId: string;
  originalName: string;
  contentType: string;
  size: number;
  uploadedBy: string;
  metadata?: Record<string, string>;
  visibility?: "private" | "public";
}

interface CompleteUploadInput {
  objectId: string;
  uploadedBy: string;
  checksumSha256?: string;
}

interface DirectUploadInput extends CreateSignedUploadInput {
  body: Buffer | Uint8Array;
}

interface SignedUploadResult {
  objectId: string;
  key: string;
  uploadUrl: string;
  method: "PUT";
  headers: Record<string, string>;
  expiresIn: number;
}

let storageRuntime:
  | {
      config: ReturnType<typeof getStorageConfig>;
      s3Client: S3Client;
    }
  | undefined;

const getStorageRuntime = () => {
  if (storageRuntime) return storageRuntime;

  const config = getStorageConfig();
  const s3Client = new S3Client({
    region: "auto",
    endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });

  storageRuntime = { config, s3Client };
  return storageRuntime;
};

const retry = async <T>(
  operation: () => Promise<T>,
  attempts = 3
): Promise<T> => {
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (attempt < attempts) {
        await new Promise((resolve) => setTimeout(resolve, attempt * 150));
      }
    }
  }
  throw lastError;
};

const normalizeMetadata = (
  metadata: Record<string, string> | undefined
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(metadata ?? {})
      .filter((entry): entry is [string, string] => {
        const [, value] = entry;
        return typeof value === "string" && value.trim().length > 0;
      })
      .map(([key, value]) => [
        sanitizePathSegment(key).slice(0, 64),
        value.trim().slice(0, 512),
      ])
  );

const createObjectKey = ({
  purpose,
  ownerType,
  ownerId,
  originalName,
  contentType,
}: CreateSignedUploadInput): string => {
  const policy = storagePolicies[purpose];
  const date = new Date();
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const extension = getExtension(originalName, contentType);
  const fileBase = sanitizePathSegment(originalName.replace(/\.[^.]+$/, ""));
  return [
    policy.folder,
    sanitizePathSegment(ownerType),
    sanitizePathSegment(ownerId),
    String(year),
    month,
    `${crypto.randomUUID()}-${fileBase}${extension}`,
  ].join("/");
};

const createSignedUpload = async (
  input: CreateSignedUploadInput
): Promise<SignedUploadResult> => {
  validateStorageObject(input);

  const { config, s3Client } = getStorageRuntime();

  if (input.visibility === "public" && !config.publicBucketUrl) {
    throw new Error("Public object uploads require R2_PUBLIC_BUCKET_URL");
  }

  const key = createObjectKey(input);
  const metadata = normalizeMetadata(input.metadata);

  const storedObject = await StoredObject.create({
    key,
    provider: config.provider,
    bucket: config.bucket,
    purpose: input.purpose,
    ownerType: input.ownerType,
    ownerId: input.ownerId,
    originalName: input.originalName,
    contentType: input.contentType,
    size: input.size,
    metadata,
    visibility: input.visibility ?? "private",
    status: "pending",
    uploadedBy: input.uploadedBy,
  });

  const command = new PutObjectCommand({
    Bucket: config.bucket,
    Key: key,
    ContentType: input.contentType,
    ContentLength: input.size,
    Metadata: metadata,
  });

  const uploadUrl = await retry(() =>
    getSignedUrl(s3Client, command, { expiresIn: config.signedUrlTtlSeconds })
  );

  return {
    objectId: storedObject._id.toString(),
    key,
    uploadUrl,
    method: "PUT",
    headers: { "Content-Type": input.contentType },
    expiresIn: config.signedUrlTtlSeconds,
  };
};

const completeUpload = async ({
  objectId,
  uploadedBy,
  checksumSha256,
}: CompleteUploadInput) => {
  const storedObject = await StoredObject.findById(objectId);
  if (!storedObject) {
    throw new Error("Stored object not found");
  }

  if (storedObject.uploadedBy.toString() !== uploadedBy) {
    throw new Error("Stored object does not belong to the current user");
  }

  const { s3Client } = getStorageRuntime();

  await retry(() =>
    s3Client.send(
      new HeadObjectCommand({
        Bucket: storedObject.bucket,
        Key: storedObject.key,
      })
    )
  );

  storedObject.status = "uploaded";
  if (checksumSha256) storedObject.checksumSha256 = checksumSha256;
  await storedObject.save();

  return storedObject;
};

const uploadObject = async (input: DirectUploadInput) => {
  validateStorageObject(input);

  const { config, s3Client } = getStorageRuntime();
  const key = createObjectKey(input);
  const metadata = normalizeMetadata(input.metadata);

  await retry(() =>
    s3Client.send(
      new PutObjectCommand({
        Bucket: config.bucket,
        Key: key,
        Body: input.body,
        ContentType: input.contentType,
        ContentLength: input.size,
        Metadata: metadata,
      })
    )
  );

  const storedObject = await StoredObject.create({
    key,
    provider: config.provider,
    bucket: config.bucket,
    purpose: input.purpose,
    ownerType: input.ownerType,
    ownerId: input.ownerId,
    originalName: input.originalName,
    contentType: input.contentType,
    size: input.size,
    metadata,
    visibility: input.visibility ?? "private",
    status: "uploaded",
    uploadedBy: input.uploadedBy,
  });

  return storedObject;
};

const getSignedDownloadUrl = async (
  objectIdOrKey: string,
  expiresIn?: number
): Promise<string> => {
  const { config, s3Client } = getStorageRuntime();
  const ttl = expiresIn ?? config.signedUrlTtlSeconds;
  const storedObject =
    (await StoredObject.findById(objectIdOrKey).catch(() => null)) ??
    (await StoredObject.findOne({ key: objectIdOrKey }));

  if (!storedObject || storedObject.status !== "uploaded") {
    throw new Error("Stored object is not available");
  }

  if (storedObject.visibility === "public" && config.publicBucketUrl) {
    return `${config.publicBucketUrl.replace(/\/$/, "")}/${storedObject.key}`;
  }

  const command = new GetObjectCommand({
    Bucket: storedObject.bucket,
    Key: storedObject.key,
    ResponseContentType: storedObject.contentType,
    ResponseContentDisposition: `attachment; filename="${storedObject.originalName}"`,
  });

  return retry(() => getSignedUrl(s3Client, command, { expiresIn: ttl }));
};

const deleteObject = async (objectIdOrKey: string, deletedBy: string) => {
  const { s3Client } = getStorageRuntime();
  const storedObject =
    (await StoredObject.findById(objectIdOrKey).catch(() => null)) ??
    (await StoredObject.findOne({ key: objectIdOrKey }));

  if (!storedObject || storedObject.status === "deleted") {
    return null;
  }

  await retry(() =>
    s3Client.send(
      new DeleteObjectCommand({
        Bucket: storedObject.bucket,
        Key: storedObject.key,
      })
    )
  );

  storedObject.status = "deleted";
  storedObject.deletedAt = new Date();
  storedObject.deletedBy = new mongoose.Types.ObjectId(deletedBy);
  await storedObject.save();

  return storedObject;
};

const tryDeleteObject = async (
  objectIdOrKey: string | undefined,
  deletedBy: string
) => {
  if (!objectIdOrKey) return;
  try {
    await deleteObject(objectIdOrKey, deletedBy);
  } catch (error) {
    logger.warn(`Failed to delete object ${objectIdOrKey}`);
  }
};

export type {
  CompleteUploadInput,
  CreateSignedUploadInput,
  DirectUploadInput,
  SignedUploadResult,
};
export {
  completeUpload,
  createSignedUpload,
  deleteObject,
  getSignedDownloadUrl,
  tryDeleteObject,
  uploadObject,
};
