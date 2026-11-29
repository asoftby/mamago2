import assert from "node:assert/strict";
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
  const allow = async (key: string) => { seen.push(key); return { allowed: true, remaining: 1, resetAt: 0 }; };
  await consumeGuestClassHoldQuota({ phone: "+375291112233", trustedIp: null }, allow);
  assert.equal(seen.length, 1, "missing trusted IP must not pool all guests into one key");
  await consumeGuestClassHoldQuota({ phone: "+375291112233", trustedIp: "203.0.113.7" }, allow);
  assert.equal(seen.length, 3);
  assert.ok(!seen.some((key) => key.includes("203.0.113.7")));
  const deny = async () => ({ allowed: false, remaining: 0, resetAt: 0 });
  await assert.rejects(consumeGuestClassHoldQuota({ phone: "+375291112233", trustedIp: null }, deny), GuestClassHoldLimitError);
  console.log("guestClassHoldPolicy.test.ts: OK");
}
void main();
