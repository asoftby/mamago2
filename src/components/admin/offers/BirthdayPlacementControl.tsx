"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Status = "REQUESTED" | "APPROVED" | "REJECTED";

const LABEL: Record<Status, string> = {
  REQUESTED: "«Праздники»: ждёт одобрения",
  APPROVED: "«Праздники»: в каталоге",
  REJECTED: "«Праздники»: снято",
};

/** Admin control for the «Праздники» placement of a party Offer (LX-01). */
export function BirthdayPlacementControl({ offerId, status, published }: { offerId: string; status: Status; published: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(action: "APPROVE" | "WITHDRAW") {
    let reason: string | null = null;
    if (action === "WITHDRAW") {
      reason = window.prompt("Причина снятия с «Праздников»")?.trim() || null;
      if (!reason) return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/admin/offers/${offerId}/birthday-placement`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, reason }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || "Не удалось изменить размещение");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Ошибка");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="mt-1 flex flex-col items-start gap-1 text-xs">
      <span className={status === "APPROVED" ? "text-emerald-700" : status === "REJECTED" ? "text-gray-500" : "text-amber-700"}>
        {LABEL[status]}
      </span>
      <span className="flex gap-2">
        {status !== "APPROVED" && published ? (
          <button type="button" disabled={busy} className="underline disabled:opacity-50" onClick={() => send("APPROVE")}>
            Одобрить
          </button>
        ) : null}
        {status !== "REJECTED" ? (
          <button type="button" disabled={busy} className="underline disabled:opacity-50" onClick={() => send("WITHDRAW")}>
            Снять
          </button>
        ) : null}
      </span>
      {error ? <span className="text-red-600">{error}</span> : null}
    </span>
  );
}
