"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function AssignEventBusinessForm({
  eventId, business, expectedBusinessId,
}: {
  eventId: string;
  business: { id: string; name: string; unp: string | null };
  expectedBusinessId: string | null;
}) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/events/${encodeURIComponent(eventId)}/assign-business`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: business.id, expectedBusinessId, reason }),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        setError(payload.error === "ASSIGNMENT_CONFLICT"
          ? "Назначение изменилось. Обновите страницу."
          : "Назначение не выполнено. Проверьте данные и повторите.");
        return;
      }
      router.refresh();
      router.push("/admin/content/events");
    } catch {
      setError("Не удалось связаться с сервером.");
    } finally {
      setPending(false);
    }
  }
  return <form onSubmit={submit} className="space-y-3 rounded-xl border p-4">
    <p className="font-semibold">{business.name} · {business.unp ? "УНП " + business.unp : "ID " + business.id}</p>
    <label htmlFor="assign-reason" className="block text-sm font-medium">Причина назначения</label>
    <textarea id="assign-reason" value={reason} onChange={(e) => setReason(e.target.value)}
      minLength={5} maxLength={1000} required className="w-full rounded-md border p-2" rows={3} />
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <button type="submit" disabled={pending || reason.trim().length < 5}
      className="rounded-md border px-4 py-2 disabled:opacity-50">
      {pending ? "Назначаем…" : "Подтвердить назначение"}
    </button>
  </form>;
}
