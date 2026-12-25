"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { ChannelChips } from "@/components/settings/ChannelChips";
import { toast } from "@/lib/toast";
import type { NotificationChannel, NotificationType } from "@prisma/client";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import type {
  NotificationSettingsRow,
  NotificationSettingsSurfaceData,
} from "@/lib/notifications/settingsDomain";
import {
  getUserNotificationMatrixDefinitions,
  SYSTEM_NOTIFICATION_GUARD_MESSAGE,
  wouldDisableLastSystemNotificationChannel,
} from "@/lib/notifications/userNotificationPresentation";
import { useTelegramConnectionStatus } from "@/hooks/useTelegramConnectionStatus";
import { PlanNotificationScheduleSettings } from "./PlanNotificationScheduleSettings";

interface Props {
  initialData: NotificationSettingsSurfaceData;
  embedded?: boolean;
}

type RowsMap = Map<NotificationType, NotificationSettingsRow>;
type ChannelKey = NotificationChannel;
type SavePatch = {
  notificationType: NotificationType;
  channel: ChannelKey;
  enabled: boolean;
};

const CHANNEL_OPTIONS: Array<{ key: ChannelKey; title: string }> = [
  { key: "IN_APP", title: "Сайт" },
  { key: "EMAIL", title: "Email" },
  { key: "TELEGRAM", title: "Telegram" },
];

const PILL_BUTTON =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#F6F1E9] px-4 text-[14px] font-medium text-[#141210] disabled:opacity-60";

function buildRowsMap(data: NotificationSettingsSurfaceData): RowsMap {
  return new Map(data.rows.map((row) => [row.notificationType, row]));
}

function cloneRowsMap(source: RowsMap): RowsMap {
  return new Map(
    Array.from(source.entries()).map(([type, row]) => [
      type,
      {
        ...row,
        channels: { ...row.channels },
      },
    ]),
  );
}

function applyPatch(source: RowsMap, patch: SavePatch): RowsMap {
  const next = cloneRowsMap(source);
  const row = next.get(patch.notificationType);
  if (!row) return next;

  next.set(patch.notificationType, {
    ...row,
    channels: {
      ...row.channels,
      [patch.channel]: patch.enabled,
    },
    isOverridden: true,
  });

  return next;
}

