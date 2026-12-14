import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { requireSameOriginJsonMutation } from "@/lib/auth/requireSameOriginJsonMutation";
import { executeNotificationTest, isEmptyTestBody, testSuccess, type TestActor } from "./notificationTestPolicy";
import { runSmsAdminTest } from "./smsAdminTest";
import { parseSmsByResponse, SmsByDeliveryError } from "@/lib/sms/smsByResponse";
import { normalizeSmsId, readAuditSmsId, parseSmsStatusResponse } from "@/lib/sms/smsByStatus";
import { executeSmsDeliveryCheck, latestCheckableSmsQuery, SMS_TEST_CHECKABLE_ACTION, SMS_TEST_UNCHECKABLE_ACTION } from "./smsAdminDeliveryPolicy";

const admin: TestActor = { id: "admin", role: "ADMIN", email: "admin@example.test", phoneE164: "+375291234567", phoneVerifiedAt: new Date() };
const member: TestActor = { ...admin, id: "member", role: "USER", email: "member@example.test" };
function fixture() {
  const calls: unknown[][] = [];
  const deps = {
    consume: async (...args: [string, number, number]) => { calls.push(["consume", ...args]); return true; },
    email: async (...args: [string, boolean]) => { calls.push(["email", ...args]); return testSuccess(); },
    telegram: async (id: string) => { calls.push(["telegram", id]); return testSuccess(); },
    sms: async (id: string, phone: string) => { calls.push(["sms", id, phone]); return testSuccess(); },
    smsStatus: async (id: string) => { calls.push(["sms-status", id]); return testSuccess(); },
  };
  return { calls, deps };
}

test("admin-only endpoint rejects anonymous and non-admin before quota or dispatch", async () => {
  const { calls, deps } = fixture();
  for (const channel of ["sms", "sms-status", "email", "telegram"] as const) {
    assert.equal((await executeNotificationTest(null, channel, true, deps)).status, 401);
    assert.equal((await executeNotificationTest(member, channel, true, deps)).status, 403);
  }
  assert.equal((await executeNotificationTest(member, "sms", false, deps)).status, 403);
  assert.deepEqual(calls, []);
});

test("only verified personal phone and actor ID are used; rate limits precede SMS", async () => {
  const { calls, deps } = fixture();
  for (const actor of [{ ...admin, phoneVerifiedAt: null }, { ...admin, phoneE164: null }, { ...admin, phoneE164: "invalid" }]) {
    assert.equal((await executeNotificationTest(actor, "sms", true, deps)).status, 400);
  }
  assert.deepEqual(calls, []);
  assert.equal((await executeNotificationTest(admin, "sms", true, deps)).status, 200);
  assert.deepEqual(calls, [
    ["consume", "notification-test:sms:admin", 1, 60_000],
    ["consume", "notification-test:sms:daily:admin", 5, 86_400_000],
    ["sms", "admin", "375291234567"],
  ]);
});

test("quota failure prevents all dispatches, including daily SMS quota", async () => {
  const { calls, deps } = fixture();
  deps.consume = async (key) => !key.includes(":daily:");
  assert.equal((await executeNotificationTest(admin, "sms", true, deps)).status, 429);
  deps.consume = async () => false;
  assert.equal((await executeNotificationTest(member, "email", false, deps)).status, 429);
  assert.equal((await executeNotificationTest(member, "telegram", false, deps)).status, 429);
  assert.deepEqual(calls, []);
});

test("self-service email and Telegram stay available with only own recipient", async () => {
  const { calls, deps } = fixture();
  assert.equal((await executeNotificationTest(member, "email", false, deps)).status, 200);
  assert.equal((await executeNotificationTest(member, "telegram", false, deps)).status, 200);
  assert.deepEqual(calls.filter(([kind]) => kind !== "consume"), [
    ["email", member.email, false], ["telegram", member.id],
  ]);
  assert.equal(isEmptyTestBody({}), true);
  for (const input of [null, [], { phone: "+375000000000" }, { userId: "another" }, { message: "custom" }]) {
    assert.equal(isEmptyTestBody(input), false);
  }
});

