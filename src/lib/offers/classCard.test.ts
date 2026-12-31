import assert from "node:assert/strict";
import test from "node:test";
import { classesFacets, filterClasses, NO_CLASSES_FILTERS, parseClassesFilters } from "@/server/discovery/classesFilters";
import { buildClassCard, classTariffChoices, type ClassCardSource } from "./classCard";

const source: ClassCardSource = {
  id: "o1", productType: "REGULAR_ACTIVITY", title: "Английский", imageUrl: null, sectionLabel: "Языки",
  place: { name: "Студия", address: "ул. Ленина, 1" }, description: "", format: "OFFLINE", onlinePlatform: null,
  languages: [], directions: [], ageGroups: [], dates: [], singlePrice: "", whatToBring: "", parentPresence: null,
  features: [], action: "REQUEST", externalUrl: null,
  groups: [
    {
      id: "g1", title: "Малыши", ageGroups: ["3-5"], format: "OFFLINE", days: [1, 3], time: "17:00", durationMin: 60, capacity: 8, period: null,
      tariffs: [
        { id: "t0", kind: "TRIAL", title: "Пробное", price: "0" },
        { id: "t1", kind: "PASS", title: "Абонемент", price: "120", visitsCount: 8, periodDays: 30 },
        { id: "t2", kind: "SINGLE", title: "Разовое", price: "20" },
      ],
    },
    { id: "g2", title: "Взрослые", ageGroups: ["18+"], format: "ONLINE", days: [2], time: "19:00", durationMin: 90, capacity: null, period: null, tariffs: [] },
  ],
  teachers: [
    { id: "a", name: "Анна", role: "Педагог", experienceMonths: 24, photoUrl: null, directions: [], groupIds: ["g1"] },
    { id: "b", name: "Олег", role: null, experienceMonths: null, photoUrl: null, directions: [], groupIds: ["g2"] },
  ],
};

test("у каждой группы свои педагоги, тарифы и признак «для взрослых»", () => {
  const card = buildClassCard(source);
  assert.deepEqual(card.groups.map((group) => group.teachers.map((teacher) => teacher.id)), [["a"], ["b"]]);
  assert.deepEqual(card.groups.map((group) => group.adultOnly), [false, true]);
  assert.match(card.groups[0].schedule, /17:00/);
  assert.equal(card.groups[0].tariffs.length, 3);
  assert.ok(card.groups[0].facts.some((fact) => fact.value.includes("8")), "вместимость группы видна");
});

test("бесплатное пробное предлагается отдельно от платных тарифов", () => {
  const { trial, paid } = classTariffChoices(buildClassCard(source).groups[0].tariffs);
  assert.equal(trial?.id, "t0");
  assert.deepEqual(paid.map((tariff) => tariff.id), ["t1", "t2"]);
});

test("разовое занятие показывается одной группой без идентификатора", () => {
  const card = buildClassCard({ ...source, productType: "ONE_TIME_ACTIVITY", groups: [], ageGroups: ["3-5"], dates: ["01.02 в 10:00"], upcoming: [{ date: "2027-02-01", time: "10:00" }], singlePrice: "15" });
  assert.equal(card.groups.length, 1);
  assert.equal(card.groups[0].id, "");
  assert.deepEqual(card.groups[0].upcoming, [{ date: "2027-02-01", time: "10:00" }]);
});

test("фильтры: старые занятия офлайн, смешанные подходят под оба формата", () => {
  const offers = [
    { id: "old", classFormat: null, classLanguages: [], classDirections: [] },
    { id: "online", classFormat: "ONLINE" as const, classLanguages: ["english"], classDirections: [] },
    { id: "mix", classFormat: "HYBRID" as const, classLanguages: ["english"], classDirections: [] },
  ];
  const ids = (filters: Parameters<typeof filterClasses>[1]) => filterClasses(offers, filters).map((offer) => offer.id);
  assert.deepEqual(ids(NO_CLASSES_FILTERS), ["old", "online", "mix"]);
  assert.deepEqual(ids({ ...NO_CLASSES_FILTERS, format: "OFFLINE" }), ["old", "mix"]);
  assert.deepEqual(ids({ ...NO_CLASSES_FILTERS, format: "ONLINE" }), ["online", "mix"]);
  assert.deepEqual(classesFacets(offers, null), { formats: ["OFFLINE", "ONLINE"], languages: [], directions: [] });
  assert.deepEqual(classesFacets(offers, "languages").languages, ["english"]);
  assert.deepEqual(classesFacets([offers[0]], null).formats, []);
});

test("неизвестные значения фильтров из адреса игнорируются", () => {
  assert.deepEqual(parseClassesFilters(new URLSearchParams("lang=english&dir=nope"), null), { format: null, language: "english", direction: null });
});
