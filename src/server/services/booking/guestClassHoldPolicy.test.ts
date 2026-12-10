import assert from "node:assert/strict";
import { mock } from "node:test";
import { checkRateLimit, createRateLimiter } from "@/lib/security/rateLimit";
import {
  assertGuestSeatLimit,
  classHoldMinutes,
  consumeGuestClassHoldQuota,
  GUEST_CLASS_MAX_SEATS,
  guestPhoneLimitKey,
  GuestClassHoldLimitError,
} from "./guestClassHoldPolicy";

assert.doesNotThrow(() => assertGuestSeatLimit(true, GUEST_CLASS_MAX_SEATS));
assert.throws(() => assertGuestSeatLimit(true, GUEST_CLASS_MAX_SEATS + 1), GuestClassHoldLimitError);
assert.doesNotThrow(() => assertGuestSeatLimit(false, 100));
assert.ok(classHoldMinutes(true) <= classHoldMinutes(false));

// Same phone in different spellings shares one counter; the raw number is not in the key.
assert.equal(guestPhoneLimitKey("+375 29 111-22-33"), guestPhoneLimitKey("+375291112233"));
assert.doesNotMatch(guestPhoneLimitKey("+375291112233"), /375291112233/);

async function main() {
  const seen: string[] = [];
  const allow: typeof checkRateLimit = async (key, _limit, _window, options) => {
    assert.equal(options?.failClosed, true, "every guest identity must use the strict policy");
    seen.push(key);
    return { allowed: true, remaining: 1, resetAt: 0 };
  };
  await consumeGuestClassHoldQuota({ phone: "+375291112233", trustedIp: null }, allow);
  assert.equal(seen.length, 1, "missing trusted IP must not pool all guests into one key");
  await consumeGuestClassHoldQuota({ phone: "+375291112233", trustedIp: "203.0.113.7" }, allow);
  assert.equal(seen.length, 3);
  assert.ok(!seen.some((key) => key.includes("203.0.113.7")));
  const deny = async () => ({ allowed: false, remaining: 0, resetAt: 0 });
  await assert.rejects(consumeGuestClassHoldQuota({ phone: "+375291112233", trustedIp: null }, deny), GuestClassHoldLimitError);
  // Exercise the production limiter implementation with a failing storage adapter.
  let attempts = 0;
  const failedLimiter = createRateLimiter(async () => {
    attempts += 1;
    throw new Error("synthetic quota persistence failure");
  });
  const quietExpectedError = mock.method(console, "error", () => {});
  try {
    await assert.rejects(
      consumeGuestClassHoldQuota({ phone: "+375291112233", trustedIp: null }, failedLimiter),
      GuestClassHoldLimitError,
    );
    const legacy = await failedLimiter("test:legacy", 3, 60_000);
    assert.equal(legacy.allowed, true, "existing callers retain fail-open behavior");
    assert.equal(attempts, 2);
  } finally {
    quietExpectedError.mock.restore();
  }
  console.log("guestClassHoldPolicy.test.ts: OK");
}
void main();
