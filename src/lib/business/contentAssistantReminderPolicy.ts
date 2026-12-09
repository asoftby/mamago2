/** Pure scheduling policy; delivery must separately enforce membership, opt-out and idempotency. */
const DAY_MS = 24 * 60 * 60 * 1000;
const DELAYS = [3, 7, 14, 30] as const;
const minskClock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Minsk", weekday: "short", hour: "2-digit", hourCycle: "h23",
});

export function contentAssistantReminderDueAt(from: Date, sentCount: number): Date {
  const index = Math.min(DELAYS.length - 1, Math.max(0, Math.trunc(sentCount)));
  return new Date(from.getTime() + DELAYS[index] * DAY_MS);
}

export function isContentAssistantReminderWindow(now: Date): boolean {
  const parts = minskClock.formatToParts(now);
  const weekday = parts.find((part) => part.type === "weekday")?.value;
  const hour = parts.find((part) => part.type === "hour")?.value;
  return weekday !== "Sat" && weekday !== "Sun" && hour === "11";
}

export function shouldSendContentAssistantReminder(input: {
  now: Date;
  nextDueAt: Date;
  hasRecommendations: boolean;
  hasContentActivity: boolean;
  telegramEnabled: boolean;
}): boolean {
  return input.telegramEnabled && input.hasRecommendations && !input.hasContentActivity
    && input.now >= input.nextDueAt && isContentAssistantReminderWindow(input.now);
}
