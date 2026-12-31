"use client";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp } from "@/components/icons/solar";
import { MessageBubble } from "@/components/direct/MessageBubble";
import styles from "@/components/direct/direct.module.css";

/** Переписка с поддержкой — одна и та же для кабинета бизнеса и админки. */
export type SupportThreadItem = {
  id: string;
  subject: string;
  status: "NEW" | "IN_PROGRESS" | "CLOSED";
  lastMessageAt: string;
  business: { name: string };
};
type Message = { id: string; body: string; actor: "BUSINESS" | "STAFF"; createdAt: string };

const POLL_MS = 20_000;
export const supportDay = (value: string) => new Date(value).toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
export const supportError = (e: unknown) => (e instanceof Error ? e.message : "Ошибка");

async function read<T>(url: string): Promise<T> {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error("Не удалось загрузить переписку");
  return (await response.json()) as T;
}

export function useSupportThreads(businessId?: string) {
  const [threads, setThreads] = useState<SupportThreadItem[] | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async (cursor?: string) => {
    const query = new URLSearchParams();
    if (businessId) query.set("businessId", businessId);
    if (cursor) query.set("cursor", cursor);
    try {
      const data = await read<{ threads: SupportThreadItem[]; nextCursor: string | null }>(`/api/support/threads?${query}`);
      setThreads((existing) => {
        const fresh = new Set(data.threads.map((t) => t.id));
        const rest = (existing ?? []).filter((t) => !fresh.has(t.id));
        return cursor ? [...rest, ...data.threads] : [...data.threads, ...rest];
      });
      setNextCursor((previous) => (cursor || previous === null ? data.nextCursor : previous));
      setError("");
    } catch (e) {
      setError(supportError(e));
    }
  }, [businessId]);

  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    const timer = setInterval(() => { if (document.visibilityState === "visible") void load(); }, POLL_MS);
    return () => { clearTimeout(first); clearInterval(timer); };
  }, [load]);

  return { threads, nextCursor, error, load };
}

/**
 * Сообщения и поле ввода. Ставится с key={threadId}: другое обращение — чистое состояние.
 * `onSend` отправляет текст и возвращает id обращения,
 * ключ запроса один на повторы той же отправки — без дублей.
 */
export function SupportConversation({ threadId, viewer, canSend, placeholder, onSend }: {
  threadId: string | null;
  viewer: "BUSINESS" | "STAFF";
  canSend: boolean;
  placeholder: string;
  onSend: (body: string, requestKey: string) => Promise<string>;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef<{ signature: string; key: string } | null>(null);
  const end = useRef<HTMLDivElement>(null);

  const load = useCallback(async (id: string, before?: string) => {
    try {
      const data = await read<{ messages: Message[]; nextCursor: string | null }>(
        `/api/support/threads/${encodeURIComponent(id)}${before ? `?cursor=${encodeURIComponent(before)}` : ""}`,
      );
      setMessages((existing) => {
        const known = new Set(data.messages.map((m) => m.id));
        const rest = existing.filter((m) => !known.has(m.id));
        return before ? [...data.messages, ...rest] : [...rest, ...data.messages];
      });
      setCursor((previous) => (before || previous === null ? data.nextCursor : previous));
    } catch (e) {
      setError(supportError(e));
    }
  }, []);

  // Ответ другой стороны появляется сам, пока чат открыт.
  useEffect(() => {
    if (!threadId) return;
    const first = setTimeout(() => void load(threadId), 0);
    const timer = setInterval(() => { if (document.visibilityState === "visible") void load(threadId); }, POLL_MS);
    return () => { clearTimeout(first); clearInterval(timer); };
  }, [threadId, load]);

  const lastId = messages[messages.length - 1]?.id;
  useEffect(() => {
    if (lastId) end.current?.scrollIntoView({ block: "end" });
  }, [lastId]);

  async function send() {
    const body = draft.trim();
    if (!body || busy || !canSend) return;
    setBusy(true);
    setError("");
    try {
      const signature = `${threadId}:${body}`;
      if (pending.current?.signature !== signature) pending.current = { signature, key: crypto.randomUUID() };
      const id = await onSend(body, pending.current.key);
      pending.current = null;
      setDraft("");
      await load(id);
    } catch (e) {
      setError(supportError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className={styles.messages}>
        {cursor && threadId ? (
          <button type="button" onClick={() => void load(threadId, cursor)} className="min-h-11 text-sm font-semibold text-[#0369A1]">Показать раньше</button>
        ) : null}
        {messages.map((message, index) => (
          <Fragment key={message.id}>
            {index === 0 || supportDay(messages[index - 1]!.createdAt) !== supportDay(message.createdAt) ? (
              <div className={styles.daySeparator}><span>{supportDay(message.createdAt)}</span></div>
            ) : null}
            <MessageBubble senderType={message.actor === "STAFF" ? "ADMIN" : "BUSINESS"} body={message.body} createdAt={message.createdAt} hidden={false} isMine={message.actor === viewer} />
          </Fragment>
        ))}
      </div>
      {error ? <p role="alert" className="mt-3 text-sm text-[#9B1C31]">{error}</p> : null}
      <div ref={end} />
      <div className={styles.inputBar}>
        <textarea className={styles.inputTextarea} value={draft} maxLength={3000} rows={1} placeholder={placeholder} aria-label={placeholder}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }} />
        <button type="button" className={styles.sendBtn} disabled={!draft.trim() || busy || !canSend} onClick={() => void send()} aria-label="Отправить">
          <ArrowUp aria-hidden="true" size={20} strokeWidth={2.4} />
        </button>
      </div>
    </>
  );
}

/** Отправка в API: новое обращение или сообщение в открытое. */
export async function postSupport(url: string, payload: object): Promise<{ id: string }> {
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  if (!response.ok) throw new Error(response.status === 409 ? "Обращение уже закрыто." : "Не удалось отправить. Попробуйте ещё раз.");
  return (await response.json()) as { id: string };
}
