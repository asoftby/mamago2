import type { NotificationDeliveryStatus } from "@prisma/client";

/** All displayed status metrics describe the same bounded delivery-history rows. */
export function summarizeNotificationDeliveries(rows: readonly { status: NotificationDeliveryStatus }[]) {
  const counts: Record<NotificationDeliveryStatus, number> = { SENT: 0, PENDING: 0, FAILED: 0, SKIPPED: 0 };
  for (const row of rows) counts[row.status]++;
  return counts;
}

/** A full limited result set is a lower bound, never an exact total. */
export function formatBoundedFailures(count: number, limit: number): string {
  return count >= limit ? "Не менее " + limit : String(count);
}

/** Manual admin test mode is distinct from the registration SMS provider mode. */
export function describeSmsTestMode(isProduction: boolean, tokenConfigured: boolean): string {
  if (!isProduction) return "Ручной тест: симуляция (без отправки)";
  return tokenConfigured ? "Ручной тест: реальная отправка" : "Ручной тест: требуется настройка токена";
}

/** Primary SMS card: registration readiness (NODE_ENV) and admin test mode (APP_ENV) can diverge. */
export function describeSmsChannelStatus(input: { registrationLive: boolean; isProduction: boolean; tokenConfigured: boolean }): string {
  const registration = !input.registrationLive
    ? "симуляция (без отправки)"
    : input.tokenConfigured ? "реальная отправка" : "требуется настройка токена";
  return "Регистрация: " + registration + " · " + describeSmsTestMode(input.isProduction, input.tokenConfigured);
}

/** A matching webhook alone is not healthy while updates are queued or Telegram reports an error. */
export function describeTelegramWebhookOk(pendingUpdateCount: number, lastErrorMessage: string | null): string {
  const issues = [
    pendingUpdateCount > 0 ? "в очереди обновлений: " + pendingUpdateCount : null,
    lastErrorMessage ? "последняя ошибка: " + lastErrorMessage : null,
  ].filter(Boolean);
  return ["Бот и webhook проверены", ...issues].join(" · ");
}
