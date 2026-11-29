import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { env } from "~/env";
import { cleanupPendingUploads } from "~/modules/storage";
import { files } from "~/modules/storage/schema";
import { GET as download, PUT as upload } from "~/modules/storage/routes";
import { db } from "~/server/db";
import { dataPath } from "~/server/paths";
import { callerFor, createUser } from "../helpers/auth";

const base = "http://localhost:3000";

function put(url: string, body: string | Uint8Array, contentType: string) {
  return upload(
    new Request(base + url, {
      method: "PUT",
      headers: { "Content-Type": contentType },
      body: typeof body === "string" ? body : new Blob([new Uint8Array(body)]),
    }),
  );
}

async function storedFiles() {
  const root = dataPath(env.STORAGE_LOCAL_DIR);
  const out: string[] = [];
  async function walk(dir: string) {
    for (const e of await readdir(dir, { withFileTypes: true }).catch(
      () => [],
    )) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) await walk(p);
      else out.push(path.relative(root, p));
    }
  }
  await walk(root);
  return out;
}

async function uploadFile(
  api: Awaited<ReturnType<typeof callerFor>>,
  content = "zdravo svete",
) {
  const bytes = new TextEncoder().encode(content);
  const { fileId, upload: u } = await api.file.createUpload({
    name: "beleška.txt",
    contentType: "text/plain",
    size: bytes.length,
  });
  const res = await put(u.url, bytes, "text/plain");
  expect(res.status).toBe(200);
  return { fileId, url: u.url, bytes };
}

