import Link from "next/link";

const TABS = [
  { key: "plan", href: "/me/plan", label: "Мой план" },
  { key: "ideas", href: "/me/ideas", label: "Идеи" },
  { key: "bookings", href: "/me/bookings", label: "Записи" },
] as const;

export type PlanTab = (typeof TABS)[number]["key"];

/** «Мой план · Идеи · Записи» — три раздела одной строкой; текущий — заголовок страницы. */
export function PlanTabs({ current }: { current: PlanTab }) {
  return (
    <nav aria-label="Разделы плана" className="flex items-baseline gap-[18px] whitespace-nowrap">
      {TABS.map((tab) =>
        tab.key === current ? (
          <h1 key={tab.key} className="m-0 text-[32px] font-semibold leading-tight tracking-[-0.03em] text-[#141210] lg:text-[26px]">{tab.label}</h1>
        ) : (
          <Link key={tab.key} href={tab.href} className="text-xl font-semibold leading-tight tracking-[-0.025em] text-[#857B71] hover:text-[#141210] lg:text-[26px]">{tab.label}</Link>
        ),
      )}
    </nav>
  );
}
