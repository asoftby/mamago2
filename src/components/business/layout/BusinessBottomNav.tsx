"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Ellipsis } from "@/components/icons/solar";
import { BOTTOM_BAR, BOTTOM_ICON, BOTTOM_TAB } from "@/components/mobile/bottomBar";
import { BellBadge } from "@/components/site/header/BellBadge";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import {
  BUSINESS_BOOKINGS_HREF,
  BUSINESS_DASHBOARD_HREF,
  BUSINESS_DIRECT_HREF,
  BUSINESS_TAB_HREFS,
  businessNavigation,
  hidesBusinessBottomBar,
  matchesBusinessPath,
} from "@/lib/business/navigation";
import { buildCurrentBrowserCompatibleDestination } from "@/lib/routing/clientNavigation";
import { cn } from "@/lib/utils";
import { useBusinessMenuBadges } from "./BusinessMenuBadges";
import { BusinessSidebar } from "./BusinessSidebar";

const TAB = cn(BOTTOM_TAB, "focus-visible:ring-[#0369A1]");
const ACTIVE = "text-[#0369A1]";
const TABS = businessNavigation.flatMap((item) => (item.type === "item" && BUSINESS_TAB_HREFS.includes(item.href) ? [item] : []));

/** Тот же значок, что на колокольчике; словами — для чтения с экрана. */
function Badge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <>
      <BellBadge count={count} className="-right-2.5 -top-1.5" />
      <span className="sr-only">Требуют ответа: {count}</span>
    </>
  );
}

/** Нижняя панель кабинета на телефоне: каждый день — в одно нажатие, остальное в «Ещё». */
export function BusinessBottomNav({ canBill }: { canBill?: boolean }) {
  const pathname = usePathname() ?? "";
  const { bookings, messages, reviews } = useBusinessMenuBadges();
  const [open, setOpen] = useState(false);

  if (hidesBusinessBottomBar(pathname)) return null;

  const badges: Record<string, number> = { [BUSINESS_BOOKINGS_HREF]: bookings, [BUSINESS_DIRECT_HREF]: messages };
  const active = TABS.find((item) => matchesBusinessPath(pathname, item.match ?? [item.href]))?.href;

  return (
    <>
      <nav aria-label="Основные разделы" data-biz-bottom-bar className={BOTTOM_BAR}>
        {TABS.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={buildCurrentBrowserCompatibleDestination(href)} suppressHydrationWarning
            aria-current={active === href ? "page" : undefined} className={cn(TAB, active === href && ACTIVE)}
            data-business-tour-target={href === BUSINESS_DASHBOARD_HREF ? "dashboard" : undefined}>
            <span className="relative"><Icon className={BOTTOM_ICON} aria-hidden /><Badge count={badges[href] ?? 0} /></span>
            {label}
          </Link>
        ))}
        <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open}
          className={cn(TAB, !active && ACTIVE)} data-business-tour-target="mobile-navigation">
          <span className="relative"><Ellipsis className={BOTTOM_ICON} aria-hidden /><Badge count={reviews} /></span>
          Ещё
        </button>
      </nav>

      <BottomSheet open={open} onOpenChange={setOpen} title="Ещё" hideTitle height="auto" className="max-h-[85dvh]">
        <BusinessSidebar canBill={canBill} variant="sheet" onNavigate={() => setOpen(false)} />
      </BottomSheet>
    </>
  );
}
