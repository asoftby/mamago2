import "server-only";

import type { TelegramEnvironment } from "@prisma/client";
import { createOpenRouterClient, readCaptureModelConfig, readCaptureProviderPolicy } from "@/lib/ai/openrouterClient";
import { prismaBase } from "@/lib/prisma";
import { findCityBySlug } from "@/server/geo/findCityBySlug";
import { getPublicPublishedPlaceWhere } from "@/server/public/publicContentVisibility";
import { getTelegramConfig } from "@/server/config/telegram.config";
import type { PlanOwner } from "@/server/services/planOwner";
import type { DecodedCallback } from "./callbackCodec";
import type { ParsedCallback } from "./telegramUpdateParser";
import { createCaptureCardPresenter } from "./captureCardPresenter";
import { createCaptureCallbackService } from "./captureCallback.service";
import { createCaptureEditService, type CaptureEditIntakeResult } from "./captureEdit.service";
import {
  findTelegramConnectionByChatIdForCurrentEnvironment,
  touchTelegramConnectionByChatIdForCurrentEnvironment,
} from "@/server/services/telegram/telegramConnection.service";
import { TelegramChannel } from "../TelegramChannel";
import { CAPTURE_ALLOWLIST_ENV, isSchedulePilotUser, parseCaptureAccess, type CaptureAccess } from "./captureAllowlist";
import { createCaptureInboxProcessor } from "./captureProcessor";
import type { InboxProcessor } from "./inboxProcessor";
import { createInboxIntake, type IntakeNotifier, type IntakeResult } from "./inboxIntake.service";
import { getTelegramCaptureClient } from "./telegramCaptureClient";
import type { ParsedCapture } from "./telegramUpdateParser";
import { CAPTURE_PROCESSING_REPLIES } from "./captureReplies";
import { readPilotSchedule } from "./scheduleRead";
import { isSavedScheduleCommand } from "./savedScheduleCommand";
import { finishSavedScheduleMutation } from "./savedScheduleMutation.service";
import { matchesPilotCallbackOrigin } from "./captureCallbackOrigin";
import { trackUserEvent } from "@/server/services/analytics/AnalyticsEventService";
import { pendingClarification } from "./schedulePilot";

/** Everything the webhook needs for the capture path; injectable in tests. */
export type CaptureRoutingDeps = {
  getCaptureAccess: () => CaptureAccess;
  findActiveConnection: (chatId: string) => Promise<{ userId: string } | null>;
  touchConnection: (chatId: string) => Promise<void>;
  getEnvironment: () => TelegramEnvironment;
  tryEdit: (owner: PlanOwner, environment: TelegramEnvironment, capture: ParsedCapture) => Promise<CaptureEditIntakeResult | null>;
  receive: (owner: PlanOwner, environment: TelegramEnvironment, capture: ParsedCapture) => Promise<IntakeResult>;
  handleCallback: (owner: PlanOwner, callback: ParsedCallback, decoded: DecodedCallback) => Promise<void>;
  acknowledgeCallback: (callbackQueryId: string) => Promise<void>;
};

function createNotifier(): IntakeNotifier {
  return {
    async reply(chatId, text) {
      try {
        await new TelegramChannel().sendMessage({ chatId: String(chatId), text });
      } catch {
        console.error("[telegram:capture] code=REPLY_FAILED");
      }
    },
    async typing(chatId) {
      await getTelegramCaptureClient().sendChatAction(chatId, "typing");
    },
    async progress(chatId, partKind) {
      try {
        const sent = await new TelegramChannel().sendMessage({
          chatId: String(chatId),
          text: CAPTURE_PROCESSING_REPLIES[partKind],
        });
        return sent.message_id;
      } catch {
        console.error("[telegram:capture] code=PROGRESS_SEND_FAILED");
        return null;
      }
    },
    async failed(chatId, messageId, text) {
      if (messageId !== null) {
        try {
          await new TelegramChannel().editMessageText({
            chatId: String(chatId),
            messageId,
            text,
          });
          return;
        } catch {
          console.error("[telegram:capture] code=FAILURE_STATUS_EDIT_FAILED");
        }
      }
      try {
        await new TelegramChannel().sendMessage({ chatId: String(chatId), text });
      } catch {
        console.error("[telegram:capture] code=FAILURE_REPLY_FAILED");
      }
    },
  };
}

/** The real inbox processor with production wiring; shared by the webhook and the recover cron. */
export function createDefaultCaptureProcessor(): InboxProcessor {
  const channel = new TelegramChannel();
  const presenter = createCaptureCardPresenter({ db: prismaBase, channel });
  return createCaptureInboxProcessor({
    db: prismaBase,
    openrouter: createOpenRouterClient({ getProviderPolicy: readCaptureProviderPolicy }),
    telegram: getTelegramCaptureClient(),
    models: () => readCaptureModelConfig(),
    schedulePilotForUser: isSchedulePilotUser,
    presenter,
    notifier: createNotifier(),
    context: {
      db: prismaBase,
      city: {
        findCityIdBySlug: async (slug) => (await findCityBySlug(slug, { select: { id: true } }))?.id ?? null,
      },
      places: { publicPlaceWhere: getPublicPublishedPlaceWhere() },
    },
  });
}

