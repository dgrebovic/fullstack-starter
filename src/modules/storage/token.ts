import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Potpisani, vremenski ograničeni tokeni za lokalni storage drajver (zamena za S3 presigned URL).
 * Format: base64url(JSON) + "." + base64url(HMAC-SHA256). Bez zavisnosti, lako za testiranje.
 */
export type StorageTokenPayload =
  | { op: "put"; key: string; contentType: string; size: number; exp: number }
  | {
      op: "get";
      key: string;
      contentType: string;
      fileName: string;
      exp: number;
    };

const b64 = (b: Buffer | string) => Buffer.from(b).toString("base64url");

export function deriveKey(secret: string) {
  // Zaseban ključ po nameni: kompromitovan storage token ne otkriva auth secret.
  return createHmac("sha256", secret).update("storage-token-v1").digest();
}

export function signToken(payload: StorageTokenPayload, key: Buffer): string {
  const body = b64(JSON.stringify(payload));
  const sig = b64(createHmac("sha256", key).update(body).digest());
  return `${body}.${sig}`;
}

export function verifyToken(
  token: string,
  key: Buffer,
  now: number = Date.now(),
): StorageTokenPayload | null {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;

  const expected = createHmac("sha256", key).update(body).digest();
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected))
    return null;

  let payload: StorageTokenPayload;
  try {
    payload = JSON.parse(
      Buffer.from(body, "base64url").toString("utf8"),
    ) as StorageTokenPayload;
  } catch {
    return null;
  }
  if (typeof payload.exp !== "number" || payload.exp < Math.floor(now / 1000))
    return null;
  return payload;
}
