import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external";
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external";
import prisma from "@/lib/prisma";
import { createSession } from "@/lib/auth/session";
import { SESSION_COOKIE_NAME } from "@/lib/auth/cookie";
import { POST } from "@/app/api/admin/billing/debit/route";

const path = "/api/admin/billing/debit";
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

test("admin debit records one atomic balance transition per key", async () => {
  assert.equal(process.env.APP_ENV, "test");
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
  assert.equal(url.pathname, "/billing_test");
  const admin = await prisma.user.create({ data: { role: "ADMIN", email: randomUUID()+"@example.test" } });
  const owner = await prisma.user.create({ data: { email: randomUUID()+"@example.test" } });
  const business = await prisma.business.create({ data: { name: "Synthetic debit", ownerUserId: owner.id } });
  const input = { businessId: business.id, amount: 0.1, currency: "BYN", reason: "Synthetic", idempotencyKey: randomUUID() };
  try {
    assert.equal((await postAs(null, input)).status, 401);
    assert.equal((await postAs(owner.id, input)).status, 401);
    const account = await prisma.billingAccount.create({ data: { businessId: business.id, depositBalance: "0.30" } });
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
    assert.equal((await prisma.billingAccount.findUniqueOrThrow({ where: { id: account.id } })).depositBalance.toFixed(2), "0.30");
    assert.equal(await prisma.billingTransaction.count({ where: { billingAccountId: account.id } }), 0);
    assert.equal(await prisma.adminAuditLog.count({ where: { actorId: admin.id, action: "BILLING_MANUAL_DEBIT" } }), 0);
    // A real database rejection after the ledger write must roll back even
    // the balance adjustment. This suite runs only in the isolated billing database.
    await prisma.$executeRaw`ALTER TABLE "AdminAuditLog" ADD CONSTRAINT "qa_debit_audit_reject"
      CHECK (reason IS DISTINCT FROM 'qa_atomic_debit_reject') NOT VALID`;
    try {
      assert.equal((await postAs(admin.id, { ...input, reason: "qa_atomic_debit_reject" })).status, 500);
      assert.equal(await prisma.billingTransaction.count({ where: { billingAccountId: account.id } }), 0);
      assert.equal((await prisma.billingAccount.findUniqueOrThrow({ where: { id: account.id } })).depositBalance.toFixed(2), "0.30");
    } finally {
      await prisma.$executeRaw`ALTER TABLE "AdminAuditLog" DROP CONSTRAINT "qa_debit_audit_reject"`;
    }
    const results = await Promise.all([
      postAs(admin.id, input),
      postAs(admin.id, input, { "content-type": "application/json; charset=utf-8", "sec-fetch-site": null }),
    ]);
    assert.deepEqual(results.map(r => r.status), [200, 200]);
    const bodies = await Promise.all(results.map(r => r.json()));
    assert.equal(bodies.filter(b => b.transaction.idempotentReplay).length, 1);
    assert.equal((await postAs(admin.id, { ...input, amount: 1 })).status, 409);
    const more = await Promise.all([1, 2].map(() => postAs(admin.id, { ...input, idempotencyKey: randomUUID() })));
    assert.deepEqual(more.map(r => r.status), [200, 200]);
    const rows = await prisma.adminAuditLog.findMany({ where: { actorId: admin.id, action: "BILLING_MANUAL_DEBIT" } });
    assert.equal(rows.length, 3);
    for (const [before, after] of [[0.3, 0.2], [0.2, 0.1], [0.1, 0]]) {
      const row = rows.find(r => (r.before as { balance: number }).balance === before);
      assert.deepEqual(row?.after, { balance: after, transactionAmount: -0.1, allowNegative: false });
    }
    assert.equal((await postAs(admin.id, { ...input, idempotencyKey: randomUUID() })).status, 400);
    assert.equal((await prisma.billingAccount.findUniqueOrThrow({ where: { id: account.id } })).depositBalance.toFixed(2), "0.00");
    assert.equal(await prisma.billingTransaction.count({ where: { billingAccountId: account.id } }), 3);
  } finally {
    await prisma.adminAuditLog.deleteMany({ where: { actorId: admin.id } });
    await prisma.business.delete({ where: { id: business.id } });
    await prisma.user.deleteMany({ where: { id: { in: [admin.id, owner.id] } } });
    await prisma.$disconnect();
  }
});
