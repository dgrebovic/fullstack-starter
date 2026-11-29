/**
 * Origin na koji browser šalje upload za S3 drajver (isto pravilo kao SDK pri potpisivanju).
 * Zaseban fajl bez zavisnosti: koristi ga CSP u middleware-u (edge runtime, bez AWS SDK-a).
 */
export function s3BrowserOrigin(o: {
  bucket: string;
  region: string;
  endpoint?: string;
  forcePathStyle?: boolean;
}) {
  if (o.endpoint) {
    const u = new URL(o.endpoint);
    return o.forcePathStyle ? u.origin : `${u.protocol}//${o.bucket}.${u.host}`;
  }
  return o.forcePathStyle
    ? `https://s3.${o.region}.amazonaws.com`
    : `https://${o.bucket}.s3.${o.region}.amazonaws.com`;
}
