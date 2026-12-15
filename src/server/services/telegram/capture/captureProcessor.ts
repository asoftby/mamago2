import { Prisma, type InboxItem, type InboxItemPart, type PrismaClient } from "@prisma/client";
import { isSavedScheduleCommand, parseSavedScheduleCommand, SAVED_SCHEDULE_HELP, SAVED_SCHEDULE_RULE } from "./savedScheduleCommand";
import { prepareSavedScheduleMutation } from "./savedScheduleMutation.service";
import {
  captureDraftJsonSchema,
  parseCaptureDraft,
  parseSchedulePilotDraft,
  type CaptureDraft,
} from "./captureDraft.schema";
import {
  type CaptureModelConfig,
  type OpenRouterClient,
  type OpenRouterResponseFormat,
} from "@/lib/ai/openrouterClient";
import {
  createExtractionCall,
  createTelegramFileImageSource,
  imageToDataUrl,
  type ExtractionUsage,
} from "@/server/ai/extraction";
import { CAPTURE_LIMITS } from "./captureLimits";
import { loadCaptureContext, type CaptureContextDeps } from "./captureContext";
import { buildCaptureUserParts, buildSchedulePilotPrompt, CAPTURE_SYSTEM_PROMPT } from "./capturePrompt";
import { applyPostLlmRules, detectEscalationReason, prepareSchedulePilotPreview, RULE_CODES, type RuleResult } from "./captureRules";
import type { InboxProcessor } from "./inboxProcessor";
import { findPlanDuplicates, type DuplicateMatch } from "./planDuplicates";
import type { TelegramCaptureClient } from "./telegramCaptureClient.core";
import { CAPTURE_PROCESSING_FAILED_TEXT } from "./captureReplies";
import {
  SCHEDULE_JOINED_RULE, SCHEDULE_REVISION_RULE, SCHEDULE_CLARIFICATION_USED,
  SCHEDULE_CLARIFICATION_UNRESOLVED, clarificationRule, pendingClarification, isPlanCommand,
  type ClarificationKind,
} from "./schedulePilot";

/**
 * The capture parsing pipeline (forward-to-plan spec v1.3, PR3):
 * PROCESSING -> context -> photos (memory only) -> model -> Zod -> rules ->
 * duplicates -> DRAFT_READY | FAILED. PlanItem writes still happen only from
 * callback handlers; an optional presenter may publish the confirmation card.
 *
 * Logging: ids, model id, durations, token counts and machine codes only.
 * `InboxItem.error` is always a machine code, never exception or provider text.
 */
export type CaptureFailureCode =
  | "CAPTURE_MODEL_NOT_CONFIGURED"
  | "OPENROUTER_FAILED"
  | "INVALID_MODEL_OUTPUT"
  | "TELEGRAM_FILE_FAILED"
  | "PROCESSOR_ERROR"
  | "CAPTURE_PILOT_DISABLED";

export type CaptureProcessorDeps = {
  db: PrismaClient;
  openrouter: Pick<OpenRouterClient, "chat">;
  telegram: Pick<TelegramCaptureClient, "getFile" | "downloadFile">;
  models: () => CaptureModelConfig;
  context: CaptureContextDeps;
  presenter?: { present(inboxItemId: string): Promise<void> };
  notifier?: {
    reply(chatId: number, text: string): Promise<void>;
    failed?(chatId: number, messageId: number | null, text: string): Promise<void>;
  };
  now?: () => Date;
  schedulePilotForUser?: (userId: string) => boolean;
};

export type CaptureRunResult =
  | {
      ok: true;
      draft: CaptureDraft;
      matchedPlanItemId: string | null;
      ruleCodes: string[];
      escalated: boolean;
      model: string | null;
      tokensIn: number | null;
      tokensOut: number | null;
      duplicates: DuplicateMatch[];
    }
  | { ok: false; code: CaptureFailureCode; escalated: boolean; model: string | null; tokensIn: number | null; tokensOut: number | null };

type Usage = ExtractionUsage;

function sourceText(parts: Pick<InboxItemPart, "text">[]): string {
  return parts
    .map((part) => part.text?.trim() ?? "")
    .filter((text) => text.length > 0)
    .join("\n\n");
}

