"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUp } from "lucide-react";
import { ConversationHeader } from "@/components/direct/ConversationHeader";
import styles from "@/components/direct/direct.module.css";

export function BookingChatComposer({
  bookingId,
  businessName,
  publicationTitle,
}: {
  bookingId: string;
  businessName: string;
  publicationTitle: string;
}) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  async function sendMessage() {
    const comment = body.trim();
    if (!comment || inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    setError(null);
    let sent = false;
    try {
      const response = await fetch("/api/public/direct", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingRequestId: bookingId, comment }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || typeof result?.threadId !== "string") {
        setError("Не удалось отправить сообщение. Попробуйте ещё раз.");
        return;
      }
      sent = true;
      router.replace(`/me/direct/${encodeURIComponent(result.threadId)}`);
      router.refresh();
      // Keep submission locked until the thread navigation unmounts this draft.
      return;
    } catch {
      setError("Не удалось отправить сообщение. Проверьте подключение.");
    } finally {
      // A successful submission is handled by navigation, not by resending.
      // Reset only if still on the composer after a failed request.
      if (!sent) {
        inFlight.current = false;
        setSending(false);
      }
    }
  }

  return (
    <>
      <Link href="/me/direct" className="inline-flex min-h-11 items-center text-sm text-neutral-600 hover:text-neutral-900 lg:hidden">
        ← Мои сообщения
      </Link>
      <h1 className="mb-6 mt-3 text-3xl font-semibold tracking-tight text-neutral-950 sm:text-4xl lg:hidden">Переписка</h1>
      <div className={styles.page}>
        <div className={`${styles.threadWrap} ${styles.threadWrapPersonal}`}>
          <ConversationHeader counterpartyName={businessName} counterpartyLogoUrl={null} occasionCount={1} />
          <div className="flex min-h-32 flex-col items-center justify-center gap-2 text-center text-sm text-neutral-500">
            <p>{publicationTitle}</p>
            <p>Напишите организатору по вашей записи</p>
          </div>
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <div className={styles.inputBar}>
            <textarea
              className={styles.inputTextarea}
              value={body}
              maxLength={2000}
              disabled={sending}
              onChange={(e) => setBody(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void sendMessage();
                }
              }}
              placeholder="Написать сообщение..."
              aria-label="Сообщение организатору"
              rows={1}
            />
            <button type="button" className={styles.sendBtn} disabled={!body.trim() || sending}
              onClick={() => void sendMessage()} aria-label="Отправить" title="Отправить">
              <ArrowUp aria-hidden="true" size={20} strokeWidth={2.4} />
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
