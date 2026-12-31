import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * The key of the link an accountant opens without signing in: an HMAC of the invoice id
 * with the server secret, so nothing is stored and one key opens one invoice only.
 */
export function invoiceKey(id: string, env: Record<string, string | undefined> = process.env): string | null {
  const secret = env.OTP_SECRET?.trim();
  if (!secret || secret === "YOUR_SECRET_HERE" || !id) return null;
  return createHmac("sha256", secret).update("invoice:v1\0").update(id).digest("base64url").slice(0, 32);
}

export function isInvoiceKey(id: string, key: unknown, env: Record<string, string | undefined> = process.env) {
  const expected = invoiceKey(id, env);
  if (!expected || typeof key !== "string" || key.length !== expected.length) return false;
  const actual = Buffer.from(key);
  return actual.length === expected.length && timingSafeEqual(actual, Buffer.from(expected));
}
