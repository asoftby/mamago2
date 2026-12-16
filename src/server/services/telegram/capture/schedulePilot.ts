import type { ParsedCapture } from "./telegramUpdateParser";
import { isSavedScheduleCommand, SAVED_SCHEDULE_RULE } from "./savedScheduleCommand";

/** Pilot-only machine markers; never store user text inside ruleCodes. */
export const SCHEDULE_SOURCE_RULE = "CAPTURE_SCHEDULE_SOURCE";
export const SCHEDULE_JOINED_RULE = "CAPTURE_SCHEDULE_JOINED";
export const SCHEDULE_REVISION_RULE = "CAPTURE_SCHEDULE_REVISION";
export const SCHEDULE_EDIT_BUSY = "CAPTURE_SCHEDULE_EDIT_BUSY";
export const SCHEDULE_SOURCE_WAIT_MS = 12_000;
export const SCHEDULE_SOURCE_TTL_MS = 5 * 60_000;

export function isPlanCommand(text: string): boolean {
  return /(?:^|[^\p{L}])(?:запиши|записать|добавь|добавить|внеси|внести|составь|составить)(?![\p{L}])/iu.test(text);
}

export function isScheduleSource(capture: ParsedCapture): boolean {
  return capture.sourceKind === "FORWARD" ||
    (capture.sourceKind === "PHOTO" && !isPlanCommand(capture.text ?? ""));
}

/** Bind only a short schedule-related request, not a fully specified new event. */
export function isScheduleFollowup(capture: ParsedCapture): boolean {
  if (capture.sourceKind !== "TEXT" || capture.partKind !== "TEXT" || !capture.text || capture.mediaGroupId) return false;
  const text = capture.text;
  if (text.length > 500 || !isPlanCommand(text) || /\d{1,2}[:.]\d{2}/u.test(text)) return false;
  const schedule = /расписани[еяюи]|тренировк[аиу]|заняти[еяюй]/iu.test(text);
  const reference = /недел[юеиь]|групп[еауы]|(?:из|по)\s+(?:этого|этому)\s+сообщени/iu.test(text);
  return capture.replyToMessageId !== undefined ? schedule || reference : schedule && reference;
}

export function acceptsScheduleRevision(codes: readonly string[], actual: number, expected?: number): boolean {
  return expected === undefined ? !codes.includes(SCHEDULE_REVISION_RULE) : expected === actual;
}


/** Only fixed enum codes may become questions. Never display model-supplied prose. */
export const CLARIFICATION_KINDS = ["GROUP", "WEEK", "RECIPIENT"] as const;
export type ClarificationKind = typeof CLARIFICATION_KINDS[number];
export const SCHEDULE_CLARIFICATION_USED = "CAPTURE_SCHEDULE_CLARIFICATION_USED";
export const SCHEDULE_CLARIFICATION_UNRESOLVED = "CAPTURE_SCHEDULE_CLARIFICATION_UNRESOLVED";
export const SCHEDULE_CLARIFICATION_TTL_MS = 5 * 60_000;
export const clarificationRule = (kind: ClarificationKind) => "CAPTURE_SCHEDULE_ASK_" + kind;
export const SCHEDULE_CLARIFICATION_RULES = CLARIFICATION_KINDS.map(clarificationRule);
export function pendingClarification(codes: readonly string[]): ClarificationKind | undefined {
  return CLARIFICATION_KINDS.find((kind) => codes.includes(clarificationRule(kind)));
}
export function blocksScheduleConfirmation(codes: readonly string[]): boolean {
  return pendingClarification(codes) !== undefined || codes.includes(SCHEDULE_CLARIFICATION_UNRESOLVED) || codes.includes(SCHEDULE_EDIT_BUSY) || codes.includes(SAVED_SCHEDULE_RULE);
}
export const CLARIFICATION_QUESTIONS: Record<ClarificationKind, string> = {
  GROUP: "В какой группе занимается ребёнок?",
  WEEK: "На какую неделю добавить расписание? Укажите даты или напишите «на эту неделю» / «на следующую неделю».",
  RECIPIENT: "Для кого добавить это расписание?",
};

/** Implicit answers are short and conservative; an explicit reply can be more descriptive. */
export function isClarificationAnswer(kind: ClarificationKind, capture: ParsedCapture): boolean {
  if (capture.sourceKind !== "TEXT" || capture.partKind !== "TEXT" || !capture.text || capture.mediaGroupId) return false;
  const text = capture.text.trim();
  if (!text || text.length > 200 || /[\r\n]/u.test(text) || isPlanCommand(text) || isSavedScheduleCommand(text)) return false;
  if (capture.replyToMessageId !== undefined) return true;
  if (kind === "WEEK") return /недел|(?:^|\s)(?:эт[аоу]|следующ[аую]|текущ[аую])(?:$|\s)|\d{1,2}[.\/-]\d{1,2}|\d{1,2}\s*(?:–|—|-)\s*\d{1,2}/iu.test(text);
  return text.length <= 60 && /^[\p{L}\p{N}\s-]+$/u.test(text) && text.split(/\s+/u).length <= 3 &&
    !/завтра|сегодня|послезавтра|кино|встреч[аеиу]|отмен[аиить]/iu.test(text);
}
