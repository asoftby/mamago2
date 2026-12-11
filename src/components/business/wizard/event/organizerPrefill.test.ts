/**
 * Event wizard: organizer is remembered for the partner's next events.
 *
 * pnpm exec tsx src/components/business/wizard/event/organizerPrefill.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { isOrganizerEmpty, pickOrganizerPrefill } from "./organizerPrefill";

const lastUsed = {
  id: "org-last",
  name: "ИП Иванова",
  unp: "190000001",
  phone: "+375291112233",
  website: "https://ivanova.by",
  instagram: "https://instagram.com/ivanova",
};
const linked = { ...lastUsed, id: "org-linked", name: "Студия Карандаш" };
const business = { id: "b1", name: "Карандаш", legalName: "ООО Карандаш", unp: "190000002", phone: "+375295556677" };

test("last event organizer wins over business organizer and profile", () => {
  const prefill = pickOrganizerPrefill({
    hasBusinessProfile: true,
    organizer: linked,
    lastUsedOrganizer: lastUsed,
    business,
  });
  assert.equal(prefill?.source, "last_event");
  assert.deepEqual(prefill?.fields, {
    organizerMode: "existing",
    organizerId: "org-last",
    organizerName: "ИП Иванова",
    organizerUnp: "190000001",
    organizerPhone: "+375291112233",
    organizerWebsite: "https://ivanova.by",
    organizerInstagram: "https://instagram.com/ivanova",
  });
});

test("falls back to business-linked organizer, then to business profile", () => {
  assert.equal(
    pickOrganizerPrefill({ hasBusinessProfile: true, organizer: linked, lastUsedOrganizer: null, business })
      ?.fields.organizerId,
    "org-linked",
  );
  const fromProfile = pickOrganizerPrefill({ hasBusinessProfile: true, organizer: null, business });
  assert.equal(fromProfile?.source, "business_profile");
  assert.equal(fromProfile?.fields.organizerMode, "manual");
  assert.equal(fromProfile?.fields.organizerName, "ООО Карандаш");
  assert.equal(fromProfile?.fields.organizerUnp, "190000002");
});

test("no prefill without a business profile", () => {
  assert.equal(pickOrganizerPrefill(null), null);
  assert.equal(pickOrganizerPrefill({ hasBusinessProfile: false, organizer: null }), null);
});

test("only an empty organizer is considered unset", () => {
  assert.equal(isOrganizerEmpty({ organizerId: null, organizerName: "  " }), true);
  assert.equal(isOrganizerEmpty({ organizerId: null, organizerName: "Своё" }), false);
  assert.equal(isOrganizerEmpty({ organizerId: "o1", organizerName: "" }), false);
});

test("route looks up the last organizer only within the caller's business events", () => {
  const route = readFileSync("src/app/api/business/events/organizer-from-business/route.ts", "utf8");
  assert.match(route, /prisma\.activity\.findFirst\(\{\s*where: \{\s*businessId: business\.id,\s*type: "EVENT",\s*organizerId: \{ not: null \}/);
  assert.match(route, /orderBy: \{ updatedAt: "desc" \}/);
});

test("wizard prefills only new partner events and keeps organizerInput in the save payload", () => {
  const wizard = readFileSync("src/components/business/wizard/event/EventWizard.tsx", "utf8");
  const block = wizard.slice(wizard.indexOf("Organizer prefill (create, partner only)"), wizard.indexOf("AI enrichment ─"));
  assert.match(block, /mode !== "create" \|\| !partnerBusinessId/);
  assert.match(block, /isOrganizerEmpty\(current\)/);
  assert.doesNotMatch(block, /baselineFormDataRef\.current\s*=/);
});
