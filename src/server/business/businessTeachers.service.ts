import "server-only";

import type { z } from "zod";
import prisma from "@/lib/prisma";
import type { businessTeacherInputSchema } from "@/lib/offers/offerClassContent";

export type BusinessTeacherInput = z.infer<typeof businessTeacherInputSchema>;

/** Предел базы: список целиком уходит в мастер. */
export const MAX_BUSINESS_TEACHERS = 200;

export class BusinessTeacherLimitError extends Error {}

const SELECT = {
  id: true, name: true, role: true, experienceMonths: true, photoUrl: true, directions: true,
} as const;

export function listBusinessTeachers(businessId: string) {
  return prisma.businessTeacher.findMany({
    where: { businessId, archivedAt: null },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    take: MAX_BUSINESS_TEACHERS,
    select: SELECT,
  });
}

export async function createBusinessTeacher(businessId: string, input: BusinessTeacherInput) {
  const count = await prisma.businessTeacher.count({ where: { businessId, archivedAt: null } });
  if (count >= MAX_BUSINESS_TEACHERS) throw new BusinessTeacherLimitError();
  return prisma.businessTeacher.create({ data: { businessId, ...input }, select: SELECT });
}

/** `null` — педагога нет или он принадлежит другому бизнесу. Карточки с его копией не меняются. */
export async function updateBusinessTeacher(businessId: string, id: string, input: BusinessTeacherInput) {
  const { count } = await prisma.businessTeacher.updateMany({
    where: { id, businessId, archivedAt: null },
    data: input,
  });
  return count === 1 ? prisma.businessTeacher.findUnique({ where: { id }, select: SELECT }) : null;
}

export async function archiveBusinessTeacher(businessId: string, id: string): Promise<boolean> {
  const { count } = await prisma.businessTeacher.updateMany({
    where: { id, businessId, archivedAt: null },
    data: { archivedAt: new Date() },
  });
  return count === 1;
}
