import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external";
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external";
import prisma from "@/lib/prisma";
import { createSession } from "@/lib/auth/session";
import { SESSION_COOKIE_NAME } from "@/lib/auth/cookie";
import { POST } from "@/app/api/admin/billing/refund/route";

const path = "/api/admin/billing/refund";
const origin = "https://admin.mamago.by";

async function postAs(userId: string | null, payload: object, overrides: Record<string, string | null> = {}) {
  const token = userId ? await createSession(userId) : undefined;
  const cookies = {
    get(name: string) { return token && name === SESSION_COOKIE_NAME ? { name, value: token } : undefined; },
  };
  const headers = new Headers({ origin, host: "admin.mamago.by", "sec-fetch-site": "same-origin", "content-type": "application/json" });
  for (const [name, value] of Object.entries(overrides)) {
    if (value === null) headers.delete(name);
    else headers.set(name, value);
  }
  // Standalone Next builds the request URL from its internal host/port.
  const request = new NextRequest(`https://127.0.0.1:3000${path}`, { method: "POST", headers, body: JSON.stringify(payload) });
  return workAsyncStorage.run({ route: path, page: path, incrementalCache: {} } as never, () =>
    workUnitAsyncStorage.run({ type: "request", phase: "action", cookies, userspaceMutableCookies: cookies } as never, () => POST(request)));
}

test("admin refund commits the audit and balance together, even across retries", async () => {
  assert.equal(process.env.APP_ENV, "test");
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
  assert.equal(url.pathname, "/billing_test");
  const admin = await prisma.user.create({ data: { role: "ADMIN", email: randomUUID()+"@example.test" } });
  const owner = await prisma.user.create({ data: { email: randomUUID()+"@example.test" } });
  const business = await prisma.business.create({ data: { name: "Synthetic refund", ownerUserId: owner.id } });
  try {
    const account = await prisma.billingAccount.create({ data: { businessId: business.id, depositBalance: "2.00" } });
    const debit = await prisma.billingTransaction.create({ data: {
      billingAccountId: account.id, type: "PROMOTION_CHARGE", status: "SUCCEEDED", amount: "-5.00", description: "Test",
    } });
    const input = { transactionId: debit.id, amount: 1.25, currency: "BYN", reason: "Synthetic", idempotencyKey: randomUUID() };
    const balance = async () => (await prisma.billingAccount.findUniqueOrThrow({ where: { id: account.id } })).depositBalance.toFixed(2);
    assert.equal((await postAs(null, input)).status, 401);
    assert.equal((await postAs(owner.id, input)).status, 401);
    const rejectedOrigins: Record<string, string | null>[] = [
      { origin: null },
      { origin: "null" },
      { origin: "http://admin.mamago.by" },
      { origin: "https://127.0.0.1:3000" },
      { host: "admin.mamago.by@attacker.example" },
      { host: "admin.mamago.by,attacker.example" },
      { origin: "https://attacker.example", "sec-fetch-site": "cross-site" },
      { origin: "https://business.mamago.by", "sec-fetch-site": "same-site", "content-type": "text/plain" },
      { origin: "https://business.mamago.by", "sec-fetch-site": null },
      { origin, "sec-fetch-site": "cross-site" },
      { origin: "https://attacker.example", "x-forwarded-host": "attacker.example" },
    ];
    for (const headers of rejectedOrigins) {
      assert.equal((await postAs(admin.id, input, headers)).status, 403);
    }
    for (const contentType of [null, "text/plain", "application/x-www-form-urlencoded", "multipart/form-data"]) {
      assert.equal((await postAs(admin.id, input, { "content-type": contentType })).status, 415);
    }
    assert.equal(await balance(), "2.00");
    assert.equal(await prisma.billingTransaction.count({ where: { parentTransactionId: debit.id } }), 0);
    assert.equal(await prisma.adminAuditLog.count({ where: { actorId: admin.id, action: "BILLING_REFUND_CREATED" } }), 0);
    await prisma.$executeRaw`ALTER TABLE "AdminAuditLog" ADD CONSTRAINT "qa_refund_reject"
      CHECK (reason IS DISTINCT FROM 'qa_atomic_refund_reject') NOT VALID`;
    try {
      assert.equal((await postAs(admin.id, { ...input, reason: "qa_atomic_refund_reject" })).status, 500);
      assert.equal(await balance(), "2.00");
      assert.equal(await prisma.billingTransaction.count({ where: { parentTransactionId: debit.id } }), 0);
    } finally {
      await prisma.$executeRaw`ALTER TABLE "AdminAuditLog" DROP CONSTRAINT "qa_refund_reject"`;
    }
    const responses = await Promise.all([
      postAs(admin.id, input),
      postAs(admin.id, input, { "content-type": "application/json; charset=utf-8", "sec-fetch-site": null }),
    ]);
    assert.deepEqual(responses.map(r => r.status), [200, 200]);
    const bodies = await Promise.all(responses.map(r => r.json()));
    assert.equal(bodies.filter(b => b.idempotentReplay).length, 1);
    assert.equal((await postAs(admin.id, { ...input, amount: 2 })).status, 409);
    assert.equal(await balance(), "3.25");
    const rows = await prisma.adminAuditLog.findMany({ where: { actorId: admin.id, action: "BILLING_REFUND_CREATED" } });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].entityId, debit.id);
    assert.deepEqual(rows[0].before, { refundedAmount: 0, availableAmount: 5 });
    assert.deepEqual(rows[0].after, { refundedAmount: 1.25, availableAmount: 3.75, refundId: bodies[0].refund.id });
  } finally {
    await prisma.adminAuditLog.deleteMany({ where: { actorId: admin.id } });
    await prisma.business.delete({ where: { id: business.id } });
    await prisma.user.deleteMany({ where: { id: { in: [admin.id, owner.id] } } });
    await prisma.$disconnect();
  }
});
