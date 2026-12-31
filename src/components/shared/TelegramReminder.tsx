"use client";

import { useCallback, useEffect, useState } from "react";
import { Send } from "@/components/icons/solar";
import { useTelegramConnectionStatus } from "@/hooks/useTelegramConnectionStatus";
import { useAuthState } from "@/lib/auth/AuthProvider";
import { trackNotificationEvent } from "@/lib/notifications/notificationAnalytics";
import { nextSnooze, readSnooze, writeSnooze } from "@/lib/notifications/reminderSnooze";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

/**
 * Единственное напоминание о Telegram-боте: вошедшему и ещё не подключённому.
 * Пока действует «Позже», сервер не спрашиваем.
 */
export function TelegramReminder({ className }: { className?: string }) {
  const userId = useAuthState().user?.id;
  const storageKey = `telegram-reminder:${userId}`;
  const [due, setDue] = useState(false);
  const [polling, setPolling] = useState(false);

  useEffect(() => {
    setDue(Boolean(userId) && (readSnooze(storageKey)?.until ?? 0) <= Date.now());
  }, [userId, storageKey]);

  // Стабильный обработчик: иначе опрос перезапускался бы на каждом ответе и не останавливался.
  const onConnected = useCallback(() => {
    setPolling(false);
    toast.success("Telegram подключён");
  }, []);
  const { status } = useTelegramConnectionStatus({ enabled: due, polling, onConnected });

  if (!due || !status || status.linked || status.configured === false) return null;

  const connect = async () => {
    trackNotificationEvent("telegram_connect_clicked_from_pinned");
    try {
      const res = await fetch("/api/settings/telegram/link", { method: "POST", credentials: "include" });
      const json = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !json.url) throw new Error(json.error || "Не удалось подготовить Telegram");
      window.open(json.url, "_blank", "noopener,noreferrer");
      setPolling(true);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Не удалось открыть Telegram");
    }
  };

  const later = () => {
    writeSnooze(storageKey, nextSnooze(readSnooze(storageKey), Date.now()));
    setDue(false);
  };

  return (
    <aside aria-label="Подключение Telegram" className={cn("flex w-full gap-3 rounded-2xl bg-[#F6F1E9] p-4 text-left text-[#141210]", className)}>
      <span aria-hidden className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-white text-[#2A9FD6]">
        <Send className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold">Ответ придёт в Telegram</p>
        <p className="mt-0.5 text-sm leading-normal text-[#6F675F]">Подключите бота, чтобы не пропустить подтверждение и сообщения.</p>
        <div className="mt-2 flex flex-wrap items-center gap-x-4">
          <button type="button" onClick={connect} className="inline-flex min-h-11 cursor-pointer items-center rounded-full bg-[#E86A3A] px-5 text-sm font-semibold text-white">
            Подключить
          </button>
          <button type="button" onClick={later} className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-[#6F675F]">
            Позже
          </button>
        </div>
      </div>
    </aside>
  );
}
