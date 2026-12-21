/**
 * Контент занятия: формат, языки, направления, возраст и формат групп, педагоги.
 *
 * Отделён от расписания намеренно. Расписание и цены опубликованного предложения меняются сразу,
 * а эти данные лежат в колонках `Offer`, поэтому проходят модерацию вместе с карточкой
 * (см. `offerPublishedEditGate.ts`) и попадают в `OfferRevision` без отдельного обработчика.
 */
import { AgePolicy, Prisma, type ActivityFormat } from "@prisma/client";
import { z } from "zod";
import { AGE_GROUPS, convertAgeGroupsToRange } from "@/features/filters/age/ageGroups";
import { offerIsClass } from "./offerClassSchedule";

export const MAX_CLASS_TEACHERS = 20;
/** Своё значение вместо справочника: `own:Текст`. В фильтры не попадает. */
export const OWN_VALUE_PREFIX = "own:";

const ADULT_AGE_GROUP = "18+";
const AGE_GROUP_VALUES: ReadonlySet<string> = new Set(AGE_GROUPS.map((group) => group.value));

const ageGroupsSchema = z
  .array(z.string().refine((value) => AGE_GROUP_VALUES.has(value), "Неизвестный возраст"))
  .max(AGE_GROUPS.length)
  .transform((values) => AGE_GROUPS.map((group) => group.value).filter((value) => values.includes(value)));

const choiceSchema = z
  .string()
  .trim()
  .max(80)
  .regex(/^(?:[a-z0-9]+(?:-[a-z0-9]+)*|own:\S.*)$/u, "Некорректное значение");
const choicesSchema = z.array(choiceSchema).max(12).transform((values) => [...new Set(values)]);

/** Фото: файл из нашего хранилища (`/uploads/…`) или https-ссылка. */
const photoUrlSchema = z.string().trim().max(2048).regex(/^(?:https?:\/\/|\/(?!\/))\S+$/, "Некорректная ссылка на фото");

/** Общие поля педагога для копии в предложении и базы бизнеса. Стаж хранится в месяцах. */
const teacherFields = {
  role: z.string().trim().max(120).nullable().default(null),
  experienceMonths: z.number().int().min(0).max(840).nullable().default(null),
  photoUrl: photoUrlSchema.nullable().default(null),
  directions: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
};

/** Педагог из общей базы бизнеса. */
export const businessTeacherInputSchema = z.object({ name: z.string().trim().min(1).max(120), ...teacherFields }).strict();

/** Копия педагога в предложении: имя может быть пустым, пока это черновик. */
export const classTeacherSchema = z.object({
  id: z.string().min(1).max(128),
  /** `BusinessTeacher.id`, если педагог взят из базы. */
  teacherId: z.string().min(1).max(128).nullable().default(null),
  name: z.string().trim().max(120),
  ...teacherFields,
  groupIds: z.array(z.string().min(1).max(128)).max(30).default([]),
});
export type ClassTeacher = z.infer<typeof classTeacherSchema>;

export const classGroupProfileSchema = z.object({
  /** `OfferClassGroup.id` — тот же id, что у группы в расписании. */
  id: z.string().min(1).max(128),
  ageGroups: ageGroupsSchema.default([]),
  /** Нужен, только если занятия идут и офлайн, и онлайн. */
  format: z.enum(["OFFLINE", "ONLINE"]).nullable().default(null),
});
export type ClassGroupProfile = z.infer<typeof classGroupProfileSchema>;

const uniqueIds = (items: ReadonlyArray<{ id: string }>) => new Set(items.map((item) => item.id)).size === items.length;

export const classContentInputSchema = z
  .object({
    format: z.enum(["OFFLINE", "ONLINE", "HYBRID"]).nullable().optional(),
    onlinePlatform: z.string().trim().max(80).nullable().optional(),
    languages: choicesSchema.optional(),
    directions: choicesSchema.optional(),
    groups: z.array(classGroupProfileSchema).max(30).refine(uniqueIds, "ID группы должен быть уникальным").optional(),
    /** Возраст разового занятия: у него нет групп. */
    ageGroups: ageGroupsSchema.optional(),
    teachers: z.array(classTeacherSchema).max(MAX_CLASS_TEACHERS).refine(uniqueIds, "ID педагога должен быть уникальным").optional(),
  })
  .strict();
export type ClassContentInput = z.infer<typeof classContentInputSchema>;

/** Общий возраст предложения по выбранным группам: на нём работают текущие фильтры и подбор. */
export function ageColumnsFromGroups(ageGroups: readonly string[]): {
  agePolicy: AgePolicy;
  ageMinMonths: number | null;
  ageMaxMonths: number | null;
} | null {
  const range = convertAgeGroupsToRange([...ageGroups]);
  if (!range) return null;
  if (ageGroups.every((value) => value === ADULT_AGE_GROUP)) {
    return { agePolicy: AgePolicy.ADULT_ONLY, ageMinMonths: null, ageMaxMonths: null };
  }
  return { agePolicy: AgePolicy.SPECIFIC, ageMinMonths: range.minMonths, ageMaxMonths: range.maxMonths };
}

export type ClassContentColumns = {
  classFormat?: ActivityFormat | null;
  classOnlinePlatform?: string | null;
  classLanguages?: string[];
  classDirections?: string[];
  classAgeGroups?: string[];
  classGroupProfiles?: Prisma.InputJsonValue | typeof Prisma.DbNull;
  classTeachers?: Prisma.InputJsonValue | typeof Prisma.DbNull;
  agePolicy?: AgePolicy;
  ageMinMonths?: number | null;
  ageMaxMonths?: number | null;
};

const jsonList = (items: readonly unknown[]) =>
  items.length > 0 ? (items as unknown as Prisma.InputJsonValue) : Prisma.DbNull;

/**
 * Поля запроса → колонки `Offer`. Поле, которого в запросе нет, не меняется: старый мастер, который
 * этих данных не знает, их не стирает. Без выбранных возрастов общий возраст предложения не трогаем.
 */
export function classContentOfferColumns(
  input: ClassContentInput | undefined,
  productType: string | null | undefined,
): ClassContentColumns {
  if (!input || !offerIsClass(productType)) return {};
  const columns: ClassContentColumns = {};
  if (input.format !== undefined) columns.classFormat = input.format;
  if (input.onlinePlatform !== undefined) columns.classOnlinePlatform = input.onlinePlatform || null;
  if (input.languages !== undefined) columns.classLanguages = input.languages;
  if (input.directions !== undefined) columns.classDirections = input.directions;
  if (input.teachers !== undefined) columns.classTeachers = jsonList(input.teachers);
  if (input.groups !== undefined) columns.classGroupProfiles = jsonList(input.groups);

  const selected = input.groups?.flatMap((group) => group.ageGroups) ?? input.ageGroups;
  if (selected !== undefined) {
    const ageGroups = AGE_GROUPS.map((group) => group.value).filter((value) => selected.includes(value));
    columns.classAgeGroups = ageGroups;
    Object.assign(columns, ageColumnsFromGroups(ageGroups) ?? {});
  }
  return columns;
}

/** Чтение JSON-колонок: повреждённая запись пропускается, остальные остаются. */
function readList<T>(value: unknown, schema: z.ZodType<T>): T[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const parsed = schema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
}

export function readClassTeachers(value: unknown): ClassTeacher[] {
  return readList(value, classTeacherSchema as unknown as z.ZodType<ClassTeacher>);
}

export function readClassGroupProfiles(value: unknown): ClassGroupProfile[] {
  return readList(value, classGroupProfileSchema as unknown as z.ZodType<ClassGroupProfile>);
}
