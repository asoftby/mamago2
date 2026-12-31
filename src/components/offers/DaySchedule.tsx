import type { DayScheduleItem } from "@/lib/offer/campDaySchedule";
import { cn } from "@/lib/utils";

/** Лента времени распорядка дня: страница предложения и карточки в статьях. */
export function DaySchedule({ items }: { items: readonly DayScheduleItem[] }) {
  const timed = items.some((item) => item.time);
  return (
    <ol className="!m-0 max-w-[580px] !list-none !p-0">
      {items.map((item, i) => (
        <li key={`${i}-${item.title}`} className="!m-0 flex gap-3 !p-0">
          {timed ? (
            <span className={cn("w-11 shrink-0 text-[13px] font-semibold leading-6 tabular-nums", item.accent ? "text-[#C24E22]" : "text-[#141210]")}>{item.time}</span>
          ) : null}
          <span aria-hidden="true" className="flex w-2.5 shrink-0 flex-col items-center">
            <span className="mt-2 size-2 shrink-0 rounded-full bg-[#E86A3A]" />
            {i < items.length - 1 ? <span className="mt-1 w-px flex-1 bg-[rgba(232,106,58,.3)]" /> : null}
          </span>
          <span className={cn("min-w-0 flex-1", i < items.length - 1 && "pb-4")}>
            <span className="block text-[15px] leading-6 text-[#141210] [overflow-wrap:anywhere]">{item.title}</span>
            {item.sub ? <span className="block text-[13px] leading-snug text-[#6B6259]">{item.sub}</span> : null}
          </span>
        </li>
      ))}
    </ol>
  );
}
