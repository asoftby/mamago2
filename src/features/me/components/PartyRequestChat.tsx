"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";

/** Parent's chat with one performer about their request. */
export function PartyRequestChat({ requestId, threadId }: { requestId: string; threadId: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (threadId) {
    return (
      <Button asChild variant="ghost" className="h-[46px] rounded-full bg-[#F6F1E9] px-5 text-[15px] font-semibold text-[#141210] hover:bg-[#ECE6DD]">
        <Link href={`/me/direct/${threadId}`}>Открыть чат с исполнителем</Link>
      </Button>
    );
  }

  async function send() {
    if (!message.trim()) { setError("Введите сообщение"); return; }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/public/direct", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingRequestId: requestId, comment: message.trim() }),
      });
      const data = (await response.json().catch(() => ({}))) as { threadId?: string; error?: string };
      if (!response.ok || !data.threadId) throw new Error(data.error ?? "Не удалось отправить сообщение");
      router.push(`/me/direct/${data.threadId}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось отправить сообщение");
      setBusy(false);
    }
  }

  if (!open) {
    return <Button type="button" variant="ghost" className="h-[46px] rounded-full bg-[#F6F1E9] px-5 text-[15px] font-semibold text-[#141210] hover:bg-[#ECE6DD]" onClick={() => setOpen(true)}>Написать исполнителю</Button>;
  }
  return (
    <div className="space-y-2">
      <label className="block text-sm text-muted-foreground">Сообщение исполнителю
        <textarea rows={3} maxLength={2000} value={message} onChange={(event) => setMessage(event.target.value)}
          className="mt-1 block w-full rounded-xl border border-border bg-background p-3 text-base text-foreground" />
      </label>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <Button type="button" className="min-h-11" disabled={busy} onClick={() => void send()}>Отправить</Button>
    </div>
  );
}
