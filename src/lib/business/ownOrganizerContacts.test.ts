/**
 * Partner can update contacts only of the organizer linked to their own business.
 *
 * pnpm exec tsx src/lib/business/ownOrganizerContacts.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { normalizeOwnOrganizerContacts, updateOwnOrganizerContacts } from "./ownOrganizerContacts";
import { findOwnBusinessOrganizer } from "../../components/business/wizard/event/organizerPrefill";

type Where = { id: string; linkedBusinessId: string };

function fakePrisma(rows: Array<{ id: string; linkedBusinessId: string | null }>) {
  const calls: Array<{ where: Where; data: Record<string, unknown> }> = [];
  return {
    calls,
    organizer: {
      updateMany: async ({ where, data }: { where: Where; data: Record<string, unknown> }) => {
        calls.push({ where, data });
        const count = rows.filter((r) => r.id === where.id && r.linkedBusinessId === where.linkedBusinessId).length;
        return { count };
      },
    },
  };
}

test("normalizes contacts and clears empty fields", () => {
  const r = normalizeOwnOrganizerContacts({ phone: "+375 29 111-22-33", website: "karandash.by", instagram: "@karandash" });
  assert.deepEqual(r, {
    ok: true,
    value: { phone: "+375291112233", website: "https://karandash.by/", instagram: "https://instagram.com/karandash" },
  });
  assert.deepEqual(normalizeOwnOrganizerContacts({ phone: "", website: " ", instagram: null }), {
    ok: true,
    value: { phone: null, website: null, instagram: null },
  });
});

test("rejects invalid values", () => {
  assert.equal(normalizeOwnOrganizerContacts({ phone: "123" }).ok, false);
  assert.equal(normalizeOwnOrganizerContacts({ website: "not a url" }).ok, false);
  assert.equal(normalizeOwnOrganizerContacts({ instagram: "bad handle!" }).ok, false);
  assert.equal(normalizeOwnOrganizerContacts({ website: "javascript:alert(1)" }).ok, false);
});

test("updates own business organizer with a single scoped UPDATE", async () => {
  const prisma = fakePrisma([{ id: "org-1", linkedBusinessId: "biz-1" }]);
  const result = await updateOwnOrganizerContacts(prisma as never, {
    organizerId: "org-1",
    businessId: "biz-1",
    input: { phone: "+375291112233" },
  });
  assert.equal(result.status, "updated");
  assert.deepEqual(prisma.calls[0].where, { id: "org-1", linkedBusinessId: "biz-1" });
  assert.deepEqual(Object.keys(prisma.calls[0].data).sort(), ["instagram", "phone", "website"]);
});

test("someone else's or unlinked organizer is forbidden", async () => {
  const prisma = fakePrisma([
    { id: "org-foreign", linkedBusinessId: "biz-2" },
    { id: "org-unlinked", linkedBusinessId: null },
  ]);
  for (const organizerId of ["org-foreign", "org-unlinked", "org-missing"]) {
    const result = await updateOwnOrganizerContacts(prisma as never, {
      organizerId,
      businessId: "biz-1",
      input: { phone: "+375291112233" },
    });
    assert.equal(result.status, "forbidden", organizerId);
  }
});

test("invalid input never reaches the database", async () => {
  const prisma = fakePrisma([{ id: "org-1", linkedBusinessId: "biz-1" }]);
  const result = await updateOwnOrganizerContacts(prisma as never, {
    organizerId: "org-1",
    businessId: "biz-1",
    input: { phone: "1" },
  });
  assert.equal(result.status, "invalid");
  assert.equal(prisma.calls.length, 0);
});

test("wizard offers the editor only for the organizer linked to the partner's business", () => {
  const row = { id: "org-1", name: "Org", unp: null, phone: null, website: null, instagram: null };
  const response = {
    hasBusinessProfile: true,
    business: { id: "biz-1", name: "Biz", legalName: null },
    organizer: { ...row, linkedBusinessId: "biz-1" },
    lastUsedOrganizer: { ...row, id: "org-2", linkedBusinessId: null },
  };
  assert.equal(findOwnBusinessOrganizer(response, "org-1")?.id, "org-1");
  assert.equal(findOwnBusinessOrganizer(response, "org-2"), null);
  assert.equal(findOwnBusinessOrganizer(response, null), null);
  assert.equal(findOwnBusinessOrganizer({ ...response, business: undefined }, "org-1"), null);
});

test("route requires an approved partner business and uses the scoped update", () => {
  const route = readFileSync("src/app/api/business/organizers/[id]/contacts/route.ts", "utf8");
  assert.match(route, /getMyBusiness\(user\.id\)/);
  assert.match(route, /verificationStatus !== "APPROVED"/);
  assert.match(route, /updateOwnOrganizerContacts\(prisma, \{\s*organizerId: id,\s*businessId: business\.id/);
});
