"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

/**
 * After a confirmation the parent cannot cancel at once. Show whom to call and
 * let them notify the performers; the booking stays until a performer acts.
 */
export function PartyCancelRequest({ partyId, blocker, contacts }: {
  partyId: string; blocker: string; contacts: Array<{ title: string; phone: string | null }>;
}) {
  const [open, setOpen] = useState(false);
  const [comment, setComment] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setState("sending");
    setError(null);
    try {
      const response = await fetch(`/api/parent/parties/${encodeURIComponent(partyId)}/cancel-request`, {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(comment.trim() ? { comment: comment.trim() } : {}),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "Не удалось отправить запрос");
      setState("sent");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось отправить запрос");
      setState("idle");
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{blocker}</p>
      {contacts.length > 0 ? (
        <ul className="space-y-1 text-sm" aria-label="Контакты исполнителей">
          {contacts.map((contact) => (
            <li key={contact.title + (contact.phone ?? "")}>
              <span className="font-medium text-foreground">{contact.title}</span>
              {contact.phone ? <>{" · "}<a className="text-primary underline-offset-2 hover:underline"
                href={"tel:" + contact.phone.replace(/[^\d+]/g, "")}>{contact.phone}</a></> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {state === "sent" ? (
        <p role="status" className="rounded-[20px] bg-[#F6F1E9] p-4 text-[15px]">
          Исполнители получили ваш запрос на отмену. Бронь действует, пока они её не отменят. Условия отмены и возврата предоплаты — по их правилам.
        </p>
      ) : open ? (
        <div className="space-y-2">
          <label className="block text-sm" htmlFor="party-cancel-comment">Комментарий для исполнителей (необязательно)</label>
          <textarea id="party-cancel-comment" maxLength={500} value={comment} onChange={(event) => setComment(event.target.value)}
            className="block min-h-20 w-full rounded-[20px] border border-[#ECE6DD] p-4 text-[15px]" />
          <div className="flex flex-wrap gap-2">
            <Button type="button" className="min-h-11 rounded-full px-5" disabled={state === "sending"} onClick={() => void send()}>
              {state === "sending" ? "Отправляем…" : "Отправить запрос на отмену"}
            </Button>
            <Button type="button" variant="outline" className="min-h-11 rounded-full px-5" disabled={state === "sending"} onClick={() => setOpen(false)}>
              Не отменять
            </Button>
          </div>
        </div>
      ) : (
        <Button type="button" variant="outline" className="min-h-11 rounded-full border-destructive/40 px-5 text-destructive" onClick={() => setOpen(true)}>
          Запросить отмену
        </Button>
      )}
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    </div>
  );
}
