/**
 * Данные занятия в форме мастера и проверки обязательных полей. Без UI: проверяется обычным node-тестом.
 */
import { offerMayOmitPlace } from "@/lib/offers/offerPlaceRequirement";
import { AgePolicy } from "@prisma/client";
import { CLASS_DIRECTIONS, CLASS_SECTIONS, isOwnValue, ownValueText, type ClassParentPresence } from "@/lib/offers/classCatalog";
import { tariffPriceNumber } from "@/lib/offers/classDisplay";
import type { ClassContentInput, ClassGroupProfile, ClassTeacher } from "@/lib/offers/offerClassContent";
import {
  newClassScheduleId,
  offerIsClass,
  parseClassDurationMinutes,
  type ClassSessionGroup,
  type ClassTariffKind,
} from "@/lib/offers/offerClassSchedule";
import { getScheduleMissingFields } from "@/lib/offers/offerSchedule";
import { getRichTextLength } from "@/lib/richtext/utils";
import { isOfferContactsComplete } from "./contacts";
import type { OfferFormData, OfferWizardStepKey } from "./types";

export type ClassLessonFormat = "OFFLINE" | "ONLINE" | "HYBRID";
export type ClassTariff = NonNullable<ClassSessionGroup["tariffs"]>[number];

export type ClassTeacherForm = Omit<ClassTeacher, "role" | "experienceMonths"> & {
  role: string;
  /** Как ввели: годы «8» или «2,5» (2 года 5 месяцев), либо число месяцев. */
  experience: string;
  experienceUnit: "years" | "months";
};

/** Проходит модерацию вместе с карточкой (колонки `Offer.class*`). */
export interface ClassContentForm {
  format: ClassLessonFormat;
  onlinePlatform: string | null;
  languages: string[];
  directions: string[];
  groups: ClassGroupProfile[];
  /** Возраст разового занятия: у него нет групп. */
  ageGroups: string[];
  teachers: ClassTeacherForm[];
}

/** Хранится в `Offer.details`. */
export interface ClassConditionsForm {
  /** Текст своего раздела; `null` — раздел выбран из справочника. */
  ownSection: string | null;
  parentPresence: ClassParentPresence | null;
  whatToBring: string;
  features: string[];
}

export function defaultClassContent(): ClassContentForm {
  return { format: "OFFLINE", onlinePlatform: null, languages: [], directions: [], groups: [], ageGroups: [], teachers: [] };
}

export function defaultClassConditions(): ClassConditionsForm {
  return { ownSection: null, parentPresence: null, whatToBring: "", features: [] };
}

// ── группы и тарифы ─────────────────────────────────────────────────────────

const TARIFF_PRESETS: Record<ClassTariffKind, Pick<ClassTariff, "title" | "unit" | "periodDays" | "visitsCount">> = {
  SINGLE: { title: "Разовое занятие", unit: "занятие", periodDays: null, visitsCount: 1 },
  PASS: { title: "Абонемент", unit: "абонемент", periodDays: 30, visitsCount: 8 },
  TRIAL: { title: "Пробное занятие", unit: "занятие", periodDays: null, visitsCount: 1 },
};

export function tariffOfKind(kind: ClassTariffKind, base?: Pick<ClassTariff, "id" | "price">): ClassTariff {
  return { id: base?.id ?? newClassScheduleId(), price: base?.price ?? "", kind, ...TARIFF_PRESETS[kind] };
}

export function starterClassGroup(): ClassSessionGroup {
  return { id: newClassScheduleId(), title: "", days: [], time: "17:00", seats: "10", durationMin: 60, period: null, tariffs: [tariffOfKind("SINGLE")] };
}

export const groupName = (group: Pick<ClassSessionGroup, "title">, index: number) => group.title?.trim() || `Группа ${index + 1}`;

export function groupProfile(content: ClassContentForm, groupId: string): ClassGroupProfile {
  return content.groups.find((item) => item.id === groupId) ?? { id: groupId, ageGroups: [], format: null };
}

export function patchGroupProfile(content: ClassContentForm, groupId: string, patch: Partial<ClassGroupProfile>): ClassContentForm {
  const next = { ...groupProfile(content, groupId), ...patch };
  const exists = content.groups.some((item) => item.id === groupId);
  return { ...content, groups: exists ? content.groups.map((item) => (item.id === groupId ? next : item)) : [...content.groups, next] };
}

/** Общая длительность предложения = длительность первой группы: её читают старые экраны и API. */
export function withClassGroups(data: OfferFormData, groups: ClassSessionGroup[]): Partial<OfferFormData> {
  const first = groups[0]?.durationMin;
  return {
    schedule: { ...data.schedule, classSchedule: { ...data.schedule.classSchedule, groups } },
    ...(first ? { classDuration: `${first} минут` } : {}),
  };
}

export const groupDuration = (data: OfferFormData, group: ClassSessionGroup) =>
  group.durationMin ?? parseClassDurationMinutes(data.classDuration);

