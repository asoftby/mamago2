import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external";
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external";
import { createBusinessDraftAction } from "@/app/admin/b2b/partners/new/actions";
import { SESSION_COOKIE_NAME } from "@/lib/auth/cookie";
import { createSession } from "@/lib/auth/session";
import prisma from "@/lib/prisma";
import { getBusinessMembership } from "@/server/permissions/business-permissions";
import { createAdminBusinessDraft } from "./adminBusinessDraft.service";

async function submitAs(userId: string, input: { ownerEmail: string; name: string; unp: string }) {
  const token = await createSession(userId);
  const cookies = {
    get(name: string) { return name === SESSION_COOKIE_NAME ? { name, value: token } : undefined; },
  };
  const path = "/admin/b2b/partners/new";
  const form = new FormData();
  for (const [field, value] of Object.entries(input)) form.set(field, value);
  return workAsyncStorage.run({ route: path, page: path, incrementalCache: {} } as never, () =>
    workUnitAsyncStorage.run({ type: "request", phase: "action", cookies, userspaceMutableCookies: cookies } as never, () =>
      createBusinessDraftAction(form)));
}

test("admin creates a single draft profile without granting publishing or financial access", async () => {
  const admin = await prisma.user.create({ data: { email: `${randomUUID()}@example.test`, role: "ADMIN" } });
  const owner = await prisma.user.create({ data: { email: `${randomUUID()}@example.test` } });
  const other = await prisma.user.create({ data: { email: `${randomUUID()}@example.test` } });
  const input = { ownerEmail: owner.email, name: "Synthetic draft", unp: "971452803" };
  const ownerIds = [owner.id, other.id];
  try {
    await assert.rejects(submitAs(owner.id, input), /NEXT_REDIRECT/);
    const denied = await createAdminBusinessDraft(owner.id, input);
    assert.deepEqual(denied, { ok: false, code: "FORBIDDEN" });
    assert.equal(await prisma.business.count({ where: { ownerUserId: { in: ownerIds } } }), 0);

    assert.deepEqual(await createAdminBusinessDraft(admin.id, { ...input, unp: "123" }),
      { ok: false, code: "INVALID_INPUT" });
    assert.deepEqual(await createAdminBusinessDraft(admin.id, { ...input, ownerEmail: "missing@example.invalid" }),
      { ok: false, code: "OWNER_NOT_FOUND" });
    await prisma.user.update({ where: { id: other.id }, data: { status: "SUSPENDED" } });
    assert.deepEqual(await createAdminBusinessDraft(admin.id, { ...input, ownerEmail: other.email }),
      { ok: false, code: "OWNER_NOT_FOUND" });
    await prisma.user.update({ where: { id: other.id }, data: { status: "ACTIVE" } });
    await prisma.user.update({ where: { id: admin.id }, data: { role: "MODERATOR" } });
    assert.deepEqual(await createAdminBusinessDraft(admin.id, input), { ok: false, code: "FORBIDDEN" });
    await prisma.user.update({ where: { id: admin.id }, data: { role: "ADMIN" } });
    assert.equal(await prisma.business.count({ where: { ownerUserId: { in: ownerIds } } }), 0);

    await assert.rejects(submitAs(admin.id, input), /NEXT_REDIRECT/);
    const business = await prisma.business.findUniqueOrThrow({
      where: { ownerUserId: owner.id },
      include: { members: true, billingAccount: true },
    });
    assert.equal(business.name, input.name);
    assert.equal(business.unp, input.unp);
    assert.equal(business.status, "DRAFT");
    assert.equal(business.verificationStatus, "DRAFT");
    assert.equal(business.isVerified, false);
    assert.equal(business.billingAccount, null);
    assert.deepEqual(business.members.map(({ userId, role, isActive }) => ({ userId, role, isActive })),
      [{ userId: owner.id, role: "OWNER", isActive: false }]);
    assert.equal(await getBusinessMembership(owner.id, business.id), null);
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: owner.id } })).role, owner.role);

    const repeated = await createAdminBusinessDraft(admin.id, input);
    assert.deepEqual(repeated, { ok: false, code: "ALREADY_EXISTS" });
    assert.deepEqual(await createAdminBusinessDraft(admin.id, { ...input, unp: "971452804" }),
      { ok: false, code: "ALREADY_EXISTS" });
    assert.deepEqual(await createAdminBusinessDraft(admin.id, { ...input, ownerEmail: other.email }),
      { ok: false, code: "ALREADY_EXISTS" });

    const concurrentInput = { ...input, ownerEmail: other.email, unp: "971452805" };
    const concurrent = await Promise.all([
      createAdminBusinessDraft(admin.id, concurrentInput),
      createAdminBusinessDraft(admin.id, concurrentInput),
    ]);
    assert.equal(concurrent.filter(result => result.ok).length, 1);
    assert.deepEqual(concurrent.find(result => !result.ok), { ok: false, code: "ALREADY_EXISTS" });
    assert.equal(await prisma.business.count({ where: { ownerUserId: { in: ownerIds } } }), 2);

    const audit = await prisma.adminAuditLog.findMany({ where: { actorId: admin.id, action: "BUSINESS_DRAFT_CREATED" } });
    assert.equal(audit.length, 2);
    assert.deepEqual(audit.find(log => log.entityId === business.id)?.after,
      { ownerUserId: owner.id, verificationStatus: "DRAFT" });
  } finally {
    await prisma.adminAuditLog.deleteMany({ where: { actorId: admin.id, action: "BUSINESS_DRAFT_CREATED" } });
    await prisma.business.deleteMany({ where: { ownerUserId: { in: ownerIds } } });
    await prisma.user.deleteMany({ where: { id: { in: [admin.id, ...ownerIds] } } });
    await prisma.$disconnect();
  }
});
