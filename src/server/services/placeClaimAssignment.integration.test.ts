import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external";
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external";
import { POST } from "@/app/api/admin/places/[id]/assign-owner/route";
import { createSession } from "@/lib/auth/session";
import { SESSION_COOKIE_NAME } from "@/lib/auth/cookie";
import prisma from "@/lib/prisma";

async function assignPlace(placeId: string, businessId: string, token?: string) {
  const path = `/api/admin/places/${placeId}/assign-owner`;
  const cookies = {
    get(name: string) { return token && name === SESSION_COOKIE_NAME ? { name, value: token } : undefined; },
  };
  const request = new NextRequest(`http://localhost${path}`, { method: "POST", body: JSON.stringify({ businessId }) });
  return workAsyncStorage.run({ route: path, page: path, incrementalCache: {} } as never, () =>
    workUnitAsyncStorage.run({ type: "request", phase: "action", cookies, userspaceMutableCookies: cookies } as never,
      () => POST(request, { params: Promise.resolve({ id: placeId }) })));
}

test("manual place assignment grants an unowned place once and refuses ownership replacement", async () => {
  const user = (role: "USER" | "MODERATOR" | "ADMIN") =>
    prisma.user.create({ data: { email: `${randomUUID()}@example.test`, role } });
  const admin = await user("ADMIN");
  const moderator = await user("MODERATOR");
  const owners = [await user("USER"), await user("USER"), await user("USER")];
  const businesses = await Promise.all(owners.map((owner, index) => prisma.business.create({
    data: {
      ownerUserId: owner.id,
      name: "Synthetic place owner",
      verificationStatus: index === 2 ? "DRAFT" : "APPROVED",
    },
  })));
  const place = await prisma.place.create({
    data: { title: "Synthetic manual assignment", shortDesc: "Fixture", createdByUserId: admin.id, status: "PUBLISHED" },
  });

  try {
    const adminToken = await createSession(admin.id);
    const moderatorToken = await createSession(moderator.id);
    assert.equal((await assignPlace(place.id, businesses[0].id)).status, 401);
    assert.equal((await assignPlace(place.id, businesses[0].id, moderatorToken)).status, 403);
    const ineligible = await assignPlace(place.id, businesses[2].id, adminToken);
    assert.equal(ineligible.status, 409);
    assert.deepEqual(await ineligible.json(), { error: "BUSINESS_NOT_ELIGIBLE" });
    assert.equal((await prisma.place.findUniqueOrThrow({ where: { id: place.id } })).ownerBusinessId, null);

    const results = await Promise.all(businesses.slice(0, 2).map(business => assignPlace(place.id, business.id, adminToken)));
    assert.deepEqual(results.map(result => result.status).sort(), [200, 409]);
    const winner = businesses[results.findIndex(result => result.status === 200)];
    const conflict = results.find(result => result.status === 409)!;
    assert.deepEqual(await conflict.json(), { error: "PLACE_ALREADY_OWNED" });
    assert.equal((await prisma.place.findUniqueOrThrow({ where: { id: place.id } })).ownerBusinessId, winner.id);
    const replay = await (await assignPlace(place.id, winner.id, adminToken)).json();
    assert.equal(replay.success, true);
    assert.equal(replay.changed, false);
    assert.equal((await assignPlace("missing-place", winner.id, adminToken)).status, 404);

    const logs = await prisma.adminAuditLog.findMany({ where: { entityType: "PLACE", entityId: place.id } });
    assert.equal(logs.length, 1);
    assert.equal(logs[0].action, "PLACE_OWNER_ASSIGNED");
    assert.equal(logs[0].actorId, admin.id);
    assert.deepEqual(logs[0].after, { ownerBusinessId: winner.id });
  } finally {
    await prisma.adminAuditLog.deleteMany({ where: { entityType: "PLACE", entityId: place.id } });
    await prisma.place.delete({ where: { id: place.id } });
    await prisma.business.deleteMany({ where: { id: { in: businesses.map(business => business.id) } } });
    await prisma.user.deleteMany({ where: { id: { in: [admin.id, moderator.id, ...owners.map(owner => owner.id)] } } });
    await prisma.$disconnect();
  }
});
