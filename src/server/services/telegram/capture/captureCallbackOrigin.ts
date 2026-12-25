import type { PrismaClient, TelegramEnvironment } from "@prisma/client";
import type { PlanOwner } from "@/server/services/planOwner";
import type { DecodedCallback } from "./callbackCodec";
import type { ParsedCallback } from "./telegramUpdateParser";

/** Origin fence for the schedule pilot's existing card actions. Actual
 * mutations additionally compare draftVersion in their own CAS. */
export async function matchesPilotCallbackOrigin(
  db: Pick<PrismaClient, "inboxItem">, owner: PlanOwner, environment: TelegramEnvironment,
  parsed: ParsedCallback, decoded: Exclude<DecodedCallback, { kind: "requirement_done" }>, now = new Date(),
): Promise<boolean> {
  if (parsed.chatId == null || parsed.chatId <= 0 || parsed.fromUserId !== parsed.chatId ||
      parsed.messageId == null || parsed.messageId <= 0) return false;
  return Boolean(await db.inboxItem.findFirst({
    where: {
      id: decoded.inboxItemId, userId: owner.userId, environment,
      telegramChatId: BigInt(parsed.chatId), cardMessageId: parsed.messageId,
      status: "DRAFT_READY", purgeAfter: { gt: now },
      ...(decoded.revision === undefined ? {} : { draftVersion: decoded.revision }),
    },
    select: { id: true },
  }));
}
