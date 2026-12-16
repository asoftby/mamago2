import {
  Prisma,
  type PrismaClient,
  type TelegramEnvironment,
} from "@prisma/client";
import type {
  CaptureModelConfig,
  OpenRouterClient,
  OpenRouterResponseFormat,
} from "@/lib/ai/openrouterClient";
import { createExtractionCall } from "@/server/ai/extraction";
import type { PlanOwner } from "@/server/services/planOwner";
import {
  CaptureDraftSchema,
  captureDraftJsonSchema,
  parseCaptureDraft,
  type CaptureDraft,
} from "./captureDraft.schema";
import {
  applyPostLlmRules,
  RULE_CODES,
} from "./captureRules";
import {
  buildCaptureEditUserParts,
  buildCaptureUserParts,
  CAPTURE_EDIT_SYSTEM_PROMPT,
  CAPTURE_SYSTEM_PROMPT,
} from "./capturePrompt";
import {
  findPlanDuplicates,
  refreshPlanDuplicateRule,
  type DuplicateMatch,
} from "./planDuplicates";
import {
  loadCaptureContext,
  type CaptureContextDeps,
} from "./captureContext";
import type { CaptureCardPresenter } from "./captureCardPresenter";
import type { ParsedCapture } from "./telegramUpdateParser";
import { CAPTURE_LIMITS } from "./captureLimits";
import { CAPTURE_REPLIES, CAPTURE_REPLACE_TEXT_RULE, CAPTURE_EDIT_ACCEPTED_REPLY, CAPTURE_TARGET_RULES } from "./captureReplies";
import { applyOwnerCorrection, parseOwnerOnlyCorrection, reconcileEditedTarget } from "./captureEditTarget";
import { applyScheduleWeekdayEdit } from "./scheduleWeekdayEdit";
import { resolveCaptureEditAnchor } from "./captureEditAnchor";
import { SCHEDULE_REVISION_RULE, SCHEDULE_SOURCE_RULE, SCHEDULE_JOINED_RULE, SCHEDULE_CLARIFICATION_USED, SCHEDULE_EDIT_BUSY, blocksScheduleConfirmation } from "./schedulePilot";

type Usage = {
  model: string | null;
  tokensIn: number | null;
  tokensOut: number | null;
};

type EditSnapshot = {
  id: string;
  userId: string;
  environment: TelegramEnvironment;
  telegramChatId: bigint;
  anchorAt: Date;
  anchorIsForward: boolean;
  draft: Prisma.JsonValue;
  draftVersion: number;
  ruleCodes: string[];
  escalated: boolean;
  tokensIn: number | null;
  tokensOut: number | null;
};

export type CaptureEditIntakeResult = {
  handled: true;
  afterResponse: (() => Promise<void>) | null;
};

export type CaptureEditNotifier = {
  typing(chatId: number): Promise<void>;
  reply(chatId: number, text: string): Promise<void>;
};

export type CaptureEditDeps = {
  db: PrismaClient;
  openrouter: Pick<OpenRouterClient, "chat">;
  models: () => CaptureModelConfig;
  context: CaptureContextDeps;
  presenter: CaptureCardPresenter;
  notifier: CaptureEditNotifier;
  now?: () => Date;
};

const EDIT_LEASE_MS = 5 * 60_000;

const PRESERVED_INTAKE_RULES = new Set([
  "ALBUM_TRUNCATED",
  "ALBUM_LATE_PART",
  SCHEDULE_REVISION_RULE,
  SCHEDULE_SOURCE_RULE,
  SCHEDULE_JOINED_RULE,
  SCHEDULE_CLARIFICATION_USED,
]);

function sumUsage(previous: number | null, added: number | null): number | null {
  if (previous === null && added === null) return null;
  return (previous ?? 0) + (added ?? 0);
}

function safeLog(code: string, inboxItemId: string, userId: string): void {
  console.error(
    `[capture-edit] inboxItemId=${inboxItemId} userId=${userId} code=${code}`,
  );
}

function isReceiptConflict(error: unknown): boolean {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== "P2002"
  ) {
    return false;
  }
  const target = error.meta?.target;
  const fields = Array.isArray(target) ? target.map(String) : [String(target ?? "")];
  return fields.some((field) => field.includes("telegramUpdateId"));
}