/** Новая группа копирует открытую: возраст, формат, расписание, тарифы и педагогов. ID — свои. */
export function copyClassGroup(data: OfferFormData, sourceId: string | null): { id: string; patch: Partial<OfferFormData> } {
  const groups = data.schedule.classSchedule.groups;
  const source = groups.find((group) => group.id === sourceId);
  const group = source
    ? {
        ...source,
        id: newClassScheduleId(),
        title: "",
        tariffs: (source.tariffs ?? []).map((tariff) => ({ ...tariff, id: newClassScheduleId() })),
      }
    : starterClassGroup();
  const content = data.classContent;
  return {
    id: group.id,
    patch: {
      ...withClassGroups(data, [...groups, group]),
      classContent: {
        ...content,
        groups: source
          ? [...content.groups, { ...groupProfile(content, source.id), id: group.id }]
          : content.groups,
        teachers: source
          ? content.teachers.map((teacher) => teacher.groupIds.includes(source.id)
            ? { ...teacher, groupIds: [...teacher.groupIds, group.id] } : teacher)
          : content.teachers,
      },
    },
  };
}

export function removeClassGroup(data: OfferFormData, groupId: string): Partial<OfferFormData> {
  return {
    ...withClassGroups(data, data.schedule.classSchedule.groups.filter((group) => group.id !== groupId)),
    classContent: {
      ...data.classContent,
      groups: data.classContent.groups.filter((group) => group.id !== groupId),
      teachers: data.classContent.teachers.map((teacher) => ({
        ...teacher, groupIds: teacher.groupIds.filter((id) => id !== groupId),
      })),
    },
  };
}

// ── раздел ──────────────────────────────────────────────────────────────────

/** Slug раздела; `own` — свой раздел, `null` — не выбран или старая категория вне списка. */
export function classSection(data: Pick<OfferFormData, "classConditions" | "classChipSlugs">): string | null {
  if (data.classConditions.ownSection !== null) return "own";
  return CLASS_SECTIONS.find((section) => data.classChipSlugs.includes(section.slug))?.slug ?? null;
}

export function classSectionLabel(data: Pick<OfferFormData, "classConditions" | "classChipSlugs">): string {
  if (data.classConditions.ownSection !== null) return data.classConditions.ownSection.trim();
  return CLASS_SECTIONS.find((section) => section.slug === classSection(data))?.label ?? "";
}

// ── педагоги ────────────────────────────────────────────────────────────────

/** «2,5» в годах — это 2 года 5 месяцев. `null` — пусто или не число. */
export function experienceToMonths(value: string, unit: ClassTeacherForm["experienceUnit"]): number | null {
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const months = unit === "months" ? Number(match[1]) : Number(match[1]) * 12 + Number(match[2] ?? 0);
  return months > 0 && months <= 840 ? months : null;
}

export function experienceFromMonths(months: number | null): Pick<ClassTeacherForm, "experience" | "experienceUnit"> {
  if (!months) return { experience: "", experienceUnit: "years" };
  if (months < 12) return { experience: String(months), experienceUnit: "months" };
  const rest = months % 12;
  return { experience: `${Math.floor(months / 12)}${rest ? `,${rest}` : ""}`, experienceUnit: "years" };
}

export function emptyTeacher(): ClassTeacherForm {
  return { id: newClassScheduleId(), teacherId: null, name: "", role: "", experience: "", experienceUnit: "years", photoUrl: null, directions: [], groupIds: [] };
}

/** Общие поля педагога для базы бизнеса и копии в предложении. */
export function teacherFields(teacher: ClassTeacherForm) {
  return {
    name: teacher.name.trim(),
    role: teacher.role.trim() || null,
    experienceMonths: experienceToMonths(teacher.experience, teacher.experienceUnit),
    photoUrl: teacher.photoUrl,
    directions: teacher.directions.map((item) => item.trim()).filter(Boolean),
  };
}

// ── форма → API ─────────────────────────────────────────────────────────────

/** Свой вариант без текста — незаконченный ввод, в запрос не идёт. */
const filledChoices = (values: string[]) =>
  values.filter((value) => !isOwnValue(value) || ownValueText(value).trim())
    .map((value) => (isOwnValue(value) ? `own:${ownValueText(value).trim()}` : value));

