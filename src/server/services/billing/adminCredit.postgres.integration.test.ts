import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external";
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external";
import prisma from "@/lib/prisma";
import { createSession } from "@/lib/auth/session";
import { SESSION_COOKIE_NAME } from "@/lib/auth/cookie";
import { POST } from "@/app/api/admin/billing/credit/route";

const path = "/api/admin/billing/credit";

async function postAs(userId: string | null, payload: object) {
  const token = userId ? await createSession(userId) : undefined;
  const cookies = {
    get(name: string) { return token && name === SESSION_COOKIE_NAME ? { name, value: token } : undefined; },
  };
  const request = new NextRequest(`http://localhost${path}`, { method: "POST", body: JSON.stringify(payload) });
  return workAsyncStorage.run({ route: path, page: path, incrementalCache: {} } as never, () =>
    workUnitAsyncStorage.run({ type: "request", phase: "action", cookies, userspaceMutableCookies: cookies } as never, () => POST(request)));
}

test("admin credit records one atomic balance transition per key", async () => {
  assert.equal(process.env.APP_ENV, "test");
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
  assert.equal(url.pathname, "/billing_test");
  const admin = await prisma.user.create({ data: { role: "ADMIN", email: randomUUID()+"@example.test" } });
  const owner = await prisma.user.create({ data: { email: randomUUID()+"@example.test" } });
  const business = await prisma.business.create({ data: { name: "Synthetic credit", ownerUserId: owner.id } });
  const input = { businessId: business.id, amount: 0.1, currency: "BYN", reason: "Synthetic", idempotencyKey: randomUUID() };
  try {
    assert.equal((await postAs(owner.id, input)).status, 401);
    // A real database rejection after the ledger write must roll back even
    // account creation. This suite runs only in the isolated billing database.
    await prisma.$executeRaw`ALTER TABLE "AdminAuditLog" ADD CONSTRAINT "qa_credit_audit_reject"
      CHECK (reason IS DISTINCT FROM 'qa_atomic_credit_reject') NOT VALID`;
    try {
      assert.equal((await postAs(admin.id, { ...input, reason: "qa_atomic_credit_reject" })).status, 500);
      assert.equal(await prisma.billingAccount.count({ where: { businessId: business.id } }), 0);
    } finally {
      await prisma.$executeRaw`ALTER TABLE "AdminAuditLog" DROP CONSTRAINT "qa_credit_audit_reject"`;
    }
    const results = await Promise.all([postAs(admin.id, input), postAs(admin.id, input)]);
    assert.deepEqual(results.map(r => r.status), [200, 200]);
    const bodies = await Promise.all(results.map(r => r.json()));
    assert.equal(bodies.filter(b => b.accountCreated).length, 1);
    assert.equal(bodies.filter(b => b.transaction.idempotentReplay).length, 1);
    assert.equal((await postAs(admin.id, { ...input, amount: 1 })).status, 409);
    const more = await Promise.all([1, 2].map(() => postAs(admin.id, { ...input, idempotencyKey: randomUUID() })));
    assert.deepEqual(more.map(r => r.status), [200, 200]);
    const rows = await prisma.adminAuditLog.findMany({ where: { actorId: admin.id, action: "BILLING_MANUAL_CREDIT" } });
    assert.equal(rows.length, 3);
    for (const [before, after] of [[0, 0.1], [0.1, 0.2], [0.2, 0.3]]) {
      const row = rows.find(r => (r.before as { balance: number }).balance === before);
      assert.deepEqual(row?.after, { balance: after, transactionAmount: 0.1 });
    }
    const account = await prisma.billingAccount.findUniqueOrThrow({ where: { businessId: business.id } });
    assert.equal(account.depositBalance.toFixed(2), "0.30");
    assert.equal(await prisma.billingTransaction.count({ where: { billingAccountId: account.id } }), 3);
  } finally {
    await prisma.adminAuditLog.deleteMany({ where: { actorId: admin.id } });
    await prisma.business.delete({ where: { id: business.id } });
    await prisma.user.deleteMany({ where: { id: { in: [admin.id, owner.id] } } });
    await prisma.$disconnect();
  }
});
