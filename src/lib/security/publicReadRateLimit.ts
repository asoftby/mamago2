/**
 * Rate-limit arguments for anonymous, read-only public endpoints
 * (availability previews). The client identity comes ONLY from
 * getTrustedClientIp(); raw X-Forwarded-For / CF-Connecting-IP are
 * attacker-controlled and must never shape a rate-limit key.
 *
 * Without a trusted IP (TRUST_PROXY_HEADERS off or X-Real-IP missing) all
 * callers share one bucket, so that bucket gets a coarse global ceiling
 * instead of the per-client limit: spoofing cannot mint new buckets, and an
 * unconfigured proxy cannot throttle every parent at 30 req/min.
 */
export const PUBLIC_READ_PER_CLIENT_LIMIT = 30;
export const PUBLIC_READ_SHARED_LIMIT = 600;
export const PUBLIC_READ_WINDOW_MS = 60_000;

export function publicReadRateLimit(
  prefix: string,
  trustedIp: string | null,
): [key: string, limit: number, windowMs: number] {
  if (trustedIp) return [`${prefix}:${trustedIp}`, PUBLIC_READ_PER_CLIENT_LIMIT, PUBLIC_READ_WINDOW_MS];
  return [`${prefix}:untrusted`, PUBLIC_READ_SHARED_LIMIT, PUBLIC_READ_WINDOW_MS];
}
