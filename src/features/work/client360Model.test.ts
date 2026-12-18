import assert from "node:assert/strict";
import { test } from "node:test";
import {
  overduePeriod, crmClientPath, hasVerifiedClientPhone,
  crmClientsHref,
  currentSubscriptionQuery,
  parseClientFilter,
  parseClientPage,
} from "./client360Model";

test("client filters are explicitly allowlisted", () => {
  assert.equal(parseClientFilter("pending"), "pending");
  assert.equal(parseClientFilter("admin"), "all");
  assert.equal(parseClientFilter(), "all");
});

test("client pagination rejects bad page numbers", () => {
  assert.equal(parseClientPage("8"), 8);
  assert.equal(parseClientPage("-1"), 1);
  assert.equal(parseClientPage("NaN"), 1);
  assert.equal(parseClientPage("1.4"), 1);
  assert.equal(parseClientPage("99999999"), 10000);
});

test("current tariff filters before limiting history and matches billing period boundaries", () => {
  const now = new Date("2026-11-03T10:00:00Z");
  assert.deepEqual(currentSubscriptionQuery(now), {
    where: { currentPeriodStart: { lte: now }, currentPeriodEnd: { gt: now },
      status: { in: ["ACTIVE", "TRIALING"] } },
    orderBy: [{ currentPeriodEnd: "desc" }, { id: "asc" }],
    take: 1,
  });
});

test("client links encode IDs and retain search state", () => {
  assert.equal(crmClientPath("a/b"), "/admin/work/clients/a%2Fb");
  assert.equal(
    crmClientsHref({ filter: "pending", search: "дети & спорт", page: 2 }),
    "/admin/work/clients?status=pending&q=%D0%B4%D0%B5%D1%82%D0%B8+%26+%D1%81%D0%BF%D0%BE%D1%80%D1%82&page=2",
  );
});

test("CRM navigation and client data remain admin-only", async () => {
  const { readFileSync } = await import("node:fs");
  const partners = readFileSync("src/app/admin/b2b/partners/page.tsx", "utf8");
  assert.match(partners, /user\.role === "ADMIN" && \(\s*<Link[^>]*work\/clients/);
  const source = (path: string) => readFileSync("src/app/admin/work/" + path, "utf8");
  assert.doesNotMatch(source("layout.tsx"), /adminPath\("\/work"\)/);
  for (const path of ["clients/page.tsx", "clients/[id]/page.tsx"]) {
    const body = source(path);
    const guard = body.indexOf('if (!user || user.role !== "ADMIN") redirect(');
    assert.ok(guard >= 0 && guard < body.indexOf("prisma.business."));
  }
});

test("an abandoned OTP change cannot verify a different saved business contact", () => {
  const owner = { phoneE164: null, phoneVerifiedAt: null,
    businessContactVerifiedPhoneE164: "+375291112233", businessContactPhoneVerifiedAt: new Date() };
  const saved = { phone: "+375291112234", contactPhoneVerifiedAt: null, owner };
  assert.equal(hasVerifiedClientPhone(saved), false);
  assert.equal(hasVerifiedClientPhone({ ...saved, phone: null }), false);
  assert.equal(hasVerifiedClientPhone({ ...saved, phone: owner.businessContactVerifiedPhoneE164 }), true);
  assert.equal(hasVerifiedClientPhone({ ...saved, contactPhoneVerifiedAt: new Date() }), true);
});

test("overdue is a separate signal scoped to the current period", () => {
  const now = new Date();
  assert.deepEqual(overduePeriod(now), { currentPeriodStart: { lte: now }, currentPeriodEnd: { gt: now }, status: "PAST_DUE" });
});
