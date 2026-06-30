import path from "node:path";

type StoragePurpose =
  | "certificate"
  | "supporting-document"
  | "organization-logo"
  | "user-avatar"
  | "template-asset"
  | "generated-pdf"
  | "export-report"
  | "bulk-import"
  | "backup"
  | "house-logo"
  | "house-banner";

type StorageOwnerType =
  | "user"
  | "organization"
  | "house"
  | "certificate"
  | "system";

interface StorageValidationInput {
  purpose: StoragePurpose;
  contentType: string;
  size: number;
  originalName: string;
}

interface StoragePolicy {
  folder: string;
  maxBytes: number;
  allowedMimeTypes: readonly string[];
}

const imageMimeTypes = ["image/jpeg", "image/png", "image/webp"] as const;
const documentMimeTypes = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

const storagePolicies: Record<StoragePurpose, StoragePolicy> = {
  certificate: {
    folder: "certificates",
    maxBytes: 25 * 1024 * 1024,
    allowedMimeTypes: documentMimeTypes,
  },
  "supporting-document": {
    folder: "supporting-documents",
    maxBytes: 50 * 1024 * 1024,
    allowedMimeTypes: [
      ...documentMimeTypes,
      "text/csv",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ],
  },
  "organization-logo": {
    folder: "organizations/logos",
    maxBytes: 5 * 1024 * 1024,
    allowedMimeTypes: imageMimeTypes,
  },
  "user-avatar": {
    folder: "users/avatars",
    maxBytes: 5 * 1024 * 1024,
    allowedMimeTypes: imageMimeTypes,
  },
  "template-asset": {
    folder: "templates/assets",
    maxBytes: 25 * 1024 * 1024,
    allowedMimeTypes: [...documentMimeTypes, ...imageMimeTypes],
  },
  "generated-pdf": {
    folder: "generated-pdfs",
    maxBytes: 25 * 1024 * 1024,
    allowedMimeTypes: ["application/pdf"],
  },
  "export-report": {
    folder: "reports/exports",
    maxBytes: 100 * 1024 * 1024,
    allowedMimeTypes: [
      "application/pdf",
      "text/csv",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ],
  },
  "bulk-import": {
    folder: "imports",
    maxBytes: 100 * 1024 * 1024,
    allowedMimeTypes: [
      "text/csv",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ],
  },
  backup: {
    folder: "backups",
    maxBytes: 500 * 1024 * 1024,
    allowedMimeTypes: [
      "application/zip",
      "application/gzip",
      "application/json",
      "application/octet-stream",
    ],
  },
  "house-logo": {
    folder: "houses/logos",
    maxBytes: 5 * 1024 * 1024,
    allowedMimeTypes: imageMimeTypes,
  },
  "house-banner": {
    folder: "houses/banners",
    maxBytes: 10 * 1024 * 1024,
    allowedMimeTypes: imageMimeTypes,
  },
};

const extensionByMimeType: Record<string, string> = {
  "application/pdf": ".pdf",
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "text/csv": ".csv",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
  "application/zip": ".zip",
  "application/gzip": ".gz",
  "application/json": ".json",
  "application/octet-stream": ".bin",
};

const sanitizePathSegment = (value: string): string =>
  value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 96) || "object";

const getExtension = (originalName: string, contentType: string): string => {
  const ext = path.extname(originalName).toLowerCase();
  if (ext && ext.length <= 12) return ext;
  return extensionByMimeType[contentType] ?? ".bin";
};

const validateStorageObject = ({
  purpose,
  contentType,
  size,
  originalName,
}: StorageValidationInput): void => {
  const policy = storagePolicies[purpose];
  if (!policy) {
    throw new Error("Unsupported storage purpose");
  }

  if (!originalName || originalName.trim().length === 0) {
    throw new Error("File name is required");
  }

  if (!policy.allowedMimeTypes.includes(contentType)) {
    throw new Error(`Unsupported MIME type for ${purpose}: ${contentType}`);
  }

  if (!Number.isFinite(size) || size <= 0) {
    throw new Error("File size must be greater than zero");
  }

  if (size > policy.maxBytes) {
    throw new Error(
      `File exceeds ${Math.round(policy.maxBytes / 1024 / 1024)}MB limit`
    );
  }
};

export type { StorageOwnerType, StoragePolicy, StoragePurpose };
export {
  getExtension,
  sanitizePathSegment,
  storagePolicies,
  validateStorageObject,
};
