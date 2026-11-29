import { createWriteStream } from "node:fs";
import { createReadStream } from "node:fs";
import { rename, rm, stat } from "node:fs/promises";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { randomUUID } from "node:crypto";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";

import { env } from "~/env";
import { dataPath } from "~/server/paths";
import { contentDisposition } from "./drivers/s3";
import { ensureDirFor, resolveKey } from "./drivers/local";
import { storageSigningKey } from "./index";
import { verifyToken } from "./token";

/**
 * [module:storage] HTTP rute lokalnog drajvera (/api/storage/upload i /download).
 * Igraju ulogu S3-a: proveravaju potpisan token, ne sesiju. Sa s3 drajverom vraćaju 404.
 */

const notFound = () => new Response("Not found", { status: 404 });

export async function PUT(req: Request) {
  if (env.STORAGE_DRIVER !== "local") return notFound();

  const token = new URL(req.url).searchParams.get("token") ?? "";
  const payload = verifyToken(token, storageSigningKey());
  if (payload?.op !== "put") {
    return new Response("Neispravan ili istekao token", { status: 403 });
  }
  if (req.headers.get("content-type") !== payload.contentType) {
    return new Response("Content-Type se ne poklapa sa potpisanim", {
      status: 400,
    });
  }
  const declared = Number(req.headers.get("content-length") ?? NaN);
  if (!Number.isNaN(declared) && declared !== payload.size) {
    return new Response("Veličina se ne poklapa sa potpisanom", {
      status: 413,
    });
  }
  if (!req.body) return new Response("Prazno telo zahteva", { status: 400 });

  const root = dataPath(env.STORAGE_LOCAL_DIR);
  const target = resolveKey(root, payload.key);
  await ensureDirFor(target);
  const tmp = `${target}.${randomUUID()}.part`;

  // Brojimo bajtove dok stižu: ne verujemo Content-Length zaglavlju.
  let received = 0;
  const limiter = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      received += chunk.length;
      if (received > payload.size) cb(new Error("TOO_LARGE"));
      else cb(null, chunk);
    },
  });

  try {
    await pipeline(
      Readable.fromWeb(req.body as NodeReadableStream),
      limiter,
      createWriteStream(tmp),
    );
    if (received !== payload.size) throw new Error("SIZE_MISMATCH");
    await rename(tmp, target); // atomično: confirm nikad ne vidi polovičan fajl
  } catch (err) {
    await rm(tmp, { force: true });
    const msg = (err as Error).message;
    if (msg === "TOO_LARGE" || msg === "SIZE_MISMATCH") {
      return new Response("Veličina se ne poklapa sa potpisanom", {
        status: 413,
      });
    }
    throw err;
  }
  return new Response(null, { status: 200 });
}

export async function GET(req: Request) {
  if (env.STORAGE_DRIVER !== "local") return notFound();

  const token = new URL(req.url).searchParams.get("token") ?? "";
  const payload = verifyToken(token, storageSigningKey());
  if (payload?.op !== "get") {
    return new Response("Neispravan ili istekao token", { status: 403 });
  }

  const file = resolveKey(dataPath(env.STORAGE_LOCAL_DIR), payload.key);
  let size: number;
  try {
    size = (await stat(file)).size;
  } catch {
    return notFound();
  }

  return new Response(
    Readable.toWeb(createReadStream(file)) as ReadableStream,
    {
      headers: {
        "Content-Type": payload.contentType,
        "Content-Length": String(size),
        "Content-Disposition": contentDisposition(
          payload.fileName,
          payload.contentType,
        ),
        "Cache-Control": "private, max-age=300",
        "X-Content-Type-Options": "nosniff",
        // Sadržaj koji su poslali korisnici nikad ne izvršava skripte na našem domenu.
        "Content-Security-Policy":
          "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
      },
    },
  );
}
