"use server";

import { FOREIGN_SESSION_BOOKINGS_MESSAGE } from "@/server/services/events/foreignSessionBookings";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prismaBase, searchIndexer } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth/server";
import { getMyBusiness } from "@/server/business/getMyBusiness";
import { getLocalDateKey, localWallClockToUtc } from "@/lib/date/localDateKey";
import { revalidateEventMutationPaths } from "@/lib/business/eventMutationSideEffects";
import { executeEventSessionChange, EventSessionChangeError } from "@/server/services/events/eventSessionChange.service";
import { getEventRoster } from "@/server/services/business/eventRoster.service";

const rosterSchema = z.object({
  activityId: z.string().min(1).max(128),
  sessionId: z.string().min(1).max(128).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((v) => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v)).optional(),
  page: z.number().int().min(1).max(10000),
});

export async function loadEventRoster(input: z.input<typeof rosterSchema>) {
  const user = await getCurrentUser();
  const business = user && await getMyBusiness(user.id);
  const parsed = rosterSchema.safeParse(input);
  if (!user || !business || !parsed.success) return null;
  return getEventRoster({ ...parsed.data, businessId: business.id, userId: user.id, userRole: user.role });
}

export type SessionChangeState = { message?: string; done?: { sessionId?: string } };

const schema = z.object({
  activityId: z.string().min(1).max(128), sessionId: z.string().min(1).max(128),
  expected: z.string().datetime(), key: z.string().uuid(), kind: z.enum(["CANCEL", "TRANSFER"]),
  confirm: z.literal("on"),
});

export async function changeSession(_: SessionChangeState, form: FormData): Promise<SessionChangeState> {
  const user = await getCurrentUser();
  const business = user && await getMyBusiness(user.id);
  if (!user || !business) return { message: "Войдите как организатор события." };
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { message: "Проверьте данные и подтвердите изменение." };
  const { activityId, sessionId, expected, key, kind } = parsed.data;
  const [day, rawTime, extra] = String(form.get("next") ?? "").split("T");
  const time = extra === undefined ? rawTime?.replace(/^(\d{2}:\d{2}):00(?:\.0+)?$/, "$1") : undefined;
  let action: { kind: "CANCEL" } | { kind: "TRANSFER"; newStartsAt: Date } = { kind: "CANCEL" };
  if (kind === "TRANSFER") {
    if (!day || !/^20\d\d-\d\d-\d\d$/.test(day) || !time || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
      return { message: "Выберите новые дату и время." };
    const newStartsAt = localWallClockToUtc(day, time);
    if (getLocalDateKey(newStartsAt) !== day) return { message: "Проверьте дату." };
    action = { kind, newStartsAt };
  }
  let operation;
  try {
    operation = await executeEventSessionChange(prismaBase, {
      activityId, sessionId, actorUserId: user.id, businessId: business.id, requestKey: key,
      expectedActivityUpdatedAt: new Date(expected), action,
    });
  } catch (error) {
    if (!(error instanceof EventSessionChangeError)) throw error;
    if (error.code === "UNSUPPORTED") return { message: "Проверьте календарь записи и расписание. Должен остаться хотя бы один будущий сеанс." };
    if (error.code === "INVALID_CHANGE") return { message: "Выберите свободное время в будущем." };
    if (error.code === "FOREIGN_SESSION_BOOKINGS") return { message: FOREIGN_SESSION_BOOKINGS_MESSAGE };
    return { message: "Изменение не применено. Обновите расписание и проверьте доступ." };
  }
  await searchIndexer.upsertActivityStrict(activityId);
  await revalidateEventMutationPaths(activityId);
  revalidatePath("/me/bookings");
  revalidatePath("/me/plan");
  return { done: { sessionId: operation.newSessionId ?? undefined } };
}
