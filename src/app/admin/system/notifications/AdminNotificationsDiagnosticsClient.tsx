"use client";

import { useState } from "react";
import { Loader2, RefreshCcw, Send, Mail, Smartphone } from "@/components/icons/solar";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toast } from "@/lib/toast";

export function AdminNotificationTestButtons({ canCheckSmsDelivery, channelStatus }: {
  canCheckSmsDelivery: boolean;
  channelStatus: Record<"email" | "telegram" | "sms", string>;
}) {
  const [pending, setPending] = useState<"email" | "telegram" | "sms" | "sms-status" | null>(null);
  const [canCheck, setCanCheck] = useState(canCheckSmsDelivery);
  const [smsResult, setSmsResult] = useState<string | null>(null);

  const handleTest = async (kind: "email" | "telegram" | "sms" | "sms-status") => {
    if (pending) return;
    setPending(kind);
    const smsKind = kind === "sms" || kind === "sms-status";
    if (smsKind) setSmsResult(null);
    try {
      const res = await fetch(`/api/admin/notifications/test/${kind}`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean; code?: string; error?: string; messageId?: string | null;
        actualTo?: string; status?: string; providerStatus?: string; checkedAt?: string;
        httpStatus?: number | null; auditWarning?: boolean; canCheckDelivery?: boolean;
        deliveredAt?: string | null;
      } | null;
      if (!res.ok || !json?.ok) {
        const code = json?.code || json?.error || "TEST_FAILED";
        const detail = code === "VERIFIED_PHONE_REQUIRED" ? "Подтвердите личный номер телефона в профиле."
          : code === "RATE_LIMITED" ? "Лимит тестовых отправок. Повторите позже."
          : code === "EMAIL_DEBUG_REDIRECT_ACTIVE" ? "Email-тест заблокирован: включено перенаправление на другой адрес."
          : code === "SMS_TEST_NOT_FOUND" ? "Нет принятой тестовой SMS для проверки."
          : code === "SMS_STATUS_UNAVAILABLE" ? "Статус доставки пока недоступен. Это не означает, что SMS не доставлена."
          : `${code}${json?.httpStatus ? ` (HTTP ${json.httpStatus})` : ""}`;
        if (kind === "sms-status" && code === "SMS_TEST_NOT_FOUND") setCanCheck(false);
        if (smsKind) setSmsResult(`${new Date(json?.checkedAt ?? Date.now()).toLocaleString("ru-RU")}: ${detail}${json?.messageId ? `, ID: ${json.messageId}` : ""}${json?.auditWarning ? ". Не удалось записать результат в журнал." : ""}`);
        throw new Error(detail);
      }
      if (smsKind) {
        if (kind === "sms" && json.canCheckDelivery === true) setCanCheck(true);
        const status = json.status === "SIMULATED" ? "Симуляция — SMS не отправлена"
          : json.status === "DELIVERED" ? "Провайдер сообщил о доставке"
          : json.status === "SENT" ? "Отправлено оператору; доставка на телефон не подтверждена"
          : json.status === "UNKNOWN" ? "Статус доставки не подтверждён"
          : "Принято sms.by; доставка на телефон не подтверждена";
        const receiptHint = kind === "sms" && json.status !== "SIMULATED" && !json.canCheckDelivery
          ? " Проверка доставки этой SMS недоступна; предыдущая SMS с сохранённым ID остаётся доступной для проверки, если была." : "";
        const detail = `${new Date(json.checkedAt ?? Date.now()).toLocaleString("ru-RU")}: ${status}${json.providerStatus ? ` (${json.providerStatus})` : ""}${json.messageId ? `, ID: ${json.messageId}` : ""}${json.deliveredAt ? `, доставка: ${new Date(json.deliveredAt).toLocaleString("ru-RU")}` : ""}${json.auditWarning ? ". Не удалось записать результат в журнал." : ""}${receiptHint}`;
        setSmsResult(detail);
        toast.success(status);
      } else {
        toast.success(kind === "email" ? `Тестовое письмо отправлено на ${json.actualTo ?? "ваш адрес"}` : "Тест в Telegram отправлен");
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "TEST_FAILED";
      if (smsKind) setSmsResult(previous => previous ?? `${new Date().toLocaleString("ru-RU")}: ${message}`);
      toast.error(`${kind.toUpperCase()}: ${message}`);
    } finally {
      setPending(null);
    }
  };

  return (
    <div className="min-w-0 space-y-3">
      <div className="grid min-w-0 gap-3 xl:grid-cols-3">
        {([
          { kind: "email", title: "Email", icon: Mail },
          { kind: "telegram", title: "Telegram", icon: Send },
          { kind: "sms", title: "SMS", icon: Smartphone },
        ] as const).map(({ kind, title, icon: Icon }) => (
          <Card key={kind} className="min-w-0 gap-3 p-4 sm:p-5">
            <div className="flex items-center gap-2">
              <Icon className="size-5 shrink-0 text-stone-600" aria-hidden="true" />
              <h2 className="t-section">{title}</h2>
            </div>
            <p className="text-sm text-stone-600">{channelStatus[kind]}</p>
            <div className="mt-auto flex flex-col gap-2">
              <Button
                type="button"
                variant="outline"
                className="min-h-11 w-full whitespace-normal"
                onClick={() => void handleTest(kind)}
                disabled={pending !== null}
              >
                {pending === kind ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                Отправить тест {title}
              </Button>
              {kind === "sms" && (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 w-full whitespace-normal"
                  onClick={() => void handleTest("sms-status")}
                  disabled={!canCheck || pending !== null}
                >
                  {pending === "sms-status" ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCcw className="h-4 w-4" />}
                  Проверить доставку SMS
                </Button>
              )}
            </div>
          </Card>
        ))}
      </div>
      <p className="text-xs text-stone-600">Только на контакты текущего администратора. Проверка доставки — для последней тестовой SMS с сохранённым ID. Лимит SMS: 1 попытка в минуту, 5 за 24 часа.</p>
      {smsResult && <p role="status" className="break-words text-sm text-stone-700">{smsResult}</p>}
    </div>
  );
}

export function ResendDeliveryButton({ deliveryId }: { deliveryId: string }) {
  const [pending, setPending] = useState(false);

  const handleResend = async () => {
    setPending(true);
    try {
      const res = await fetch(`/api/admin/notifications/deliveries/${deliveryId}/resend`, {
        method: "POST",
        credentials: "include",
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean } | null;
      if (!res.ok || !json?.ok) {
        throw new Error("RESEND_FAILED");
      }
      toast.success("Повторная отправка выполнена");
      window.location.reload();
    } catch {
      toast.error("Не удалось повторно отправить уведомление");
    } finally {
      setPending(false);
    }
  };

  return (
    <Button
      type="button"
      variant="outline"
      className="h-8 rounded-lg px-2 text-xs"
      onClick={() => void handleResend()}
      disabled={pending}
    >
      {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCcw className="h-3.5 w-3.5" />}
      Повторить
    </Button>
  );
}
