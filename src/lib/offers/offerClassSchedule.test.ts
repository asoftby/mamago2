import assert from "node:assert/strict";
import {
  addClassGroupForPricing,
  classPricingDraftFromDetails,
  buildClassScheduleInput,
  classScheduleInputSchema,
  defaultClassSchedule,
  getClassScheduleMissingFields,
  groupsFromRules,
  parseClassDurationMinutes,
  parseSeats,
} from "./offerClassSchedule";

// длительность из свободного текста
for (const [text, minutes] of [
  ["60 минут", 60],
  ["60 мин", 60],
  ["60", 60],
  ["45м", 45],
  ["1.5 часа", 90],
  ["1,5 ч", 90],
  ["2 часа", 120],
  ["1 ч 30 мин", 90],
  ["1ч30м", 90],
] as const) {
  assert.equal(parseClassDurationMinutes(text), minutes, text);
}
for (const text of ["", "около часа", "5 минут", "13 часов", "abc"]) {
  assert.equal(parseClassDurationMinutes(text), null, text);
}
assert.equal(parseSeats("8"), 8);
assert.equal(parseSeats(""), null);
assert.equal(parseSeats("0"), null);
assert.equal(parseSeats("2.5"), null);

// регулярные: группа без дней или с неверным временем отбрасывается; дни сортируются и не дублируются
const regular = defaultClassSchedule();
regular.groups = [
  { id: "a", days: [4, 2, 2], time: "17:30", seats: "8", ageGroups: ["5-7"] },
  { id: "b", days: [], time: "10:00", seats: "5", ageGroups: ["5-7"] },
  { id: "c", days: [6], time: "25:00", seats: "", ageGroups: ["5-7"] },
];
regular.periodFrom = "2026-10-19";
regular.periodTo = "2026-12-14";
assert.deepEqual(buildClassScheduleInput(regular, ["2026-11-07", "2026-11-07", "bad"], "REGULAR_ACTIVITY", "1 час"), {
  kind: "recurring",
  durationMin: 60,
  groups: [{ id: "a", ageGroups: ["5-7"], tariffs: [], days: [2, 4], time: "17:30", seats: 8 }],
  dates: [],
  period: { from: "2026-10-19", to: "2026-12-14" },
  closedDates: ["2026-11-07"],
});
assert.equal(buildClassScheduleInput(regular, [], "REGULAR_ACTIVITY", "около часа"), null);
assert.equal(buildClassScheduleInput(regular, [], "PLACE_VISIT", "60"), null);

// разовые: даты вместо групп, период не передаётся
const dated = defaultClassSchedule();
dated.dates = [
  { id: "d1", date: "2026-10-17", time: "12:00", seats: "10" },
  { id: "d2", date: "", time: "12:00", seats: "" },
];
const datedInput = buildClassScheduleInput(dated, [], "ONE_TIME_ACTIVITY", "90");
assert.equal(datedInput?.kind, "dated");
assert.deepEqual(datedInput?.dates, [{ date: "2026-10-17", time: "12:00", seats: 10 }]);
assert.equal(datedInput?.period, null);
assert.deepEqual(datedInput?.groups, []);

// чего не хватает
assert.deepEqual(getClassScheduleMissingFields(defaultClassSchedule(), "REGULAR_ACTIVITY", ""), [
  "Продолжительность занятия числом",
  "Дни и время занятий",
]);
assert.deepEqual(getClassScheduleMissingFields(defaultClassSchedule(), "ONE_TIME_ACTIVITY", "60"), ["Даты занятий"]);
assert.deepEqual(getClassScheduleMissingFields(regular, "REGULAR_ACTIVITY", "60"), []);
const late = defaultClassSchedule();
late.groups = [{ id: "x", ageGroups: ["5-7"], days: [1], time: "23:30", seats: "" }];
assert.deepEqual(getClassScheduleMissingFields(late, "REGULAR_ACTIVITY", "60"), ["Занятие заканчивается после полуночи"]);
const reversed = { ...regular, periodFrom: "2026-12-14", periodTo: "2026-10-19" };
assert.ok(getClassScheduleMissingFields(reversed, "REGULAR_ACTIVITY", "60").includes("Даты курса"));
assert.deepEqual(getClassScheduleMissingFields(defaultClassSchedule(), "PLACE_VISIT", ""), []);

