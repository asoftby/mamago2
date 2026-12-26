"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "@/lib/toast";

type Status = {
  linked: boolean;
  configured: boolean;
  botUsername?: string;
  username?: string;
};

type Props = {
  onStatusChange?: (status: Status) => void;
};

export function BusinessTelegramStatusRow({
  onStatusChange,
}: Props) {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const onStatusChangeRef = useRef(onStatusChange);
  useEffect(() => { onStatusChangeRef.current = onStatusChange; }, [onStatusChange]);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/business/telegram", {
        cache: "no-store",
        credentials: "include",
      });
      if (!response.ok) throw new Error("Cannot fetch Business Bot status");
      const next = await response.json() as Status;
      setStatus(next);
      setError(false);
      onStatusChangeRef.current?.(next);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    // Refresh automatically after the user completes the Telegram /start flow.
    const onFocus = () => { void refresh(); };
    const onVisibility = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [refresh]);

  const connect = async () => {
    setBusy(true);
    try {
      const response = await fetch("/api/business/telegram", {
        method: "POST",
        credentials: "include",
      });
      const body = await response.json() as { url?: string };
      if (!response.ok || !body.url) throw new Error("Business Bot unavailable");
      // Async window.open is blocked by some mobile browsers. Same-tab navigation
      // opens the deep link reliably; browser Back returns to the dashboard.
      window.location.assign(body.url);
    } catch {
      toast.error("Не удалось создать ссылку подключения Telegram");
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setBusy(true);
    try {
      const response = await fetch("/api/business/telegram", {
        method: "DELETE",
        credentials: "include",
      });
      if (!response.ok) throw new Error("Cannot disconnect");
      await refresh();
      toast.success("Telegram для бизнеса отключён");
    } catch {
      toast.error("Не удалось отключить Telegram для бизнеса");
    } finally {
      setBusy(false);
    }
  };

  const description = error
    ? "Не удалось загрузить статус. Обновите страницу."
    : loading
      ? "Загружаем…"
      : status?.linked
        ? status.username ? `Подключён @${status.username}` : "Подключён"
        : status?.configured
          ? "Не подключён"
          : "Подключение временно недоступно";

  return (
    <section aria-label="Telegram для бизнеса" className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFE9DF] pb-4">
      <div className="min-w-0 flex-1">
        <p className="text-[16px] font-semibold text-[#141210]">Telegram для бизнеса</p>
        <p className="mt-0.5 text-[14px] leading-5 text-[#8a8179]" aria-live="polite">{description}</p>
      </div>
      {/* Кнопка видна всегда; пока подключить нельзя — она неактивна, причина написана слева. */}
      <button type="button" disabled={busy || loading || error || !(status?.linked || status?.configured)}
        onClick={() => void (status?.linked ? disconnect() : connect())}
        className="inline-flex min-h-11 items-center justify-center rounded-full bg-[#0369A1] px-5 text-[14px] font-semibold text-white disabled:bg-[#F6F1E9] disabled:text-[#8a8179]">
        {status?.linked ? "Отключить" : busy ? "Открываем…" : "Подключить"}
      </button>
    </section>
  );
}
