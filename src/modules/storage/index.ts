import { randomUUID } from "node:crypto";
import { and, desc, eq, lt } from "drizzle-orm";

import { env } from "~/env";
import { db } from "~/server/db";
import { logger, serializeError } from "~/server/logger";
import { dataPath } from "~/server/paths";

import { createLocalDriver } from "./drivers/local";
import { createS3Driver } from "./drivers/s3";
import { files } from "./schema";
import { deriveKey } from "./token";
import type { StorageDriver } from "./types";

/**
 * [module:storage] Javni API. Tok uploada:
 *   1. createUpload   → red "pending" + potpisan URL (browser šalje fajl direktno u storage)
 *   2. browser PUT    → storage
 *   3. confirmUpload  → server proverava da objekat postoji i ima deklarisanu veličinu
 * Fajl koji nikad nije potvrđen briše maintenance posao posle 24 h.
 */

export const UPLOAD_URL_TTL = 10 * 60;
export const DOWNLOAD_URL_TTL = 5 * 60;

let driver: StorageDriver | undefined;

export function storageSigningKey() {
  return deriveKey(
    env.BETTER_AUTH_SECRET ?? "dev-only-insecure-storage-secret",
  );
}

export function getStorage(): StorageDriver {
  driver ??=
    env.STORAGE_DRIVER === "s3"
      ? createS3Driver({
          bucket: env.S3_BUCKET!,
          region: env.S3_REGION,
          endpoint: env.S3_ENDPOINT,
          accessKeyId: env.S3_ACCESS_KEY_ID!,
          secretAccessKey: env.S3_SECRET_ACCESS_KEY!,
          forcePathStyle: env.S3_FORCE_PATH_STYLE,
        })
      : createLocalDriver({
          dir: dataPath(env.STORAGE_LOCAL_DIR),
          key: storageSigningKey(),
        });
  return driver;
}

export function setStorageForTests(d: StorageDriver | undefined) {
  driver = d;
}

export class StorageError extends Error {
  constructor(
    public code:
      | "INVALID_TYPE"
      | "TOO_LARGE"
      | "NOT_FOUND"
      | "NOT_UPLOADED"
      | "SIZE_MISMATCH",
    message: string,
  ) {
    super(message);
    this.name = "StorageError";
  }
}

export function validateUpload(input: { contentType: string; size: number }) {
  if (!env.UPLOAD_ALLOWED_TYPES.includes(input.contentType)) {
    throw new StorageError(
      "INVALID_TYPE",
      `Tip fajla nije dozvoljen: ${input.contentType}`,
    );
  }
  if (input.size > env.UPLOAD_MAX_BYTES) {
    throw new StorageError(
      "TOO_LARGE",
      `Fajl je veći od dozvoljenih ${Math.round(env.UPLOAD_MAX_BYTES / 1024 / 1024)} MB`,
    );
  }
}

export async function createUpload(
  ownerId: string,
  input: { name: string; contentType: string; size: number },
) {
  validateUpload(input);
  const id = randomUUID();
  const key = `users/${ownerId}/${id}`;
  await db.insert(files).values({
    id,
    ownerId,
    key,
    name: input.name,
    contentType: input.contentType,
    size: input.size,
  });
  const upload = await getStorage().createUploadUrl({
    key,
    contentType: input.contentType,
    size: input.size,
    expiresIn: UPLOAD_URL_TTL,
  });
  return { fileId: id, upload };
}

async function getOwned(ownerId: string, fileId: string) {
  const row = await db.query.files.findFirst({
    where: and(eq(files.id, fileId), eq(files.ownerId, ownerId)),
  });
  // Tuđ fajl i nepostojeći fajl daju istu grešku: ne otkrivamo da ID postoji.
  if (!row) throw new StorageError("NOT_FOUND", "Fajl ne postoji");
  return row;
}

export async function confirmUpload(ownerId: string, fileId: string) {
  const row = await getOwned(ownerId, fileId);
  if (row.status === "uploaded") return row; // idempotentno

  const object = await getStorage().stat(row.key);
  if (!object)
    throw new StorageError("NOT_UPLOADED", "Fajl još nije otpremljen");
  if (object.size !== row.size) {
    await getStorage().delete(row.key);
    throw new StorageError(
      "SIZE_MISMATCH",
      "Otpremljeni fajl ne odgovara deklarisanoj veličini",
    );
  }

  const [updated] = await db
    .update(files)
    .set({ status: "uploaded", uploadedAt: new Date() })
    .where(and(eq(files.id, fileId), eq(files.ownerId, ownerId)))
    .returning();
  return updated!;
}

export async function listFiles(ownerId: string, limit = 50) {
  return db.query.files.findMany({
    where: and(eq(files.ownerId, ownerId), eq(files.status, "uploaded")),
    orderBy: [desc(files.createdAt)],
    limit,
  });
}

export async function getDownloadUrl(ownerId: string, fileId: string) {
  const row = await getOwned(ownerId, fileId);
  if (row.status !== "uploaded")
    throw new StorageError("NOT_UPLOADED", "Fajl još nije otpremljen");
  return getStorage().createDownloadUrl({
    key: row.key,
    contentType: row.contentType,
    fileName: row.name,
    expiresIn: DOWNLOAD_URL_TTL,
  });
}

/** Prvo objekat (idempotentno), pa red: ako drugi korak padne, ponovni pokušaj je bezbedan. */
export async function deleteFile(ownerId: string, fileId: string) {
  const row = await getOwned(ownerId, fileId);
  await getStorage().delete(row.key);
  await db
    .delete(files)
    .where(and(eq(files.id, fileId), eq(files.ownerId, ownerId)));
}

/** Briše uploade koji nikad nisu potvrđeni (maintenance posao). */
export async function cleanupPendingUploads(olderThanHours = 24) {
  const cutoff = new Date(Date.now() - olderThanHours * 3600 * 1000);
  const stale = await db
    .select({ id: files.id, key: files.key })
    .from(files)
    .where(and(eq(files.status, "pending"), lt(files.createdAt, cutoff)))
    .limit(500);

  let removed = 0;
  for (const f of stale) {
    try {
      await getStorage().delete(f.key);
      await db.delete(files).where(eq(files.id, f.id));
      removed++;
    } catch (err) {
      logger.warn("storage.cleanup_failed", {
        fileId: f.id,
        error: serializeError(err),
      });
    }
  }
  return removed;
}

export type { StorageDriver, UploadInstruction } from "./types";
