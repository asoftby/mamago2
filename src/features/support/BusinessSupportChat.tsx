"use client";

import { useState } from "react";
import styles from "@/components/direct/direct.module.css";
import { postSupport, SupportConversation, supportDay, useSupportThreads } from "./SupportConversation";

/**
 * Поддержка в кабинете — один чат с командой mamaGo, без «тем» и форм.
 * Под капотом те же обращения: пишем в открытое, а если его нет — создаём новое.
 */
export function BusinessSupportChat({ businessId, initialThreadId }: { businessId: string; initialThreadId?: string }) {
  const { threads, error, load } = useSupportThreads(businessId);
  const [chosen, setChosen] = useState<string | null>(initialThreadId ?? null);

  // По умолчанию — незакрытая переписка, иначе самая свежая.
  const fallback = threads?.find((t) => t.status !== "CLOSED") ?? threads?.[0];
  const currentId = chosen ?? fallback?.id ?? null;
  const current = threads?.find((t) => t.id === currentId);
  const others = threads?.filter((t) => t.id !== currentId) ?? [];

  async function send(body: string, requestKey: string) {
    const open = current && current.status !== "CLOSED" ? current.id : null;
    const line = body.split("\n")[0]!.slice(0, 80);
    const sent = open
      ? await postSupport(`/api/support/threads/${encodeURIComponent(open)}/messages`, { body, actor: "BUSINESS", requestKey })
      : await postSupport("/api/support/threads", { businessId, subject: line.length >= 3 ? line : "Вопрос в поддержку", body, requestKey });
    const id = open ?? sent.id;
    await load();
    setChosen(id);
    return id;
  }

  return (
    <div className={`${styles.page} ${styles.toneBusiness}`}>
      <div className={`${styles.threadWrap} ${styles.threadWrapPersonal}`}>
        {others.length ? (
          <details className="border-b border-[#EFE9DF]">
            <summary className="flex min-h-11 cursor-pointer items-center text-[14px] font-semibold text-[#0369A1]">Другие обращения: {others.length}</summary>
            <ul className="pb-2">
              {others.map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={(e) => { setChosen(t.id); e.currentTarget.closest("details")?.removeAttribute("open"); }}
                    className="flex min-h-11 w-full items-center justify-between gap-3 text-left text-[15px] text-[#141210]">
                    <span className="min-w-0 truncate">{t.subject}</span>
                    <span className="shrink-0 text-[13px] text-[#8a8179]">{supportDay(t.lastMessageAt)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </details>
        ) : null}

        {threads && !currentId ? (
          <p className="py-10 text-center text-[15px] text-[#8a8179]">Напишите нам — команда mamaGo ответит здесь.</p>
        ) : null}
        {error ? <p role="alert" className="mt-3 text-[14px] text-[#9B1C31]">{error}</p> : null}
        {current?.status === "CLOSED" ? (
          <p className="mt-4 text-center text-[13px] text-[#8a8179]">Вопрос закрыт. Новое сообщение откроет новое обращение.</p>
        ) : null}

        <SupportConversation key={currentId ?? "new"} threadId={currentId} viewer="BUSINESS" canSend={Boolean(threads)} placeholder="Написать в поддержку..." onSend={send} />
      </div>
    </div>
  );
}
