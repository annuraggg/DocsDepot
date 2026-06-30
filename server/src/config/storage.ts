type StorageProvider = "r2";

interface R2StorageConfig {
  provider: StorageProvider;
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  publicBucketUrl?: string;
  signedUrlTtlSeconds: number;
  maxUploadBytes: number;
}

const parsePositiveInteger = (
  value: string | undefined,
  fallback: number
): number => {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const optionalEnv = (name: string): string | undefined => {
  const value = process.env[name];
  return value && value.trim().length > 0 ? value.trim() : undefined;
};

const requiredEnv = (name: string): string => {
  const value = optionalEnv(name);
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
};

const getStorageConfig = (): R2StorageConfig => {
  const publicBucketUrl = optionalEnv("R2_PUBLIC_BUCKET_URL");

  return {
    provider: "r2",
    accountId: requiredEnv("R2_ACCOUNT_ID"),
    accessKeyId: requiredEnv("R2_ACCESS_KEY_ID"),
    secretAccessKey: requiredEnv("R2_SECRET_ACCESS_KEY"),
    bucket: requiredEnv("R2_BUCKET_NAME"),
    ...(publicBucketUrl ? { publicBucketUrl } : {}),
    signedUrlTtlSeconds: parsePositiveInteger(
      process.env["R2_SIGNED_URL_TTL_SECONDS"],
      900
    ),
    maxUploadBytes: parsePositiveInteger(
      process.env["R2_MAX_UPLOAD_BYTES"],
      25 * 1024 * 1024
    ),
  };
};

export type { R2StorageConfig, StorageProvider };
export { getStorageConfig };
