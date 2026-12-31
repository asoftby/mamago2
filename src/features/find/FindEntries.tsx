import Link from "next/link";
import { BookIcon, BrushIcon, CakeIcon, TicketIcon } from "@/components/icons/solar";
import { COMING_SOON_TILE, ComingSoonBadge } from "@/components/city/ComingSoonBadge";
import { PRIMARY_NAVIGATION_ITEMS } from "@/lib/discovery/discoveryIntentConfig";
import { JOURNAL_TONE } from "@/features/city-home/components/HomeTiles";
import { appendCityQuery } from "@/lib/city/appendCityQuery";
import { cn } from "@/lib/utils";

const ENTRIES = [
  { id: "kuda", Icon: TicketIcon, text: "Спектакли, выставки, мастер-классы", className: "col-span-2 bg-[#D3E4E6]", color: "text-[#1D4552]" },
  { id: "classes", Icon: BrushIcon, text: "Каждую неделю", className: "bg-[#F7E3B0]", color: "text-[#6B4A08]" },
  { id: "birthday", Icon: CakeIcon, text: "День рождения", className: "bg-[#FFE0C9]", color: "text-[#A84A22]" },
  // Иконка Журнала — та же, что на главной.
  { id: "journal", Icon: BookIcon, text: "Обзоры, статьи и приключения", className: `col-span-2 ${JOURNAL_TONE.background}`, color: JOURNAL_TONE.color },
] as const;

/** Входы в разделы. Названия, ссылки и доступность — из общей конфигурации навигации. */
export function FindEntries({ citySlug }: { citySlug: string }) {
  const find = (id: string) => PRIMARY_NAVIGATION_ITEMS.find((entry) => entry.id === id);

  return (
    <nav aria-label="Разделы" className="mt-5">
      <div className="grid grid-cols-2 gap-3">
        {ENTRIES.map(({ id, Icon, text, className, color }) => {
          const item = find(id);
          if (!item) return null;
          const tile = cn("relative flex h-[148px] flex-col justify-between rounded-[26px] p-[18px] text-[#141210]", className);
          const content = (
            <>
              <Icon className={cn("h-8 w-8", color)} />
              <span className="flex flex-col gap-1">
                <span className="text-[15px] font-semibold leading-[1.3] tracking-[-0.01em]">{item.label}</span>
                <span className="text-[12px] leading-[1.5] text-[#4A433B]">{text}</span>
              </span>
            </>
          );
          return item.navigationEnabled ? (
            <Link key={id} href={appendCityQuery(item.href(citySlug), citySlug)} className={tile}>{content}</Link>
          ) : (
            <span key={id} aria-disabled="true" className={cn(tile, COMING_SOON_TILE)}>
              {content}
              <span className="absolute right-[18px] top-[18px]"><ComingSoonBadge /></span>
            </span>
          );
        })}
      </div>
    </nav>
  );
}
