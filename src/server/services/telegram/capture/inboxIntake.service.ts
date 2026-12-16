import { Prisma, type PrismaClient, type TelegramEnvironment } from "@prisma/client";
import type { PlanOwner } from "@/server/services/planOwner";
import { CAPTURE_LIMITS } from "./captureLimits";
import { CAPTURE_PROCESSING_FAILED_TEXT, CAPTURE_REPLIES } from "./captureReplies";
import { numberInboxParts } from "./inboxParts";
import type { InboxProcessor } from "./inboxProcessor";
import type { ParsedCapture } from "./telegramUpdateParser";
import {
  isScheduleFollowup, isScheduleSource, SCHEDULE_SOURCE_RULE, SCHEDULE_JOINED_RULE, SCHEDULE_SOURCE_WAIT_MS, SCHEDULE_SOURCE_TTL_MS,
  pendingClarification, isClarificationAnswer, SCHEDULE_CLARIFICATION_USED, SCHEDULE_CLARIFICATION_TTL_MS, SCHEDULE_REVISION_RULE,
} from "./schedulePilot";

/**
 * Intake of forwarded messages / screenshots into InboxItem + InboxItemPart
 * (forward-to-plan spec v1.3, section 6.3). Free of server-only imports so it
 * can run against a scratch database in tests; Telegram I/O is injected.
 *
 * Logging: codes and userId only. Never message text, chat ids, file ids or URLs.
 */
export type IntakeNotifier = {
  /** Best-effort: must never throw. */
  reply(chatId: number, text: string): Promise<void>;
  /** Best-effort typing indicator: must never throw. */
  typing(chatId: number): Promise<void>;
  /** Send one processing status; message id becomes the eventual preview card. */
  progress?(chatId: number, partKind: "TEXT" | "PHOTO"): Promise<number | null>;
  /** Edit the processing status to an error, falling back to a new reply. */
  failed?(chatId: number, messageId: number | null, text: string): Promise<void>;
};

export type InboxIntakeDeps = {
  db: PrismaClient;
  notifier: IntakeNotifier;
  processor: InboxProcessor;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
  /** Random extra delay before claiming, in ms. */
  jitter?: () => number;
  /** Optional test-only override; production always uses CAPTURE_LIMITS. */
  globalItemsPer24hLimit?: number;
  schedulePilotForUser?: (userId: string) => boolean;
};

export type RejectReason = "RATE_LIMITED" | "GLOBAL_RATE_LIMITED" | "PHOTO_RATE_LIMITED" | "TEXT_TOO_LONG" | "PHOTO_TOO_LARGE" | "UNSUPPORTED" | "SCHEDULE_SOURCE_AMBIGUOUS" | "SCHEDULE_SOURCE_MISSING" | "SCHEDULE_SOURCE_JOINED" | "CLARIFICATION_EXPIRED" | "CLARIFICATION_ALREADY_RECEIVED";

export type IntakeOutcome =
  | { status: "stored"; inboxItemId: string; debounceUntil: Date; isAlbumPart: boolean; joinedSource?: boolean; alreadyProcessing?: boolean; clarificationAnswered?: boolean }
  | { status: "truncated"; inboxItemId: string }
  | { status: "duplicate" }
  | { status: "rejected"; reason: RejectReason };

export type IntakeResult = {
  outcome: IntakeOutcome;
  /** Run after the HTTP response: waits for the debounce, claims, processes. */
  afterResponse: (() => Promise<void>) | null;
};

type StoreResult = IntakeOutcome;

const REJECT_REPLY: Record<RejectReason, string> = {
  RATE_LIMITED: CAPTURE_REPLIES.rateLimited,
  GLOBAL_RATE_LIMITED: CAPTURE_REPLIES.globalRateLimited,
  PHOTO_RATE_LIMITED: CAPTURE_REPLIES.photoRateLimited,
  TEXT_TOO_LONG: CAPTURE_REPLIES.textTooLong,
  PHOTO_TOO_LARGE: CAPTURE_REPLIES.photoTooLarge,
  UNSUPPORTED: CAPTURE_REPLIES.unsupported,
  SCHEDULE_SOURCE_AMBIGUOUS: "К какому сообщению относится расписание? Ответьте на нужное сообщение этим поручением.",
  SCHEDULE_SOURCE_MISSING: "Пришлите само расписание или ответьте на сообщение с ним, чтобы я мог его разобрать.",
  SCHEDULE_SOURCE_JOINED: "Поручение уже связано с расписанием. Проверьте карточку; для дальнейших правок используйте «Изменить».",
  CLARIFICATION_EXPIRED: "Срок ответа истёк. Пришлите расписание и поручение заново.",
  CLARIFICATION_ALREADY_RECEIVED: "Ответ уже принят. Проверьте обновлённое расписание.",
};

