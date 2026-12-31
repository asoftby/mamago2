import { createHmac, timingSafeEqual } from "node:crypto";

/** Key of the party scenario link a parent forwards: an HMAC of the order id, nothing is stored. */
export function partyShareKey(id: string, env: Record<string, string | undefined> = process.env): string | null {
  const secret = env.OTP_SECRET?.trim();
  if (!secret || secret === "YOUR_SECRET_HERE" || !id) return null;
  return createHmac("sha256", secret).update("party:v1\0").update(id).digest("base64url").slice(0, 32);
}

export function isPartyShareKey(id: string, key: string, env: Record<string, string | undefined> = process.env) {
  const expected = partyShareKey(id, env);
  if (!expected) return false;
  const a = Buffer.from(key), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
