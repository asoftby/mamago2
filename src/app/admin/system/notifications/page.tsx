import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import {
  NotificationAudience,
  NotificationChannel,
  NotificationDeliveryStatus,
  NotificationType,
} from "@prisma/client";
import prisma from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth/server";
import { isProductionAppEnv } from "@/lib/config/productionEnvGuard";
import { readAuditSmsId } from "@/lib/sms/smsByStatus";
import { latestCheckableSmsQuery } from "@/server/notifications/smsAdminDeliveryPolicy";
import { emailService } from "@/features/email/server/email-service";
import { getTelegramConfig } from "@/server/config/telegram.config";
import { getTelegramDiagnostics } from "@/server/services/telegram/telegramDiagnostics.service";
import { collectPartyDeliveryMetrics } from "@/server/ops/metrics/collectors/partyDelivery";
import {
  reconcileStalePendingDeliveries,
  STALE_PENDING_THRESHOLD_MINUTES,
} from "@/server/services/notificationDelivery.service";
import {
  AdminNotificationTestButtons,
  ResendDeliveryButton,
} from "./AdminNotificationsDiagnosticsClient";
import { TableContainer } from "@/components/ui/table";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { NOTIFICATION_AUDIENCE_LABELS_RU, ROLE_LABELS_RU } from "@/lib/admin/labels.ru";
import { summarizeNotificationDeliveries, formatBoundedFailures, describeSmsTestMode, describeSmsChannelStatus, describeTelegramWebhookOk } from "@/lib/admin/notificationDiagnosticsSummary";

const channelLabels: Record<NotificationChannel, string> = {
  IN_APP: "В приложении", EMAIL: "Email", TELEGRAM: "Telegram",
};
const statusLabels: Record<NotificationDeliveryStatus, string> = {
  PENDING: "В очереди", SENT: "Отправлено", FAILED: "Ошибка", SKIPPED: "Пропущено",
};

