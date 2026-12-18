import type {
  NotificationScenario,
  PlanEventReminderContext,
  PlanTomorrowDigestContext,
  RenderedNotificationContent,
  SendNotificationContext,
} from "@/lib/notifications/domainContracts";
import { DEFAULT_NOTIFICATION_TIME_ZONE } from "@/lib/notifications/userNotificationSchedule";

export function formatTime(
  date: Date,
  timeZone: string = DEFAULT_NOTIFICATION_TIME_ZONE,
): string {
  return new Intl.DateTimeFormat("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(date);
}

export function formatDateKey(
  date: Date,
  timeZone: string = DEFAULT_NOTIFICATION_TIME_ZONE,
): string {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone,
  }).format(date);
}

function renderPlanEvent2hBefore(
  context: SendNotificationContext,
): RenderedNotificationContent {
  const planContext = context as PlanEventReminderContext;
  const timeZone = planContext.timeZone ?? DEFAULT_NOTIFICATION_TIME_ZONE;
  const startsAtLabel = formatTime(planContext.startsAt, timeZone);
  const ctaUrl = `/me/plan?date=${formatDateKey(planContext.startsAt, timeZone)}&focus=${encodeURIComponent(planContext.planItemId)}`;

  return {
    title: "Скоро в плане",
    body: `В ${startsAtLabel}: ${planContext.eventTitle}`,
    ctaLabel: "Открыть план",
    ctaUrl,
  };
}

function renderDigestLine(
  item: PlanTomorrowDigestContext["items"][number],
  timeZone: string,
): string {
  const timeLabel = item.startsAt
    ? formatTime(item.startsAt, timeZone) + (item.endsAt && item.endsAt > item.startsAt
      ? `–${formatTime(item.endsAt, timeZone)}` : "")
    : "Время не указано";
  const address = formatDigestAddress(item);
  return [
    `${timeLabel} · ${item.eventTitle}`,
    item.participantName?.trim() ? `👤 ${item.participantName.trim()}` : null,
    item.placeName?.trim() && item.placeName.trim() !== address ? `📍 ${item.placeName.trim()}` : null,
    address ? (item.placeName?.trim() && item.placeName.trim() !== address ? address : `📍 ${address}`) : null,
  ].filter(Boolean).join("\n");
}

/** City belongs to the event, never to the recipient profile. */
export function formatDigestAddress(item: PlanTomorrowDigestContext["items"][number]): string {
  const city = item.cityName?.trim() ?? "";
  const address = item.address?.trim() ?? "";
  if (!city) return address;
  if (!address) return city;
  const normalized = address.toLocaleLowerCase("ru-RU").split(/[^\p{L}\p{N}]+/u);
  const cityTokens = city.toLocaleLowerCase("ru-RU").split(/[^\p{L}\p{N}]+/u);
  const containsCity = normalized.some((_, index) =>
    cityTokens.every((token, offset) => normalized[index + offset] === token));
  return containsCity ? address : `${city}, ${address}`;
}

export function formatDigestDate(dateKey: string): string {
  const date = new Date(`${dateKey}T12:00:00Z`);
  if (!Number.isFinite(date.getTime())) return dateKey;
  const label = new Intl.DateTimeFormat("ru-RU", {
    weekday: "long", day: "numeric", month: "long", timeZone: "UTC",
  }).format(date);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function buildDigestBody(context: PlanTomorrowDigestContext): string {
  return `${formatDigestDate(context.digestDate)}\n\n${buildDigestItemsText(context.items, context.timeZone)}`;
}

/** Готовый текст позиций дайджеста — переиспользуется шаблонным payload-builder'ом. */
export function buildDigestItemsText(
  items: PlanTomorrowDigestContext["items"],
  timeZone: string = DEFAULT_NOTIFICATION_TIME_ZONE,
): string {
  return items
    .slice()
    .sort((left, right) => {
      const leftTs = left.startsAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
      const rightTs = right.startsAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
      return leftTs - rightTs;
    })
    .map((item) => renderDigestLine(item, timeZone))
    .join("\n\n");
}

function renderPlanTomorrowDigest(
  context: PlanTomorrowDigestContext,
): RenderedNotificationContent {
  const body = buildDigestBody(context);

  return {
    title: "Ваш план на завтра",
    body,
    ctaLabel: "Открыть мой план",
    ctaUrl: `/me/plan?date=${encodeURIComponent(context.digestDate)}`,
  };
}

export function renderNotificationContentCore(
  scenario: NotificationScenario,
  context: SendNotificationContext,
): RenderedNotificationContent {
  switch (scenario) {
    case "PLAN_EVENT_2H_BEFORE":
      return renderPlanEvent2hBefore(context);
    case "PLAN_TOMORROW_DIGEST":
      return renderPlanTomorrowDigest(context as PlanTomorrowDigestContext);
    default: {
      const exhaustiveCheck: never = scenario;
      return exhaustiveCheck;
    }
  }
}
