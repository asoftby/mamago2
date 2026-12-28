import assert from "node:assert/strict";
import { test } from "node:test";
import { invoiceKey, isInvoiceKey } from "./invoiceLink";

test("a key opens its own invoice only, and nothing opens without a server secret", () => {
  const env = { OTP_SECRET: "test-secret" };
  const key = invoiceKey("one", env)!;
  assert.equal(isInvoiceKey("one", key, env), true);
  assert.equal(isInvoiceKey("two", key, env), false);
  assert.equal(isInvoiceKey("one", key + "x", env), false);
  assert.equal(isInvoiceKey("one", "я".repeat(32), env), false);
  assert.equal(isInvoiceKey("one", undefined, env), false);
  assert.equal(invoiceKey("one", {}), null);
});
