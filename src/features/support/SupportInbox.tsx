"use client";

import { useState, type CSSProperties } from "react";
import { ArrowLeft } from "@/components/icons/solar";
import styles from "@/components/direct/direct.module.css";
import { cn } from "@/lib/utils";
import { SupportStatusButton } from "./SupportStatusButton";
import { SupportThreadList, useSupportFilter } from "./SupportThreadList";
import { postSupport, SupportConversation, useSupportThreads } from "./SupportConversation";

/** Админка: обращения бизнесов слева, чат справа (на телефоне — по очереди). */
export function SupportInbox({ initialThreadId }: { initialThreadId?: string }) {
  const { threads, nextCursor, error, load } = useSupportThreads();
  const [selected, setSelected] = useState<string | null>(initialThreadId ?? null);
  const { control, match } = useSupportFilter("bg-[#141210]");
  const active = threads?.find((t) => t.id === selected);

  async function setStatus(id: string, status: string) {
    try {
      const response = await fetch(`/api/support/threads/${encodeURIComponent(id)}/status`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) });
      if (!response.ok) throw new Error("Не удалось изменить статус");
      await load();
      return true;
    } catch {
      return false;
    }
  }

  async function send(body: string, requestKey: string) {
    const id = selected!;
    await postSupport(`/api/support/threads/${encodeURIComponent(id)}/messages`, { body, actor: "STAFF", requestKey });
    void load();
    return id;
  }

  return (
    <section className="mx-auto max-w-5xl space-y-3 px-4 py-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="t-page">Поддержка</h1>
        <span className={cn(selected && "max-md:hidden")}>{control}</span>
      </div>
      {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
      <div className="md:grid md:grid-cols-[minmax(240px,1fr)_2fr] md:gap-6">
        <div className={cn(selected && "max-md:hidden")}>
          {!threads ? <p className="py-6 text-sm text-stone-500">Загружаем…</p> : !threads.length ? <p className="py-6 text-sm text-stone-500">Пока нет обращений</p> : (
            <SupportThreadList threads={threads} match={match} viewer="STAFF" selected={selected} onSelect={setSelected} onMore={nextCursor ? () => void load(nextCursor) : undefined} />
          )}
        </div>

        <div className={cn(!selected && "max-md:hidden")}>
          {!selected ? <p className="py-6 text-center text-sm text-stone-500">Выберите обращение</p> : (
            <div className={cn(styles.page, "md:rounded-2xl md:px-4 md:pb-4 md:pt-2")} style={{ minHeight: 0, "--tone": "var(--cabinet-accent, #141210)" } as CSSProperties}>
              <div className="flex items-center gap-2">
                <button type="button" aria-label="К списку обращений" onClick={() => setSelected(null)} className="flex h-11 w-11 shrink-0 items-center justify-center md:hidden">
                  <ArrowLeft aria-hidden size={20} />
                </button>
                <div className="min-w-0 flex-1">
                  <h2 className="truncate font-semibold">{active?.business.name ?? "Обращение"}</h2>
                  <p className="truncate text-sm text-stone-500">{active?.subject}</p>
                </div>
              </div>
              {active ? <div className="mt-2 flex md:justify-end"><SupportStatusButton key={active.id} status={active.status} onSave={(status) => setStatus(active.id, status)} /></div> : null}
              <SupportConversation key={selected} threadId={selected} viewer="STAFF" canSend={active?.status !== "CLOSED"}
                placeholder={active?.status === "CLOSED" ? "Обращение закрыто" : "Ваш ответ..."} onSend={send} />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
