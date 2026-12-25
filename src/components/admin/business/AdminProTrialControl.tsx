"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type CurrentTerm = { name: string; status: string; until: string } | null;

export function AdminProTrialControl({ businessId, currentTerm }: { businessId: string; currentTerm: CurrentTerm }) {
  const router = useRouter();
  const [days, setDays] = useState("30");
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [grantedUntil, setGrantedUntil] = useState<string | null>(null);
  const request = useRef<{ id: string; fingerprint: string } | null>(null);
  const busy = useRef(false);
  const valid = Number.isInteger(Number(days)) && Number(days) >= 1 && Number(days) <= 365 && Boolean(reason.trim());
  const blocked = Boolean(currentTerm || grantedUntil);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || blocked || !valid) return;
    busy.current = true;
    setPending(true);
    setMessage("");
    setFailed(false);
    try {
      const fingerprint = JSON.stringify([Number(days), reason.trim()]);
      if (request.current?.fingerprint !== fingerprint) request.current = { id: crypto.randomUUID(), fingerprint };
      const response = await fetch("/api/admin/billing/pro-trial", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId, days: Number(days), reason: reason.trim(), requestId: request.current.id }),
      });
      const result = await response.json();
      if (!response.ok) {
        setFailed(true);
        setMessage(response.status === 409 ? "Назначение недоступно: уже существует подписка или финансовый аккаунт неактивен. Обновите страницу." : "Не удалось назначить тестовый PRO.");
        if (response.status === 409) router.refresh();
        return;
      }
      setGrantedUntil(result.trialUntil);
      setMessage("Тестовый PRO назначен. Финансовая операция не создана.");
      router.refresh();
    } catch {
      setFailed(true);
      setMessage("Не удалось подтвердить результат. Повторите отправку с теми же данными.");
    } finally { busy.current = false; setPending(false); }
  }

  const formatDate = (value: string) => new Date(value).toLocaleString("ru-RU", { timeZone: "Europe/Minsk" });
  return (
    <section className="rounded-lg border bg-white p-6 space-y-4">
      <h2 className="text-lg font-semibold">Управление PRO</h2>
      {currentTerm ? <p className="text-sm">{currentTerm.name} · {currentTerm.status === "TRIALING" ? "Тестовый доступ" : "Существующая подписка"} · до {formatDate(currentTerm.until)}</p> : grantedUntil ? <p className="text-sm">Тестовый доступ до {formatDate(grantedUntil)}</p> : <p className="text-sm">Нет действующего или запланированного периода.</p>}
      {blocked ? <p className="text-sm text-gray-600">Назначение нового тестового периода недоступно до окончания существующего.</p> : (
        <form onSubmit={submit} className="space-y-3">
          <p className="text-sm text-gray-600">Тестовый доступ без оплаты, рекламного бонуса и автопродления.</p>
          <label className="block text-sm">Срок, дней<Input type="number" min={1} max={365} step={1} required value={days} onChange={event => setDays(event.target.value)} disabled={pending} /></label>
          <label className="block text-sm">Основание назначения<textarea className="block w-full rounded-md border p-2" required maxLength={500} value={reason} onChange={event => setReason(event.target.value)} disabled={pending} /></label>
          <Button type="submit" disabled={pending || !valid}>{pending ? "Назначаем…" : "Назначить тестовый PRO"}</Button>
        </form>
      )}
      {message && <p role={failed ? "alert" : "status"} className={failed ? "text-sm text-red-700" : "text-sm text-green-700"}>{message}</p>}
    </section>
  );
}
