"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { postInboxAction } from "./inboxApi";

/** Chat with the parent about one party request; contacts stay out of it until confirmation. */
export function PartyClientChat({ requestId, threadId }: { requestId: string; threadId: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (threadId) {
    return (
      <Button asChild variant="outline" className="h-11 w-full sm:w-auto">
        <Link href={`/business/direct/${threadId}`}>Открыть чат</Link>
      </Button>
    );
  }

  async function send() {
    if (!message.trim()) { setError("Введите сообщение"); return; }
    setBusy(true);
    setError(null);
    try {
      const result = await postInboxAction(
        `/api/business/bookings/${encodeURIComponent(requestId)}/direct`, { message: message.trim() },
      ) as { threadId: string; created: boolean };
      // The chat may have been started after this inbox loaded: the opening call
      // then returns it without the text, so send the text as an ordinary message.
      if (!result.created) {
        await postInboxAction(`/api/direct/${result.threadId}/messages?as=business`, { body: message.trim() });
      }
      router.push(`/business/direct/${result.threadId}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось выполнить действие");
      setBusy(false);
    }
  }

  if (!open) {
    return <Button variant="outline" className="h-11 w-full sm:w-auto" onClick={() => setOpen(true)}>Написать клиенту</Button>;
  }
  return (
    <div className="w-full space-y-2">
      <label className="block text-sm text-[#5C544B]">Сообщение клиенту
        <textarea rows={3} maxLength={2000} value={message} onChange={(event) => setMessage(event.target.value)}
          className="mt-1 block w-full rounded-[22px] border border-[#ECE6DD] bg-[#FBF8F4] p-3 text-base text-[#141210]" />
      </label>
      {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
      <Button variant="business" className="h-11" disabled={busy} onClick={() => void send()}>Отправить</Button>
    </div>
  );
}