export function createDefaultCaptureRoutingDeps(): CaptureRoutingDeps {
  const channel = new TelegramChannel();
  const presenter = createCaptureCardPresenter({ db: prismaBase, channel });
  const callbacks = createCaptureCallbackService({ db: prismaBase, channel, presenter });
  const notifier = createNotifier();
  const edits = createCaptureEditService({
    db: prismaBase,
    openrouter: createOpenRouterClient({ getProviderPolicy: readCaptureProviderPolicy }),
    models: () => readCaptureModelConfig(),
    presenter,
    notifier,
    context: {
      db: prismaBase,
      city: {
        findCityIdBySlug: async (slug) =>
          (await findCityBySlug(slug, { select: { id: true } }))?.id ?? null,
      },
      places: { publicPlaceWhere: getPublicPublishedPlaceWhere() },
    },
  });
  let intake: ReturnType<typeof createInboxIntake> | null = null;
  const getIntake = () => {
    intake ??= createInboxIntake({
      db: prismaBase,
      notifier,
      processor: createDefaultCaptureProcessor(),
      schedulePilotForUser: isSchedulePilotUser,
    });
    return intake;
  };

  return {
    getCaptureAccess: () => parseCaptureAccess(process.env.TELEGRAM_CAPTURE_MODE, process.env[CAPTURE_ALLOWLIST_ENV]),
    findActiveConnection: async (chatId) => {
      const connection = await findTelegramConnectionByChatIdForCurrentEnvironment(chatId);
      return connection?.isActive ? { userId: connection.userId } : null;
    },
    touchConnection: (chatId) => touchTelegramConnectionByChatIdForCurrentEnvironment(chatId).then(() => undefined),
    getEnvironment: () => getTelegramConfig().environment,
    tryEdit: async (owner, environment, capture) => {
      if (isSchedulePilotUser(owner.userId)) {
        if (capture.sourceKind === "FORWARD") return null;
        if (capture.sourceKind === "TEXT" && capture.partKind === "TEXT" && capture.text && !capture.mediaGroupId) {
          // Explicit commands for existing records bypass an unsaved-draft edit window.
          if (isSavedScheduleCommand(capture.text)) return null;
          const schedule = await readPilotSchedule(prismaBase, owner.userId, capture.text);
          if (schedule !== null) {
            await channel.sendMessage({ chatId: String(capture.chatId), text: schedule, parseMode: "HTML" });
            return { handled: true, afterResponse: null };
          }
        }
        // A pending clarification on the latest item (or the explicitly
        // replied-to card) takes precedence over an older manual edit window.
        if (capture.sourceKind === "TEXT" && capture.text) {
          const latest = await prismaBase.inboxItem.findFirst({
            where: { userId: owner.userId, environment, telegramChatId: BigInt(capture.chatId),
              ...(capture.replyToMessageId === undefined ? {} : { cardMessageId: capture.replyToMessageId }) },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            select: { ruleCodes: true },
          });
          if (latest && pendingClarification(latest.ruleCodes)) return null;
        }
      }
      return edits.tryReceive(owner, environment, capture);
    },
    receive: (owner, environment, capture) => getIntake().receive(owner, environment, capture),
    handleCallback: async (owner, callback, decoded) => {
      if (decoded.kind !== "inbox" || (decoded.action !== "sm" && decoded.action !== "sx")) {
        // Legacy non-pilot callback behavior stays unchanged. Versioned cards
        // are pilot-only; after a mode change they cannot authorize mutations.
        if (decoded.kind !== "requirement_done" && (isSchedulePilotUser(owner.userId) || decoded.revision !== undefined)) {
          if (!isSchedulePilotUser(owner.userId) ||
              !(await matchesPilotCallbackOrigin(prismaBase, owner, getTelegramConfig().environment, callback, decoded))) {
            await channel.answerCallbackQuery({ callbackQueryId: callback.callbackQueryId, text: "Карточка устарела или недоступна", showAlert: true });
            return;
          }
        }
        return callbacks.handle(owner, callback, decoded);
      }
      if (!isSchedulePilotUser(owner.userId)) {
        await channel.answerCallbackQuery({ callbackQueryId: callback.callbackQueryId, text: "Действие недоступно", showAlert: true });
        return;
      }
      const result = await finishSavedScheduleMutation(prismaBase, owner, getTelegramConfig().environment, callback, decoded.inboxItemId, decoded.revision, decoded.action === "sm");
      const message = result.status === "moved" ? "Запись перенесена" : result.status === "cancelled" ? "Запись отменена" : result.status === "discarded" ? "Без изменений" : "Карточка устарела или запись недоступна. Повторите команду.";
      if (result.status === "moved") await trackUserEvent({ userId: owner.userId, eventType: "PLAN_ITEM_RESCHEDULED", familyId: result.familyId, planVisibility: result.visibility, meta: { planItemId: result.itemId }, idempotencyKey: "telegram-saved-move:" + decoded.inboxItemId });
      await channel.answerCallbackQuery({ callbackQueryId: callback.callbackQueryId, text: message, showAlert: result.status === "stale" });
      if (result.status !== "stale" && callback.chatId != null && callback.messageId != null) {
        await channel.editMessageText({ chatId: String(callback.chatId), messageId: callback.messageId, text: message, replyMarkup: { inline_keyboard: [] } });
      }
    },
    acknowledgeCallback: async (callbackQueryId) => {
      await getTelegramCaptureClient().answerCallbackQuery(callbackQueryId);
    },
  };
}