test("same-origin JSON mutation guard rejects cross-origin and non-JSON requests", () => {
  const url = "https://example.test/api/admin/notifications/test/sms";
  const request = (headers: Record<string, string>) => new NextRequest(url, { method: "POST", headers });
  const headers = { origin: "https://example.test", "sec-fetch-site": "same-origin", "content-type": "application/json" };
  assert.equal(requireSameOriginJsonMutation(request(headers)), null);
  assert.equal(requireSameOriginJsonMutation(request({ ...headers, origin: "https://other.test" }))?.status, 403);
  assert.equal(requireSameOriginJsonMutation(request({ ...headers, "sec-fetch-site": "cross-site" }))?.status, 403);
  assert.equal(requireSameOriginJsonMutation(request({ ...headers, "content-type": "text/plain" }))?.status, 415);
});

test("simulation audits without an external call; acceptance is not delivery", async () => {
  const actions: string[] = [];
  const audit = async (action: string) => { actions.push(action); };
  const send = async () => parseSmsByResponse(200, '{"sms_id":"123","status":"NEW"}');
  const simulated = await runSmsAdminTest("375291234567", false, audit, async () => { throw new Error("must not send"); });
  assert.equal(simulated.body.status, "SIMULATED");
  const accepted = await runSmsAdminTest("375291234567", true, audit, send);
  assert.equal(accepted.body.status, "ACCEPTED");
  assert.equal(accepted.body.messageId, "123");
  assert.deepEqual(actions, ["ADMIN_SMS_TEST_ATTEMPT", "ADMIN_SMS_TEST_SIMULATED", "ADMIN_SMS_TEST_ATTEMPT", "ADMIN_SMS_TEST_ACCEPTED"]);
  const delivered = await runSmsAdminTest("375291234567", true, audit, async () => parseSmsByResponse(200, '{"sms_id":123,"status":"DELIVERED"}'));
  assert.equal(delivered.body.status, "DELIVERED");
});

test("provider rejection and ambiguous responses return safe failure; no retry", async () => {
  const actions: string[] = [];
  for (const reason of ["PROVIDER_REJECTED", "INVALID_RESPONSE", "NETWORK_ERROR"] as const) {
    let count = 0;
    const result = await runSmsAdminTest("375291234567", true, async action => { actions.push(action); }, async () => {
      count++;
      throw new SmsByDeliveryError(reason);
    });
    assert.equal(result.body.ok, false);
    assert.equal(result.body.code, reason);
    assert.equal(count, 1);
  }
  assert.equal(actions.filter(action => action === "ADMIN_SMS_TEST_FAILED").length, 3);
});

test("cannot send without initial audit; post-send audit failure does not turn accepted SMS into failure", async () => {
  let sent = 0;
  const send = async () => { sent++; return parseSmsByResponse(200, '{"sms_id":"123","status":"NEW"}'); };
  await assert.rejects(runSmsAdminTest("375291234567", true, async () => { throw new Error("db"); }, send));
  assert.equal(sent, 0);
  const result = await runSmsAdminTest("375291234567", true, async action => {
    if (action !== "ADMIN_SMS_TEST_ATTEMPT") throw new Error("db");
  }, send);
  assert.equal(result.body.ok, true);
  assert.equal(result.body.auditWarning, true);
  assert.equal(result.body.canCheckDelivery, false);
  assert.equal(sent, 1);
});

test("delivery status requires the matching numeric SMS ID and an explicit timestamp", () => {
  assert.equal(normalizeSmsId(123), "123");
  assert.equal(readAuditSmsId({ smsId: "123" }), "123");
  assert.equal(readAuditSmsId({ messageId: "123" }), null);
  assert.equal(normalizeSmsId("x"), null);
  assert.equal(parseSmsStatusResponse(200, '{"sms_id":123,"sent":1616407661,"delivered":1616407673}', "123").status, "DELIVERED");
  assert.equal(parseSmsStatusResponse(200, '{"sms_id":123,"sent":1616407661,"delivered":0}', "123").status, "SENT");
  assert.equal(parseSmsStatusResponse(200, '{"sms_id":123}', "123").status, "UNKNOWN");
  assert.throws(() => parseSmsStatusResponse(200, '{"sms_id":456,"delivered":1616407673}', "123"), SmsByDeliveryError);
  assert.throws(() => parseSmsStatusResponse(404, '{}', "123"), SmsByDeliveryError);
  assert.throws(() => parseSmsStatusResponse(200, '{"sms_id":123,"error":"bad token"}', "123"), SmsByDeliveryError);
});