export function NotificationPreferencesClient({
  initialData,
  embedded = false,
}: Props) {
  const [prefs, setPrefs] = useState<RowsMap>(() => buildRowsMap(initialData));
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [telegramConnected, setTelegramConnected] = useState(
    initialData.telegramConnected,
  );
  const [telegramConfigured, setTelegramConfigured] = useState(
    initialData.telegramConfigured,
  );
  const [telegramUsername, setTelegramUsername] = useState(
    initialData.telegramUsername,
  );
  const [telegramBotUsername, setTelegramBotUsername] = useState(
    initialData.telegramBotUsername,
  );
  const [isLinkingTelegram, setIsLinkingTelegram] = useState(false);
  const [isPollingTelegram, setIsPollingTelegram] = useState(false);
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [isDisconnectingTelegram, setIsDisconnectingTelegram] = useState(false);
  const [disconnectDialogOpen, setDisconnectDialogOpen] = useState(false);

  const rowDefinitions = useMemo(
    () => getUserNotificationMatrixDefinitions(),
    [],
  );
  const { status: telegramStatus } = useTelegramConnectionStatus({
    enabled: true,
    polling: isPollingTelegram,
    onConnected: (status) => {
      setIsPollingTelegram(false);
      setTelegramConnected(true);
      setTelegramConfigured(status.configured ?? true);
      setTelegramUsername(status.username);
      setTelegramBotUsername(status.botUsername);
      toast.success("Telegram подключён");
    },
  });

  useEffect(() => {
    if (!telegramStatus) return;

    setTelegramConnected(telegramStatus.linked);
    setTelegramConfigured(telegramStatus.configured ?? false);
    setTelegramUsername(telegramStatus.username);
    setTelegramBotUsername(telegramStatus.botUsername);
  }, [telegramStatus]);

  const handleToggleChannel = (
    notificationType: NotificationType,
    channel: ChannelKey,
    enabled: boolean,
  ) => {
    const currentRow = prefs.get(notificationType);
    if (!currentRow) return;

    if (channel === "TELEGRAM" && enabled && !telegramConnected) {
      void handleTelegramConnect();
      return;
    }

    if (
      wouldDisableLastSystemNotificationChannel({
        notificationType,
        channels: currentRow.channels,
        channel,
        enabled,
      })
    ) {
      toast.error(SYSTEM_NOTIFICATION_GUARD_MESSAGE);
      return;
    }

    const previous = cloneRowsMap(prefs);
    const patch: SavePatch = { notificationType, channel, enabled };
    setPrefs((prev) => applyPatch(prev, patch));
    setPendingKey(`${notificationType}:${channel}`);

    startTransition(async () => {
      try {
        const res = await fetch("/api/notifications/settings?surface=user", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });

        if (!res.ok) {
          const json = (await res.json().catch(() => null)) as
            | { error?: string; message?: string }
            | null;

          if (json?.error === "SYSTEM_CHANNEL_REQUIRED") {
            throw new Error(
              json.message ?? SYSTEM_NOTIFICATION_GUARD_MESSAGE,
            );
          }

          if (json?.error === "Telegram is not connected") {
            throw new Error("Сначала подключите Telegram");
          }

          throw new Error("Не удалось сохранить");
        }
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : "Не удалось сохранить",
        );
        setPrefs(previous);
      } finally {
        setPendingKey((current) =>
          current === `${notificationType}:${channel}` ? null : current,
        );
      }
    });
  };

  async function handleTelegramConnect() {
    if (!telegramConfigured) {
      toast.error("Подключить Telegram пока нельзя. Попробуйте позже");
      return;
    }

    setIsLinkingTelegram(true);
    try {
      const res = await fetch("/api/settings/telegram/link", {
        method: "POST",
        credentials: "include",
      });
      const json = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !json.url) {
        throw new Error(json.error ?? "Не удалось создать ссылку для Telegram");
      }
      window.open(json.url, "_blank", "noopener,noreferrer");
      toast.success(
        telegramBotUsername
          ? `Откройте @${telegramBotUsername} и нажмите Start`
          : "Откройте бота и нажмите Start",
      );
      setIsPollingTelegram(true);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Не удалось открыть Telegram",
      );
    } finally {
      setIsLinkingTelegram(false);
    }
  }

  const handleTelegramDisconnect = async () => {
    setIsDisconnectingTelegram(true);
    try {
      const res = await fetch("/api/settings/telegram", {
        method: "DELETE",
        credentials: "include",
      });
      const json = (await res.json().catch(() => null)) as
        | { error?: string }
        | null;

      if (!res.ok) {
        throw new Error(json?.error ?? "Не удалось отключить Telegram");
      }

      setTelegramConnected(false);
      setTelegramUsername(undefined);
      setDisconnectDialogOpen(false);
      setIsPollingTelegram(false);
      setPrefs((prev) => {
        const next = cloneRowsMap(prev);
        for (const [notificationType, row] of next.entries()) {
          next.set(notificationType, {
            ...row,
            channels: {
              ...row.channels,
              TELEGRAM: false,
            },
          });
        }
        return next;
      });
      toast.success("Telegram отключён");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Не удалось отключить Telegram",
      );
    } finally {
      setIsDisconnectingTelegram(false);
    }
  };

  const handleSendTelegramTest = async () => {
    setIsSendingTest(true);
    try {
      const res = await fetch("/api/notifications/telegram/test", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const json = (await res.json().catch(() => null)) as
        | { ok?: boolean; code?: string }
        | null;

      if (!res.ok || !json?.ok) {
        if (json?.code === "TELEGRAM_NOT_CONNECTED") {
          throw new Error("Telegram ещё не подключён");
        }
        if (json?.code === "TELEGRAM_BOT_NOT_CONFIGURED") {
          throw new Error("Telegram бот не настроен на сервере");
        }
        if (json?.code === "TELEGRAM_SEND_FAILED") {
          throw new Error("Не удалось отправить сообщение в Telegram");
        }
        throw new Error("Не удалось отправить тестовое уведомление");
      }

      toast.success("Тестовое сообщение отправлено в Telegram");
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Не удалось отправить тестовое уведомление",
      );
    } finally {
      setIsSendingTest(false);
    }
  };

  // Без настроенного бота канала Telegram нет; статус подключения виден всегда.
  const channels = CHANNEL_OPTIONS.filter((channel) => channel.key !== "TELEGRAM" || telegramConfigured);

  return (
    <div className={cn("flex flex-col", embedded ? "gap-2" : "gap-4")}>
      <section className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFE9DF] pb-4">
        <div className="min-w-0 flex-1">
          <p className="text-[16px] font-semibold text-[#141210]">Telegram</p>
          <p className="mt-0.5 text-[14px] leading-5 text-[#8a8179]">
            {!telegramConnected
              ? isPollingTelegram
                ? "Нажмите Start в боте — статус обновится сам"
                : "Не подключён"
              : telegramUsername
                ? `Подключён @${telegramUsername}`
                : "Подключён"}
          </p>
        </div>
        {!telegramConnected ? (
          <button
            type="button"
            className={PILL_BUTTON}
            onClick={handleTelegramConnect}
            disabled={isLinkingTelegram || isPollingTelegram}
          >
            {isLinkingTelegram || isPollingTelegram ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Подключить
          </button>
        ) : (
          <div className="flex gap-2">
            {!embedded ? (
              <button type="button" className={PILL_BUTTON} onClick={handleSendTelegramTest} disabled={isSendingTest}>
                {isSendingTest ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Тест
              </button>
            ) : null}
            <button type="button" className={PILL_BUTTON} onClick={() => setDisconnectDialogOpen(true)}>
              Отключить
            </button>
          </div>
        )}
      </section>

      <div className="divide-y divide-[#EFE9DF]">
        {rowDefinitions.map((definition) => {
          const row = prefs.get(definition.notificationType);
          if (!row) return null;

          return (
            <section key={definition.notificationType} className="py-4 first:pt-2">
              <h2 className="!m-0 !text-[16px] font-semibold text-[#141210]">{definition.title}</h2>
              <p className="mt-0.5 text-[14px] leading-5 text-[#8a8179]">{definition.description}</p>
              <ChannelChips
                label={definition.title}
                accentClassName="bg-[#EF8759]"
                // Telegram без подключённого аккаунта не считается включённым; нажатие начнёт подключение.
                channels={channels.map((channel) => ({ ...channel, on: row.channels[channel.key] && (channel.key !== "TELEGRAM" || telegramConnected) }))}
                isDisabled={(key) => pending || pendingKey === `${definition.notificationType}:${key}`}
                onToggle={(key, next) => handleToggleChannel(definition.notificationType, key, next)}
              />
              {definition.notificationType === "REMINDER" ? <PlanNotificationScheduleSettings /> : null}
            </section>
          );
        })}
      </div>

      <p className="text-[13px] text-[#8a8179]">Изменения сохраняются автоматически</p>

      <AlertDialog
        open={disconnectDialogOpen}
        onOpenChange={setDisconnectDialogOpen}
      >
        <AlertDialogContent className="rounded-2xl border-stone-200">
          <AlertDialogHeader>
            <AlertDialogTitle>Отключить Telegram?</AlertDialogTitle>
            <AlertDialogDescription>
              Telegram перестанет получать уведомления, а сам канал снова станет
              недоступен в настройках. Email и уведомления в приложении сохранятся.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl">Отмена</AlertDialogCancel>
            <AlertDialogAction
              className="rounded-xl bg-stone-900 hover:bg-stone-800"
              onClick={handleTelegramDisconnect}
              disabled={isDisconnectingTelegram}
            >
              {isDisconnectingTelegram ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Отключаем…
                </>
              ) : (
                "Отключить"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
