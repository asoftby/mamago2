"use client";

import { useState } from "react";
import { Loader2, RefreshCcw, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/lib/toast";

export function AdminNotificationTestButtons() {
  const [pending, setPending] = useState<"email" | "telegram" | "sms" | null>(null);
  const [smsResult, setSmsResult] = useState<string | null>(null);

  const handleTest = async (kind: "email" | "telegram" | "sms") => {
    if (pending) return;
    setPending(kind);
    if (kind === "sms") setSmsResult(null);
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
        httpStatus?: number | null; auditWarning?: boolean;
      } | null;
      if (!res.ok || !json?.ok) {
        const code = json?.code || json?.error || "TEST_FAILED";
        const detail = code === "VERIFIED_PHONE_REQUIRED" ? "Подтвердите личный номер телефона в профиле."
          : code === "RATE_LIMITED" ? "Лимит тестовых отправок. Повторите позже."
          : code === "EMAIL_DEBUG_REDIRECT_ACTIVE" ? "Email-тест заблокирован: включено перенаправление на другой адрес."
          : `${code}${json?.httpStatus ? ` (HTTP ${json.httpStatus})` : ""}`;
        if (kind === "sms") setSmsResult(`${new Date(json?.checkedAt ?? Date.now()).toLocaleString("ru-RU")}: ${detail}`);
        throw new Error(detail);
      }
      if (kind === "sms") {
        const status = json.status === "SIMULATED" ? "Симуляция — SMS не отправлена"
          : json.status === "DELIVERED" ? "Провайдер сообщил о доставке"
          : "Принято sms.by; доставка на телефон не подтверждена";
        const detail = `${new Date(json.checkedAt ?? Date.now()).toLocaleString("ru-RU")}: ${status}${json.providerStatus ? ` (${json.providerStatus})` : ""}${json.messageId ? `, ID: ${json.messageId}` : ""}${json.auditWarning ? ". Не удалось записать результат в журнал." : ""}`;
        setSmsResult(detail);
        toast.success(status);
      } else {
        toast.success(kind === "email" ? `Тестовое письмо отправлено на ${json.actualTo ?? "ваш адрес"}` : "Тест в Telegram отправлен");
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "TEST_FAILED";
      if (kind === "sms") setSmsResult(previous => previous ?? `${new Date().toLocaleString("ru-RU")}: ${message}`);
      toast.error(`${kind.toUpperCase()}: ${message}`);
    } finally {
      setPending(null);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {(["email", "telegram", "sms"] as const).map((kind) => (
          <Button
            key={kind}
            type="button"
            variant="outline"
            className="rounded-xl"
            onClick={() => void handleTest(kind)}
            disabled={pending !== null}
          >
            {pending === kind ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            {kind === "email" ? "Test Email" : kind === "telegram" ? "Test Telegram" : "Test SMS"}
          </Button>
        ))}
      </div>
      <p className="text-xs text-stone-600">Только на контакты текущего администратора.</p>
      {smsResult && <p role="status" className="max-w-md break-words text-sm text-stone-700">{smsResult}</p>}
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
      toast.error("Не удалось повторно отправить delivery");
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
      Resend
    </Button>
  );
}
