import assert from "node:assert/strict";
import test from "node:test";
import { classContentInputSchema } from "@/lib/offers/offerClassContent";
import { classPriceFrom, classTariffLabel, formatExperience, isFreeTrial, teacherInitials } from "@/lib/offers/classDisplay";
import { buildClassScheduleInput, classScheduleInputSchema, groupsFromRules } from "@/lib/offers/offerClassSchedule";
import {
  buildClassContentInput,
  classSection,
  copyClassGroup,
  emptyTeacher,
  experienceFromMonths,
  experienceToMonths,
  getClassChecks,
  patchGroupProfile,
  removeClassGroup,
  starterClassGroup,
  tariffOfKind,
  withClassGroups,
} from "./classOfferForm";
import { getDefaultFormData } from "./defaults";
import { buildOfferUpdatePayload, mapOfferToFormData } from "./mappers";
import { getStepsForOfferType, isStepComplete } from "./offerWizardSteps.config";
import type { OfferFormData } from "./types";

function filled(): OfferFormData {
  const base = getDefaultFormData("place-1");
  const group = { ...starterClassGroup(), days: [2, 4], tariffs: [tariffOfKind("SINGLE", { id: "t1", price: "25" })] };
  const data: OfferFormData = {
    ...base,
    productType: "REGULAR_ACTIVITY",
    offerWizardType: "REGULAR",
    title: "Рисование",
    description: "<p>Подробное описание занятия для детей</p>",
    shortDescription: "Рисуем красками и карандашом",
    coverImage: "https://example.by/a.jpg",
    contactSource: "place",
    categoryIds: ["cat"],
    classChipSlugs: ["creativity"],
    ...withClassGroups(base, [group]),
  };
  data.schedule = { ...data.schedule, bookingMethod: "REQUEST_ONLY" };
  data.classContent = patchGroupProfile(data.classContent, group.id, { ageGroups: ["5-7"] });
  return data;
}
const missing = (data: OfferFormData) => getClassChecks(data).filter((check) => !check.ok).map((check) => check.label);

test("a filled regular class has nothing missing and seven steps", () => {
  const data = filled();
  assert.deepEqual(missing(data), []);
  const steps = getStepsForOfferType("REGULAR", "REGULAR_ACTIVITY", "v2");
  assert.equal(steps.length, 7);
  for (const step of steps) if (step.key !== "review") assert.ok(isStepComplete(step.key, data, "v2"), step.key);
});

test("required fields depend on section and format", () => {
  const data = filled();
  data.classChipSlugs = ["languages"];
  assert.deepEqual(missing(data), ["Язык"]);
  data.classContent.languages = ["own:"];
  assert.deepEqual(missing(data), ["Язык"], "an empty own value is not an answer");
  data.classContent.languages = ["own:Японский"];
  assert.deepEqual(missing(data), []);
  data.classChipSlugs = ["it"];
  assert.deepEqual(missing(data), ["Направление"]);
  data.classContent.directions = ["scratch"];
  data.classContent.format = "HYBRID";
  assert.deepEqual(missing(data), ["Платформа для онлайн-занятий", "Как занимается группа «Группа 1»"]);
  data.classContent.format = "OFFLINE";
  data.classConditions.ownSection = "";
  data.categoryIds = [];
  data.classChipSlugs = [];
  assert.deepEqual(missing(data), ["Свой раздел"]);
  assert.equal(classSection(data), "own");
});

test("a new group copies the open one and gets its own ids", () => {
  const data = filled();
  const source = data.schedule.classSchedule.groups[0];
  data.classContent.teachers = [{ ...emptyTeacher(), name: "Анна Ковалёва", groupIds: [source.id] }];
  const { id, patch } = copyClassGroup(data, source.id);
  const next = { ...data, ...patch };
  const copy = next.schedule.classSchedule.groups[1];
  assert.equal(copy.id, id);
  assert.notEqual(copy.id, source.id);
  assert.deepEqual(copy.days, source.days);
  assert.notEqual(copy.tariffs?.[0].id, source.tariffs?.[0].id);
  assert.equal(copy.tariffs?.[0].price, "25");
  assert.deepEqual(next.classContent.teachers[0].groupIds, [source.id, id]);
  assert.deepEqual(missing(next), [], "the copy is filled as well");
  const removed = { ...next, ...removeClassGroup(next, source.id) };
  assert.deepEqual(removed.classContent.teachers[0].groupIds, [id]);
  assert.deepEqual(removed.classContent.groups.map((group) => group.id), [id]);
});

