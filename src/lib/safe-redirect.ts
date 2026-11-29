/**
 * Dozvoljava samo relativne putanje unutar aplikacije. Sprečava open redirect
 * (?next=https://evil.com, //evil.com, /\evil.com, javascript:...).
 */
export function safeRedirect(
  target: string | null | undefined,
  fallback = "/dashboard",
) {
  if (!target || typeof target !== "string") return fallback;
  if (
    !target.startsWith("/") ||
    target.startsWith("//") ||
    target.startsWith("/\\")
  ) {
    return fallback;
  }
  try {
    // Parsiranje protiv lažnog origin-a hvata trikove sa kodiranim karakterima.
    const url = new URL(target, "http://local.invalid");
    if (url.origin !== "http://local.invalid") return fallback;
    return url.pathname + url.search + url.hash;
  } catch {
    return fallback;
  }
}
