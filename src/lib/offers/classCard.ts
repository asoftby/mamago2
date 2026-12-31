/**
 * Карточка занятия для родителя: одна модель для каталога, страницы предложения и мастера.
 * Чистые функции без Prisma и React.
 */
import { formatPrice } from "@/lib/formatters/format-price";
import { CLASS_FEATURES, CLASS_PARENT_PRESENCE_LABELS, classChoiceLabel, type ClassParentPresence } from "./classCatalog";
import {
  classPriceFrom, classTariffLabel, formatClassAges, formatClassDays, formatExperience, isFreeTrial, pluralRu, tariffPriceNumber,
} from "./classDisplay";
import type { ClassTariffKind } from "./offerClassSchedule";
import type { ClassSlot } from "./classUpcoming";

export type ClassLessonFormat = "OFFLINE" | "ONLINE" | "HYBRID";
const FORMAT_LABELS: Record<ClassLessonFormat, string> = { OFFLINE: "Офлайн", ONLINE: "Онлайн", HYBRID: "Офлайн и онлайн" };
const ADULT_AGE_GROUP = "18+";

/** Что происходит по кнопке: заявка, выбор времени, сайт организатора, страница предложения или ничего. */
export type ClassCardAction = "REQUEST" | "SLOTS" | "EXTERNAL" | "PAGE" | "NONE";

export interface ClassCardTariff {
  id: string;
  kind: ClassTariffKind | null;
  label: string;
  price: string;
  freeTrial: boolean;
}

export interface ClassCardTeacher {
  id: string;
  name: string;
  photoUrl: string | null;
  details: string;
}

export interface ClassCardGroup {
  id: string;
  title: string;
  /** «Пн, Ср · 17:00 · 60 минут». */
  schedule: string;
  facts: Array<{ label: string; value: string }>;
  teachers: ClassCardTeacher[];
  tariffs: ClassCardTariff[];
  priceFrom: string;
  ageGroups: string[];
  durationMin: number | null;
  /** Ближайшие занятия; пусто, если расписания нет. */
  upcoming: ClassSlot[];
  /** Группа только для взрослых: ребёнка в заявке не спрашиваем. */
  adultOnly: boolean;
}

export interface ClassCardReviews {
  count: number;
  /** `null`, пока отзывов мало для честной средней оценки. */
  average: number | null;
  items: Array<{ id: string; rating: number; text: string; businessReply: string | null; date: string }>;
}

export interface ClassCard {
  id: string;
  title: string;
  imageUrl: string | null;
  kicker: string;
  place: { name: string; address: string } | null;
  tags: string[];
  description: string;
  groups: ClassCardGroup[];
  priceFrom: string;
  /** One-time activity has published sessions, including elapsed/cancelled ones. */
  hasPublishedSchedule?: boolean;
  action: ClassCardAction;
  externalUrl: string | null;
  /** Есть только у опубликованного занятия с отзывами. */
  reviews?: ClassCardReviews;
}

export interface ClassCardSource {
  id: string;
  productType: string | null;
  title: string;
  imageUrl: string | null;
  sectionLabel: string;
  place: { name: string; address: string } | null;
  description: string;
  format: ClassLessonFormat | null;
  onlinePlatform: string | null;
  languages: readonly string[];
  directions: readonly string[];
  /** Возраст разового занятия: у него нет групп. */
  ageGroups: readonly string[];
  groups: ReadonlyArray<{
    id: string;
    title: string;
    ageGroups: readonly string[];
    format: "OFFLINE" | "ONLINE" | null;
    days: readonly number[];
    time: string;
    durationMin: number | null;
    capacity: number | null;
    period: { from: string | null; to: string | null } | null;
    upcoming?: ClassSlot[];
    tariffs: ReadonlyArray<{
      id: string; kind?: ClassTariffKind | null; title: string; price: string;
      periodDays?: number | null; visitsCount?: number | null;
    }>;
  }>;
  /** Подписи ближайших дат разового занятия. */
  dates: readonly string[];
  /** Те же даты разового занятия для выбора в заявке. */
  upcoming?: ClassSlot[];
  hasPublishedSchedule?: boolean;
  /** Цена разового занятия, если она не лежит в тарифах группы. */
  singlePrice: string;
  teachers: ReadonlyArray<{
    id: string; name: string; role: string | null; experienceMonths: number | null;
    photoUrl: string | null; directions: readonly string[]; groupIds: readonly string[];
  }>;
  whatToBring: string;
  parentPresence: ClassParentPresence | null;
  features: readonly string[];
  action: ClassCardAction;
  externalUrl: string | null;
}

const featureLabel = (value: string) => CLASS_FEATURES.find((item) => item.slug === value)?.label ?? classChoiceLabel(value);
const dayLabel = (value: string) => value.split("-").reverse().join(".");

function periodLabel(period: { from: string | null; to: string | null } | null): string {
  if (!period) return "";
  return [period.from ? `с ${dayLabel(period.from)}` : "", period.to ? `по ${dayLabel(period.to)}` : ""].filter(Boolean).join(" ");
}

function toTeacher(teacher: ClassCardSource["teachers"][number]): ClassCardTeacher {
  return {
    id: teacher.id,
    name: teacher.name.trim(),
    photoUrl: teacher.photoUrl,
    details: [
      teacher.role?.trim(),
      teacher.experienceMonths ? `стаж ${formatExperience(teacher.experienceMonths)}` : "",
      teacher.directions.join(", "),
    ].filter(Boolean).join(" · "),
  };
}

