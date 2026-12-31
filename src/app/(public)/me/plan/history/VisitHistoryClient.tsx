"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format, parseISO } from "date-fns";
import { ru } from "date-fns/locale";
import { AccountPage } from "@/components/account/AccountPage";
import { CARD_META_CLASS, CARD_TITLE_CLASS } from "@/components/catalog/PublicCatalogCardCore";
import { ReviewStars } from "@/components/ui/stars";
import { CalendarIcon } from "@/components/icons/solar";
import { FilterButton, FilterSheet, filterChipClass } from "@/components/shared/ListFilter";
import type { PastPlanEntry } from "@/server/services/experience/pastPlanEntries.service";

function labelForStatus(entry: PastPlanEntry): string {
  if (entry.cancelled) return "Отменено";
  if (entry.attendance === "NOT_ATTENDED") return "Не получилось";
  if (entry.sentiment === "LIKE") return "Понравилось";
  if (entry.sentiment === "NEUTRAL") return "Нормально";
  if (entry.sentiment === "DISLIKE") return "Не понравилось";
  if (entry.attendance === "ATTENDED") return "Ждёт оценки";
  return entry.typeLabel === "Заметка" || entry.typeLabel === "Статья" ? "В истории" : "Не оценено";
}

const href = (page: number, oldestFirst: boolean) => {
  const query = new URLSearchParams();
  if (oldestFirst) query.set("sort", "old");
  if (page > 0) query.set("page", String(page));
  return `/me/plan/history${query.size ? `?${query}` : ""}`;
};

export function VisitHistoryClient({ entries, page, hasNext, oldestFirst }: {
  entries: PastPlanEntry[];
  page: number;
  hasNext: boolean;
  oldestFirst: boolean;
}) {
  const router = useRouter();
  const [sortOpen, setSortOpen] = useState(false);
  const months = new Map<string, PastPlanEntry[]>();
  for (const entry of entries) {
    const key = entry.date.slice(0, 7);
    months.set(key, [...(months.get(key) ?? []), entry]);
  }
  const paging = "inline-flex min-h-11 items-center rounded-full bg-[#F6F1E9] px-5 text-[15px] font-semibold text-[#141210]";

  return (
    <AccountPage title="История визитов" backHref="/me/plan" className="max-w-xl px-6 py-3 sm:px-6 lg:px-6 lg:py-10"
      actions={entries.length === 0 ? null : <FilterButton label="Сортировка истории" active={oldestFirst} onClick={() => setSortOpen(true)} />}>
      {entries.length === 0 ? (
        <p className="py-10 text-center text-[15px] text-[#6F675F]">Пока нет прошедших записей.</p>
      ) : (
        [...months].map(([month, list]) => (
          <section key={month} className="mb-6">
            <h2 className="mb-1 text-[15px] font-medium text-[#6F675F] first-letter:uppercase">{format(parseISO(`${month}-01`), "LLLL yyyy", { locale: ru })}</h2>
            {list.map((entry) => (
              <Link key={entry.id} href={`/me/plan?date=${entry.date}`}
                className="flex items-start gap-3 rounded-2xl py-3.5 outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759]">
                {entry.cover ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={entry.cover} alt="" className="h-14 w-14 shrink-0 rounded-[18px] bg-[#F6F1E9] object-cover" />
                ) : (
                  <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[18px] bg-[#F6F1E9] text-[#141210]">
                    <CalendarIcon className="h-[26px] w-[26px]" />
                  </span>
                )}
                <span className="flex min-w-0 flex-1 flex-col gap-[5px]">
                  <span className={CARD_TITLE_CLASS}>{entry.title}</span>
                  <span className={CARD_META_CLASS}>{format(parseISO(entry.date), "d MMMM", { locale: ru })} · {entry.typeLabel}</span>
                  {entry.rating != null
                    ? <ReviewStars rating={entry.rating} size="h-3.5 w-3.5" />
                    : <span className={CARD_META_CLASS}>{labelForStatus(entry)}</span>}
                  {entry.comment ? <span className={`${CARD_META_CLASS} line-clamp-2`}>{entry.comment}</span> : null}
                </span>
              </Link>
            ))}
          </section>
        ))
      )}
      {page > 0 || hasNext ? (
        <div className="flex justify-between gap-3">
          {page > 0 ? <Link href={href(page - 1, oldestFirst)} className={paging}>Назад</Link> : <span />}
          {hasNext ? <Link href={href(page + 1, oldestFirst)} className={paging}>Ещё</Link> : null}
        </div>
      ) : null}

      <FilterSheet open={sortOpen} onOpenChange={setSortOpen}>
        <div role="group" aria-label="Порядок по датам" className="flex flex-wrap gap-2">
          {([[false, "Сначала новые"], [true, "Сначала старые"]] as const).map(([value, label]) => (
            <button key={label} type="button" aria-pressed={oldestFirst === value} className={filterChipClass(oldestFirst === value)}
              onClick={() => { setSortOpen(false); router.replace(href(0, value)); }}>
              {label}
            </button>
          ))}
        </div>
      </FilterSheet>
    </AccountPage>
  );
}
