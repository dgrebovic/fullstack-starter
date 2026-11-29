import { describe, expect, it } from "vitest";

import { safeRedirect } from "~/lib/safe-redirect";

describe("safeRedirect", () => {
  it.each([
    ["/dashboard", "/dashboard"],
    ["/accept-invitation/abc?x=1#y", "/accept-invitation/abc?x=1#y"],
    ["/a/../b", "/b"],
  ])("dozvoljava unutrašnju putanju %s", (input, out) =>
    expect(safeRedirect(input)).toBe(out),
  );

  it.each([
    "https://evil.com",
    "//evil.com",
    "/\\evil.com",
    "javascript:alert(1)",
    "evil.com",
    "",
    null,
    undefined,
    "\\\\evil.com",
    " /dashboard",
  ])("odbija %j", (input) => expect(safeRedirect(input)).toBe("/dashboard"));

  it("kodirane kose crte ostaju na istom origin-u", () => {
    const out = safeRedirect("/%2F%2Fevil.com");
    expect(new URL(out, "http://app.test").origin).toBe("http://app.test");
  });

  it("koristi zadati fallback", () =>
    expect(safeRedirect("//x", "/")).toBe("/"));
});
