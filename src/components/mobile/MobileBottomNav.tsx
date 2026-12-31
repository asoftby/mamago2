"use client";

import { dispatchOpenPublicSearch } from "@/lib/search/openPublicSearchEvent";
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AccountIcon, CalendarIcon, HomeIcon, SearchIcon } from "@/components/icons/solar";
import { BOTTOM_BAR, BOTTOM_ICON, BOTTOM_TAB } from "@/components/mobile/bottomBar";
import { MobileProfileSheet } from "@/components/mobile/MobileProfileSheet";
import { useCity } from "@/contexts/CityContext";
import { useFamilyPersona } from "@/contexts/FamilyPersonaContext";
import { usePlanEntry } from "@/features/my-plan/hooks/usePlanEntry";
import { MY_PLAN_FULL_PAGE_HREF } from "@/features/my-plan/lib/upcomingPlanItems";
import { isCityHubPath } from "@/lib/intent";
import { cn } from "@/lib/utils";

const TAB = cn(BOTTOM_TAB, "focus-visible:ring-[#EF8759]");
const ACTIVE = "text-[#A84A22]";
const ICON = BOTTOM_ICON;

/** The only bottom bar below `lg`: Главная · Поиск · Мой план · Профиль. */
export function MobileBottomNav({ hidden }: { hidden: boolean }) {
  const pathname = usePathname() ?? "";
  const { citySlug } = useCity();
  const { today, next, text, dot, label } = usePlanEntry();
  const [profileOpen, setProfileOpen] = useState(false);
  // Вместо значка — до трёх обложек сегодняшних дел, ближайшая сверху; не загрузились — остаётся календарь.
  const [broken, setBroken] = useState<string[]>([]);
  const covers = today.filter((e) => e.cover && !broken.includes(e.cover)).slice(0, 3);
  const signedIn = !!useFamilyPersona()?.menuUser;
  const isHome = isCityHubPath(pathname);
  /** «Мой план · Идеи · Записи» — один раздел. */
  const isPlan = /^\/me\/(plan|day|ideas|bookings)/.test(pathname);
  const isProfile = pathname === "/me" || (pathname.startsWith("/me/") && !isPlan);

  return (
    <nav
      aria-label="Основные разделы"
      inert={hidden}
      className={cn(BOTTOM_BAR, "transition-transform duration-[220ms] ease-out motion-reduce:transition-none", hidden && "translate-y-full")}
    >
      <Link href={`/${citySlug}`} aria-current={isHome ? "page" : undefined} className={cn(TAB, isHome && ACTIVE)}>
        <HomeIcon className={ICON} />
        Главная
      </Link>
      <button type="button" onClick={dispatchOpenPublicSearch} aria-haspopup="dialog" className={TAB}>
        <SearchIcon className={ICON} />
        Поиск
      </button>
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