/** Языки и направления есть только у своих разделов: смена раздела не оставляет чужих значений. */
export function buildClassContentInput(data: OfferFormData): ClassContentInput | undefined {
  if (!offerIsClass(data.productType)) return undefined;
  const content = data.classContent;
  const section = classSection(data);
  const regular = data.productType === "REGULAR_ACTIVITY";
  const groupIds = data.schedule.classSchedule.groups.map((group) => group.id);
  return {
    format: content.format,
    onlinePlatform: content.format === "OFFLINE" ? null : content.onlinePlatform,
    languages: section === "languages" ? filledChoices(content.languages) : [],
    directions: section && CLASS_DIRECTIONS[section] ? filledChoices(content.directions) : [],
    groups: regular
      ? groupIds.map((id) => {
          const profile = groupProfile(content, id);
          return { ...profile, format: content.format === "HYBRID" ? profile.format : null };
        })
      : [],
    ...(regular ? {} : { ageGroups: content.ageGroups }),
    teachers: content.teachers
      .filter((teacher) => teacher.name.trim())
      .map((teacher) => ({
        id: teacher.id,
        teacherId: teacher.teacherId,
        ...teacherFields(teacher),
        groupIds: regular ? teacher.groupIds.filter((id) => groupIds.includes(id)) : [],
      })),
  };
}

// ── проверки ────────────────────────────────────────────────────────────────

export interface ClassCheck {
  step: OfferWizardStepKey;
  label: string;
  ok: boolean;
}

/** Занятие только онлайн можно публиковать без места. */
export function classMayOmitPlace(data: Pick<OfferFormData, "productType" | "classContent">): boolean {
  return offerMayOmitPlace({ productType: data.productType, classFormat: data.classContent.format });
}

/** Обязательные поля занятия по шагам: по ним считаются процент, список «не заполнено» и отправка. */
export function getClassChecks(data: OfferFormData): ClassCheck[] {
  const checks: ClassCheck[] = [];
  const add = (step: OfferWizardStepKey, label: string, ok: boolean) => checks.push({ step, label, ok });
  const { classContent: content, classConditions: conditions } = data;
  const section = classSection(data);
  const online = content.format !== "OFFLINE";
  const complete = (values: string[]) =>
    values.length > 0 && values.every((value) => !isOwnValue(value) || Boolean(ownValueText(value).trim()));

  // Старая категория вне нового списка остаётся рабочей.
  add("type", conditions.ownSection !== null ? "Свой раздел" : "Раздел занятий",
    conditions.ownSection !== null ? Boolean(conditions.ownSection.trim()) : data.categoryIds.length > 0);
  if (section === "languages") add("type", "Язык", complete(content.languages));
  if (section && CLASS_DIRECTIONS[section]) add("type", "Направление", complete(content.directions));

  add("about", "Место", Boolean(data.placeId) || classMayOmitPlace(data));
  if (online) add("about", "Платформа для онлайн-занятий", Boolean(content.onlinePlatform));
  add("about", "Название от 3 символов", data.title.trim().length >= 3);
  add("about", "Описание от 20 символов", getRichTextLength(data.description || "") >= 20);
  add("about", "Краткое описание от 10 до 120 символов",
    data.shortDescription.trim().length >= 10 && data.shortDescription.length <= 120);
  add("about", "Фото обложки", Boolean(data.coverImage));

  if (data.productType === "REGULAR_ACTIVITY") {
    const groups = data.schedule.classSchedule.groups;
    if (groups.length === 0) add("services", "Хотя бы одна группа", false);
    groups.forEach((group, index) => {
      const name = groupName(group, index);
      const profile = groupProfile(content, group.id);
      const tariffs = group.tariffs ?? [];
      const duration = groupDuration(data, group);
      const start = /^(\d{2}):(\d{2})$/.exec(group.time);
      add("services", `Возраст группы «${name}»`, profile.ageGroups.length > 0);
      if (content.format === "HYBRID") add("services", `Как занимается группа «${name}»`, profile.format !== null);
      add("services", `Цены группы «${name}»`,
        tariffs.length > 0 && tariffs.every((tariff) => tariff.title.trim() && tariffPriceNumber(tariff.price) !== null));
      add("services", `Дни группы «${name}»`, group.days.length > 0);
      add("services", `Начало и длительность группы «${name}»`,
        Boolean(start && duration && Number(start[1]) * 60 + Number(start[2]) + duration <= 1440));
    });
  } else {
    add("services", "Возраст", content.ageGroups.length > 0);
    add("services", "Цена", data.pricingMode === "single"
      ? data.singlePrice.trim() !== ""
      : data.pricingOptions.length > 0 && data.pricingOptions.every((item) => item.title.trim() && item.price.trim()));
    add("services", "Дата и время", data.schedule.classSchedule.dates.some((item) => item.date && item.time));
    add("services", "Длительность", parseClassDurationMinutes(data.classDuration) !== null);
  }
  const booking = getScheduleMissingFields(data.schedule, data.productType)
    .filter((field) => field === "Способ записи" || field === "Ссылка для записи");
  add("schedule", booking[0] ?? "Способ записи", booking.length === 0);
  add("schedule", "Контакты без ошибок", isOfferContactsComplete(data) || !data.placeId);
  return checks;
}

/** Старое предложение без возраста по группам: берём общий возраст, чтобы его не вводили заново. */
export function legacyClassAges(ageGroups: string[], agePolicy: AgePolicy): string[] {
  return agePolicy === AgePolicy.ADULT_ONLY ? ["18+"] : ageGroups;
}