type SearchParams = Record<string, string | string[] | undefined>;

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function AdminSystemNotificationsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const viewer = await getCurrentUser();
  if (!viewer || viewer.role !== "ADMIN") {
    redirect("/admin");
  }

  const params = await searchParams;
  const type = firstParam(params.type);
  const audience = firstParam(params.audience);
  const channel = firstParam(params.channel);
  const status = firstParam(params.status);

  const notificationWhere = {
    ...(type && Object.values(NotificationType).includes(type as NotificationType)
      ? { type: type as NotificationType }
      : {}),
    ...(audience && Object.values(NotificationAudience).includes(audience as NotificationAudience)
      ? { audience: audience as NotificationAudience }
      : {}),
    ...((channel && Object.values(NotificationChannel).includes(channel as NotificationChannel)) ||
    (status && Object.values(NotificationDeliveryStatus).includes(status as NotificationDeliveryStatus))
      ? {
          deliveries: {
            some: {
              ...(channel ? { channel: channel as NotificationChannel } : {}),
              ...(status ? { status: status as NotificationDeliveryStatus } : {}),
            },
          },
        }
      : {}),
  };

  const deliveryWhere = {
    ...(channel && Object.values(NotificationChannel).includes(channel as NotificationChannel)
      ? { channel: channel as NotificationChannel }
      : {}),
    ...(status && Object.values(NotificationDeliveryStatus).includes(status as NotificationDeliveryStatus)
      ? { status: status as NotificationDeliveryStatus }
      : {}),
    ...(type && Object.values(NotificationType).includes(type as NotificationType)
      ? { notification: { type: type as NotificationType } }
      : {}),
  };

  // Lazy reconciliation: deliveries stuck in PENDING (process died between
  // upsert and the post-send update) become FAILED + STALE_PENDING_TIMEOUT
  // and get the manual Resend action below.
  const reconciledCount = await reconcileStalePendingDeliveries();

  const [notifications, deliveries, failedDeliveries, pendingCount, lastSmsFailure, lastSuccessfulSmsTest] = await Promise.all([
    prisma.notification.findMany({
      where: notificationWhere,
      orderBy: { createdAt: "desc" },
      take: 40,
      include: {
        user: { select: { email: true, role: true } },
        deliveries: {
          orderBy: { createdAt: "desc" },
          take: 5,
        },
      },
    }),
    prisma.notificationDelivery.findMany({
      where: deliveryWhere,
      orderBy: { createdAt: "desc" },
      take: 80,
      include: {
        notification: {
          select: {
            id: true,
            type: true,
            title: true,
            audience: true,
          },
        },
        user: {
          select: { email: true },
        },
      },
    }),
    prisma.notificationDelivery.findMany({
      where: { status: "FAILED" },
      orderBy: { createdAt: "desc" },
      take: 20,
      include: {
        notification: {
          select: { id: true, type: true, title: true },
        },
      },
    }),
    prisma.notificationDelivery.count({
      where: { status: "PENDING", channel: { in: ["EMAIL", "TELEGRAM"] } },
    }),
    prisma.notification.findFirst({
      where: { type: "SYSTEM", audience: "ADMIN", title: "Сбой отправки SMS" },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true, metadata: true },
    }),
    prisma.adminAuditLog.findFirst(latestCheckableSmsQuery(viewer.id)),
  ]);

  const smsFailureMetadata =
    lastSmsFailure?.metadata && typeof lastSmsFailure.metadata === "object" &&
    !Array.isArray(lastSmsFailure.metadata)
      ? lastSmsFailure.metadata as Record<string, unknown>
      : null;
  const smsFailureReason = typeof smsFailureMetadata?.reason === "string"
    ? smsFailureMetadata.reason
    : "неизвестно";
  const smsRegistrationLive = !(process.env.NODE_ENV === "development" && process.env.FORCE_SMS !== "true");
  const smsProviderMode = smsRegistrationLive ? "LIVE — отправка включена" : "SIMULATED — SMS не отправляются";
  const smsTokenSet = Boolean(
    process.env.SMS_BY_TOKEN &&
      !["YOUR_TOKEN_HERE", "your_sms_by_token_here"].includes(process.env.SMS_BY_TOKEN),
  );

  const emailHealth = emailService.getHealth();
  const telegramConfig = getTelegramConfig();
  let telegramLive: Awaited<ReturnType<typeof getTelegramDiagnostics>> | null = null;
  try {
    telegramLive = await getTelegramDiagnostics();
  } catch (error) {
    console.error("[admin:notifications] telegram diagnostics failed", error);
  }

  // Read-only booking-delivery diagnostics. A failed metric query must not
  // hide existing admin notifications or silently render failures as zero.
  let partyHealth: Awaited<ReturnType<typeof collectPartyDeliveryMetrics>> | null = null;
  try {
    partyHealth = await collectPartyDeliveryMetrics({ prisma, now: new Date() });
  } catch {
    console.error("[admin:notifications] party delivery health unavailable");
  }
  const partyCount = (metric: string) => partyHealth?.find((sample) => sample.metric === metric)?.value;
  const deliverySummary = summarizeNotificationDeliveries(deliveries);
  const recentFailureCount = formatBoundedFailures(failedDeliveries.length, 20);
  const smsTestMode = describeSmsTestMode(isProductionAppEnv(), smsTokenSet);
  const lastSmsFailureLabel = lastSmsFailure
    ? lastSmsFailure.createdAt.toLocaleString("ru-RU") + " (" + smsFailureReason + ")"
    : "не зарегистрирован";

  return (
    <div className="min-w-0 space-y-6 p-4 sm:p-6">
      <AdminPageHeader
        title="Уведомления"
        subtitle="Мониторинг каналов, тестовые отправки и журнал доставки"
      />

      <section aria-label="Каналы уведомлений">
        <AdminNotificationTestButtons
          canCheckSmsDelivery={isProductionAppEnv() && readAuditSmsId(lastSuccessfulSmsTest?.metadata) !== null}
          channelStatus={{
            email: !emailHealth.enabled ? "Отправка отключена" : !emailHealth.configured ? "Требуется настройка" : emailHealth.debugRedirect ? "Включено перенаправление" : "Настроен",
            telegram: !telegramConfig.botToken ? "Требуется настройка" : !telegramLive?.botUsername ? "Проверка бота недоступна" : telegramLive.urlStatus.kind === "ok" ? describeTelegramWebhookOk(telegramLive.webhook?.pendingUpdateCount ?? 0, telegramLive.webhook?.lastErrorMessage ?? null) : "Проверьте webhook",
            sms: describeSmsChannelStatus({ registrationLive: smsRegistrationLive, isProduction: isProductionAppEnv(), tokenConfigured: smsTokenSet }),
          }}
        />
      </section>

      <section aria-labelledby="system-health" className="space-y-3">
        <h2 id="system-health" className="text-lg font-semibold">Состояние системы <span className="text-sm font-normal text-stone-600">· без фильтров</span></h2>
        <Card className="min-w-0 gap-3 p-4 sm:p-5">
          <dl className="grid min-w-0 gap-4 text-sm sm:grid-cols-2">
            <div className="min-w-0">
              <dt className="text-stone-600">Ошибки доставки (все каналы)</dt>
              <dd className={"mt-1 font-semibold " + (failedDeliveries.length ? "text-rose-700" : "text-stone-900")}>{recentFailureCount}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-stone-600">В очереди Email и Telegram</dt>
              <dd className="mt-1 font-semibold tabular-nums">{pendingCount}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-stone-600">Последний зарегистрированный сбой SMS</dt>
              <dd className="mt-1 font-semibold [overflow-wrap:anywhere]">{lastSmsFailureLabel}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-stone-600">Праздники — доставка</dt>
              <dd className="mt-1 [overflow-wrap:anywhere]">
                {partyHealth ? (
                  <span>Исчерпано попыток: {partyCount("party.outbox_failed_exhausted") ?? "н/д"} · Ошибки Telegram: {partyCount("party.telegram_delivery_failed") ?? "н/д"} · Зависшие Telegram: {partyCount("party.telegram_pending_stale") ?? "н/д"}</span>
                ) : "Диагностика недоступна"}
              </dd>
            </div>
          </dl>
          {reconciledCount > 0 && <p className="text-sm text-rose-700">При открытии отмечено ошибок зависших отправок: {reconciledCount}</p>}
        </Card>
      </section>

      <section aria-labelledby="delivery-summary" className="space-y-3">
        <h2 id="delivery-summary" className="text-lg font-semibold">Статистика показанных доставок</h2>
        <p className="text-sm text-stone-600">Последние {deliveries.length} записей (не более 80, с фильтрами типа, канала и статуса). Пропущено: {deliverySummary.SKIPPED}.</p>
        <div className="grid min-w-0 gap-3 xl:grid-cols-3">
          <Metric title="Отправлено" value={deliverySummary.SENT} />
          <Metric title="В очереди" value={deliverySummary.PENDING} />
          <Metric title="Ошибки" value={deliverySummary.FAILED} />
        </div>
        <p className="text-xs text-stone-600">Статус «Отправлено» не гарантирует доставку на устройство получателя.</p>
      </section>

      <section aria-labelledby="notification-journal" className="min-w-0 space-y-3">
        <h2 id="notification-journal" className="text-lg font-semibold">Журнал уведомлений</h2>
        <Card className="min-w-0 gap-3 p-4 sm:p-5">
          <form className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <FilterSelect label="Тип (код)" name="type" value={type}>
              <option value="">Все</option>
              {Object.values(NotificationType).map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect label="Аудитория" name="audience" value={audience}>
              <option value="">Все</option>
              {Object.values(NotificationAudience).map((item) => (
                <option key={item} value={item}>
                  {NOTIFICATION_AUDIENCE_LABELS_RU[item]}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect label="Канал" name="channel" value={channel}>
              <option value="">Все</option>
              {Object.values(NotificationChannel).map((item) => (
                <option key={item} value={item}>
                  {channelLabels[item]}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect label="Статус" name="status" value={status}>
              <option value="">Все</option>
              {Object.values(NotificationDeliveryStatus).map((item) => (
                <option key={item} value={item}>
                  {statusLabels[item]}
                </option>
              ))}
            </FilterSelect>
            <div className="flex flex-wrap gap-2 sm:col-span-2 xl:col-span-4">
              <Button type="submit" variant="business">Применить</Button>
              <Button asChild variant="outline"><Link href="/admin/system/notifications">Сбросить</Link></Button>
            </div>
          </form>
        </Card>

        <Card className="min-w-0 gap-3 p-4 sm:p-5">
          <h2 className="text-lg font-semibold text-stone-950">Последние уведомления</h2>
          <div className="mt-4">
            <TableContainer
              minWidthClassName="min-w-[720px]"
              scrollLabel="Таблица последних уведомлений, прокручивается по горизонтали"
            >
            <table className="min-w-full text-sm">
              <thead className="text-left text-stone-500">
                <tr>
                  <th scope="col" className="pb-2 pr-4">Дата</th>
                  <th scope="col" className="pb-2 pr-4">Тип</th>
                  <th scope="col" className="pb-2 pr-4">Аудитория</th>
                  <th scope="col" className="pb-2 pr-4">Пользователь</th>
                  <th scope="col" className="pb-2 pr-4">Объект</th>
                  <th scope="col" className="pb-2 pr-4">Доставка</th>
                </tr>
              </thead>
              <tbody>
                {notifications.length === 0 && <tr><td colSpan={6} className="py-6 text-center text-stone-500">Уведомлений нет</td></tr>}
                {notifications.map((notification) => (
                  <tr key={notification.id} className="border-t border-stone-100 align-top">
                    <td className="py-3 pr-4 whitespace-nowrap text-stone-500">
                      {notification.createdAt.toLocaleString("ru-RU")}
                    </td>
                    <td className="py-3 pr-4">
                      <div className="font-medium text-stone-900">{notification.title}</div>
                      <div className="text-xs text-stone-500">{notification.type}</div>
                    </td>
                    <td className="py-3 pr-4">{NOTIFICATION_AUDIENCE_LABELS_RU[notification.audience ?? "USER"]}</td>
                    <td className="py-3 pr-4">{notification.user.email ?? ROLE_LABELS_RU[notification.user.role]}</td>
                    <td className="max-w-[20rem] [overflow-wrap:anywhere] py-3 pr-4 text-xs text-stone-600">
                      {notification.entityType ?? "—"} / {notification.entityId ?? "—"}
                    </td>
                    <td className="max-w-[20rem] [overflow-wrap:anywhere] py-3 pr-4 text-xs text-stone-600">
                      {notification.deliveries.length === 0 ? "—" : notification.deliveries.map((delivery) => (
                        <div key={delivery.id}>
                          {channelLabels[delivery.channel]}: {statusLabels[delivery.status]}
                        </div>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </TableContainer>
          </div>
        </Card>

        <Card className="min-w-0 gap-3 p-4 sm:p-5">
          <h2 className="text-lg font-semibold text-stone-950">История доставки</h2>
          <div className="mt-4">
            <TableContainer
              minWidthClassName="min-w-[820px]"
              scrollLabel="Таблица доставок уведомлений, прокручивается по горизонтали"
            >
            <table className="min-w-full text-sm">
              <thead className="text-left text-stone-500">
                <tr>
                  <th scope="col" className="pb-2 pr-4">Дата</th>
                  <th scope="col" className="pb-2 pr-4">Канал</th>
                  <th scope="col" className="pb-2 pr-4">Статус</th>
                  <th scope="col" className="pb-2 pr-4">Уведомление</th>
                  <th scope="col" className="pb-2 pr-4">Получатель</th>
                  <th scope="col" className="pb-2 pr-4">Ошибка</th>
                  <th scope="col" className="pb-2 pr-4">Действие</th>
                </tr>
              </thead>
              <tbody>
                {deliveries.length === 0 && <tr><td colSpan={7} className="py-6 text-center text-stone-500">Доставок нет</td></tr>}
                {deliveries.map((delivery) => (
                  <tr key={delivery.id} className="border-t border-stone-100 align-top">
                    <td className="py-3 pr-4 whitespace-nowrap text-stone-500">
                      {delivery.createdAt.toLocaleString("ru-RU")}
                    </td>
                    <td className="py-3 pr-4">{channelLabels[delivery.channel]}</td>
                    <td className="py-3 pr-4">{statusLabels[delivery.status]}</td>
                    <td className="py-3 pr-4">
                      <div className="font-medium text-stone-900">{delivery.notification?.title ?? "Без связанного уведомления"}</div>
                      <div className="text-xs text-stone-500">{delivery.notification?.type ?? "—"}</div>
                    </td>
                    <td className="py-3 pr-4">{delivery.user.email ?? "—"}</td>
                    <td className="max-w-[24rem] [overflow-wrap:anywhere] py-3 pr-4 text-xs text-rose-700">{delivery.errorMessage ?? "—"}</td>
                    <td className="py-3 pr-4">
                      {delivery.status === "FAILED" &&
                      (delivery.channel === "EMAIL" || delivery.channel === "TELEGRAM") ? (
                        <ResendDeliveryButton deliveryId={delivery.id} />
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </TableContainer>
          </div>
        </Card>
      </section>

      <Card className="min-w-0 gap-3 p-4 sm:p-5">
        <details>
          <summary className="cursor-pointer font-semibold">Расширенная диагностика</summary>
          <div className="mt-4 grid min-w-0 gap-3 md:grid-cols-2">
            <HealthCard
              title="SMS — регистрация"
              lines={[
                `Режим регистрационных SMS: ${smsProviderMode}`,
                `SMS_BY_TOKEN: ${smsTokenSet ? "SET" : "MISSING"}`,
                smsTestMode,
                `Последнее тестовое SMS с сохранённым ID: ${lastSuccessfulSmsTest?.createdAt.toLocaleString("ru-RU") ?? "нет"}`,
                `Последний сбой: ${lastSmsFailure
                  ? `${lastSmsFailure.createdAt.toLocaleString("ru-RU")} (${smsFailureReason})`
                  : "не зарегистрирован"}`,
                "HTTP 200 сам по себе не означает отправку: нужен ответ провайдера с ID и статусом принятия.",
                "Статус принятия в очередь не гарантирует доставку на телефон.",
              ]}
            />
            <HealthCard
              title="Email"
              lines={[
                `EMAIL_ENABLED: ${emailHealth.enabled ? "ON" : "OFF"}`,
                `Configured: ${emailHealth.configured ? "YES" : "NO"}`,
                `Missing env: ${emailHealth.missingKeys.length > 0 ? emailHealth.missingKeys.join(", ") : "none"}`,
                `Debug redirect: ${emailHealth.debugRedirect ? "ON" : "OFF"}`,
                `From: ${emailHealth.from ?? "MISSING"}`,
                `Reply-To: ${emailHealth.replyTo ?? "MISSING"}`,
                `Public URL: ${emailHealth.publicUrl ?? "MISSING"}`,
              ]}
            />
            <HealthCard
              title="Telegram"
              lines={[
                `Environment: ${telegramConfig.environment}`,
                `Bot token: ${telegramConfig.botToken ? "SET" : "MISSING"}`,
                `Configured username: ${telegramConfig.botUsername ? `@${telegramConfig.botUsername}` : "MISSING"}`,
                `getMe username: ${telegramLive?.botUsername ? `@${telegramLive.botUsername}` : telegramLive?.botError ?? "n/a"}`,
                `Webhook secret: ${telegramConfig.webhookSecret ? "SET" : "MISSING"}`,
                `Webhook URL: ${telegramLive?.webhook?.url || "(empty)"}`,
                `Expected webhook: ${telegramLive?.expectedWebhookUrl ?? "unknown"}`,
                `Webhook match: ${
                  telegramLive?.urlStatus.kind === "ok"
                    ? "YES"
                    : telegramLive?.urlStatus.kind === "mismatch"
                      ? "NO"
                      : telegramLive?.urlStatus.kind ?? "n/a"
                }`,
                `pending_update_count: ${telegramLive?.webhook?.pendingUpdateCount ?? "n/a"}`,
                `last error: ${telegramLive?.webhook?.lastErrorMessage ?? "none"}`,
              ]}
            />
            <HealthCard
              title="Праздники — доставка"
              lines={partyHealth ? [
                `Outbox FAILED (5+ попыток): ${partyCount("party.outbox_failed_exhausted") ?? "n/a"}`,
                `Telegram FAILED: ${partyCount("party.telegram_delivery_failed") ?? "n/a"}`,
                `Telegram PENDING более 10 мин: ${partyCount("party.telegram_pending_stale") ?? "n/a"}`,
                "SENT в outbox означает обработано, не доставлено. Проверяйте доставки вручную.",
              ] : ["Диагностика недоступна — проверьте логи, не считать это нулём."]}
            />
            <HealthCard
              title="Сводка журнала"
              lines={[
                `Показано уведомлений: ${notifications.length}`,
                `Показано доставок: ${deliveries.length}`,
                `Ошибки доставки (без фильтров): ${recentFailureCount}`,
                `В очереди Email/Telegram (порог ${STALE_PENDING_THRESHOLD_MINUTES} мин): ${pendingCount}`,
                `Переведено в ошибку при открытии: ${reconciledCount}`,
              ]}
            />
          </div>
        </details>
      </Card>
    </div>
  );
}

function Metric({ title, value }: { title: string; value: number }) {
  return (
    <Card className="min-w-0 gap-2 p-4">
      <h3 className="text-sm font-medium text-stone-700">{title}</h3>
      <div className="text-2xl font-semibold tabular-nums">{value}</div>
    </Card>
  );
}

function HealthCard({ title, lines }: { title: string; lines: string[] }) {
  return (
    <Card className="min-w-0 gap-2 p-4">
      <h3 className="text-sm font-semibold text-stone-950">{title}</h3>
      <div className="space-y-1 text-sm text-stone-600 [overflow-wrap:anywhere]">
        {lines.map((line) => (
          <div key={line}>{line}</div>
        ))}
      </div>
    </Card>
  );
}

function FilterSelect({
  label,
  name,
  value,
  children,
}: {
  label: string;
  name: string;
  value?: string;
  children: ReactNode;
}) {
  return (
    <label className="min-w-0 text-sm text-stone-700">
      <span className="mb-1 block">{label}</span>
      <select
        name={name}
        defaultValue={value ?? ""}
        className="min-w-0 w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm text-stone-900"
      >
        {children}
      </select>
    </label>
  );
}