// схема запроса: занятие не должно выходить за полночь, конец курса не раньше начала
assert.equal(
  classScheduleInputSchema.safeParse({ kind: "recurring", durationMin: 60, groups: [{ id: "late", days: [1], time: "23:30", seats: null }] }).success,
  false,
);
assert.equal(
  classScheduleInputSchema.safeParse({
    kind: "recurring",
    durationMin: 60,
    groups: [{ id: "invalid-period", days: [1], time: "10:00", seats: null }],
    period: { from: "2026-12-01", to: "2026-11-01" },
  }).success,
  false,
);
assert.equal(
  classScheduleInputSchema.safeParse({ kind: "recurring", durationMin: 60, groups: [{ id: "invalid-day", days: [8], time: "10:00", seats: null }] }).success,
  false,
);
assert.equal(classScheduleInputSchema.safeParse({ kind: "dated", durationMin: 60 }).success, true);

// правила БД → группы формы
const restored = groupsFromRules([
  { weekday: 2, startMinutes: 1050, capacity: 8, validFrom: new Date("2026-10-19T00:00:00Z"), validTo: new Date("2026-12-14T00:00:00Z") },
  { weekday: 4, startMinutes: 1050, capacity: 8, validFrom: new Date("2026-10-19T00:00:00Z"), validTo: new Date("2026-12-14T00:00:00Z") },
  { weekday: 6, startMinutes: 660, capacity: null, validFrom: new Date("2026-10-19T00:00:00Z"), validTo: new Date("2026-12-14T00:00:00Z") },
]);
assert.equal(restored.groups.length, 2);
assert.deepEqual(restored.groups.map((group) => [group.days, group.time, group.seats]), [
  [[6], "11:00", ""],
  [[2, 4], "17:30", "8"],
]);
assert.equal(restored.periodFrom, "2026-10-19");
assert.equal(restored.periodTo, "2026-12-14");
assert.deepEqual(groupsFromRules([]).groups, []);

console.log("offerClassSchedule.test.ts: ok");

// Разные периоды не сливаются ни при одинаковом, ни при разном времени.
for (const secondStart of [1020, 1080]) {
  const rules = [
    { weekday: 1, startMinutes: 1020, capacity: 10, validFrom: "2026-10-01", validTo: "2026-10-31" },
    { weekday: 1, startMinutes: secondStart, capacity: 10, validFrom: "2026-11-01", validTo: "2026-11-30" },
    { weekday: 3, startMinutes: 1020, capacity: null, validFrom: null, validTo: null },
    { weekday: 5, startMinutes: 1020, capacity: null, validFrom: "2026-12-01", validTo: null },
  ];
  const form = { ...defaultClassSchedule(), ...groupsFromRules(rules) };
  assert.equal(form.groups.length, 4);
  assert.equal(form.periodFrom, null);
  assert.equal(form.periodTo, null);
  // Правка мест не должна затрагивать даты остальных групп.
  form.groups[0].seats = "12";
  const input = classScheduleInputSchema.parse(buildClassScheduleInput(form, [], "REGULAR_ACTIVITY", "60"));
  const actual = input.groups.flatMap(group => group.days.map(weekday => ({
    weekday, startMinutes: Number(group.time.slice(0, 2)) * 60 + Number(group.time.slice(3)),
    validFrom: group.period?.from ?? null, validTo: group.period?.to ?? null,
  })));
  const expected = rules.map(({ capacity: _capacity, ...rule }) => rule);
  const sorted = (rows: Array<{ weekday: number; startMinutes: number; validFrom: string | null; validTo: string | null }>) => rows.map(row => JSON.stringify(row)).sort();
  assert.deepEqual(sorted(actual), sorted(expected));
}
// Явный null группы означает отсутствие границ, а не общий период.
const explicitUnbounded = classScheduleInputSchema.parse({
  kind: "recurring", durationMin: 60, period: { from: "2026-10-01", to: "2026-10-31" },
  groups: [{ id: "unbounded", days: [1], time: "17:00", seats: null, period: null }],
});
assert.equal(explicitUnbounded.groups[0].period, null);
assert.equal(classScheduleInputSchema.safeParse({
  kind: "recurring", durationMin: 60,
  groups: [{ id: "reversed", days: [1], time: "17:00", seats: 10, period: { from: "2026-11-30", to: "2026-11-01" } }],
}).success, false);
const invalidGroupPeriod = { ...defaultClassSchedule(), groups: [{
  id: "bad-period", ageGroups: ["5-7"], days: [1], time: "17:00", seats: "10",
  period: { from: "2026-11-30", to: "2026-11-01" },
}] };
assert.ok(getClassScheduleMissingFields(invalidGroupPeriod, "REGULAR_ACTIVITY", "60").includes("Даты курса"));
console.log("class period preservation regressions passed");

