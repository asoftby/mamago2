import { getCanonicalPublicAppUrl } from "@/lib/config/publicAppUrl";

/** Preserve the existing business invite URL source, including VERCEL_URL fallback. */
export function getBusinessInvitePublicBaseUrl(): string {
  const env = process.env.APP_PUBLIC_URL || process.env.NEXT_PUBLIC_APP_URL || process.env.VERCEL_URL;
  if (env) {
    return env.startsWith("http") ? env.replace(/\/$/, "") : `https://${env.replace(/\/$/, "")}`;
  }
  return getCanonicalPublicAppUrl();
}

