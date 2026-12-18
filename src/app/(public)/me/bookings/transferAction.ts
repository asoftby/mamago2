"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { getCurrentUser } from "@/lib/auth/server";
import { prismaBase } from "@/lib/prisma";
import { answerSessionTransfer } from "@/server/services/events/eventSessionConsent.service";
import { EventSessionChangeError } from "@/server/services/events/eventSessionChange.service";

const schema = z.object({
  bookingId: z.string().min(1).max(128), operationId: z.string().min(1).max(128),
  choice: z.enum(["accept", "decline"]),
});
export async function respondToTransfer(_: string, form: FormData) {
  const user = await getCurrentUser();
  const data = schema.safeParse(Object.fromEntries(form));
  if (!user || !data.success) return "Войдите в аккаунт и обновите запись.";
  const { bookingId, operationId, choice } = data.data;
  try {
    await answerSessionTransfer(prismaBase, { bookingId, operationId, userId: user.id, accept: choice === "accept" });
  } catch (error) {
    if (error instanceof EventSessionChangeError && error.code === "INVALID_CHANGE")
      return "Перенос недоступен. Проверьте, нет ли у вас записи на это время и остались ли места. Запись и план не изменились.";
    if (error instanceof EventSessionChangeError || (error instanceof Prisma.PrismaClientKnownRequestError &&
      (error.code === "P2034" || error.code === "P2002" || error.meta?.code === "40001")))
      return "Обновите запись или свяжитесь с организатором.";
    throw error;
  }
  revalidatePath("/me/bookings");
  revalidatePath("/me/plan");
  revalidatePath("/business/bookings");
  return choice === "accept" ? "Время изменено" : "Ответ передан организатору";
}