// Restoration is deterministic: opening the editor twice must not create dirty state.
const stableRules = [
  { weekday: 1, startMinutes: 1020, capacity: 8, validFrom: "2026-10-01", validTo: "2026-10-31" },
  { weekday: 3, startMinutes: 1020, capacity: 8, validFrom: "2026-10-01", validTo: "2026-10-31" },
];
assert.deepEqual(groupsFromRules(stableRules), groupsFromRules(stableRules));


// Недопустимая вместимость не должна незаметно превращаться в null (без лимита).
for (const productType of ["REGULAR_ACTIVITY", "ONE_TIME_ACTIVITY"] as const) {
  for (const seats of ["0", "-1", "1.5", "1001", "abc"]) {
    const form = defaultClassSchedule();
    form.groups = [{ id: "g", ageGroups: ["5-7"], days: [1], time: "17:00", seats }];
    form.dates = [{ id: "d", date: "2026-11-01", time: "17:00", seats }];
    assert.ok(
      getClassScheduleMissingFields(form, productType, "60").includes("Количество мест должно быть целым числом от 1 до 1000"),
      `${productType}: invalid seats ${seats}`,
    );
  }
  const unlimited = defaultClassSchedule();
  unlimited.groups = [{ id: "g", ageGroups: ["5-7"], days: [1], time: "17:00", seats: "" }];
  unlimited.dates = [{ id: "d", date: "2026-11-01", time: "17:00", seats: "" }];
  assert.deepEqual(getClassScheduleMissingFields(unlimited, productType, "60"), []);
}

// Stable IDs and group-scoped tariff options must survive build/parse cycles.
const withTariff = defaultClassSchedule();
withTariff.groups = [{ id: "grp-001", ageGroups: ["5-7"], days: [1], time: "17:00", seats: "8",
  tariffs: [{ id: "tariff-001", title: "Месяц", price: "120", unit: "BYN", periodDays: 30 }] }];
// Existing group tariffs with ordinary numeric BYN prices must remain editable
// when the six-step wizard reaches Schedule before the Services/pricing step.
assert.deepEqual(getClassScheduleMissingFields(withTariff, "REGULAR_ACTIVITY", "60"), []);
for (const price of ["0", "120", "120.50", "120,50"]) {
  const form = {
    ...defaultClassSchedule(),
    groups: [{ ...withTariff.groups[0], tariffs: [{ ...withTariff.groups[0].tariffs![0], price }] }],
  };
  assert.deepEqual(getClassScheduleMissingFields(form, "REGULAR_ACTIVITY", "60"), [],
    `valid group tariff price ${price}`);
}
for (const price of ["-1", "abc", "12.345", "10 BYN"]) {
  const form = {
    ...defaultClassSchedule(),
    groups: [{ ...withTariff.groups[0], tariffs: [{ ...withTariff.groups[0].tariffs![0], price }] }],
  };
  assert.ok(getClassScheduleMissingFields(form, "REGULAR_ACTIVITY", "60").includes("Стоимость тарифа в BYN"),
    `invalid group tariff price ${price}`);
}
const structured = classScheduleInputSchema.parse(buildClassScheduleInput(withTariff, [], "REGULAR_ACTIVITY", "60"));
assert.equal(structured.groups[0].id, "grp-001");
assert.deepEqual(structured.groups[0].tariffs, [{ id: "tariff-001", title: "Месяц", price: "120", unit: "BYN", periodDays: 30 }]);
const sameTimeGroups = groupsFromRules([
  { classGroupId: "grp-001", weekday: 1, startMinutes: 1020, capacity: 8 },
  { classGroupId: "grp-002", weekday: 1, startMinutes: 1020, capacity: 12 },
]);
assert.deepEqual(sameTimeGroups.groups.map((g) => g.id), ["grp-001", "grp-002"]);

