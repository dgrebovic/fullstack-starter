import { describe, expect, it } from "vitest";

import {
  createS3Driver,
  contentDisposition,
} from "~/modules/storage/drivers/s3";
import { resolveKey } from "~/modules/storage/drivers/local";
import { s3BrowserOrigin } from "~/modules/storage/origin";
import { deriveKey, signToken, verifyToken } from "~/modules/storage/token";

const key = deriveKey("tajna-za-test-tajna-za-test-0123456789");
const exp = () => Math.floor(Date.now() / 1000) + 60;

describe("potpisani storage tokeni", () => {
  it("ispravan token se verifikuje i vraća payload", () => {
    const payload = {
      op: "put" as const,
      key: "users/u/f",
      contentType: "text/plain",
      size: 5,
      exp: exp(),
    };
    expect(verifyToken(signToken(payload, key), key)).toEqual(payload);
  });

  it("odbija izmenjen payload, izmenjen potpis, drugi ključ i istekao token", () => {
    const t = signToken(
      { op: "get", key: "a", contentType: "x", fileName: "f", exp: exp() },
      key,
    );
    const [body, sig] = t.split(".");
    const forged = Buffer.from(
      JSON.stringify({
        op: "get",
        key: "tudji",
        contentType: "x",
        fileName: "f",
        exp: exp(),
      }),
    ).toString("base64url");
    expect(verifyToken(`${forged}.${sig}`, key)).toBeNull();
    expect(verifyToken(`${body}.${sig}x`, key)).toBeNull();
    expect(
      verifyToken(t, deriveKey("drugi-secret-drugi-secret-0123456789")),
    ).toBeNull();
    expect(verifyToken(t, key, Date.now() + 120_000)).toBeNull();
    expect(verifyToken("", key)).toBeNull();
    expect(verifyToken("bez-tacke", key)).toBeNull();
  });

  it("ključ za storage je izveden, nije sam auth secret", () => {
    expect(key.toString("hex")).not.toContain(
      Buffer.from("tajna").toString("hex"),
    );
    expect(key).toHaveLength(32);
  });
});

describe("lokalni drajver: putanje", () => {
  it.each([
    "../x",
    "a/../../b",
    "/etc/passwd",
    "a//b",
    "a/./b",
    "a\\b",
    "",
    "a b",
  ])("odbija ključ %j", (k) => {
    expect(() => resolveKey("/data", k)).toThrow();
  });

  it("razrešava ispravan ključ unutar korena", () => {
    expect(resolveKey("/data", "users/u1/abc-123")).toBe(
      "/data/users/u1/abc-123",
    );
  });
});

describe("S3 drajver", () => {
  const opts = {
    bucket: "moj-bucket",
    region: "eu-central-1",
    accessKeyId: "AKIATEST",
    secretAccessKey: "secret",
  };

  it("upload URL potpisuje Content-Type i Content-Length (S3 odbija drugačiji fajl)", async () => {
    const d = createS3Driver(opts);
    const { url, headers } = await d.createUploadUrl({
      key: "users/u/f",
      contentType: "image/png",
      size: 1234,
      expiresIn: 600,
    });
    const u = new URL(url);
    expect(u.searchParams.get("X-Amz-SignedHeaders")!.split(";")).toEqual(
      expect.arrayContaining(["content-length", "content-type", "host"]),
    );
    expect(u.searchParams.get("X-Amz-Expires")).toBe("600");
    expect(headers).toEqual({ "Content-Type": "image/png" });
  });

  it.each([
    [{}, "virtual-hosted AWS"],
    [{ forcePathStyle: true }, "path-style AWS"],
    [{ endpoint: "https://acc.r2.cloudflarestorage.com" }, "R2 virtual"],
    [{ endpoint: "http://localhost:9000", forcePathStyle: true }, "MinIO"],
  ])(
    "CSP origin se poklapa sa stvarnim potpisanim URL-om (%s)",
    async (extra, _label) => {
      const o = { ...opts, ...extra };
      const { url } = await createS3Driver(o).createUploadUrl({
        key: "k",
        contentType: "text/plain",
        size: 1,
        expiresIn: 60,
      });
      expect(s3BrowserOrigin(o)).toBe(new URL(url).origin);
    },
  );

  it("download URL postavlja Content-Disposition sa UTF-8 imenom", async () => {
    const url = await createS3Driver(opts).createDownloadUrl({
      key: "k",
      contentType: "application/pdf",
      fileName: "račun.pdf",
      expiresIn: 60,
    });
    const cd = new URL(url).searchParams.get("response-content-disposition")!;
    expect(cd).toMatch(
      /^attachment; filename="ra_un\.pdf"; filename\*=UTF-8''ra%C4%8Dun\.pdf$/,
    );
  });
});

describe("Content-Disposition", () => {
  it("slike inline, ostalo attachment; navodnici i kontrolni znaci neutralisani", () => {
    expect(contentDisposition("a.png", "image/png")).toMatch(/^inline;/);
    expect(contentDisposition("a.pdf", "application/pdf")).toMatch(
      /^attachment;/,
    );
    const evil = contentDisposition('x"; filename="evil.exe', "text/plain");
    expect(evil).toMatch(/^attachment; filename="x_; filename=_evil\.exe"/);
    expect(contentDisposition("a\r\nSet-Cookie: x", "text/plain")).not.toMatch(
      /[\r\n]/,
    );
  });
});
