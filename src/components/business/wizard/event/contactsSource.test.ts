/**
 * Event wizard: organizer step comes before contacts, contacts default to the organizer's.
 *
 * pnpm exec tsx src/components/business/wizard/event/contactsSource.test.ts
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { getDefaultFormData } from "./defaults";
import { readFileSync } from "node:fs";
import { buildEventPayload, mapEventToFormData, type ActivityWithRelations } from "./mappers";
import { effectiveContactSource, resolveEventContacts } from "./contactsSource";
import { validateStep } from "./validation";
import type { EventFormData } from "./types";

const withOrganizer = (overrides: Partial<EventFormData> = {}): EventFormData => ({
  ...getDefaultFormData(),
  organizerMode: "existing",
  organizerId: "org-1",
  organizerName: "Студия Карандаш",
  organizerPhone: "+375291112233",
  organizerWebsite: "https://karandash.by",
  organizerInstagram: "@karandash",
  ...overrides,
});

test("organizer step goes right before contacts", () => {
  // Source contract: the config imports UI components that tsx cannot load.
  const config = readFileSync("src/components/business/wizard/event/eventWizardSteps.config.tsx", "utf8");
  const keys = [...config.matchAll(/\n    id: (\d+),\n    key: "(\w+)"/g)].map((m) => `${m[1]}:${m[2]}`);
  assert.deepEqual(keys, [
    "1:basics", "2:location", "3:description", "4:media", "5:schedule",
    "6:pricing", "7:organizer", "8:contacts", "9:faq",
  ]);
});

test("new event takes organizer contacts by default, even with a linked place", () => {
  const data = withOrganizer({ venueKind: "PLACE", placeId: "place-1" });
  assert.equal(effectiveContactSource(data), "organizer");
  const c = resolveEventContacts(data);
  assert.equal(c.mode, "override");
  assert.equal(c.phone, "+375291112233");
  assert.equal(c.website, "https://karandash.by");
  assert.deepEqual(c.socialLinks.map((l) => l.url), ["https://instagram.com/karandash"]);
});

test("without organizer contacts falls back to place, then to own contacts", () => {
  const base = getDefaultFormData();
  assert.equal(effectiveContactSource({ ...base, venueKind: "PLACE", placeId: "p1" }), "place");
  assert.equal(effectiveContactSource(base), "custom");
});

test("explicit choice is kept; unavailable choice falls back to own contacts", () => {
  assert.equal(effectiveContactSource(withOrganizer({ contactSource: "custom" })), "custom");
  assert.equal(
    effectiveContactSource(withOrganizer({ contactSource: "place", venueKind: "PLACE", placeId: "p1" })),
    "place",
  );
  assert.equal(effectiveContactSource({ ...getDefaultFormData(), contactSource: "organizer" }), "custom");
});

test("payload saves organizer contacts as the event's own contacts", () => {
  const payload = buildEventPayload(withOrganizer({ phone: "", website: "" }));
  const contacts = (payload.scheduleJson as { contacts: Record<string, unknown> }).contacts;
  assert.equal(contacts.mode, "override");
  assert.equal(contacts.source, "organizer");
  assert.equal(contacts.phone, "+375291112233");
  assert.equal(payload.phone, "+375291112233");
});

test("place inheritance payload is unchanged", () => {
  const payload = buildEventPayload({
    ...getDefaultFormData(),
    venueKind: "PLACE",
    placeId: "p1",
    phone: "+375295556677",
  });
  const contacts = (payload.scheduleJson as { contacts: Record<string, unknown> }).contacts;
  assert.equal(contacts.mode, "inherit");
  assert.equal(contacts.source, "place");
  assert.equal(payload.phone, "+375295556677");
});

test("saved events without a source keep their contacts", () => {
  const legacy = (contacts: Record<string, unknown>, placeId: string | null) =>
    mapEventToFormData({
      id: "e1",
      title: "Legacy",
      description: null,
      ageTags: [],
      agePolicy: "UNRESTRICTED",
      scheduleJson: { contacts },
      coverImageId: null,
      placeId,
      eventCategoryId: null,
      priceFrom: null,
      priceTo: null,
      priceText: null,
      format: "OFFLINE",
      scheduleMode: "MULTI_DATE",
      shortDesc: "",
      status: "PUBLISHED",
      ownerUserId: "u1",
      type: "EVENT",
      organizer: { id: "org-1", name: "Org", phone: "+375291112233" },
      organizerId: "org-1",
    } as unknown as ActivityWithRelations);

  assert.equal(legacy({ mode: "inherit" }, "p1").contactSource, "place");
  assert.equal(legacy({ mode: "override", phone: "+375290000000" }, null).contactSource, "custom");
  assert.equal(legacy({ mode: "override", source: "organizer" }, null).contactSource, "organizer");
});

test("own contacts are validated only when they are used", () => {
  const badOwnPhone = { phone: "123" };
  assert.equal(validateStep(8, withOrganizer(badOwnPhone)).isValid, true);
  assert.equal(validateStep(8, withOrganizer({ ...badOwnPhone, contactSource: "custom" })).isValid, false);
});