describe("fajlovi: ceo tok uploada", () => {
  it("createUpload → PUT → confirm → lista → download → brisanje", async () => {
    const api = await callerFor((await createUser()).cookie);
    const { fileId } = await uploadFile(api, "sadržaj fajla ✓");

    expect(await api.file.list()).toEqual([]); // pending se ne prikazuje
    const confirmed = await api.file.confirmUpload({ fileId });
    expect(confirmed.status).toBe("uploaded");
    expect(confirmed.uploadedAt).toBeInstanceOf(Date);
    // Idempotentno: ponovna potvrda ne menja ništa.
    expect((await api.file.confirmUpload({ fileId })).uploadedAt).toEqual(
      confirmed.uploadedAt,
    );

    const list = await api.file.list();
    expect(list.map((f) => f.id)).toEqual([fileId]);

    const { url } = await api.file.downloadUrl({ fileId });
    const res = await download(new Request(base + url));
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("sadržaj fajla ✓");
    expect(res.headers.get("content-type")).toBe("text/plain");
    expect(res.headers.get("content-disposition")).toMatch(
      /^attachment; .*filename\*=UTF-8''bele%C5%A1ka\.txt/,
    );
    expect(res.headers.get("content-security-policy")).toContain("sandbox");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");

    await api.file.delete({ fileId });
    expect(await api.file.list()).toEqual([]);
    expect(await storedFiles()).toEqual([]);
    expect(await db.$count(files)).toBe(0);
  });

  it("ključ objekta ne sadrži ime koje je poslao korisnik", async () => {
    const u = await createUser();
    const api = await callerFor(u.cookie);
    await api.file.createUpload({
      name: "../../etc/passwd",
      contentType: "text/plain",
      size: 1,
    });
    const row = await db.query.files.findFirst();
    expect(row!.key).toMatch(new RegExp(`^users/${u.id}/[0-9a-f-]{36}$`));
    expect(row!.name).toBe("../../etc/passwd"); // ime se čuva samo kao metapodatak
  });

  it("odbija nedozvoljen tip i prevelik fajl pre izdavanja URL-a", async () => {
    const api = await callerFor((await createUser()).cookie);
    await expect(
      api.file.createUpload({
        name: "x.html",
        contentType: "text/html",
        size: 10,
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      api.file.createUpload({
        name: "x.png",
        contentType: "image/png",
        size: env.UPLOAD_MAX_BYTES + 1,
      }),
    ).rejects.toMatchObject({ code: "PAYLOAD_TOO_LARGE" });
    expect(await db.$count(files)).toBe(0);
  });

  it("confirm pre uploada ne prolazi", async () => {
    const api = await callerFor((await createUser()).cookie);
    const { fileId } = await api.file.createUpload({
      name: "a.txt",
      contentType: "text/plain",
      size: 5,
    });
    await expect(api.file.confirmUpload({ fileId })).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
    await expect(api.file.downloadUrl({ fileId })).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
  });

  it("PUT veći ili manji od potpisane veličine je odbijen i ne ostavlja fajl", async () => {
    const api = await callerFor((await createUser()).cookie);
    const { upload: u } = await api.file.createUpload({
      name: "a.txt",
      contentType: "text/plain",
      size: 5,
    });
    expect((await put(u.url, "123456789", "text/plain")).status).toBe(413);
    expect((await put(u.url, "123", "text/plain")).status).toBe(413);
    expect(await storedFiles()).toEqual([]);
  });

  it("PUT sa drugačijim Content-Type od potpisanog je odbijen", async () => {
    const api = await callerFor((await createUser()).cookie);
    const { upload: u } = await api.file.createUpload({
      name: "a.txt",
      contentType: "text/plain",
      size: 5,
    });
    expect((await put(u.url, "12345", "text/html")).status).toBe(400);
  });

  it("izmenjen, tuđ ili pogrešne namene token je odbijen", async () => {
    const api = await callerFor((await createUser()).cookie);
    const { fileId, url } = await uploadFile(api);
    await api.file.confirmUpload({ fileId });

    const tampered = url.replace(
      /token=([^.]+)\./,
      (_m, body: string) => `token=${body}x.`,
    );
    expect((await put(tampered, "zdravo svete", "text/plain")).status).toBe(
      403,
    );
    expect(
      (await put("/api/storage/upload?token=nesto", "x", "text/plain")).status,
    ).toBe(403);

    // Download token ne može da se iskoristi za upload (i obrnuto).
    const { url: dl } = await api.file.downloadUrl({ fileId });
    expect(
      (
        await put(
          dl.replace("/download", "/upload"),
          "zdravo svete",
          "text/plain",
        )
      ).status,
    ).toBe(403);
    expect(
      (await download(new Request(base + url.replace("/upload", "/download"))))
        .status,
    ).toBe(403);
  });

  it("drugi korisnik ne može da potvrdi, preuzme ni obriše tuđ fajl", async () => {
    const ana = await callerFor((await createUser()).cookie);
    const ivan = await callerFor((await createUser()).cookie);
    const { fileId } = await uploadFile(ana);

    await expect(ivan.file.confirmUpload({ fileId })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await ana.file.confirmUpload({ fileId });
    await expect(ivan.file.downloadUrl({ fileId })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(ivan.file.delete({ fileId })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(await ivan.file.list()).toEqual([]);
    expect(await ana.file.list()).toHaveLength(1);
  });

  it("održavanje briše samo stare nepotvrđene uploade, zajedno sa fajlom", async () => {
    const api = await callerFor((await createUser()).cookie);
    const old = await uploadFile(api, "star");
    const fresh = await uploadFile(api, "nov");
    const done = await uploadFile(api, "gotov");
    await api.file.confirmUpload({ fileId: done.fileId });

    await db
      .update(files)
      .set({ createdAt: new Date(Date.now() - 25 * 3600 * 1000) })
      .where(eq(files.id, old.fileId));
    await db
      .update(files)
      .set({ createdAt: new Date(Date.now() - 25 * 3600 * 1000) })
      .where(eq(files.id, done.fileId));

    expect(await cleanupPendingUploads(24)).toBe(1);
    const left = (await db.select({ id: files.id }).from(files))
      .map((r) => r.id)
      .sort();
    expect(left).toEqual([fresh.fileId, done.fileId].sort());
    expect(await storedFiles()).toHaveLength(2);
  });

  it("veličina fajla na disku odgovara potvrđenoj", async () => {
    const api = await callerFor((await createUser()).cookie);
    const { fileId, bytes } = await uploadFile(api, "ćevapi 🥙");
    const row = await api.file.confirmUpload({ fileId });
    const s = await stat(path.join(dataPath(env.STORAGE_LOCAL_DIR), row.key));
    expect(s.size).toBe(bytes.length);
    expect(row.size).toBe(bytes.length);
  });
});
