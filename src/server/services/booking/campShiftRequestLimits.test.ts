import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { checkRateLimit } from "@/lib/security/rateLimit";
import {
  CAMP_SHIFT_REQUESTS_PER_IP,
  CAMP_SHIFT_REQUESTS_PER_PHONE,
  campShiftIpLimitKey,
  campShiftPhoneLimitKey,
  CampShiftRequestLimitError,
  consumeCampShiftRequestQuota,
} from "./campShiftRequestLimits";

// Same phone in different spellings shares one counter; raw values never appear in keys.
assert.equal(campShiftPhoneLimitKey("+375 29 111-22-33"), campShiftPhoneLimitKey("+375291112233"));
assert.doesNotMatch(campShiftPhoneLimitKey("+375291112233"), /375291112233/);
assert.doesNotMatch(campShiftIpLimitKey("203.0.113.7"), /203\.0\.113\.7/);
assert.notEqual(campShiftIpLimitKey("203.0.113.7"), campShiftIpLimitKey("203.0.113.8"));

async function main() {
  // In-memory limiter with the production fixed-window semantics.
  const counts = new Map<string, number>();
  const memory: typeof checkRateLimit = async (key, limit) => {
    const next = (counts.get(key) ?? 0) + 1;
    counts.set(key, next);
    return { allowed: next <= limit, remaining: Math.max(0, limit - next), resetAt: 0 };
  };

  // Per-phone quota: the (N+1)-th request from one phone is refused.
  for (let i = 0; i < CAMP_SHIFT_REQUESTS_PER_PHONE; i++) {
    await consumeCampShiftRequestQuota({ phone: "+375291112233", trustedIp: `198.51.100.${i}` }, memory);
  }
  await assert.rejects(
    consumeCampShiftRequestQuota({ phone: "+375 29 111 22 33", trustedIp: "198.51.100.99" }, memory),
    CampShiftRequestLimitError,
  );

  // Per-IP quota: rotating phones from one trusted IP is refused after N.
  counts.clear();
  for (let i = 0; i < CAMP_SHIFT_REQUESTS_PER_IP; i++) {
    await consumeCampShiftRequestQuota({ phone: `+37529100${String(i).padStart(4, "0")}`, trustedIp: "203.0.113.7" }, memory);
  }
  await assert.rejects(
    consumeCampShiftRequestQuota({ phone: "+375291009999", trustedIp: "203.0.113.7" }, memory),
    CampShiftRequestLimitError,
  );
  // Another client is unaffected.
  await consumeCampShiftRequestQuota({ phone: "+375291008888", trustedIp: "203.0.113.8" }, memory);

  // The public route consumes the quota before creating a request and maps the error to 429.
  const route = readFileSync("src/app/api/public/bookings/camp-shift/route.ts", "utf8");
  const quotaAt = route.indexOf("consumeCampShiftRequestQuota(");
  const createAt = route.indexOf("createCampShiftBooking(");
  assert.ok(quotaAt > 0 && createAt > quotaAt, "quota must be consumed before the request is created");
  assert.match(route, /CampShiftRequestLimitError[\s\S]*status: 429/);
  assert.match(route, /getTrustedClientIp\(request\)/);

  console.log("campShiftRequestLimits.test.ts: OK");
}

void main();
