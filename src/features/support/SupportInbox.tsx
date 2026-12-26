"use client";

import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import styles from "@/components/direct/direct.module.css";
import { cn } from "@/lib/utils";
import { postSupport, SupportConversation, supportDay, supportError, useSupportThreads, type SupportThreadItem } from "./SupportConversation";

const STATUS: Record<SupportThreadItem["status"], string> = { NEW: "Новое", IN_PROGRESS: "В работе", CLOSED: "Закрыто" };

/** Админка: обращения бизнесов слева, чат справа (на телефоне — по очереди). */
export function SupportInbox({ initialThreadId }: { initialThreadId?: string }) {
  const { threads, nextCursor, error, load } = useSupportThreads();
  const [selected, setSelected] = useState<string | null>(initialThreadId ?? null);
  const [statusError, setStatusError] = useState("");
  const active = threads?.find((t) => t.id === selected);
  const list = [...(threads ?? [])].sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));

  async function setStatus(id: string, status: string) {
    setStatusError("");
    try {
      const response = await fetch(`/api/support/threads/${encodeURIComponent(id)}/status`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) });
      if (!response.ok) throw new Error("Не удалось изменить статус");
      await load();
    } catch (e) {
      setStatusError(supportError(e));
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
      <h1 className="text-2xl font-semibold">Поддержка</h1>
      {error || statusError ? <p role="alert" className="text-sm text-red-700">{error || statusError}</p> : null}
      <div className="md:grid md:grid-cols-[minmax(240px,1fr)_2fr] md:gap-6">
        <div className={cn(selected && "max-md:hidden")}>
          {!threads ? <p className="py-6 text-sm text-stone-500">Загружаем…</p> : !list.length ? <p className="py-6 text-sm text-stone-500">Пока нет обращений</p> : null}
          <ul>
            {list.map((t) => (
              <li key={t.id}>
                <button type="button" onClick={() => setSelected(t.id)} aria-current={selected === t.id}
                  className={cn("block w-full rounded-xl px-3 py-3 text-left", selected === t.id ? "bg-[#F6F1E9]" : "hover:bg-stone-50")}>
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 truncate font-semibold">{t.business.name}</span>
                    <span className="shrink-0 text-xs text-stone-500">{supportDay(t.lastMessageAt)}</span>
                  </span>
                  <span className="block truncate text-sm text-stone-700">{t.subject}</span>
                  <span className={cn("text-xs", t.status === "NEW" ? "font-semibold text-[#C2410C]" : "text-stone-500")}>{STATUS[t.status]}</span>
                </button>
              </li>
            ))}
          </ul>
          {nextCursor ? <button type="button" className="min-h-11 text-sm font-semibold" onClick={() => void load(nextCursor)}>Показать ещё</button> : null}
        </div>

        <div className={cn(!selected && "max-md:hidden")}>
          {!selected ? <p className="py-6 text-center text-sm text-stone-500">Выберите обращение</p> : (
            <div className={cn(styles.page, "md:rounded-2xl md:px-4 md:pb-4 md:pt-2")} style={{ minHeight: 0 }}>
              <div className="flex items-center gap-2 border-b border-[#EFE9DF] pb-2">
                <button type="button" aria-label="К списку обращений" onClick={() => setSelected(null)} className="flex h-11 w-11 shrink-0 items-center justify-center md:hidden">
                  <ArrowLeft aria-hidden size={20} />
                </button>
                <div className="min-w-0 flex-1">
                  <h2 className="truncate font-semibold">{active?.business.name ?? "Обращение"}</h2>
                  <p className="truncate text-sm text-stone-500">{active?.subject}</p>
                </div>
                {active ? (
                  <select aria-label="Статус обращения" className="min-h-11 rounded-xl border border-[#ECE6DD] bg-white px-2 text-sm" value={active.status} onChange={(e) => void setStatus(active.id, e.target.value)}>
                    {Object.entries(STATUS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                ) : null}
              </div>
              <SupportConversation key={selected} threadId={selected} viewer="STAFF" canSend={active?.status !== "CLOSED"}
                placeholder={active?.status === "CLOSED" ? "Обращение закрыто" : "Ваш ответ..."} onSend={send} />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
