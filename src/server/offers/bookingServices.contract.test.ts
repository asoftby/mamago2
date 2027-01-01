import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const source = (file: string) => readFileSync(file, "utf8");

test("new editor extends the existing offer wizard Services and Prices step", () => {
  const wizard = source("src/components/business/wizard/offer/OfferWizard.tsx");
  assert.match(wizard, /case "price":/);
  assert.match(wizard, /<Step5Pricing/);
  assert.match(wizard, /<BookingServicesEditor offerId=\{offerId\}/);
  const priceStep = source("src/components/business/wizard/offer/steps/Step5Pricing.tsx");
  assert.doesNotMatch(priceStep, /ClassTariffsEditor/);
  assert.match(source("src/components/business/wizard/offer/components/class/ClassGroupsBlock.tsx"), /<ClassTariffsEditor /);
  const scheduleStep = source("src/components/business/wizard/offer/steps/StepClassSchedule.tsx");
  assert.doesNotMatch(scheduleStep, /tariff/i, "prices have one editor");
  const tariffEditor = source("src/components/business/wizard/offer/components/ClassTariffsEditor.tsx");
  assert.doesNotMatch(tariffEditor, /useState/, "prices live in the group, not in the editor");
  const editor = source("src/components/business/wizard/offer/components/BookingServicesEditor.tsx");
  assert.match(editor, /Сохранить услуги и стоимость/);
  assert.match(editor, /pricingRevision|revision: catalog\.revision/);
});

test("public options, quote and reservation share the same existing booking overlay", () => {
  const overlay = source("src/components/offers/ClassBookingOverlay.tsx");
  assert.match(overlay, /selectedOptionIds/);
  assert.match(overlay, /price-quote/);
  assert.match(overlay, /quoteLoading \|\| !priceQuote/);
  assert.match(overlay, /selectedOptionIds,\s*seats/);
  const quote = source("src/app/api/public/offers/[id]/price-quote/route.ts");
  assert.match(quote, /bookingUnitId: _internal/);
  assert.match(quote, /mode !== "STANDALONE"/);
  const reserve = source("src/app/api/public/offers/[id]/reserve/route.ts");
  assert.match(reserve, /selectedOptionIds: payload\.data\.selectedOptionIds/);
});

test("pricing mutations require owner, CAS revision and linked business inventory", () => {
  const api = source("src/app/api/business/offers/[id]/booking-services/route.ts");
  assert.match(api, /canManagePlaceAsync\(user, offer\.place\)/);
  assert.match(api, /saveBookingServices/);
  const command = source("src/server/offers/bookingServices.service.ts");
  assert.match(command, /FOR UPDATE/);
  assert.match(command, /pricingRevision: data\.revision/);
  assert.match(command, /bookingUnit: \{ businessId, type: "EXCLUSIVE", status: "ACTIVE" \}/);
  assert.match(command, /current\.place|offer\.place\?\.ownerBusinessId !== businessId/);
});

test("resource extras follow the canonical ON_REQUEST_WINDOWS booking schedule", () => {
  const service = source("src/server/offers/bookingServices.service.ts");
  assert.match(service, /scheduleKind !== "ON_REQUEST_WINDOWS"/);
  const editorApi = source("src/app/api/business/offers/[id]/booking-services/route.ts");
  assert.match(editorApi, /scheduleKind === "ON_REQUEST_WINDOWS"/);
  const catalog = source("src/app/api/public/offers/[id]/price-quote/route.ts");
  assert.match(catalog, /scheduleKind !== "ON_REQUEST_WINDOWS"/);
  const schedule = source("src/server/offers/offerSchedule.service.ts");
  assert.match(schedule, /Перед изменением расписания отключите допуслуги/);
});


test("party v2 schedule uses existing tenant-scoped booking unit API, not opening hours as slots", () => {
  const wizard = source("src/components/business/wizard/offer/OfferWizard.tsx");
  assert.ok(wizard.includes('currentStepKey === "schedule"'));
  assert.ok(wizard.includes("<PartyResourceSchedule offerId={offerId}"));
  const editor = source("src/components/business/wizard/offer/components/PartyResourceSchedule.tsx");
  assert.ok(editor.includes("/api/business/booking-units"));
  assert.ok(editor.includes("offerIds: [offerId]"));
  assert.ok(editor.includes("minDurationMinutes: duration"));
  assert.ok(editor.includes("rules: selected.map"));
  const api = source("src/app/api/business/booking-units/route.ts");
  assert.ok(api.includes("bookingUnitCreateSchema.safeParse"));
  assert.ok(api.includes("place: { ownerBusinessId: businessId }"));
  assert.ok(api.includes('type: "EXCLUSIVE"'));
});

test("party resource editing preserves server optimistic lock and existing exceptions", () => {
  const component = source("src/components/business/wizard/offer/components/PartyResourceEditor.tsx");
  assert.ok(component.includes("expectedUpdatedAt:unit.updatedAt"));
  assert.ok(component.includes("offerIds:unit.offers.map"));
  assert.ok(component.includes("rules,exceptions"));
  assert.ok(component.includes("/api/business/booking-units/"));
  const api = source("src/app/api/business/booking-units/[id]/route.ts");
  assert.ok(api.includes("bookingUnitUpdateSchema.safeParse"));
  assert.ok(api.includes("FOR UPDATE"));
  assert.ok(api.includes("expectedUpdatedAt"));
  assert.ok(api.includes("bookingAllocation.count"));
  assert.ok(api.includes("ownerBusinessId: businessId"));
});

test("party preview is tenant scoped and uses transactional booking engine's read-only slot calculator", () => {
  const api = source("src/app/api/business/offers/[id]/slot-preview/route.ts");
  assert.ok(api.includes("getCurrentUser"));
  assert.ok(api.includes("getMyBusiness"));
  assert.ok(api.includes("ownerBusinessId: business.id"));
  assert.ok(api.includes('["PARTY_SERVICE", "PARTY_PACKAGE"]'));
  assert.ok(api.includes("getSlots({ offerId: id"));
  assert.ok(api.includes("configured: false, slots: []"));
  assert.ok(api.includes("private, no-store"));
  const view = source("src/components/business/wizard/offer/components/PartyResourceSchedule.tsx");
  assert.ok(view.includes("/slot-preview"));
  assert.ok(view.includes("preview.configured"));
});