test("payload matches the API contract and drops values of another section", () => {
  const data = filled();
  data.classContent.languages = ["english"];
  data.classContent.onlinePlatform = "Zoom";
  data.classContent.teachers = [
    { ...emptyTeacher(), name: " Анна ", experience: "2,5", groupIds: [data.schedule.classSchedule.groups[0].id, "gone"] },
    emptyTeacher(),
  ];
  const input = classContentInputSchema.parse(buildClassContentInput(data));
  assert.deepEqual(input.languages, []);
  assert.equal(input.onlinePlatform, null);
  assert.equal(input.teachers?.length, 1);
  assert.equal(input.teachers?.[0].experienceMonths, 29);
  assert.equal(input.teachers?.[0].groupIds.length, 1);
  assert.ok("classContent" in buildOfferUpdatePayload(data));
  assert.ok(!("classContent" in buildOfferUpdatePayload(data, { classContentUnchanged: true })));
});

test("experience: 2,5 means two years and five months", () => {
  assert.equal(experienceToMonths("2,5", "years"), 29);
  assert.equal(experienceToMonths("8", "years"), 96);
  assert.equal(experienceToMonths("7", "months"), 7);
  assert.equal(experienceToMonths("", "years"), null);
  assert.deepEqual(experienceFromMonths(29), { experience: "2,5", experienceUnit: "years" });
  assert.equal(formatExperience(29), "2 года 5 месяцев");
  assert.equal(formatExperience(132), "11 лет");
  assert.equal(teacherInitials("Анна Ковалёва"), "АК");
});

test("prices: a free trial does not lower the starting price", () => {
  const trial = tariffOfKind("TRIAL", { id: "a", price: "0" });
  const pass = tariffOfKind("PASS", { id: "b", price: "120" });
  assert.ok(isFreeTrial(trial));
  assert.ok(!isFreeTrial(pass));
  assert.match(classPriceFrom([trial, pass]), /^от 120,00/);
  assert.equal(classPriceFrom([trial]), "Бесплатно");
  assert.equal(classPriceFrom([]), "");
  assert.equal(classTariffLabel(pass), "Абонемент: 8 занятий, 30 дней");
});

test("each group keeps its own duration", () => {
  const data = filled();
  const [group] = data.schedule.classSchedule.groups;
  const groups = [group, { ...group, id: "second-group", durationMin: 90, tariffs: [tariffOfKind("SINGLE", { id: "t2", price: "30" })] }];
  const form = { ...data.schedule.classSchedule, groups };
  const input = buildClassScheduleInput(form, [], "REGULAR_ACTIVITY", "60 минут");
  const parsed = classScheduleInputSchema.parse(input);
  assert.ok(parsed.kind === "recurring");
  assert.deepEqual(parsed.groups.map((item) => item.durationMin), [60, 90]);
  const restored = groupsFromRules([
    { weekday: 1, startMinutes: 600, endMinutes: 690, capacity: 5, validFrom: null, validTo: null },
  ] as Parameters<typeof groupsFromRules>[0]);
  assert.equal(restored.groups[0].durationMin, 90);
});

test("an old class opens with its age and offline format", () => {
  const form = mapOfferToFormData({
    kind: "SERVICE", title: "Старое", description: null, coverImage: null, priceFrom: null, priceText: null, priceMode: "EXACT",
    ageMinMonths: 60, ageMaxMonths: 84, agePolicy: "SPECIFIC", productType: "REGULAR_ACTIVITY",
    offerBooking: { timezone: "Europe/Minsk", rules: [{ weekday: 1, startMinutes: 1020, endMinutes: 1080, capacity: 10 }] },
  } as unknown as Parameters<typeof mapOfferToFormData>[0]);
  assert.equal(form.classContent.format, "OFFLINE");
  assert.deepEqual(form.classContent.groups[0].ageGroups, ["5-7"]);
  assert.equal(form.schedule.classSchedule.groups[0].durationMin, 60);
});
