import useAxios from "@/config/axios";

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

interface UploadAssetInput {
  file: File;
  purpose: StoragePurpose;
  ownerType: StorageOwnerType;
  ownerId: string;
  metadata?: Record<string, string>;
  visibility?: "private" | "public";
  onProgress?: (progress: number) => void;
}

interface SignedUploadResponse {
  objectId: string;
  key: string;
  uploadUrl: string;
  method: "PUT";
  headers: Record<string, string>;
  expiresIn: number;
}

const uploadWithProgress = (
  url: string,
  file: File,
  headers: Record<string, string>,
  onProgress?: (progress: number) => void
) =>
  new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", url);

    Object.entries(headers).forEach(([key, value]) => {
      request.setRequestHeader(key, value);
    });

    request.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress?.(Math.round((event.loaded / event.total) * 100));
      }
    };

    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        onProgress?.(100);
        resolve();
      } else {
        reject(new Error(`Upload failed with status ${request.status}`));
      }
    };

    request.onerror = () => reject(new Error("Upload failed"));
    request.send(file);
  });

const createStorageClient = () => {
  const axios = useAxios();

  const uploadAsset = async ({
    file,
    purpose,
    ownerType,
    ownerId,
    metadata,
    visibility = "private",
    onProgress,
  }: UploadAssetInput) => {
    const signed = await axios.post("/storage/signed-upload", {
      purpose,
      ownerType,
      ownerId,
      originalName: file.name,
      contentType: file.type,
      size: file.size,
      metadata,
      visibility,
    });

    const upload = signed.data.data as SignedUploadResponse;
    await uploadWithProgress(upload.uploadUrl, file, upload.headers, onProgress);

    const completed = await axios.post("/storage/complete", {
      objectId: upload.objectId,
    });

    return completed.data.data;
  };

  const getDownloadUrl = async (objectId: string) => {
    const response = await axios.get(`/storage/${objectId}/download`);
    return response.data.data.downloadUrl as string;
  };

  const deleteAsset = async (objectId: string) => {
    const response = await axios.delete(`/storage/${objectId}`);
    return response.data.data;
  };

  return { deleteAsset, getDownloadUrl, uploadAsset };
};

export type { StorageOwnerType, StoragePurpose, UploadAssetInput };
export { createStorageClient };