// V2: business staff must create a group + editable tariff at step 3,
// before the step-4 schedule. The helper must never fabricate availability.
const initialPricing = defaultClassSchedule();
const pricingGroup = addClassGroupForPricing(initialPricing);
assert.equal(initialPricing.groups.length, 0);
assert.equal(pricingGroup.groups.length, 1);
assert.deepEqual(pricingGroup.groups[0].days, []);
assert.equal(pricingGroup.groups[0].time, "17:00");
assert.equal(pricingGroup.groups[0].seats, "");
assert.equal(pricingGroup.groups[0].tariffs?.length, 1);
assert.equal(pricingGroup.groups[0].tariffs?.[0]?.price, "");
assert.equal(pricingGroup.groups[0].tariffs?.[0]?.title, "");
assert.equal(addClassGroupForPricing(pricingGroup).groups.length, 2);
const atLimit = { ...pricingGroup, groups: Array.from({ length: 30 }, (_, i) => ({ ...pricingGroup.groups[0], id: `group-${i}` })) };
assert.equal(addClassGroupForPricing(atLimit), atLimit, "Never exceed 30 groups");
console.log("V2 group-before-tariff progression fixtures passed");

// A numeric price must not block a fully configured regular-class schedule.
for (const [price, valid] of [
  ["120", true], ["120.50", true], ["120,50", true],
  ["0", true], ["120.555", false], ["-1", false], ["abc", false],
] as const) {
  const form = defaultClassSchedule();
  form.groups = [{
    id: "priced-group", days: [1], time: "17:00", seats: "8",
    tariffs: [{ id: "tariff-1", title: "Абонемент", price, unit: "занятие", periodDays: null, visitsCount: 1 }],
  }];
  const problems = getClassScheduleMissingFields(form, "REGULAR_ACTIVITY", "60");
  assert.equal(!problems.includes("Стоимость тарифа в BYN"), valid, `price=${price}`);
}
console.log("Regular activity tariff prices match PostgreSQL input validation");

const pricingOnly = addClassGroupForPricing(defaultClassSchedule());
pricingOnly.groups[0]!.tariffs![0]!.title = "Абонемент";
pricingOnly.groups[0]!.tariffs![0]!.price = "120";
const persistedPricingDraft = classPricingDraftFromDetails({ classPricingDraft: pricingOnly.groups });
assert.deepEqual(persistedPricingDraft, pricingOnly.groups,
  "Unscheduled pricing group and tariff survive serialized details");
assert.equal(classPricingDraftFromDetails({ duration: "60" }), null);
assert.equal(classPricingDraftFromDetails({ classPricingDraft: [{ id: 123, days: [8] }] }), null,
  "Structurally malformed persisted draft is not trusted");
assert.equal(classPricingDraftFromDetails({ classPricingDraft: [] })?.length, 0);
console.log("Unscheduled class group draft roundtrip checks passed");

const incompletePricingGroup = addClassGroupForPricing(defaultClassSchedule());
incompletePricingGroup.groups[0]!.tariffs![0]!.title = "Временный тариф";
incompletePricingGroup.groups[0]!.tariffs![0]!.price = "120";
incompletePricingGroup.groups[0]!.tariffs![0]!.periodDays = 0;
incompletePricingGroup.groups[0]!.tariffs![0]!.visitsCount = -2;
const draftWithInvalidFields = classPricingDraftFromDetails({
  classPricingDraft: JSON.parse(JSON.stringify(incompletePricingGroup.groups)),
});
assert.deepEqual(draftWithInvalidFields, incompletePricingGroup.groups,
  "Unfinished numeric fields remain editable after draft save/reopen");


// The editor may contain multiple priced groups. Publishing must not silently
// drop a group whose schedule has not been filled in yet.
const oneScheduledOneUnscheduled = defaultClassSchedule();
oneScheduledOneUnscheduled.groups = [
  { id: "scheduled", days: [1], time: "17:00", seats: "8",
    tariffs: [{ id: "t1", title: "Абонемент", price: "120", unit: "занятие", periodDays: 30 }] },
  { id: "unscheduled", days: [], time: "18:00", seats: "8",
    tariffs: [{ id: "t2", title: "Абонемент", price: "100", unit: "занятие", periodDays: 30 }] },
];
assert.ok(
  getClassScheduleMissingFields(oneScheduledOneUnscheduled, "REGULAR_ACTIVITY", "60")
    .includes("Расписание для каждой группы с тарифами"),
  "A priced unscheduled group must block publication even if another group is scheduled",
);
oneScheduledOneUnscheduled.groups[1]!.days = [3];
assert.ok(
  !getClassScheduleMissingFields(oneScheduledOneUnscheduled, "REGULAR_ACTIVITY", "60")
    .includes("Расписание для каждой группы с тарифами"),
  "Completing the second group's schedule unblocks publication",
);
console.log("All priced groups require schedules before publication");