function logCode(code: string, userId: string): void {
  console.error(`[inbox-intake] code=${code} userId=${userId}`);
}

function isUpdateIdConflict(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") return false;
  const target = error.meta?.target;
  const fields = Array.isArray(target) ? target.map(String) : [String(target ?? "")];
  return fields.some((field) => field.includes("telegramUpdateId"));
}

/** Interactive-transaction limits: a receipt may wait behind other updates of the same user. */
const INTAKE_TX_OPTIONS = { maxWait: 5_000, timeout: 10_000 } as const;

/**
 * Per-user lock that serializes "count the 24h limit + create" so parallel
 * updates cannot overshoot it. Lock order is always user first, then album
 * (media group), in every receipt transaction, so no deadlock is possible.
 */
async function lockUserIntake(
  tx: Prisma.TransactionClient,
  owner: PlanOwner,
  environment: TelegramEnvironment,
): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${owner.userId}:${environment}`}))`;
}

/** Lock order for all writes: user -> global environment -> album. */
async function lockGlobalIntake(tx: Prisma.TransactionClient, environment: TelegramEnvironment): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`telegram:capture:global:${environment}`}))`;
}

export function createInboxIntake(deps: InboxIntakeDeps) {
  const { db, notifier, processor } = deps;
  const now = deps.now ?? (() => new Date());
  const globalItemsPer24hLimit = deps.globalItemsPer24hLimit ?? CAPTURE_LIMITS.maxItemsAcrossUsersPer24h;
  if (!Number.isSafeInteger(globalItemsPer24hLimit) || globalItemsPer24hLimit < 1) {
    throw new Error("invalid_global_capture_limit");
  }
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const jitter = deps.jitter ?? (() => Math.floor(Math.random() * CAPTURE_LIMITS.claimJitterMaxMs));

  function validate(capture: ParsedCapture): RejectReason | null {
    if (capture.partKind === "UNSUPPORTED") return "UNSUPPORTED";
    if (capture.text !== null && capture.text.length > CAPTURE_LIMITS.maxTextChars) return "TEXT_TOO_LONG";
    if (capture.partKind === "PHOTO" && (capture.photoTooLarge || !capture.fileId)) return "PHOTO_TOO_LARGE";
    return null;
  }

  async function isRateLimited(client: Pick<PrismaClient, "inboxItem">, userId: string): Promise<boolean> {
    const since = new Date(now().getTime() - CAPTURE_LIMITS.rateWindowMs);
    const count = await client.inboxItem.count({ where: { userId, createdAt: { gte: since } } });
    return count >= CAPTURE_LIMITS.maxItemsPer24h;
  }

  async function isGlobalRateLimited(client: Pick<PrismaClient, "inboxItem">, environment: TelegramEnvironment): Promise<boolean> {
    const since = new Date(now().getTime() - CAPTURE_LIMITS.rateWindowMs);
    return (await client.inboxItem.count({ where: { environment, createdAt: { gte: since } } })) >= globalItemsPer24hLimit;
  }

  async function isPhotoRateLimited(client: Pick<PrismaClient, "inboxItemPart">, userId: string, environment: TelegramEnvironment): Promise<boolean> {
    const since = new Date(now().getTime() - CAPTURE_LIMITS.rateWindowMs);
    return (await client.inboxItemPart.count({
      where: { environment, kind: "PHOTO", inboxItem: { userId, createdAt: { gte: since } } },
    })) >= CAPTURE_LIMITS.maxPhotosPer24h;
  }

  function partData(capture: ParsedCapture, environment: TelegramEnvironment, position: number) {
    return {
      environment,
      telegramUpdateId: BigInt(capture.updateId),
      telegramMessageId: capture.messageId,
      kind: capture.partKind === "PHOTO" ? ("PHOTO" as const) : ("TEXT" as const),
      text: capture.text,
      telegramFileId: capture.partKind === "PHOTO" ? capture.fileId : null,
      position,
    };
  }

  function itemData(
    owner: PlanOwner,
    environment: TelegramEnvironment,
    capture: ParsedCapture,
    debounceUntil: Date,
    ruleCodes: string[],
  ) {
    const createdAt = now();
    return {
      userId: owner.userId,
      environment,
      telegramChatId: BigInt(capture.chatId),
      mediaGroupId: capture.mediaGroupId,
      sourceKind: capture.sourceKind,
      anchorAt: capture.anchorAt,
      anchorIsForward: capture.anchorIsForward,
      debounceUntil,
      ruleCodes,
      createdAt,
      purgeAfter: new Date(createdAt.getTime() + CAPTURE_LIMITS.purgeAfterMs),
    };
  }

  function pilotSource(owner: PlanOwner, capture: ParsedCapture): boolean {
    return deps.schedulePilotForUser?.(owner.userId) === true && isScheduleSource(capture);
  }

  /** Under the existing per-user intake lock. One followup maximum per source.
   * RECEIVED is coalesced before a model call; PROCESSING is superseded by
   * version CAS and re-read by its worker; DRAFT_READY is reopened safely.
   */
  async function joinScheduleSource(
    tx: Prisma.TransactionClient,
    owner: PlanOwner,
    environment: TelegramEnvironment,
    capture: ParsedCapture,
  ): Promise<StoreResult | null> {
    if (deps.schedulePilotForUser?.(owner.userId) !== true || !isScheduleFollowup(capture)) return null;
    const replyTo = capture.replyToMessageId;
    for (let attempt = 0; attempt < 2; attempt++) {
      const candidates = await tx.inboxItem.findMany({
        where: {
          userId: owner.userId,
          environment,
          telegramChatId: BigInt(capture.chatId),
          createdAt: { gte: new Date(now().getTime() - SCHEDULE_SOURCE_TTL_MS) },
          ...(replyTo === undefined ? {} : { OR: [
            { cardMessageId: replyTo },
            { parts: { some: { telegramMessageId: replyTo } } },
          ] }),
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        // Inspect every recent receipt within the existing per-user daily bound:
        // a non-source between two candidates must not hide an ambiguous source.
        take: replyTo === undefined ? CAPTURE_LIMITS.maxItemsPer24h + 1 : 2,
        select: {
          id: true, status: true, draftVersion: true, ruleCodes: true, mediaGroupId: true,
          awaitingEditUntil: true, editCount: true,
          parts: { orderBy: { telegramMessageId: "desc" }, take: 1, select: { telegramMessageId: true } },
        },
      });
      const eligible = (item: typeof candidates[number]) =>
        item.ruleCodes.includes(SCHEDULE_SOURCE_RULE) &&
        !item.ruleCodes.includes(SCHEDULE_JOINED_RULE) &&
        (item.status === "RECEIVED" || item.status === "PROCESSING" || item.status === "DRAFT_READY") &&
        item.editCount === 0 && item.draftVersion <= 1 && item.awaitingEditUntil === null &&
        (item.parts[0]?.telegramMessageId ?? Number.MAX_SAFE_INTEGER) < capture.messageId;
      if (replyTo === undefined && candidates.length > CAPTURE_LIMITS.maxItemsPer24h) return { status: "rejected", reason: "SCHEDULE_SOURCE_AMBIGUOUS" };
      const latest = candidates[0];
      if (latest?.ruleCodes.includes(SCHEDULE_JOINED_RULE)) {
        return { status: "rejected", reason: "SCHEDULE_SOURCE_JOINED" };
      }
      if (!latest || !eligible(latest)) return { status: "rejected", reason: "SCHEDULE_SOURCE_MISSING" };
      if (candidates.slice(1).some(eligible)) return { status: "rejected", reason: "SCHEDULE_SOURCE_AMBIGUOUS" };

      const alreadyProcessing = latest.status === "PROCESSING";
      const debounceUntil = new Date(now().getTime() + (latest.mediaGroupId && !alreadyProcessing ? CAPTURE_LIMITS.albumDebounceMs : 0));
      const updated = await tx.inboxItem.updateMany({
        where: { id: latest.id, userId: owner.userId, environment, telegramChatId: BigInt(capture.chatId),
          status: latest.status, draftVersion: latest.draftVersion, awaitingEditUntil: null },
        data: {
          status: alreadyProcessing ? "PROCESSING" : "RECEIVED",
          draftVersion: { increment: 1 },
          debounceUntil,
          awaitingEditUntil: null,
          ...(latest.status === "DRAFT_READY" ? {
            draft: Prisma.DbNull, intent: null, matchedPlanItemId: null,
            ruleCodes: [...latest.ruleCodes.filter((code) => code === SCHEDULE_SOURCE_RULE || code.startsWith("ALBUM_") || code === "RECOVER_ATTEMPT"), SCHEDULE_JOINED_RULE],
          } : { ruleCodes: { push: SCHEDULE_JOINED_RULE } }),
        },
      });
      // One bounded retry if processing completed while we were selecting.
      if (updated.count !== 1) continue;
      const position = await tx.inboxItemPart.count({ where: { inboxItemId: latest.id } });
      await tx.inboxItemPart.create({ data: { inboxItemId: latest.id, ...partData(capture, environment, position) } });
      return { status: "stored", inboxItemId: latest.id, debounceUntil, isAlbumPart: Boolean(latest.mediaGroupId), joinedSource: true, alreadyProcessing };
    }
    return { status: "rejected", reason: "SCHEDULE_SOURCE_MISSING" };
  }

  /** Reuse the same inbox, source anchor and receipt deduplication for one answer. */
  async function answerScheduleClarification(
    tx: Prisma.TransactionClient,
    owner: PlanOwner,
    environment: TelegramEnvironment,
    capture: ParsedCapture,
  ): Promise<StoreResult | null> {
    if (deps.schedulePilotForUser?.(owner.userId) !== true || capture.sourceKind !== "TEXT" || !capture.text) return null;
    const latest = await tx.inboxItem.findFirst({
      where: {
        userId: owner.userId, environment, telegramChatId: BigInt(capture.chatId),
        ...(capture.replyToMessageId === undefined ? {} : { cardMessageId: capture.replyToMessageId }),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        id: true, status: true, ruleCodes: true, draftVersion: true, processedAt: true, purgeAfter: true,
        parts: { orderBy: { telegramMessageId: "desc" }, take: 1, select: { telegramMessageId: true } },
      },
    });
    if (!latest) return null;
    const kind = pendingClarification(latest.ruleCodes);
    if (!kind || !isClarificationAnswer(kind, capture)) return null;
    if (latest.ruleCodes.includes(SCHEDULE_CLARIFICATION_USED)) {
      return { status: "rejected", reason: "CLARIFICATION_ALREADY_RECEIVED" };
    }
    if (latest.status !== "DRAFT_READY" || !latest.processedAt ||
        now().getTime() - latest.processedAt.getTime() >= SCHEDULE_CLARIFICATION_TTL_MS ||
        latest.purgeAfter <= now() ||
        (latest.parts[0]?.telegramMessageId ?? Number.MAX_SAFE_INTEGER) >= capture.messageId) {
      return { status: "rejected", reason: "CLARIFICATION_EXPIRED" };
    }
    const debounceUntil = now();
    const updated = await tx.inboxItem.updateMany({
      where: { id: latest.id, userId: owner.userId, environment, telegramChatId: BigInt(capture.chatId),
        status: "DRAFT_READY", draftVersion: latest.draftVersion },
      data: {
        status: "RECEIVED", draftVersion: { increment: 1 }, debounceUntil,
        draft: Prisma.DbNull, intent: null, matchedPlanItemId: null, awaitingEditUntil: null,
        // Retain original source/command markers and the question kind for the
        // next model call; drop obsolete target/duplicate decisions.
        ruleCodes: [...new Set([...latest.ruleCodes.filter(code =>
          code === SCHEDULE_SOURCE_RULE || code === SCHEDULE_JOINED_RULE || code === SCHEDULE_REVISION_RULE ||
          code.startsWith("CAPTURE_SCHEDULE_ASK_") || code.startsWith("ALBUM_") || code === "RECOVER_ATTEMPT"),
          SCHEDULE_CLARIFICATION_USED])],
      },
    });
    if (updated.count !== 1) return { status: "rejected", reason: "CLARIFICATION_ALREADY_RECEIVED" };
    const position = await tx.inboxItemPart.count({ where: { inboxItemId: latest.id } });
    await tx.inboxItemPart.create({ data: { inboxItemId: latest.id, ...partData(capture, environment, position) } });
    return { status: "stored", inboxItemId: latest.id, debounceUntil, isAlbumPart: false, clarificationAnswered: true };
  }

  async function storeSingle(
    owner: PlanOwner,
    environment: TelegramEnvironment,
    capture: ParsedCapture,
  ): Promise<StoreResult> {
    const receiptKey = {
      environment_telegramUpdateId: { environment, telegramUpdateId: BigInt(capture.updateId) },
    };

    // Fast path outside the lock: a redelivered update exits quietly without
    // queueing behind the user lock, even at the rate limit.
    if (await db.inboxItemPart.findUnique({ where: receiptKey, select: { id: true } })) {
      return { status: "duplicate" };
    }

    try {
      return await db.$transaction(async (tx) => {
        await lockUserIntake(tx, owner, environment);
        await lockGlobalIntake(tx, environment);

        // Re-check under the lock (a concurrent delivery may have committed);
        // the unique index stays the final guard.
        if (await tx.inboxItemPart.findUnique({ where: receiptKey, select: { id: true } })) {
          return { status: "duplicate" } as const;
        }
        const clarified = await answerScheduleClarification(tx, owner, environment, capture);
        if (clarified) return clarified;
        const joined = await joinScheduleSource(tx, owner, environment, capture);
        if (joined) return joined;
        if (await isRateLimited(tx, owner.userId)) return { status: "rejected", reason: "RATE_LIMITED" } as const;
        if (await isGlobalRateLimited(tx, environment)) return { status: "rejected", reason: "GLOBAL_RATE_LIMITED" } as const;
        if (capture.partKind === "PHOTO" && await isPhotoRateLimited(tx, owner.userId, environment)) {
          return { status: "rejected", reason: "PHOTO_RATE_LIMITED" } as const;
        }

        const waitsForCommand = pilotSource(owner, capture);
        const debounceUntil = new Date(now().getTime() + (waitsForCommand ? SCHEDULE_SOURCE_WAIT_MS : 0));
        // Nested create in the same transaction: a duplicate update id rolls
        // everything back, so no orphaned InboxItem can remain.
        const item = await tx.inboxItem.create({
          data: {
            ...itemData(owner, environment, capture, debounceUntil, waitsForCommand ? [SCHEDULE_SOURCE_RULE] : []),
            parts: { create: partData(capture, environment, 0) },
          },
          select: { id: true },
        });
        return { status: "stored", inboxItemId: item.id, debounceUntil, isAlbumPart: false } as const;
      }, INTAKE_TX_OPTIONS);
    } catch (error) {
      if (isUpdateIdConflict(error)) return { status: "duplicate" };
      throw error;
    }
  }

  async function storeAlbumPart(
    owner: PlanOwner,
    environment: TelegramEnvironment,
    capture: ParsedCapture,
    mediaGroupId: string,
  ): Promise<StoreResult> {
    try {
      return await db.$transaction(async (tx) => {
        await lockUserIntake(tx, owner, environment);
        await lockGlobalIntake(tx, environment);
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${owner.userId}:${environment}:${mediaGroupId}`}))`;

        const already = await tx.inboxItemPart.findUnique({
          where: {
            environment_telegramUpdateId: { environment, telegramUpdateId: BigInt(capture.updateId) },
          },
          select: { id: true },
        });
        if (already) return { status: "duplicate" } as const;

        let debounceUntil = new Date(now().getTime() + CAPTURE_LIMITS.albumDebounceMs);

        const open = await tx.inboxItem.findFirst({
          where: { userId: owner.userId, environment, mediaGroupId, status: "RECEIVED" },
          orderBy: { createdAt: "desc" },
          select: { id: true, ruleCodes: true, debounceUntil: true },
        });

        if (open) {
          if (open.ruleCodes.includes(SCHEDULE_SOURCE_RULE)) {
            debounceUntil = new Date(Math.max(debounceUntil.getTime(), open.debounceUntil.getTime()));
          }
          if (capture.partKind === "PHOTO") {
            const photos = await tx.inboxItemPart.count({ where: { inboxItemId: open.id, kind: "PHOTO" } });
            if (photos >= CAPTURE_LIMITS.maxPhotosPerItem) {
              if (!open.ruleCodes.includes("ALBUM_TRUNCATED")) {
                await tx.inboxItem.update({
                  where: { id: open.id },
                  data: { ruleCodes: { push: "ALBUM_TRUNCATED" } },
                });
              }
              return { status: "truncated", inboxItemId: open.id } as const;
            }
          }

          if (capture.partKind === "PHOTO" && await isPhotoRateLimited(tx, owner.userId, environment)) {
            return { status: "rejected", reason: "PHOTO_RATE_LIMITED" } as const;
          }

          // Conditional extend: if a claim won the race in between, the
          // item is no longer RECEIVED and this part starts a new item.
          const extended = await tx.inboxItem.updateMany({
            where: { id: open.id, status: "RECEIVED" },
            data: { debounceUntil },
          });
          if (extended.count === 1) {
            const position = await tx.inboxItemPart.count({ where: { inboxItemId: open.id } });
            await tx.inboxItemPart.create({
              data: { inboxItemId: open.id, ...partData(capture, environment, position) },
            });
            return { status: "stored", inboxItemId: open.id, debounceUntil, isAlbumPart: true } as const;
          }
        }

        if (await isRateLimited(tx, owner.userId)) return { status: "rejected", reason: "RATE_LIMITED" } as const;
        if (await isGlobalRateLimited(tx, environment)) return { status: "rejected", reason: "GLOBAL_RATE_LIMITED" } as const;
        if (capture.partKind === "PHOTO" && await isPhotoRateLimited(tx, owner.userId, environment)) {
          return { status: "rejected", reason: "PHOTO_RATE_LIMITED" } as const;
        }

        const earlier = await tx.inboxItem.findFirst({
          where: { userId: owner.userId, environment, mediaGroupId },
          select: { id: true },
        });
        const waitsForCommand = pilotSource(owner, capture);
        if (waitsForCommand) debounceUntil = new Date(now().getTime() + SCHEDULE_SOURCE_WAIT_MS);
        const item = await tx.inboxItem.create({
          data: {
            ...itemData(owner, environment, capture, debounceUntil, [...(earlier ? ["ALBUM_LATE_PART"] : []), ...(waitsForCommand ? [SCHEDULE_SOURCE_RULE] : [])]),
            parts: { create: partData(capture, environment, 0) },
          },
          select: { id: true },
        });
        return { status: "stored", inboxItemId: item.id, debounceUntil, isAlbumPart: true } as const;
      }, INTAKE_TX_OPTIONS);
    } catch (error) {
      if (isUpdateIdConflict(error)) return { status: "duplicate" };
      throw error;
    }
  }

  /**
   * Reserve the preview message ID so concurrent album parts do not send
   * duplicate acknowledgements. -1 is a temporary reservation, never sent
   * to Telegram as a message ID. A restart/recovery can still send the card.
   */
  async function announceProgress(inboxItemId: string, capture: ParsedCapture): Promise<void> {
    if (!notifier.progress) return;
    const reserved = await db.inboxItem.updateMany({
      where: { id: inboxItemId, status: "RECEIVED", cardMessageId: null },
      data: { cardMessageId: -1 },
    });
    if (reserved.count !== 1) return;

    try {
      const messageId = await notifier.progress(
        capture.chatId,
        capture.partKind === "PHOTO" ? "PHOTO" : "TEXT",
      );
      if (!messageId || messageId <= 0) throw new Error("STATUS_SEND_FAILED");
      await db.inboxItem.updateMany({
        where: { id: inboxItemId, cardMessageId: -1 },
        data: { cardMessageId: messageId },
      });
    } catch {
      // Keep parsing even if Telegram rejects the progress message.
      // Presenter treats null and -1 as unsent; no id is leaked to logs.
      await db.inboxItem.updateMany({
        where: { id: inboxItemId, cardMessageId: -1 },
        data: { cardMessageId: null },
      });
      console.error("[inbox-intake] code=PROGRESS_SEND_FAILED");
    }
  }

  async function notifyFailed(inboxItemId: string, chatId: number): Promise<void> {
    const item = await db.inboxItem.findUnique({
      where: { id: inboxItemId },
      select: { cardMessageId: true },
    });
    const messageId = item?.cardMessageId && item.cardMessageId > 0
      ? item.cardMessageId
      : null;
    if (notifier.failed) {
      await notifier.failed(chatId, messageId, CAPTURE_PROCESSING_FAILED_TEXT);
    } else {
      await notifier.reply(chatId, CAPTURE_PROCESSING_FAILED_TEXT);
    }
  }

  /** Compare-and-set claim: exactly one caller wins. */
  async function claim(inboxItemId: string): Promise<boolean> {
    const result = await db.inboxItem.updateMany({
      where: { id: inboxItemId, status: "RECEIVED", debounceUntil: { lte: now() } },
      data: { status: "PROCESSING", debounceUntil: now() },
    });
    return result.count === 1;
  }


  async function processWhenReady(
    owner: PlanOwner,
    capture: ParsedCapture,
    stored: Extract<IntakeOutcome, { status: "stored" }>,
  ): Promise<void> {
    try {
      try {
        await announceProgress(stored.inboxItemId, capture);
      } catch {
        console.error("[inbox-intake] code=PROGRESS_UPDATE_FAILED");
      }
      if (stored.isAlbumPart || stored.debounceUntil.getTime() > now().getTime()) {
        const wait = Math.max(0, stored.debounceUntil.getTime() - now().getTime()) + jitter();
        await sleep(wait);
      }
      if (!(await claim(stored.inboxItemId))) return;

      await numberInboxParts(db, stored.inboxItemId);
      try {
        await notifier.typing(capture.chatId);
      } catch {
        console.error("[inbox-intake] code=TYPING_SEND_FAILED");
      }
      try {
        await processor.process(stored.inboxItemId);
      } catch {
        logCode("PROCESSOR_ERROR", owner.userId);
        const failed = await db.inboxItem.updateMany({
          where: { id: stored.inboxItemId, status: "PROCESSING" },
          data: { status: "FAILED", error: "PROCESSOR_ERROR", processedAt: now() },
        });
        if (failed.count === 1) await notifyFailed(stored.inboxItemId, capture.chatId);
      }
    } catch {
      logCode("AFTER_RESPONSE_ERROR", owner.userId);
    }
  }

  return {
    /**
     * Stores the update (before the HTTP response) and returns the deferred
     * processing step. Throws only when the database write itself failed, so
     * the caller can answer 500 and let Telegram redeliver (idempotent).
     */
    async receive(
      owner: PlanOwner,
      environment: TelegramEnvironment,
      capture: ParsedCapture,
    ): Promise<IntakeResult> {
      const rejected = validate(capture);
      if (rejected) {
        await notifier.reply(capture.chatId, REJECT_REPLY[rejected]);
        return { outcome: { status: "rejected", reason: rejected }, afterResponse: null };
      }

      const outcome = capture.mediaGroupId
        ? await storeAlbumPart(owner, environment, capture, capture.mediaGroupId)
        : await storeSingle(owner, environment, capture);

      if (outcome.status === "rejected") {
        await notifier.reply(capture.chatId, REJECT_REPLY[outcome.reason]);
        return { outcome, afterResponse: null };
      }
      if (outcome.status !== "stored") return { outcome, afterResponse: null };

      // Acknowledge immediately, before the HTTP response and before LLM work.
      // The card later edits this same Telegram message; the CAS prevents album duplicates.
      if (outcome.clarificationAnswered) {
        await notifier.reply(capture.chatId, "Уточнение принято. Обновляю расписание.");
      } else if (outcome.joinedSource) {
        await notifier.reply(capture.chatId, "Поручение принято. Разбираю расписание с учётом ваших указаний.");
        if (outcome.alreadyProcessing) return { outcome, afterResponse: null };
      } else {
        await announceProgress(outcome.inboxItemId, capture);
      }
      return { outcome, afterResponse: () => processWhenReady(owner, capture, outcome) };
    },

    /** Exposed for tests: the CAS claim used by the deferred step. */
    claim,
  };
}

export type InboxIntake = ReturnType<typeof createInboxIntake>;
