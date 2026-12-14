import assert from "node:assert/strict";
import { buildEventPayload, mapEventToFormData, type ActivityWithRelations } from "./mappers";
import { getDefaultFormData } from "./defaults";

{
  const form = mapEventToFormData({
    id: "event-1",
    title: "Legacy age event",
    description: null,
    ageLabel: "от 0 лет",
    ageMinMonths: 36,
    ageMaxMonths: 60,
    ageTags: [],
    agePolicy: "SPECIFIC",
    scheduleJson: {
      ageDetection: {
        raw: "от 0 лет",
        confidence: "high",
        suggestedBuckets: ["0-1", "1-3"],
        normalizedLabel: "от 0 лет",
        parsedMinAge: 0,
        parsedMaxAge: null,
      },
      ageDetectionAutoApplied: true,
    },
    coverImageId: null,
    placeId: null,
    eventCategoryId: null,
    priceFrom: null,
    priceTo: null,
    priceText: null,
    format: "OFFLINE",
    scheduleMode: "MULTI_DATE",
    shortDesc: "",
    status: "DRAFT",
    ownerUserId: "user-1",
    type: "EVENT",
  } as unknown as ActivityWithRelations);

  assert.deepEqual(form.ageRangeIds, ["3-5"]);
  assert.deepEqual(form.ageTags, ["3-5"]);
  assert.equal(form.ageDetectionUserOverride, true);
  assert.equal(form.ageDetectionAutoApplied, false);
}

// «Подробнее о стоимости»: старые priceItems переезжают в одно HTML-поле без
// потерь, «Цена от» не пропадает, а при сохранении строки очищаются.
{
  const form = mapEventToFormData({
    id: "event-price",
    title: "Legacy price rows",
    description: null,
    ageLabel: null,
    ageMinMonths: null,
    ageMaxMonths: null,
    ageTags: [],
    agePolicy: "UNRESTRICTED",
    scheduleJson: { pricingMode: "from", priceDetails: "<p>Будний день<br>в том числе 25.12</p>" },
    priceItems: {
      items: [
        { id: "a", label: "Взрослый", price: "40", unit: "", description: "С 12 лет" },
        { id: "c", label: "Детский", price: "30", unit: "" },
      ],
      note: "- Студентам -10%",
    },
    coverImageId: null,
    placeId: null,
    eventCategoryId: null,
    priceFrom: null,
    priceTo: null,
    priceText: null,
    format: "OFFLINE",
    scheduleMode: "MULTI_DATE",
    shortDesc: "",
    status: "DRAFT",
    ownerUserId: "user-1",
    type: "EVENT",
  } as unknown as ActivityWithRelations);

  assert.equal(
    form.priceDetails,
    "<p>Будний день<br>в том числе 25.12</p>" +
      '<table><tbody><tr><td><p>Взрослый</p><p class="mg-fine-print">С 12 лет</p></td><td><p>40 BYN</p></td></tr>' +
      "<tr><td><p>Детский</p></td><td><p>30 BYN</p></td></tr></tbody></table>" +
      "<ul><li><p>Студентам -10%</p></li></ul>",
  );
  assert.deepEqual(form.priceItems, { items: [], note: "" });
  assert.equal(form.price, "30");

  const payload = buildEventPayload(form);
  assert.deepEqual(payload.priceItems, { items: [], note: "" });
  assert.equal(payload.priceFrom, 30);
  assert.equal((payload.scheduleJson as Record<string, unknown>).priceDetails, form.priceDetails);
}

{
  const form = getDefaultFormData();
  form.title = "Event";
  form.ageRangeIds = ["3-5"];
  form.ageTags = ["3-5"];
  form.agePolicy = "SPECIFIC";

  const payload = buildEventPayload(form);

  assert.equal(payload.ageMinMonths, 36);
  assert.equal(payload.ageMaxMonths, 60);
  assert.equal(payload.ageLabel, "3–5 лет");
  assert.deepEqual(payload.ageTags, ["3-5"]);
  assert.equal(payload.agePolicy, "SPECIFIC");
}

{
  const defaults = getDefaultFormData();
  assert.equal(defaults.agePolicy, "UNRESTRICTED");
  assert.deepEqual(defaults.ageTags, []);
  assert.deepEqual(defaults.ageRangeIds, [
    "0-1",
    "1-3",
    "3-5",
    "5-7",
    "7-9",
    "9-12",
    "12-14",
    "14-16",
    "16-18",
    "18+",
  ]);
}

{
  const form = getDefaultFormData();
  form.title = "Any age event";
  form.agePolicy = "UNRESTRICTED";
  form.ageRangeIds = ["0-1", "1-3", "3-5", "5-7", "7-9", "9-12", "12-14", "14-16", "16-18", "18+"];
  const payload = buildEventPayload(form);
  assert.equal(payload.agePolicy, "UNRESTRICTED");
  assert.deepEqual(payload.ageTags, []);
  assert.equal(payload.ageMinMonths, null);
  assert.equal(payload.ageMaxMonths, null);
  assert.ok(payload.scheduleJson);
  assert.deepEqual(payload.scheduleJson.ageRangeIds, form.ageRangeIds);
}

{
  const form = mapEventToFormData({
    id: "unrestricted-empty-ranges",
    title: "Open age",
    description: null,
    ageLabel: null,
    ageMinMonths: null,
    ageMaxMonths: null,
    ageTags: [],
    agePolicy: "UNRESTRICTED",
    scheduleJson: {},
    coverImageId: null,
    placeId: null,
    eventCategoryId: null,
    priceFrom: null,
    priceTo: null,
    priceText: null,
    format: "OFFLINE",
    scheduleMode: "MULTI_DATE",
    shortDesc: "",
    status: "DRAFT",
    ownerUserId: "user-1",
    type: "EVENT",
  } as unknown as ActivityWithRelations);

  assert.equal(form.agePolicy, "UNRESTRICTED");
  assert.deepEqual(form.ageTags, []);
  assert.deepEqual(form.ageRangeIds, [
    "0-1",
    "1-3",
    "3-5",
    "5-7",
    "7-9",
    "9-12",
    "12-14",
    "14-16",
    "16-18",
    "18+",
  ]);
}

{
  const form = getDefaultFormData();
  form.title = "Strict adult event";
  form.agePolicy = "ADULT_ONLY";
  const payload = buildEventPayload(form);
  assert.equal(payload.agePolicy, "ADULT_ONLY");
  assert.deepEqual(payload.ageTags, []);
}

{
  const legacyForm = mapEventToFormData({
    id: "legacy-scheduling",
    title: "Legacy scheduling",
    schedulingKind: null,
    scheduleJson: null,
  } as unknown as ActivityWithRelations);
  assert.equal(legacyForm.schedulingKind, null, "legacy Activity opens without a forced default");

  legacyForm.schedulingKind = "SLOT";
  assert.equal(buildEventPayload(legacyForm).schedulingKind, "SLOT");

  legacyForm.schedulingKind = "WINDOW";
  assert.equal(buildEventPayload(legacyForm).schedulingKind, "WINDOW");
}

console.log("event mappers tests: OK");
