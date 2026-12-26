import Link from "next/link";
import { cn } from "@/lib/utils";
import { PRIMARY_NAVIGATION_ITEMS } from "@/lib/discovery/discoveryIntentConfig";
import { appendCityQuery } from "@/lib/city/appendCityQuery";
import { ComingSoonBadge } from "@/components/city/ComingSoonBadge";

/** Desktop header keeps «Журнал» last; labels, links and availability come from the shared navigation config. */
const ITEMS = [...PRIMARY_NAVIGATION_ITEMS].sort(
  (a, b) => Number(a.id === "journal") - Number(b.id === "journal"),
);

export function HeaderNav({ city, activeId }: { city: string; activeId: string | null }) {
  return (
    <nav className="flex shrink-0 items-center" aria-label="Разделы">
      {ITEMS.map((item) => {
        const itemClass = "flex h-11 items-center gap-1 whitespace-nowrap px-2 text-[15px] font-medium xl:px-3.5";
        const active = item.id === activeId;

        return item.navigationEnabled ? (
          <Link
            key={item.id}
            href={appendCityQuery(item.href(city), city)}
            aria-current={active ? "page" : undefined}
            className={cn(itemClass, active ? "text-[#A84A22]" : "text-[#141210] hover:text-[#A84A22]")}
          >
            {item.label}
          </Link>
        ) : (
          <span key={item.id} role="link" aria-disabled="true" className={cn(itemClass, "cursor-default text-[#8A8179]")}>
            {item.label}
            <ComingSoonBadge />
          </span>
        );
      })}
    </nav>
  );
}
