import { timingSafeEqual } from "node:crypto";

/** Whether a caller sent the shared secret, compared in constant time. An empty one never matches. */
export function sameSecret(sent: string, secret: string): boolean {
  const x = Buffer.from(sent);
  const y = Buffer.from(secret);
  return x.length > 0 && x.length === y.length && timingSafeEqual(x, y);
}
