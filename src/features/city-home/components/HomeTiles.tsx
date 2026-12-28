import Link from "next/link";
import { CakeIcon, BookIcon, BrushIcon } from "@/components/icons/solar";
import { COMING_SOON_TILE, ComingSoonBadge } from "@/components/city/ComingSoonBadge";
import { PRIMARY_NAVIGATION_ITEMS } from "@/lib/discovery/discoveryIntentConfig";
import { appendCityQuery } from "@/lib/city/appendCityQuery";
import { cn } from "@/lib/utils";

/** Цвет Журнала — один для главной и «Найти». */
export const JOURNAL_TONE = { background: "bg-[#DCEFE2]", color: "text-[#245C3B]" };

const TILES = [
  { id: "classes", Icon: BrushIcon, background: "bg-[#F7E3B0]", color: "text-[#6B4A08]" },
  { id: "birthday", Icon: CakeIcon, background: "bg-[#FFE0C9]", color: "text-[#A84A22]" },
  { id: "journal", Icon: BookIcon, ...JOURNAL_TONE },
] as const;

/** Занятия · Праздник · Журнал: вытянутые чипы под семьёй. Labels, links and availability come from the shared navigation config. */
export function HomeTiles({ citySlug }: { citySlug: string }) {
  return (
    <nav aria-label="Разделы" className="mt-3 grid grid-cols-3 gap-2 lg:max-w-xl">
      {TILES.map(({ id, Icon, background, color }) => {
        const item = PRIMARY_NAVIGATION_ITEMS.find((entry) => entry.id === id);
        if (!item) return null;
        const chip = cn("flex h-14 min-w-0 items-center justify-center gap-1.5 rounded-full px-1.5 text-[14px] font-semibold text-[#141210]", background);
        const icon = <Icon className={cn("h-[22px] w-[22px] shrink-0", color)} />;
        return item.navigationEnabled ? (
          <Link key={id} href={appendCityQuery(item.href(citySlug), citySlug)} className={chip}>
            {icon}
            {item.label}
          </Link>
        ) : (
          <span key={id} aria-disabled="true" className={cn(chip, COMING_SOON_TILE, "cursor-default")}>
            {icon}
            <span className="flex flex-col items-start gap-0.5 leading-none">
              {item.label}
              <ComingSoonBadge className="bg-transparent px-0 py-0 text-[10px]" />
            </span>
          </span>
        );
      })}
    </nav>
  );
}
