import type { ParsedCapture } from "./telegramUpdateParser";

/** Pilot-only machine markers; never store user text inside ruleCodes. */
export const SCHEDULE_SOURCE_RULE = "CAPTURE_SCHEDULE_SOURCE";
export const SCHEDULE_JOINED_RULE = "CAPTURE_SCHEDULE_JOINED";
export const SCHEDULE_REVISION_RULE = "CAPTURE_SCHEDULE_REVISION";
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
