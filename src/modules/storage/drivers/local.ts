import { mkdir, rm, stat } from "node:fs/promises";
import path from "node:path";

import { signToken } from "../token";
import { SAFE_KEY, type StorageDriver } from "../types";

/**
 * Fajlovi na lokalnom disku, upload/download kroz naše rute sa potpisanim tokenom
 * (src/modules/storage/routes.ts). Za razvoj, testove i jedan server sa trajnim diskom.
 * Za više instanci ili serverless koristi s3 drajver.
 */
export function createLocalDriver(opts: {
  dir: string;
  key: Buffer;
}): StorageDriver {
  const root = path.resolve(opts.dir);

  return {
    name: "local",
    browserOrigin: null,
    async createUploadUrl({ key, contentType, size, expiresIn }) {
      const token = signToken(
        {
          op: "put",
          key,
          contentType,
          size,
          exp: Math.floor(Date.now() / 1000) + expiresIn,
        },
        opts.key,
      );
      return {
        url: `/api/storage/upload?token=${token}`,
        method: "PUT",
        headers: { "Content-Type": contentType },
      };
    },
    async createDownloadUrl({ key, contentType, fileName, expiresIn }) {
      const token = signToken(
        {
          op: "get",
          key,
          contentType,
          fileName,
          exp: Math.floor(Date.now() / 1000) + expiresIn,
        },
        opts.key,
      );
      return `/api/storage/download?token=${token}`;
    },
    async stat(key) {
      try {
        const s = await stat(resolveKey(root, key));
        return { size: s.size };
      } catch {
        return null;
      }
    },
    async delete(key) {
      await rm(resolveKey(root, key), { force: true });
    },
  };
}

/** Putanja objekta unutar root-a; odbija sve što bi izašlo van njega. */
export function resolveKey(root: string, key: string) {
  if (!SAFE_KEY.test(key)) throw new Error("Neispravan ključ objekta");
  const full = path.resolve(root, key);
  if (!full.startsWith(root + path.sep))
    throw new Error("Neispravan ključ objekta");
  return full;
}

export async function ensureDirFor(file: string) {
  await mkdir(path.dirname(file), { recursive: true });
}