test("receipt routing is admin-only and uses authenticated actor", async () => {
  const { calls, deps } = fixture();
  assert.equal((await executeNotificationTest(member, "sms-status", false, deps)).status, 403);
  assert.equal((await executeNotificationTest(admin, "sms-status", false, deps)).status, 404);
  assert.equal((await executeNotificationTest(admin, "sms", false, deps)).status, 404);
  assert.deepEqual(calls, []);
  assert.equal((await executeNotificationTest(admin, "sms-status", true, deps)).status, 200);
  assert.deepEqual(calls, [["sms-status", admin.id]]);
  assert.equal(isEmptyTestBody({ sms_id: "123" }), false);
});

test("latest acceptance without a numeric sms_id does not hide an older checkable receipt", async () => {
  const rows: { actorId: string; action: string; metadata: unknown }[] = [];
  const audit = async (action: string, metadata: unknown) => { rows.unshift({ actorId: admin.id, action, metadata }); };
  const old = await runSmsAdminTest("375291234567", true, audit, async () => parseSmsByResponse(200, '{"sms_id":"123","status":"NEW"}'));
  const newer = await runSmsAdminTest("375291234567", true, audit, async () => parseSmsByResponse(200, '{"message_id":"789","status":"success"}'));
  assert.equal(old.body.canCheckDelivery, true);
  assert.equal(newer.body.canCheckDelivery, false);
  assert.equal(rows[0].action, SMS_TEST_UNCHECKABLE_ACTION);
  rows.unshift({ actorId: "other-admin", action: SMS_TEST_CHECKABLE_ACTION, metadata: { smsId: "456" } });
  const result = await executeSmsDeliveryCheck(admin.id, {
    live: true,
    consume: async (key, limit, window) => {
      assert.deepEqual([key, limit, window], ["notification-test:sms-status:admin", 1, 15_000]);
      return true;
    },
    findLatest: async query => {
      assert.deepEqual(query, latestCheckableSmsQuery(admin.id));
      assert.equal(query.where.action, SMS_TEST_CHECKABLE_ACTION);
      return rows.find(row => row.actorId === query.where.actorId && row.action === query.where.action) ?? null;
    },
    check: async id => { assert.equal(id, "123"); return parseSmsStatusResponse(200, '{"sms_id":123,"delivered":1616407673}', id); },
    audit: async (id, metadata) => { assert.equal(id, admin.id); assert.deepEqual(metadata, { smsId: "123", status: "DELIVERED" }); },
  });
  assert.equal(result.body.messageId, "123");
  assert.equal(result.body.status, "DELIVERED");
});

test("receipt checks fail closed outside PROD, on quota denial or missing ID", async () => {
  const never = async (): Promise<never> => { throw new Error("must not be called"); };
  const deps = { live: false, consume: never, findLatest: never, check: never, audit: never };
  assert.equal((await executeSmsDeliveryCheck(admin.id, deps)).status, 400);
  assert.equal((await executeSmsDeliveryCheck(admin.id, { ...deps, live: true, consume: async () => false })).status, 429);
  for (const metadata of [null, { messageId: "123" }, { smsId: "bad" }]) {
    const result = await executeSmsDeliveryCheck(admin.id, {
      ...deps, live: true, consume: async () => true, findLatest: async () => ({ metadata }),
    });
    assert.equal(result.body.code, "SMS_TEST_NOT_FOUND");
  }
});

test("receipt provider failure is not delivery; audit failure does not alter receipt", async () => {
  const deps = {
    live: true, consume: async () => true, findLatest: async () => ({ metadata: { smsId: "123" } }),
    check: async () => { throw new SmsByDeliveryError("HTTP_ERROR", 503); },
    audit: async (id: string, metadata: { smsId: string; status: string }) => {
      assert.equal(id, admin.id); assert.deepEqual(metadata, { smsId: "123", status: "UNAVAILABLE" });
    },
  };
  const failed = await executeSmsDeliveryCheck(admin.id, deps);
  assert.equal(failed.status, 502);
  assert.equal(failed.body.code, "SMS_STATUS_UNAVAILABLE");
  assert.equal(failed.body.messageId, "123");
  assert.equal(failed.body.httpStatus, 503);
  assert.equal(failed.body.status, undefined);
  const accepted = await executeSmsDeliveryCheck(admin.id, {
    ...deps, check: async id => parseSmsStatusResponse(200, '{"sms_id":123,"sent":1616407661}', id),
    audit: async () => { throw new Error("db"); },
  });
  assert.equal(accepted.body.status, "SENT");
  assert.equal(accepted.body.ok, true);
  assert.equal(accepted.body.auditWarning, true);
});
