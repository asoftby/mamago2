import assert from "node:assert/strict";
import { test } from "node:test";
import {
  overduePeriod, crmClientPath, hasVerifiedClientPhone,
  CRM_CLIENT_SEARCH_ENDPOINT, parseClientSearchInput, pastDueSubscription,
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

test("search is body-based; client links encode IDs without search", () => {
  assert.equal(crmClientPath("a/b"), "/admin/work/clients/a%2Fb");
  assert.equal(CRM_CLIENT_SEARCH_ENDPOINT, "/api/admin/work/clients/search");
  assert.deepEqual(parseClientSearchInput({ search: "  demo@example.test  ", filter: "pending", page: 2 }),
    { search: "demo@example.test", filter: "pending", page: 2 });
  for (const invalid of [null, [], {}, { search: "a".repeat(101), filter: "all", page: 1 },
    { search: "", filter: "admin", page: 1 }, { search: "", filter: "all", page: 0 },
    { search: "", filter: "all", page: 10001 }, { search: "", filter: "all", page: "1" }]) {
    assert.equal(parseClientSearchInput(invalid), null);
  }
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
    assert.ok(guard >= 0 && guard < body.indexOf(path === "clients/page.tsx" ? "await listCrmClients(" : "prisma.business."));
  }
  const route = readFileSync("src/app/api/admin/work/clients/search/route.ts", "utf8");
  assert.ok(route.indexOf('user.role !== "ADMIN"') < route.indexOf("await request.json()"));
  assert.ok(route.indexOf("await request.json()") < route.indexOf("await listCrmClients("));
  assert.doesNotMatch(route, /export (?:async )?function GET/);
  assert.match(route, /private, no-store/);
  const ui = source("clients/CrmClientRegistry.tsx");
  assert.match(ui, /method: "POST"/);
  assert.doesNotMatch(ui, /method="get"|crmClientsHref|name="q"/);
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

test("past-due billing attention includes history; current-period filter remains explicit", () => {
  const now = new Date();
  assert.deepEqual(pastDueSubscription(), { status: "PAST_DUE" });
  assert.deepEqual(overduePeriod(now), { currentPeriodStart: { lte: now }, currentPeriodEnd: { gt: now }, status: "PAST_DUE" });
});