export function createCaptureInboxProcessor(deps: CaptureProcessorDeps): InboxProcessor {
  const { db } = deps;
  const now = deps.now ?? (() => new Date());

  const imageSource = createTelegramFileImageSource(deps.telegram, { maxBytes: CAPTURE_LIMITS.maxPhotoBytes });

  async function loadImages(parts: InboxItemPart[]): Promise<string[] | null> {
    const urls: string[] = [];
    for (const part of parts) {
      if (part.kind !== "PHOTO" || !part.telegramFileId) continue;
      const image = await imageSource.load(part.telegramFileId);
      if (!image.ok) return null;
      urls.push(imageToDataUrl(image.value));
    }
    return urls;
  }

  async function run(item: InboxItem & { parts: InboxItemPart[] }): Promise<CaptureRunResult> {
    const usage: Usage = { tokensIn: null, tokensOut: null, model: null };
    let escalated = false;
    const fail = (code: CaptureFailureCode): CaptureRunResult => ({
      ok: false,
      code,
      escalated,
      model: usage.model,
      tokensIn: usage.tokensIn,
      tokensOut: usage.tokensOut,
    });

    const models = deps.models();
    if (!models.fast) return fail("CAPTURE_MODEL_NOT_CONFIGURED");

    const schedulePilot = deps.schedulePilotForUser?.(item.userId) === true;
    const joined = item.ruleCodes.includes(SCHEDULE_JOINED_RULE);
    const clarified = item.ruleCodes.includes(SCHEDULE_CLARIFICATION_USED);
    if ((joined || clarified) && !schedulePilot) return fail("CAPTURE_PILOT_DISABLED");
    // Intake appends exactly one separate TEXT command, with a higher
    // Telegram message ID than the source. Album captions remain PHOTO parts.
    const textParts = item.parts.filter((part) => part.kind === "TEXT").sort((a, b) => b.telegramMessageId - a.telegramMessageId);
    const answerPart = clarified ? textParts.shift() : undefined;
    const instructionPart = joined ? textParts.shift() : undefined;
    if ((joined && !instructionPart?.text) || (clarified && !answerPart?.text)) return fail("PROCESSOR_ERROR");
    const parentRequest = instructionPart?.text ?? undefined;
    const clarificationAnswer = answerPart?.text ?? undefined;
    const text = sourceText(item.parts.filter((part) => part.id !== instructionPart?.id && part.id !== answerPart?.id));
    const contextText = [text, parentRequest, clarificationAnswer].filter(Boolean).join("\n\n");
    const requestText = parentRequest ?? (item.sourceKind === "FORWARD" ? "" : text);
    const imageDataUrls = await loadImages(item.parts);
    if (imageDataUrls === null) return fail("TELEGRAM_FILE_FAILED");
    if (!text && imageDataUrls.length === 0) return fail("PROCESSOR_ERROR");

    const owner = { userId: item.userId };
    const context = await loadCaptureContext(deps.context, owner, {
      anchorAt: item.anchorAt,
      anchorIsForward: item.anchorIsForward,
      text: contextText,
    });
    const userParts = buildCaptureUserParts({ context, text, imageDataUrls, now: now(), includeCurrentTime: schedulePilot, parentRequest, clarificationAnswer, clarificationKind: clarified ? pendingClarification(item.ruleCodes) : undefined });
    const responseFormat: OpenRouterResponseFormat =
      models.responseFormat === "json_schema"
        ? { type: "json_schema", name: "capture_draft", schema: captureDraftJsonSchema(schedulePilot) }
        : { type: "json_object" };

    const call = createExtractionCall<{ draft: CaptureDraft; clarification: ClarificationKind | null }>({
      openrouter: deps.openrouter,
      systemPrompt: schedulePilot ? buildSchedulePilotPrompt(item.sourceKind, joined) : CAPTURE_SYSTEM_PROMPT,
      userParts,
      responseFormat,
      parse: (content) => {
        if (schedulePilot) {
          const parsed = parseSchedulePilotDraft(content);
          return parsed.ok ? { ok: true, value: { draft: parsed.draft, clarification: parsed.clarification } } : { ok: false };
        }
        const parsed = parseCaptureDraft(content);
        return parsed.ok ? { ok: true, value: { draft: parsed.draft, clarification: null } } : { ok: false };
      },
      usage,
    });

    // Fast model, one retry, then the strong model once (escalation 1 / bad response).
    const outcome = await call.runWithRetry({ fast: models.fast, strong: models.strong });
    const escalationCodes: string[] = [];
    if (outcome.escalation === "BAD_RESPONSE") escalationCodes.push(RULE_CODES.escalateBadResponse);
    if (outcome.escalation === "INVALID_JSON") escalationCodes.push(RULE_CODES.escalateInvalidJson);
    if (!outcome.ok) {
      escalated = outcome.escalated;
      if (outcome.reason === "NOT_CONFIGURED") return fail("CAPTURE_MODEL_NOT_CONFIGURED");
      return fail(outcome.reason === "INFRA" ? "OPENROUTER_FAILED" : "INVALID_MODEL_OUTPUT");
    }
    escalated = outcome.escalation !== null;
    let clarification = outcome.value.clarification;
    let rules: RuleResult = applyPostLlmRules(outcome.value.draft, context);

    // Escalations 2 and 3, only if the strong model has not been used yet.
    if (!clarification && !escalated && models.strong) {
      const reason = detectEscalationReason(rules, context, contextText);
      if (reason) {
        escalated = true;
        escalationCodes.push(reason === "ESCALATE_EVENT_DATE" ? RULE_CODES.escalateEventDate : RULE_CODES.escalateMatch);
        const strong = await call.attempt(models.strong);
        // If the strong call fails, the already valid first result stands.
        if (strong.kind === "parsed") {
          rules = applyPostLlmRules(strong.value.draft, context);
          clarification = strong.value.clarification;
        }
      }
    }

    if (schedulePilot && clarification) {
      // A question is not a proposal. Discard any model-supplied entries even
      // if the provider contradicted the question contract.
      const blockedDraft: CaptureDraft = { intent: "NONE", entries: [], match: { candidatePlanItemId: null, changes: [] } };
      const canAsk = !clarified && isPlanCommand(requestText);
      return {
        ok: true, draft: blockedDraft, matchedPlanItemId: null,
        ruleCodes: [...escalationCodes, SCHEDULE_REVISION_RULE, canAsk ? clarificationRule(clarification) : SCHEDULE_CLARIFICATION_UNRESOLVED],
        escalated, model: usage.model, tokensIn: usage.tokensIn, tokensOut: usage.tokensOut, duplicates: [],
      };
    }
    if (schedulePilot) rules = prepareSchedulePilotPreview(rules, {
      text: [requestText, clarificationAnswer].filter(Boolean).join("\n"),
      sourceKind: joined ? "TEXT" : item.sourceKind, children: context.children,
    });
    const ruleCodes = [...escalationCodes, ...rules.ruleCodes, ...(schedulePilot ? [SCHEDULE_REVISION_RULE] : [])];

    let duplicates: DuplicateMatch[] = [];
    if (rules.draft.intent === "CREATE") {
      for (const entry of rules.draft.entries) {
        duplicates = duplicates.concat(await findPlanDuplicates({ db }, owner, entry, context.timeZone));
      }
      if (duplicates.length > 0) ruleCodes.push(RULE_CODES.duplicateFound);
    }

    return {
      ok: true,
      draft: rules.draft,
      matchedPlanItemId: rules.matchedPlanItemId,
      ruleCodes: [...new Set(ruleCodes)],
      escalated,
      model: usage.model,
      tokensIn: usage.tokensIn,
      tokensOut: usage.tokensOut,
      duplicates,
    };
  }

  function logResult(item: InboxItem, status: string, code: string | null, result: Usage, startedAt: number): void {
    console.log(
      `[capture-processor] inboxItemId=${item.id} userId=${item.userId} status=${status} code=${code ?? "-"} ` +
        `model=${result.model ?? "-"} durationMs=${now().getTime() - startedAt} ` +
        `tokensIn=${result.tokensIn ?? "-"} tokensOut=${result.tokensOut ?? "-"}`,
    );
  }

  function sumTokens(...counts: Array<number | null | undefined>): number | null {
    return counts.every((count) => count == null) ? null : counts.reduce<number>((total, count) => total + (count ?? 0), 0);
  }

  return {
    async process(inboxItemId) {
      // One followup maximum. A command arriving during the first model
      // request supersedes that interpretation; re-read the combined source.
      let superseded: CaptureRunResult | undefined;
      let previousVersion: number | undefined;
      for (let attempt = 0; attempt < 2; attempt++) {
        const startedAt = now().getTime();
        const item = await db.inboxItem.findUnique({
          where: { id: inboxItemId },
          include: { parts: { orderBy: [{ position: "asc" }, { telegramMessageId: "asc" }] } },
        });
        if (!item || item.status !== "PROCESSING") return;
        if (attempt > 0 && (!item.ruleCodes.includes(SCHEDULE_JOINED_RULE) || item.draftVersion === previousVersion)) return;

        // The same rate-limited intake/receipt pipeline serves direct saved-record commands.
        // Forwarded text, model output and clarification answers must never create a mutation preview.
        const directText = item.sourceKind === "TEXT" && item.parts.length === 1 && item.parts[0]?.kind === "TEXT" ? item.parts[0].text : null;
        if (deps.schedulePilotForUser?.(item.userId) === true && directText && isSavedScheduleCommand(directText)) {
          const command = parseSavedScheduleCommand(directText);
          const prepared = command ? await prepareSavedScheduleMutation(db, { userId: item.userId }, command, now()) : { ok: false as const, message: SAVED_SCHEDULE_HELP };
          const where = { id: item.id, status: "PROCESSING" as const, draftVersion: item.draftVersion };
          if (prepared.ok) {
            const updated = await db.inboxItem.updateMany({ where, data: {
              status: "DRAFT_READY", intent: prepared.preview.kind === "move" ? "UPDATE" : "CANCEL",
              draft: prepared.preview as unknown as Prisma.InputJsonValue, draftVersion: { increment: 1 },
              matchedPlanItemId: prepared.preview.itemId, processedAt: now(),
              ruleCodes: { push: [SAVED_SCHEDULE_RULE, SCHEDULE_REVISION_RULE] },
            } });
            if (updated.count === 1 && deps.presenter) {
              try { await deps.presenter.present(item.id); } catch { console.error("[capture-processor] code=SAVED_PREVIEW_SEND_FAILED"); }
            }
          } else {
            const updated = await db.$transaction(async tx => {
              const result = await tx.inboxItem.updateMany({ where, data: { status: "DISCARDED", intent: "NONE", draft: Prisma.DbNull, processedAt: now() } });
              if (result.count === 1) await tx.inboxItemPart.updateMany({ where: { inboxItemId: item.id }, data: { text: null } });
              return result;
            });
            if (updated.count === 1 && deps.notifier) {
              if (deps.notifier.failed) await deps.notifier.failed(Number(item.telegramChatId), item.cardMessageId && item.cardMessageId > 0 ? item.cardMessageId : null, prepared.message);
              else await deps.notifier.reply(Number(item.telegramChatId), prepared.message);
            }
          }
          return;
        }

        let result: CaptureRunResult;
        try {
          result = await run(item);
        } catch {
          result = { ok: false, code: "PROCESSOR_ERROR", escalated: false, model: null, tokensIn: null, tokensOut: null };
        }

        const accumulate = item.ruleCodes.includes(SCHEDULE_JOINED_RULE) || item.ruleCodes.includes(SCHEDULE_CLARIFICATION_USED);
        const usageData = {
          model: result.model,
          tokensIn: accumulate ? sumTokens(result.tokensIn, item.tokensIn, superseded?.tokensIn) : result.tokensIn,
          tokensOut: accumulate ? sumTokens(result.tokensOut, item.tokensOut, superseded?.tokensOut) : result.tokensOut,
          escalated: result.escalated || (accumulate && (item.escalated || Boolean(superseded?.escalated))),
          processedAt: now(),
        };

        // The version fences a command arriving during model processing.
        const current = { id: item.id, status: "PROCESSING" as const, draftVersion: item.draftVersion };
        if (result.ok) {
          const updated = await db.inboxItem.updateMany({
            where: current,
            data: {
              ...usageData,
              status: "DRAFT_READY",
              intent: result.draft.intent,
              draft: result.draft as unknown as Prisma.InputJsonValue,
              draftVersion: { increment: 1 },
              matchedPlanItemId: result.matchedPlanItemId,
              // Keep original receipt markers, but never leave a consumed
              // question active after the answer has been interpreted.
              ruleCodes: item.ruleCodes.includes(SCHEDULE_CLARIFICATION_USED)
                ? [...new Set([...item.ruleCodes.filter((code) => !code.startsWith("CAPTURE_SCHEDULE_ASK_")), ...result.ruleCodes])]
                : { push: result.ruleCodes },
              error: null,
            },
          });
          logResult(item, updated.count === 1 ? "DRAFT_READY" : "SUPERSEDED", null, result, startedAt);
          if (updated.count === 0 && attempt === 0 && deps.schedulePilotForUser?.(item.userId) === true && !item.ruleCodes.includes(SCHEDULE_JOINED_RULE)) {
            superseded = result;
            previousVersion = item.draftVersion;
            continue;
          }
          if (updated.count === 1 && deps.presenter) {
            try {
              await deps.presenter.present(item.id);
            } catch {
              console.error(`[capture-processor] inboxItemId=${item.id} code=CARD_SEND_FAILED`);
            }
          }
          return;
        }

        const failed = await db.inboxItem.updateMany({
          where: current,
          data: { ...usageData, status: "FAILED", error: result.code },
        });
        logResult(item, failed.count === 1 ? "FAILED" : "SUPERSEDED", result.code, result, startedAt);
        if (failed.count === 0 && attempt === 0 && deps.schedulePilotForUser?.(item.userId) === true && !item.ruleCodes.includes(SCHEDULE_JOINED_RULE)) {
          superseded = result;
          previousVersion = item.draftVersion;
          continue;
        }
        if (failed.count === 1 && deps.notifier) {
          try {
            const progressMessageId = item.cardMessageId !== null && item.cardMessageId > 0
              ? item.cardMessageId
              : null;
            if (deps.notifier.failed) {
              await deps.notifier.failed(
                Number(item.telegramChatId),
                progressMessageId,
                CAPTURE_PROCESSING_FAILED_TEXT,
              );
            } else {
              await deps.notifier.reply(Number(item.telegramChatId), CAPTURE_PROCESSING_FAILED_TEXT);
            }
          } catch {
            console.error(`[capture-processor] inboxItemId=${item.id} code=FAILURE_REPLY_FAILED`);
          }
        }
        return;
      }
    },
  };
}
