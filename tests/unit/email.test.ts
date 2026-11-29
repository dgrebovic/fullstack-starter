import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

import { renderTemplate, renderTemplateByName } from "~/modules/email";
import {
  createConsoleProvider,
  readOutbox,
} from "~/modules/email/providers/console";
import { createResendProvider } from "~/modules/email/providers/resend";
import { templates } from "~/modules/email/templates";

describe("šabloni", () => {
  it("svaki šablon ima temu, HTML i tekst verziju i tag", () => {
    const samples: Record<string, Record<string, string>> = {
      "verify-email": { name: "A", url: "https://x/1" },
      "reset-password": { name: "A", url: "https://x/2" },
      "account-exists": {
        name: "A",
        signInUrl: "https://x/3",
        resetUrl: "https://x/4",
      },
      welcome: { name: "A", url: "https://x/5" },
      // [module:organizations] start
      "org-invitation": {
        inviterName: "B",
        organizationName: "O",
        role: "member",
        url: "https://x/6",
      },
      // [module:organizations] end
    };
    expect(Object.keys(samples).sort()).toEqual(Object.keys(templates).sort());
    for (const [name, data] of Object.entries(samples)) {
      const r = renderTemplateByName(name as keyof typeof templates, data);
      expect(r.subject.length).toBeGreaterThan(0);
      expect(r.tag).toBe(name);
      expect(r.html).toMatch(/^<!doctype html>/);
      // Svaki link mora postojati i u tekstualnoj verziji (klijenti bez HTML-a).
      for (const url of Object.values(data).filter((v) =>
        v.startsWith("https://"),
      )) {
        expect(r.text).toContain(url);
      }
    }
  });

  it("korisnički unos je escapovan u HTML-u (nema ubacivanja HTML-a kroz ime)", () => {
    const r = renderTemplate("verify-email", {
      name: '<img src=x onerror="alert(1)"><script>alert(1)</script>',
      url: 'https://x/"><script>',
    });
    expect(r.html).not.toContain("<script>");
    expect(r.html).not.toContain("<img");
    expect(r.html).toContain("&lt;script&gt;");
    expect(r.html).not.toMatch(/href="https:\/\/x\/"/);
  });
});

describe("console provajder", () => {
  it("upisuje poruke i čita ih najnovije prve", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "outbox-"));
    const p = createConsoleProvider(dir);
    await p.send({
      to: "a@x.com",
      from: "f@x.com",
      subject: "1",
      html: "",
      text: "",
    });
    await new Promise((r) => setTimeout(r, 5));
    await p.send({
      to: "b@x.com",
      from: "f@x.com",
      subject: "2",
      html: "",
      text: "",
    });
    expect((await readOutbox(dir)).map((m) => m.subject)).toEqual(["2", "1"]);
    expect(await readOutbox(path.join(dir, "nepostoji"))).toEqual([]);
    await rm(dir, { recursive: true });
  });
});

describe("Resend provajder", () => {
  it("šalje ispravan zahtev sa ključem i vraća ID", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ id: "re_1" }), { status: 200 }),
      );
    const p = createResendProvider("re_key", fetchMock);
    const out = await p.send({
      to: "a@x.com",
      from: "App <f@x.com>",
      subject: "S",
      html: "<p>h</p>",
      text: "t",
      tag: "welcome",
    });
    expect(out).toEqual({ id: "re_1" });
    const [url, init] = fetchMock.mock.calls[0]! as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init.headers as Record<string, string>).Authorization).toBe(
      "Bearer re_key",
    );
    expect(JSON.parse(init.body as string)).toEqual({
      from: "App <f@x.com>",
      to: ["a@x.com"],
      subject: "S",
      html: "<p>h</p>",
      text: "t",
      tags: [{ name: "category", value: "welcome" }],
    });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("baca grešku sa statusom (da bi job retry mogao da odluči)", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response("rate limited", { status: 429 }));
    await expect(
      createResendProvider("k", fetchMock).send({
        to: "a@x.com",
        from: "f",
        subject: "s",
        html: "",
        text: "",
      }),
    ).rejects.toThrow(/Resend 429/);
  });
});
