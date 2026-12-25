"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AccountIcon, CalendarIcon, HomeIcon, SearchIcon } from "@/components/icons/solar";
import { MobileProfileSheet } from "@/components/mobile/MobileProfileSheet";
import { useCity } from "@/contexts/CityContext";
import { useFamilyPersona } from "@/contexts/FamilyPersonaContext";
import { usePlanEntry } from "@/features/my-plan/hooks/usePlanEntry";
import { MY_PLAN_FULL_PAGE_HREF } from "@/features/my-plan/lib/upcomingPlanItems";
import { isCityHubPath } from "@/lib/intent";
import { cn } from "@/lib/utils";

const TAB = "flex h-[60px] flex-1 flex-col items-center justify-center gap-1 text-[13px] font-medium text-[#141210] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#EF8759]";
const ACTIVE = "text-[#A84A22]";
const ICON = "h-[25px] w-[25px]";

/** The only bottom bar below `lg`: Главная · Найти · Мой план · Профиль. */
export function MobileBottomNav() {
  const pathname = usePathname() ?? "";
  const { citySlug } = useCity();
  const { today, next, text, dot, label } = usePlanEntry();
  const [profileOpen, setProfileOpen] = useState(false);
  // Вместо значка — до трёх обложек сегодняшних дел, ближайшая сверху; не загрузились — остаётся календарь.
  const [broken, setBroken] = useState<string[]>([]);
  const covers = today.filter((e) => e.cover && !broken.includes(e.cover)).slice(0, 3);
  const signedIn = !!useFamilyPersona()?.menuUser;
  const isHome = isCityHubPath(pathname);
  const isSearch = pathname === `/${citySlug}/search`;
  /** «Мой план · Идеи · Записи» — один раздел. */
  const isPlan = /^\/me\/(plan|day|ideas|bookings)/.test(pathname);
  const isProfile = pathname === "/me" || (pathname.startsWith("/me/") && !isPlan);

  return (
    <nav
      aria-label="Основные разделы"
      className="fixed inset-x-0 bottom-0 z-40 flex border-t border-[#ECE6DD] bg-white px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1 lg:hidden"
    >
      <Link href={`/${citySlug}`} aria-current={isHome ? "page" : undefined} className={cn(TAB, isHome && ACTIVE)}>
        <HomeIcon className={ICON} />
        Главная
      </Link>
      <Link href={`/${citySlug}/search`} aria-current={isSearch ? "page" : undefined} className={cn(TAB, isSearch && ACTIVE)}>
        <SearchIcon className={ICON} />
        Найти
      </Link>
      <Link href={MY_PLAN_FULL_PAGE_HREF} aria-label={label} aria-current={pathname === MY_PLAN_FULL_PAGE_HREF ? "page" : undefined} className={cn(TAB, (isPlan || next) && ACTIVE, next && "whitespace-nowrap")}>
        <span className="relative">
          {covers.length > 0 ? (
            <span className="-my-[3px] flex">
              {covers.map((entry, index) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={entry.id} src={entry.cover!} alt="" style={{ zIndex: covers.length - index }}
                  onError={() => setBroken((list) => [...list, entry.cover!])}
                  className="relative -ml-3.5 h-[31px] w-[31px] rounded-full bg-[#F6F1E9] object-cover ring-2 ring-white first:ml-0" />
              ))}
            </span>
          ) : (
            <CalendarIcon className={ICON} />
          )}
          {dot && <span className="absolute -right-1 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-primary" aria-hidden />}
        </span>
        {text}
      </Link>
      {signedIn ? (
        <Link href="/me" aria-current={pathname === "/me" ? "page" : undefined} className={cn(TAB, isProfile && ACTIVE)}>
          <AccountIcon className={ICON} />
          Профиль
        </Link>
      ) : (
        // Гостю вкладка открывает вход.
        <MobileProfileSheet
          open={profileOpen}
          onOpenChange={setProfileOpen}
          isProfileActive={isProfile}
          trigger={{
            className: cn(TAB, "w-full", isProfile && ACTIVE),
            children: (
              <>
                <AccountIcon className={ICON} />
                Профиль
              </>
            ),
          }}
        />
      )}
    </nav>
  );
}
