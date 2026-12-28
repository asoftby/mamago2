import { z } from "zod";

/** Кого записывают на занятие. */
export const CLASS_AUDIENCES = ["ALL", "CHILDREN"] as const;
export type ClassAudience = (typeof CLASS_AUDIENCES)[number];
export const CLASS_AUDIENCE_LABELS: Record<ClassAudience, string> = { ALL: "Дети и взрослые", CHILDREN: "Только дети" };

export const TEACHERS_LIMIT = 10;
export const teacherSchema = z.object({ name: z.string().max(80), about: z.string().max(160) });
export type Teacher = z.infer<typeof teacherSchema>;

/** Только заполненные: черновая пустая строка в карточку не попадает. */
export function namedTeachers(value: unknown): Teacher[] {
  const parsed = z.array(teacherSchema).safeParse(value);
  return parsed.success ? parsed.data.filter((t) => t.name.trim()).slice(0, TEACHERS_LIMIT) : [];
}