export function createCaptureEditService(deps: CaptureEditDeps) {
  const now = deps.now ?? (() => new Date());

  async function findActive(
    owner: PlanOwner,
    environment: TelegramEnvironment,
    capture: ParsedCapture,
  ) {
    const active = await deps.db.inboxItem.findFirst({
      where: {
        userId: owner.userId,
        environment,
        telegramChatId: BigInt(capture.chatId),
        status: "DRAFT_READY",
        awaitingEditUntil: { gt: now() },
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        userId: true,
        environment: true,
        telegramChatId: true,
        anchorAt: true,
        anchorIsForward: true,
        draft: true,
        draftVersion: true,
        ruleCodes: true,
        escalated: true,
        tokensIn: true,
        tokensOut: true,
      },
    });
    return active && !blocksScheduleConfirmation(active.ruleCodes ?? []) ? active : null;
  }

  async function claim(
    owner: PlanOwner,
    environment: TelegramEnvironment,
    capture: ParsedCapture,
  ): Promise<EditSnapshot | "duplicate" | null> {
    const receiptKey = {
      environment_telegramUpdateId: {
        environment,
        telegramUpdateId: BigInt(capture.updateId),
      },
    };

    if (
      await deps.db.inboxItemPart.findUnique({
        where: receiptKey,
        select: { id: true },
      })
    ) {
      return "duplicate";
    }

    const active = await findActive(owner, environment, capture);
    if (!active) return null;

    const pilot = active.ruleCodes.includes(SCHEDULE_REVISION_RULE);
    try {
      return await deps.db.$transaction(async (tx) => {
        const claimed = await tx.inboxItem.updateMany({
          where: {
            id: active.id,
            userId: owner.userId,
            status: "DRAFT_READY",
            draftVersion: active.draftVersion,
            awaitingEditUntil: { gt: now() },
          },
          data: { awaitingEditUntil: pilot ? new Date(now().getTime() + EDIT_LEASE_MS) : null, ...(pilot ? { draftVersion: { increment: 1 }, ruleCodes: [...active.ruleCodes, SCHEDULE_EDIT_BUSY] } : {}) },
        });
        if (claimed.count !== 1) return null;

        const position = await tx.inboxItemPart.count({
          where: { inboxItemId: active.id },
        });
        await tx.inboxItemPart.create({
          data: {
            inboxItemId: active.id,
            environment,
            telegramUpdateId: BigInt(capture.updateId),
            telegramMessageId: capture.messageId,
            kind: "TEXT",
            text: capture.text,
            telegramFileId: null,
            position,
          },
        });

        return { ...active, draftVersion: active.draftVersion + (pilot ? 1 : 0) } as EditSnapshot;
      });
    } catch (error) {
      if (isReceiptConflict(error)) return "duplicate";
      throw error;
    }
  }

  async function runModel(
    snapshot: EditSnapshot,
    instruction: string,
    capture: ParsedCapture,
  ): Promise<
    | {
        ok: true;
        draft: CaptureDraft;
        ruleCodes: string[];
        escalated: boolean;
        usage: Usage;
      }
    | { ok: false; code: string }
  > {
    const current = CaptureDraftSchema.safeParse(snapshot.draft);
    if (!current.success) return { ok: false, code: "EDIT_INVALID_DRAFT" };

    const replacingText = snapshot.ruleCodes.includes(CAPTURE_REPLACE_TEXT_RULE);
    if (!replacingText && current.data.intent === "CREATE") {
      const ownerCorrection = parseOwnerOnlyCorrection(instruction);
      if (ownerCorrection) {
        const changed = applyOwnerCorrection(current.data, ownerCorrection);
        return {
          ok: true,
          draft: changed.draft,
          ruleCodes: snapshot.ruleCodes.includes(SCHEDULE_REVISION_RULE)
            ? await refreshPlanDuplicateRule(deps.db, { userId: snapshot.userId }, changed.draft, [...snapshot.ruleCodes.filter(code =>
                !CAPTURE_TARGET_RULES.includes(code as typeof CAPTURE_TARGET_RULES[number]) && code !== "CHILD_ASKED" && code !== SCHEDULE_EDIT_BUSY), changed.ruleCode])
            : [changed.ruleCode],
          escalated: false,
          usage: { model: null, tokensIn: null, tokensOut: null },
        };
      }
    }

    if (!replacingText && snapshot.ruleCodes.includes(SCHEDULE_REVISION_RULE)) {
      const correction = applyScheduleWeekdayEdit(current.data, instruction, now());
      if (correction.kind === "invalid") return { ok: false, code: "EDIT_AMBIGUOUS_WEEKDAY" };
      if (correction.kind === "applied") {
        return {
          ok: true, draft: correction.draft,
          ruleCodes: await refreshPlanDuplicateRule(deps.db, { userId: snapshot.userId }, correction.draft, snapshot.ruleCodes.filter(code => code !== SCHEDULE_EDIT_BUSY)),
          escalated: false, usage: { model: null, tokensIn: null, tokensOut: null },
        };
      }
    }

    const models = deps.models();
    if (!models.fast) return { ok: false, code: "CAPTURE_MODEL_NOT_CONFIGURED" };

    // Full-text correction replaces the screenshot interpretation. Field edits
    // keep the existing draft and only apply the requested change.
    const contextText = replacingText
      ? instruction
      : [
          ...current.data.entries.map((entry) => entry.title.value),
          ...current.data.entries
            .map((entry) => entry.location.value)
            .filter((value): value is string => Boolean(value)),
          instruction,
        ].join(" ");

    const anchor = resolveCaptureEditAnchor(snapshot, capture, replacingText);
    const context = await loadCaptureContext(
      deps.context,
      { userId: snapshot.userId },
      {
        ...anchor,
        text: contextText,
      },
    );

    const userParts = replacingText
      ? buildCaptureUserParts({
          context,
          text: instruction,
          imageDataUrls: [],
          now: now(),
        })
      : buildCaptureEditUserParts({
          context,
          currentDraft: current.data,
          instruction,
          now: now(),
        });
    const responseFormat: OpenRouterResponseFormat =
      models.responseFormat === "json_schema"
        ? {
            type: "json_schema",
            name: "capture_draft",
            schema: captureDraftJsonSchema(),
          }
        : { type: "json_object" };

    const usage: Usage = {
      model: null,
      tokensIn: null,
      tokensOut: null,
    };

    // Fast model, one retry, then the strong model once: the shared policy (same as the capture processor).
    const call = createExtractionCall<CaptureDraft>({
      openrouter: deps.openrouter,
      systemPrompt: replacingText ? CAPTURE_SYSTEM_PROMPT : CAPTURE_EDIT_SYSTEM_PROMPT,
      userParts,
      responseFormat,
      parse: (content) => {
        const parsed = parseCaptureDraft(content);
        return parsed.ok ? { ok: true, value: parsed.draft } : { ok: false };
      },
      usage,
    });
    const outcome = await call.runWithRetry({ fast: models.fast, strong: models.strong });
    if (!outcome.ok) {
      return {
        ok: false,
        code:
          outcome.reason === "NOT_CONFIGURED"
            ? "CAPTURE_MODEL_NOT_CONFIGURED"
            : outcome.reason === "INFRA"
              ? "OPENROUTER_FAILED"
              : "INVALID_MODEL_OUTPUT",
      };
    }
    const escalated = outcome.escalation !== null;
    const escalationCodes: string[] =
      outcome.escalation === "BAD_RESPONSE"
        ? [RULE_CODES.escalateBadResponse]
        : outcome.escalation === "INVALID_JSON"
          ? [RULE_CODES.escalateInvalidJson]
          : [];
    const editedDraft = outcome.value;

    if (!replacingText && editedDraft.intent !== current.data.intent) {
      return { ok: false, code: "EDIT_INTENT_CHANGED" };
    }

    const rules = applyPostLlmRules(editedDraft, context);
    const ruleCodes = [...escalationCodes, ...rules.ruleCodes];
    const target = replacingText
      ? { draft: rules.draft, targetRules: [] }
      : reconcileEditedTarget({
          previous: current.data,
          updated: rules.draft,
          previousRules: snapshot.ruleCodes,
          instruction,
        });
    const duplicateDraft = snapshot.ruleCodes.includes(SCHEDULE_REVISION_RULE) ? target.draft : rules.draft;
    let duplicates: DuplicateMatch[] = [];
    if (duplicateDraft.intent === "CREATE") {
      for (const entry of duplicateDraft.entries) {
        duplicates = duplicates.concat(
          await findPlanDuplicates(
            { db: deps.db },
            { userId: snapshot.userId },
            entry,
            context.timeZone,
          ),
        );
      }
      if (duplicates.length > 0) {
        ruleCodes.push(RULE_CODES.duplicateFound);
      }
    }

    return {
      ok: true,
      draft: target.draft,
      ruleCodes: [...new Set([...ruleCodes, ...target.targetRules])],
      escalated,
      usage,
    };
  }

  async function reopenEdit(snapshot: EditSnapshot): Promise<void> {
    try {
      const restored = await deps.db.inboxItem.updateMany({
        where: { id: snapshot.id, userId: snapshot.userId, status: "DRAFT_READY", draftVersion: snapshot.draftVersion },
        data: { awaitingEditUntil: new Date(now().getTime() + 10 * 60_000), ...(snapshot.ruleCodes.includes(SCHEDULE_REVISION_RULE) ? { ruleCodes: snapshot.ruleCodes, draftVersion: { increment: 1 } } : {}) },
      });
      if (restored.count === 1 && snapshot.ruleCodes.includes(SCHEDULE_REVISION_RULE)) await deps.presenter.present(snapshot.id);
    } catch {
      safeLog("EDIT_REOPEN_FAILED", snapshot.id, snapshot.userId);
    }
  }

  async function processEdit(
    snapshot: EditSnapshot,
    capture: ParsedCapture,
  ): Promise<void> {
    if (!capture.text) return;

    try {
      await deps.notifier.typing(capture.chatId);
      const result = await runModel(snapshot, capture.text, capture);
      if (!result.ok) {
        safeLog(result.code, snapshot.id, snapshot.userId);
        await reopenEdit(snapshot);
        await deps.notifier.reply(
          capture.chatId,
          snapshot.ruleCodes.includes(CAPTURE_REPLACE_TEXT_RULE)
            ? "Не получилось распознать исправленный текст. Нажмите «Исправить текст» и попробуйте ещё раз."
            : "Не получилось применить правку. Нажмите «Изменить» и попробуйте ещё раз.",
        );
        return;
      }

      const preserved = snapshot.ruleCodes.filter((code) =>
        PRESERVED_INTAKE_RULES.has(code),
      );
      const updated = await deps.db.inboxItem.updateMany({
        where: {
          id: snapshot.id,
          userId: snapshot.userId,
          status: "DRAFT_READY",
          draftVersion: snapshot.draftVersion,
        },
        data: {
          ...(snapshot.ruleCodes.includes(CAPTURE_REPLACE_TEXT_RULE)
            ? {
                anchorAt: capture.anchorAt,
                anchorIsForward: capture.anchorIsForward,
                sourceKind: capture.sourceKind,
              }
            : {}),
          awaitingEditUntil: null,
          draft: result.draft as unknown as Prisma.InputJsonValue,
          draftVersion: { increment: 1 },
          editCount: { increment: 1 },
          intent: result.draft.intent,
          ruleCodes: [...new Set([...preserved, ...result.ruleCodes])],
          escalated: snapshot.escalated || result.escalated,
          model: result.usage.model ?? undefined,
          tokensIn: sumUsage(snapshot.tokensIn, result.usage.tokensIn),
          tokensOut: sumUsage(snapshot.tokensOut, result.usage.tokensOut),
          error: null,
          processedAt: now(),
        },
      });

      if (updated.count !== 1) {
        safeLog("EDIT_CAS_LOST", snapshot.id, snapshot.userId);
        return;
      }

      // The edit is already committed. A Telegram presentation failure must
      // never be reported as a failure to apply the edit or reopen its window.
      let previewUpdated = true;
      try {
        await deps.presenter.present(snapshot.id);
      } catch {
        previewUpdated = false;
        safeLog("EDIT_PREVIEW_FAILED", snapshot.id, snapshot.userId);
      }

      try {
        await deps.notifier.reply(
          capture.chatId,
          previewUpdated
            ? "Готово. Правка сохранена. Проверьте обновлённую карточку."
            : "Правка сохранена, но обновить карточку в Telegram не удалось. Попробуйте открыть её позже.",
        );
      } catch {
        safeLog("EDIT_CONFIRMATION_FAILED", snapshot.id, snapshot.userId);
      }
    } catch {
      safeLog("EDIT_PROCESSOR_ERROR", snapshot.id, snapshot.userId);
      await reopenEdit(snapshot);
      await deps.notifier.reply(
        capture.chatId,
        snapshot.ruleCodes.includes(CAPTURE_REPLACE_TEXT_RULE)
          ? "Не получилось распознать исправленный текст. Нажмите «Исправить текст» и попробуйте ещё раз."
          : "Не получилось применить правку. Нажмите «Изменить» и попробуйте ещё раз.",
      );
    }
  }

  return {
    async tryReceive(
      owner: PlanOwner,
      environment: TelegramEnvironment,
      capture: ParsedCapture,
    ): Promise<CaptureEditIntakeResult | null> {
      if (
        capture.partKind !== "TEXT" ||
        !capture.text ||
        capture.mediaGroupId
      ) {
        return null;
      }

      // Recover interrupted pilot edits on the next interaction, without replaying
      // an uncertain model call. Revision CAS also fences off a late worker.
      const interrupted = await deps.db.inboxItem.findFirst({
        where: {
          userId: owner.userId, environment, telegramChatId: BigInt(capture.chatId),
          status: "DRAFT_READY", ruleCodes: { has: SCHEDULE_EDIT_BUSY },
          OR: [{ awaitingEditUntil: { lte: now() } }, { awaitingEditUntil: null }],
        },
        orderBy: { createdAt: "desc" },
        select: { id: true, draftVersion: true, ruleCodes: true },
      });
      if (interrupted) {
        const restored = await deps.db.inboxItem.updateMany({
          where: { id: interrupted.id, status: "DRAFT_READY", draftVersion: interrupted.draftVersion,
            ruleCodes: { has: SCHEDULE_EDIT_BUSY } },
          data: { ruleCodes: interrupted.ruleCodes.filter(code => code !== SCHEDULE_EDIT_BUSY),
            draftVersion: { increment: 1 }, awaitingEditUntil: null },
        });
        if (restored.count === 1) {
          await deps.presenter.present(interrupted.id);
          await deps.notifier.reply(capture.chatId, "Предыдущая правка прервалась. Исходное расписание восстановлено. Нажмите «Изменить» и повторите поручение.");
          return { handled: true, afterResponse: null };
        }
      }

      const alreadyReceived = await deps.db.inboxItemPart.findUnique({
        where: {
          environment_telegramUpdateId: {
            environment,
            telegramUpdateId: BigInt(capture.updateId),
          },
        },
        select: { id: true },
      });
      if (alreadyReceived) {
        return { handled: true, afterResponse: null };
      }

      const active = await findActive(owner, environment, capture);
      if (!active) return null;

      if (capture.text.length > CAPTURE_LIMITS.maxTextChars) {
        await deps.notifier.reply(
          capture.chatId,
          CAPTURE_REPLIES.textTooLong,
        );
        return { handled: true, afterResponse: null };
      }

      const snapshot = await claim(owner, environment, capture);
      if (snapshot === "duplicate") {
        return { handled: true, afterResponse: null };
      }
      if (!snapshot) return null;

      // Inform the user as soon as the edit is claimed, not after model processing.
      try { await deps.notifier.reply(capture.chatId, CAPTURE_EDIT_ACCEPTED_REPLY); }
      catch { safeLog("EDIT_ACK_FAILED", snapshot.id, snapshot.userId); }
      return {
        handled: true,
        afterResponse: () => processEdit(snapshot, capture),
      };
    },
  };
}

export type CaptureEditService = ReturnType<
  typeof createCaptureEditService
>;
