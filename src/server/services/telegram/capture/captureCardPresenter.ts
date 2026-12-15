import type { PrismaClient } from "@prisma/client";
import { childScopeFor, activePlanScopeFor } from "@/server/family/familyAccess";
import { findExactScheduleDuplicates, scheduleTarget, usesExactScheduleDedupe } from "./scheduleExactDuplicates";
import { CaptureDraftSchema } from "./captureDraft.schema";
import { renderCaptureCard } from "./captureCard";
import { SCHEDULE_REVISION_RULE } from "./schedulePilot";
import { SAVED_SCHEDULE_RULE } from "./savedScheduleCommand";
import { renderSavedSchedulePreview } from "./savedScheduleMutation.service";

export type CaptureCardChannel = {
  sendMessage(input: {
    chatId: string;
    text: string;
    parseMode?: "HTML";
    replyMarkup?: {
      inline_keyboard: Array<Array<{ text: string; callback_data: string }>>;
    };
  }): Promise<{ message_id: number }>;
  editMessageText(input: {
    chatId: string;
    messageId: number;
    text: string;
    parseMode?: "HTML";
    replyMarkup?: {
      inline_keyboard: Array<Array<{ text: string; callback_data: string }>>;
    };
  }): Promise<void>;
};

export function createCaptureCardPresenter(deps: {
  db: PrismaClient;
  channel: CaptureCardChannel;
}) {
  return {
    async present(inboxItemId: string): Promise<void> {
      const item = await deps.db.inboxItem.findUnique({
        where: { id: inboxItemId },
        select: {
          id: true,
          userId: true,
          status: true,
          telegramChatId: true,
          environment: true,
          draft: true,
          draftVersion: true,
          ruleCodes: true,
          cardMessageId: true,
        },
      });
      if (!item || item.status !== "DRAFT_READY") return;

      const card = await (async () => {
        if (item.ruleCodes.includes(SAVED_SCHEDULE_RULE)) {
          const chatId = item.telegramChatId.toString();
          const connection = await deps.db.telegramConnection.findFirst({
            where: { userId: item.userId, environment: item.environment, telegramChatId: chatId, telegramUserId: chatId, isActive: true },
            select: { id: true },
          });
          return connection ? renderSavedSchedulePreview(item.id, item.draftVersion, item.draft) : null;
        }
        const parsed = CaptureDraftSchema.safeParse(item.draft);
        if (!parsed.success) return null;

        const children = await deps.db.child.findMany({
          where: await childScopeFor(item.userId),
          select: { id: true, name: true },
          orderBy: { createdAt: "asc" },
        });

        const target = scheduleTarget(item.ruleCodes);
        const duplicates = target && usesExactScheduleDedupe(parsed.data, item.ruleCodes)
          ? await findExactScheduleDuplicates(deps.db, await activePlanScopeFor(item.userId), parsed.data.entries, target, item.userId)
          : undefined;
        return renderCaptureCard(
          item.id,
          parsed.data,
          item.ruleCodes,
          new Map(children.map((child) => [child.id, child.name?.trim() || "Ребёнок"])),
          item.ruleCodes.includes(SCHEDULE_REVISION_RULE) ? item.draftVersion : undefined,
          duplicates,
        );
      })();
      if (!card) return;

      const chatId = item.telegramChatId.toString();

      // -1 reserves a pending status send; it is never a real Telegram message.
      if (item.cardMessageId !== null && item.cardMessageId > 0) {
        try {
          await deps.channel.editMessageText({
            chatId,
            messageId: item.cardMessageId,
            text: card.text,
        ...(card.parseMode ? { parseMode: card.parseMode } : {}),
            replyMarkup: card.replyMarkup,
          });
          return;
        } catch {
          // The progress status may have been deleted or become uneditable.
          // Never leave the user with a permanently pending status.
          console.error("[telegram:capture] code=PREVIEW_EDIT_FAILED");
        }
      }

      const sent = await deps.channel.sendMessage({
        chatId,
        text: card.text,
            ...(card.parseMode ? { parseMode: card.parseMode } : {}),
        replyMarkup: card.replyMarkup,
      });

      await deps.db.inboxItem.updateMany({
        where: {
          id: item.id,
          status: "DRAFT_READY",
          cardMessageId: item.cardMessageId,
        },
        data: { cardMessageId: sent.message_id },
      });
    },
  };
}

export type CaptureCardPresenter = ReturnType<
  typeof createCaptureCardPresenter
>;
