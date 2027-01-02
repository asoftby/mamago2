import assert from "node:assert/strict";
import test from "node:test";
import { buildAdminCrumbs } from "@/lib/admin/adminCrumbs";
import { changeClientSchema, createClientSchema, logContactSchema } from "@/server/services/sales/salesSchemas";
import { isLate, parseClientKey, parseContactValue, salesDay, toMinskInput } from "./model";

const requestKey = "7d9f6c1e-3f0a-4f6e-9a55-0c9a3c1a2b11";
const call = {
  type: "CALL", text: "Думают", direction: "OUTBOUND", outcome: "THINKING", occurredAt: "2026-12-30T12:00", requestKey,
  next: { text: "Перезвонить", at: "2027-01-10T11:00" },
};
const errors = (input: unknown) => {
  const result = logContactSchema.safeParse(input);
  return result.success ? [] : result.error.issues.map((issue) => issue.path[0]);
};

test("a conversation needs a next step, a refusal needs a reason", () => {
  assert.deepEqual(errors(call), []);
  assert.deepEqual(errors({ ...call, next: null }), ["next"]);
  assert.deepEqual(errors({ ...call, outcome: "REFUSED", next: null }), ["lostReason"]);
  assert.deepEqual(errors({ ...call, outcome: "REFUSED", lostReason: "EXPENSIVE", next: null }), []);
  assert.deepEqual(errors({ ...call, lostReason: "EXPENSIVE" }), ["lostReason"]);
  assert.deepEqual(errors({ ...call, outcome: null, next: null }), ["outcome"]);
  assert.deepEqual(errors({ ...call, text: "" }), ["text"]);
  assert.deepEqual(errors({ ...call, text: "", outcome: "NO_ANSWER" }), []);
  assert.deepEqual(errors({ ...call, type: "MESSAGE" }), ["channel"]);
  assert.deepEqual(errors({ type: "NOTE", text: "Заметка", occurredAt: call.occurredAt, requestKey }), []);
});

test("dates are Minsk time, real and not in the future for a past talk", () => {
  assert.equal(logContactSchema.parse(call).occurredAt.toISOString(), "2026-12-30T09:00:00.000Z");
  assert.deepEqual(errors({ ...call, occurredAt: "2999-01-01T10:00" }), ["occurredAt"]);
  assert.deepEqual(errors({ ...call, occurredAt: "2026-02-31T10:00" }), ["occurredAt"]);
  assert.equal(toMinskInput("2026-12-30T21:30:00.000Z"), "2026-12-31T00:30");
  const now = new Date("2026-12-30T21:30:00.000Z");
  assert.equal(salesDay("2026-12-30T20:00:00.000Z", now), "вчера");
  assert.equal(isLate("2026-12-30T20:00:00.000Z", now), true);
  assert.equal(isLate("2026-12-31T05:00:00.000Z", now), false);
});

test("one contact field is sorted into phone, email or account", () => {
  assert.deepEqual(parseContactValue("8 (029) 123-45-67"), { phoneE164: "+375291234567", email: null, handle: null });
  assert.deepEqual(parseContactValue("Info@Example.test"), { phoneE164: null, email: "info@example.test", handle: null });
  assert.deepEqual(parseContactValue("@family.cafe"), { phoneE164: null, email: null, handle: "@family.cafe" });
  assert.equal(parseContactValue("12"), null);
  const client = { name: "Студия", contact: "@studio", requestKey };
  assert.equal(createClientSchema.safeParse({ ...client, unp: "" }).success, true);
  assert.equal(createClientSchema.safeParse({ ...client, unp: "12345" }).success, false);
});

test("closing as lost asks why; the amount is money", () => {
  assert.equal(changeClientSchema.safeParse({ action: "stage", stage: "LOST" }).success, false);
  assert.equal(changeClientSchema.safeParse({ action: "stage", stage: "WON" }).success, true);
  assert.deepEqual(changeClientSchema.parse({ action: "amount", amount: "180,5" }), { action: "amount", amount: "180.5" });
  assert.equal(changeClientSchema.safeParse({ action: "amount", amount: "-5" }).success, false);
  assert.equal(changeClientSchema.safeParse({ action: "amount", amount: "" }).success, true);
});

test("client address and breadcrumbs", () => {
  assert.deepEqual(parseClientKey("l-cmabcdefgh12345"), { kind: "lead", id: "cmabcdefgh12345" });
  assert.equal(parseClientKey("x-cmabcdefgh12345"), null);
  assert.equal(parseClientKey("b-../../etc"), null);
  assert.deepEqual(buildAdminCrumbs("/admin/sales/funnel")?.crumbs.map((crumb) => crumb.label), ["Продажи", "Воронка"]);
  assert.equal(buildAdminCrumbs("/admin/sales/b-cmabcdefgh12345", "Студия")?.crumbs.at(-1)?.label, "Студия");
});
