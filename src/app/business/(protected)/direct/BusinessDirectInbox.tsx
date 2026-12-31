"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { MessageSquareText, Search } from "@/components/icons/solar";
import type { ConversationTab, UnifiedConversationListItem } from "@/server/services/direct/directConversation.service";
import { UnreadBadge } from "@/components/direct/UnreadBadge";
import { BUSINESS_DIRECT_HREF } from "@/lib/business/navigation";
import styles from "@/components/direct/direct.module.css";

type Props = {
  initialConversations: UnifiedConversationListItem[];
  initialCounts: Record<ConversationTab, number>;
  /** Open dialog (two-column shell) — its row is highlighted. */
  selectedThreadId?: string | null;
};

const tabs: { value: ConversationTab; label: string }[] = [
  { value: "ALL", label: "Все" },
  { value: "ACTIVE", label: "Активные" },
  { value: "WAITING", label: "Ждут ответа" },
  { value: "COMPLETED", label: "Завершённые" },
  { value: "ARCHIVE", label: "Архив" },
];

const STATUS_NOTE = { WAITING: "Ждёт ответа", COMPLETED: "Завершена", ARCHIVE: "Архив", BLOCKED: "Заблокирован" } as const;

export function BusinessDirectInbox({ initialConversations, initialCounts, selectedThreadId = null }: Props) {
  const [tab, setTab] = useState<ConversationTab>("ALL");
  const [query, setQuery] = useState("");
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return initialConversations.filter((item) =>
      (tab === "ALL" || item.tab === tab) &&
      (!needle ||
        item.latestPublicationTitle.toLowerCase().includes(needle) ||
        String(item.latestThreadNumber).includes(needle.replace(/^d-?/i, ""))),
    );
  }, [initialConversations, query, tab]);

  return (
    // .businessPage scopes the Direct design tokens (--accent/--ok/--warn) used by
    // UnreadBadge/StatusBadge; without it they fall back to the global gray theme.
    <div className={`${styles.businessPage} space-y-4`}>
      {initialCounts.ALL ? (
        <>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0" role="group" aria-label="Фильтр переписок">
            {tabs.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                onClick={() => setTab(value)}
                aria-pressed={tab === value}
                className={`min-h-10 shrink-0 whitespace-nowrap rounded-full px-4 text-[14px] font-medium ${tab === value ? "bg-[#0369A1] text-white" : "bg-[#F6F1E9] text-[#141210]"}`}
              >
                {label}
                {value !== "ALL" && initialCounts[value] ? <span className="ml-1.5 tabular-nums opacity-70">{initialCounts[value]}</span> : null}
              </button>
            ))}
          </div>
          <label className="relative block w-full">
            <span className="sr-only">Найти переписку</span>
            <Search aria-hidden="true" className="absolute left-4 top-1/2 -translate-y-1/2 text-[#8a8179]" size={18} />
            <input value={query} onChange={(event) => setQuery(event.target.value)}
              placeholder="Публикация или номер обращения"
              className="h-11 w-full rounded-full bg-[#F6F1E9] pl-11 pr-4 text-[16px] outline-none focus:ring-2 focus:ring-[#0369A1]/30" />
          </label>
        </>
      ) : null}
      {visible.length ? (
        <div className="divide-y divide-[#EFE9DF]">
          {visible.map((item) => {
            const selected = Boolean(selectedThreadId && item.threadIds.includes(selectedThreadId));
            return (
              <Link key={item.key} href={`${BUSINESS_DIRECT_HREF}/${item.latestThreadId}`}
                aria-current={selected ? "page" : undefined}
                className={`flex items-center gap-3 py-3 ${selected ? "rounded-2xl bg-[#F6F1E9] px-3" : ""}`}>
                <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#E0F2FE] text-lg font-semibold text-[#0369A1]">
                  <MessageSquareText aria-hidden="true" size={22} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-[16px] font-semibold text-[#141210]">{item.counterpartyName}</span>
                    {item.tab === "ACTIVE" ? null : (
                      <span className={`shrink-0 text-[13px] ${item.tab === "WAITING" ? "font-semibold text-[#C2410C]" : "text-[#8a8179]"}`}>{STATUS_NOTE[item.tab]}</span>
                    )}
                  </span>
                  <span className="block truncate text-[13px] text-[#8a8179]">{item.latestPublicationTitle}</span>
                  <span className="flex items-center gap-2">
                    <span className={`min-w-0 flex-1 truncate text-[14px] ${item.unreadCount ? "font-semibold text-[#141210]" : "text-[#6F675F]"}`}>{item.lastMessagePreview}</span>
                    <UnreadBadge count={item.unreadCount} />
                  </span>
                </span>
              </Link>
            );
          })}
        </div>
      ) : (
        <div className="px-6 py-16 text-center">
          <MessageSquareText className="mx-auto text-[#8a8179]" size={32} />
          <p className="mt-4 text-[17px] font-semibold text-[#141210]">
            {initialCounts.ALL ? "Ничего не найдено" : "Пока нет сообщений"}
          </p>
          <p className="mt-1 text-[14px] text-[#8a8179]">
            {initialCounts.ALL ? "Измените фильтр или запрос." : "Здесь появятся вопросы клиентов по вашим заявкам."}
          </p>
        </div>
      )}
    </div>
  );
}
