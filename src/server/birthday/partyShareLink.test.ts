import assert from "node:assert/strict";
import { test } from "node:test";
import { isPartyShareKey, partyShareKey } from "./partyShareLink";

test("a scenario link opens one party only", () => {
  const env = { OTP_SECRET: "test-secret" };
  const key = partyShareKey("party-1", env)!;
  assert.equal(isPartyShareKey("party-1", key, env), true);
  assert.equal(isPartyShareKey("party-2", key, env), false);
  assert.equal(isPartyShareKey("party-1", key + "x", env), false);
  assert.equal(partyShareKey("party-1", {}), null);
});
