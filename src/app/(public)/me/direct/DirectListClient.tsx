"use client";

import { SECTION_TITLE_CLASS } from "@/features/city-home/components/HomeHeading";
import { useState } from "react";
import Link from "next/link";
import type {
  ConversationTab,
  UnifiedConversationListItem,
} from "@/server/services/direct/directConversation.service";
import { ChatIcon } from "@/components/icons/solar";
import { cn } from "@/lib/utils";

interface Props {
  initialConversations: UnifiedConversationListItem[];
  initialCounts: Record<ConversationTab, number>;
  /** Open dialog (two-column shell) — its row is highlighted. */
  selectedThreadId?: string | null;
}

const TABS: { value: ConversationTab; label: string }[] = [
  { value: "ALL", label: "Все" },
  { value: "ACTIVE", label: "Активные" },
  { value: "WAITING", label: "Ждут ответа" },
  { value: "COMPLETED", label: "Завершённые" },
  { value: "ARCHIVE", label: "Архив" },
];

const NOTE: Partial<Record<UnifiedConversationListItem["tab"], string>> = {
  WAITING: "Ждём ответа",
  COMPLETED: "Завершена",
  ARCHIVE: "Архив",
};

/** Сегодня — время, иначе короткая дата. */
function formatWhen(value: Date | string): string {
  const date = new Date(value);
  return date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleDateString("ru-RU", { day: "numeric", month: "short" }).replace(".", "");
}

export function DirectListClient({ initialConversations, initialCounts, selectedThreadId = null }: Props) {
  const [tab, setTab] = useState<ConversationTab>("ALL");
  const visible = tab === "ALL" ? initialConversations : initialConversations.filter((item) => item.tab === tab);
  // Чипы нужны, только когда есть что разделять.
  const tabs = TABS.filter((t) => t.value === "ALL" || initialCounts[t.value] > 0);

  return (
    <>
      <h1 className={cn(SECTION_TITLE_CLASS, "mb-4")}>Мои сообщения</h1>

      {tabs.length > 2 ? (
        <div role="group" aria-label="Фильтр переписок" className="-mx-4 mb-2 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
          {tabs.map((t) => (
            <button
              key={t.value}
              type="button"
              aria-pressed={t.value === tab}
              onClick={() => setTab(t.value)}
              className={cn(
                "h-11 shrink-0 rounded-full px-4 text-[15px] font-medium",
                t.value === tab ? "bg-[#EF8759] text-white" : "bg-[#F6F1E9] text-[#141210]",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      ) : null}

      {initialConversations.length === 0 ? (
        <div className="flex flex-col items-center px-4 py-16 text-center">
          <span className="flex h-20 w-20 items-center justify-center rounded-full bg-[#F6F1E9]">
            <ChatIcon className="h-8 w-8" />
          </span>
          <h2 className="mt-5 text-[20px] font-semibold text-[#141210]">Сообщений пока нет</h2>
          <p className="mt-2 text-[15px] text-[#5C544B]">Здесь будут переписки с организациями.</p>
        </div>
      ) : (
        <ul className="divide-y divide-[#EFE9DF]">
          {visible.map((item) => {
            const active = Boolean(selectedThreadId && item.threadIds.includes(selectedThreadId));
            const unread = item.unreadCount > 0;
            const note = NOTE[item.tab];
            return (
              <li key={item.key}>
                <Link
                  href={`/me/direct/${item.latestThreadId}`}
                  aria-current={active ? "page" : undefined}
                  className={cn("-mx-2 flex gap-3 rounded-[18px] px-2 py-4", active && "bg-[#F6F1E9]")}
                >
                  <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#FFE8DC] text-[20px] font-semibold text-[#A84A22]">
                    {item.counterpartyLogoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={item.counterpartyLogoUrl} alt="" className="h-full w-full object-cover" />
                    ) : (
                      item.counterpartyName.slice(0, 1).toUpperCase()
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="truncate text-[17px] font-semibold text-[#141210]">{item.counterpartyName}</span>
                      <span className="shrink-0 text-[13px] text-[#8a8179]">{formatWhen(item.lastMessageAt)}</span>
                    </span>
                    <span className="block truncate text-[13px] text-[#8a8179]">
                      {note ? `${note} · ` : ""}{item.latestPublicationTitle}
                    </span>
                    <span className="mt-0.5 flex items-center justify-between gap-3">
                      <span className={cn("truncate text-[15px]", unread ? "font-semibold text-[#141210]" : "text-[#5C544B]")}>
                        {item.lastMessagePreview}
                      </span>
                      {unread ? (
                        <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[#EF8759] px-1.5 text-[12px] font-semibold text-white">
                          {item.unreadCount}
                        </span>
                      ) : null}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
