# DocsDepot Server

## Local setup

```bash
npm install
cp .env.example .env
npm run dev
```

The API starts on `http://localhost:3000` by default.

## Cloudflare R2 storage

DocsDepot uses Cloudflare R2 as the primary object store for certificates,
supporting documents, avatars, organization assets, generated PDFs, imports,
exports, and backups.

Required environment variables:

```bash
R2_ACCOUNT_ID=your-cloudflare-account-id
R2_ACCESS_KEY_ID=your-r2-access-key-id
R2_SECRET_ACCESS_KEY=your-r2-secret-access-key
R2_BUCKET_NAME=docsdepot-private
R2_SIGNED_URL_TTL_SECONDS=900
R2_MAX_UPLOAD_BYTES=26214400
```

Buckets should be private by default. Set `R2_PUBLIC_BUCKET_URL` only when a
specific public bucket or custom domain is intentionally used for public assets.

## Storage API

All `/storage` routes require authentication.

- `POST /storage/signed-upload` creates a signed R2 `PUT` URL and a pending
  `StoredObject` record.
- `POST /storage/complete` verifies the object exists in R2 and marks metadata
  as uploaded.
- `GET /storage/:objectId/download` returns a short-lived signed download URL.
- `DELETE /storage/:objectId` deletes the private object and soft-deletes its
  metadata record.
- `GET /storage?purpose=certificate` lists the current user's stored objects.

Business logic should call the internal storage service instead of importing the
Cloudflare or AWS SDK directly. This keeps provider-specific code isolated under
`src/services/storage`.
