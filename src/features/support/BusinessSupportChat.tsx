"use client";

import { useState } from "react";
import { BusinessSectionHeader } from "@/components/business/sections/BusinessSectionHeader";
import styles from "@/components/direct/direct.module.css";
import { ArrowLeft } from "@/components/icons/solar";
import { INVOICE_SUBJECT } from "@/lib/billing/invoice";
import { postSupport, SupportConversation, useSupportThreads } from "./SupportConversation";
import { SupportThreadList, supportStatus, useSupportFilter } from "./SupportThreadList";

/**
 * Поддержка в кабинете: пока переписка одна — сразу чат, без «тем» и форм;
 * когда обращений несколько — сначала список.
 */
export function BusinessSupportChat({ businessId, initialThreadId }: { businessId: string; initialThreadId?: string }) {
  const { threads, nextCursor, error, load } = useSupportThreads(businessId);
  const [chosen, setChosen] = useState<string | null>(initialThreadId ?? null);
  const { control, match } = useSupportFilter("bg-[#0369A1]");

  const several = (threads?.length ?? 0) > 1;
  const currentId = chosen === "new" ? null : chosen ?? (several ? null : threads?.[0]?.id ?? null);
  const current = threads?.find((t) => t.id === currentId);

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

  if (several && !chosen) {
    // «Написать» продолжает открытый разговор; счета — отдельные обращения.
    const talk = threads!.find((t) => t.status !== "CLOSED" && !t.subject.startsWith(INVOICE_SUBJECT));
    return (
      <div className="space-y-3 pb-20 lg:pb-4">
        <div className="flex items-center justify-between gap-3">
          <BusinessSectionHeader title="Поддержка" />
          {control}
        </div>
        {error ? <p role="alert" className="text-sm text-[#9B1C31]">{error}</p> : null}
        <SupportThreadList threads={threads!} match={match} viewer="BUSINESS" onSelect={setChosen} onMore={nextCursor ? () => void load(nextCursor) : undefined} />
        {/* Над нижним меню (73px); на компьютере — под списком. */}
        <div className="fixed inset-x-0 bottom-[calc(73px+max(0.5rem,env(safe-area-inset-bottom)))] z-30 px-4 lg:static lg:px-0">
          <button type="button" onClick={() => setChosen(talk?.id ?? "new")} className="mx-auto block h-12 w-full max-w-2xl rounded-full bg-[#0369A1] text-base font-semibold text-white">
            Написать в поддержку
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
    <BusinessSectionHeader title="Поддержка" />
    <div className={`${styles.page} ${styles.toneBusiness}`}>
      <div className={`${styles.threadWrap} ${styles.threadWrapPersonal}`}>
        {several ? (
          <div className="border-b border-[#EFE9DF] pb-2">
            <button type="button" onClick={() => setChosen(null)} className="flex min-h-11 items-center gap-2 text-sm font-semibold text-[#0369A1]">
              <ArrowLeft aria-hidden className="h-4 w-4" />
              Все обращения
            </button>
            {current ? <p className="break-words text-sm text-[#141210]">{current.subject} · <span className="text-[#6F675F]">{supportStatus(current.status, "BUSINESS")}</span></p> : null}
          </div>
        ) : null}

        {threads && !currentId ? (
          <p className="py-10 text-center text-sm text-[#8a8179]">Напишите нам — команда mamaGo ответит здесь.</p>
        ) : null}
        {error ? <p role="alert" className="mt-3 text-sm text-[#9B1C31]">{error}</p> : null}
        {current?.status === "CLOSED" ? (
          <p className="mt-4 text-center text-sm text-[#8a8179]">Вопрос закрыт. Новое сообщение откроет новое обращение.</p>
        ) : null}

        <SupportConversation key={currentId ?? "new"} threadId={currentId} viewer="BUSINESS" canSend={Boolean(threads)} placeholder="Написать в поддержку..." onSend={send} />
      </div>
    </div>
    </div>
  );
}
