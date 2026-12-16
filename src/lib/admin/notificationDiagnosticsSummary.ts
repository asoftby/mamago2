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
