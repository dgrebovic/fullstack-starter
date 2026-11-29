import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import { s3BrowserOrigin } from "../origin";
import type { StorageDriver } from "../types";

/**
 * S3 i kompatibilni (Cloudflare R2, MinIO, Backblaze B2). Browser šalje fajl direktno u bucket.
 * Bucket mora imati CORS pravilo koje dozvoljava PUT sa tvog domena (vidi docs/MODULES.md).
 */
export function createS3Driver(opts: {
  bucket: string;
  region: string;
  endpoint?: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle?: boolean;
}): StorageDriver & { client: S3Client } {
  const client = new S3Client({
    region: opts.region,
    endpoint: opts.endpoint,
    forcePathStyle: opts.forcePathStyle,
    credentials: {
      accessKeyId: opts.accessKeyId,
      secretAccessKey: opts.secretAccessKey,
    },
  });

  return {
    name: "s3",
    client,
    browserOrigin: s3BrowserOrigin(opts),
    async createUploadUrl({ key, contentType, size, expiresIn }) {
      const url = await getSignedUrl(
        client,
        // ContentLength ulazi u potpis: S3 odbija fajl drugačije veličine od deklarisane.
        new PutObjectCommand({
          Bucket: opts.bucket,
          Key: key,
          ContentType: contentType,
          ContentLength: size,
        }),
        {
          expiresIn,
          signableHeaders: new Set(["content-type", "content-length"]),
        },
      );
      return { url, method: "PUT", headers: { "Content-Type": contentType } };
    },
    async createDownloadUrl({ key, contentType, fileName, expiresIn }) {
      return getSignedUrl(
        client,
        new GetObjectCommand({
          Bucket: opts.bucket,
          Key: key,
          ResponseContentType: contentType,
          ResponseContentDisposition: contentDisposition(fileName, contentType),
        }),
        { expiresIn },
      );
    },
    async stat(key) {
      try {
        const head = await client.send(
          new HeadObjectCommand({ Bucket: opts.bucket, Key: key }),
        );
        return { size: head.ContentLength ?? 0 };
      } catch (err) {
        const status = (err as { $metadata?: { httpStatusCode?: number } })
          .$metadata?.httpStatusCode;
        if (status === 404 || (err as Error).name === "NotFound") return null;
        throw err;
      }
    },
    async delete(key) {
      await client.send(
        new DeleteObjectCommand({ Bucket: opts.bucket, Key: key }),
      );
    },
  };
}

/** Slike se prikazuju u browseru, sve ostalo se preuzima. Ime je RFC 5987 kodirano. */
export function contentDisposition(fileName: string, contentType: string) {
  const type = contentType.startsWith("image/") ? "inline" : "attachment";
  const ascii = fileName.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_");
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}
