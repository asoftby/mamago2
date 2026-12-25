"use server";

import { FOREIGN_SESSION_BOOKINGS_MESSAGE } from "@/server/services/events/foreignSessionBookings";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prismaBase, searchIndexer } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth/server";
import { getMyBusiness } from "@/server/business/getMyBusiness";
import { getLocalDateKey, localWallClockToUtc } from "@/lib/date/localDateKey";
import { revalidateEventMutationPaths } from "@/lib/business/eventMutationSideEffects";
import { executeEventSessionChange, EventSessionChangeError } from "@/server/services/events/eventSessionChange.service";

const schema = z.object({
  activityId: z.string().min(1).max(128), sessionId: z.string().min(1).max(128),
  expected: z.string().datetime(), key: z.string().uuid(), kind: z.enum(["CANCEL", "TRANSFER"]),
  confirm: z.literal("on"),
});

export async function changeSession(_: string, form: FormData) {
  const user = await getCurrentUser();
  const business = user && await getMyBusiness(user.id);
  if (!user || !business) return "Войдите как организатор события.";
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return "Проверьте данные и подтвердите изменение.";
  const { activityId, sessionId, expected, key, kind } = parsed.data;
  const [day, rawTime, extra] = String(form.get("next") ?? "").split("T");
  const time = extra === undefined ? rawTime?.replace(/^(\d{2}:\d{2}):00(?:\.0+)?$/, "$1") : undefined;
  let action: { kind: "CANCEL" } | { kind: "TRANSFER"; newStartsAt: Date } = { kind: "CANCEL" };
  if (kind === "TRANSFER") {
    if (!day || !/^20\d\d-\d\d-\d\d$/.test(day) || !time || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
      return "Выберите новые дату и время.";
    const newStartsAt = localWallClockToUtc(day, time);
    if (getLocalDateKey(newStartsAt) !== day) return "Проверьте дату.";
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
    if (error.code === "UNSUPPORTED") return "Проверьте календарь записи и расписание. Должен остаться хотя бы один будущий сеанс.";
    if (error.code === "INVALID_CHANGE") return "Выберите свободное время в будущем.";
    if (error.code === "FOREIGN_SESSION_BOOKINGS") return FOREIGN_SESSION_BOOKINGS_MESSAGE;
    return "Изменение не применено. Обновите расписание и проверьте доступ.";
  }
  await searchIndexer.upsertActivityStrict(activityId);
  await revalidateEventMutationPaths(activityId);
  revalidatePath("/me/bookings");
  revalidatePath("/me/plan");
  redirect("/business/events/" + encodeURIComponent(activityId) + "/participants" +
    (operation.newSessionId ? "?sessionId=" + encodeURIComponent(operation.newSessionId) : ""));
}