/** Цена как в прайсе: число получает валюту, текст остаётся как ввели. */
export function classTariffPrice(price: string): string {
  const amount = tariffPriceNumber(price);
  return amount === null ? price.trim() : formatPrice(amount);
}

export function buildClassCard(source: ClassCardSource): ClassCard {
  const single = source.productType === "ONE_TIME_ACTIVITY";
  const format = source.format;
  const teachers = source.teachers.filter((teacher) => teacher.name.trim());
  const platform = source.onlinePlatform?.trim();
  const sharedFacts = [
    { label: "Что взять", value: source.whatToBring.trim() },
    { label: "Родитель на занятии", value: source.parentPresence ? CLASS_PARENT_PRESENCE_LABELS[source.parentPresence] : "" },
    { label: "Условия", value: source.features.map(featureLabel).filter(Boolean).join(", ") },
  ];

  const groups = source.groups.map((group, index): ClassCardGroup => {
    const groupFormat = format === "HYBRID" ? group.format : format;
    const priced = group.tariffs.filter((tariff) => tariff.price.trim());
    const schedule = [formatClassDays(group.days), group.time, group.durationMin ? pluralRu(group.durationMin, "минута", "минуты", "минут") : ""]
      .filter(Boolean).join(" · ");
    return {
      id: group.id,
      title: group.title.trim() || (source.groups.length > 1 ? `Группа ${index + 1}` : "Группа"),
      schedule,
      facts: [
        { label: "Возраст", value: formatClassAges(group.ageGroups) },
        { label: "Когда", value: schedule },
        { label: "Период", value: periodLabel(group.period) },
        { label: "Мест в группе", value: group.capacity ? String(group.capacity) : "" },
        {
          label: "Формат",
          value: groupFormat ? [FORMAT_LABELS[groupFormat], groupFormat !== "OFFLINE" ? platform : ""].filter(Boolean).join(", ") : "",
        },
        ...sharedFacts,
      ].filter((fact) => fact.value),
      teachers: teachers.filter((teacher) => teacher.groupIds.includes(group.id)).map(toTeacher),
      tariffs: priced.map((tariff) => ({
        id: tariff.id,
        kind: tariff.kind ?? null,
        label: classTariffLabel(tariff),
        price: classTariffPrice(tariff.price),
        freeTrial: isFreeTrial(tariff),
      })),
      priceFrom: classPriceFrom(priced),
      ageGroups: [...group.ageGroups],
      durationMin: group.durationMin,
      upcoming: group.upcoming ?? [],
      adultOnly: group.ageGroups.length > 0 && group.ageGroups.every((age) => age === ADULT_AGE_GROUP),
    };
  });

  const ages = single ? source.ageGroups : [];
  if (single) {
    groups.push({
      id: "",
      title: "Занятие",
      schedule: source.dates.join(", "),
      facts: [
        { label: "Возраст", value: formatClassAges(ages) },
        { label: "Когда", value: source.dates.join(", ") },
        { label: "Формат", value: format ? [FORMAT_LABELS[format], format !== "OFFLINE" ? platform : ""].filter(Boolean).join(", ") : "" },
        ...sharedFacts,
      ].filter((fact) => fact.value),
      teachers: teachers.map(toTeacher),
      tariffs: [],
      priceFrom: source.singlePrice,
      ageGroups: [...ages],
      durationMin: null,
      upcoming: source.upcoming ?? [],
      adultOnly: ages.length > 0 && ages.every((age) => age === ADULT_AGE_GROUP),
    });
  }

  const allTariffs = source.groups.flatMap((group) => group.tariffs.filter((tariff) => tariff.price.trim()));
  return {
    id: source.id,
    title: source.title.trim(),
    imageUrl: source.imageUrl,
    kicker: [source.sectionLabel, single ? "разовое" : "регулярные"].filter(Boolean).join(" · "),
    place: source.place,
    tags: [
      format && format !== "OFFLINE" ? FORMAT_LABELS[format] : "",
      ...source.languages.map(classChoiceLabel),
      ...source.directions.map(classChoiceLabel),
      ...new Set((single ? [ages] : source.groups.map((group) => group.ageGroups)).map(formatClassAges)),
    ].filter((tag): tag is string => Boolean(tag)),
    description: source.description.trim(),
    groups,
    priceFrom: single ? source.singlePrice : classPriceFrom(allTariffs),
    ...(single ? { hasPublishedSchedule: source.hasPublishedSchedule ?? Boolean(source.upcoming?.length) } : {}),
    action: source.action,
    externalUrl: source.externalUrl,
  };
}

/**
 * Выбор в окне записи: при бесплатном пробном родитель решает, прийти на него или сразу взять
 * платный тариф. Без пробного выбора нет — сразу список тарифов.
 */
export function classTariffChoices<T extends { freeTrial: boolean }>(tariffs: readonly T[]): { trial: T | null; paid: T[] } {
  const trial = tariffs.find((tariff) => tariff.freeTrial) ?? null;
  const paid = tariffs.filter((tariff) => !tariff.freeTrial);
  return { trial: paid.length > 0 ? trial : null, paid: paid.length > 0 ? paid : [...tariffs] };
}

const ONLY_FORMATS: ReadonlySet<string> = new Set(["OFFLINE", "ONLINE", "HYBRID"]);
export const asLessonFormat = (value: string | null | undefined): ClassLessonFormat | null =>
  value && ONLY_FORMATS.has(value) ? (value as ClassLessonFormat) : null;
