"use client";

/**
 * Хедер для viewport **< lg** — одна строка (68px), один на весь сервис.
 * Корневые страницы: лого · город · 🔔; на главной города ещё погода. Внутренние: «←» · город · 🔔.
 * Поиск, план и профиль — в нижнем баре (где бара нет, профиль рядом с 🔔).
 * Landing (любая публикация): «←» · «поделиться» · «сохранить» (если страница его регистрирует).
 * Скролл вниз → хедер уезжает через transform (без layout shift), скролл вверх → возвращается.
 */
import { isEventsListingPath } from "@/lib/discovery/eventLandings";
import { isArticlePath, isJournalListingPath } from "@/lib/journal/journalPaths";
import { useCallback, useRef } from "react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { isCityHubPath } from "@/lib/intent";
import { getSiteHeaderVariant } from "@/lib/site/siteHeaderVariant";
import { useCity } from "@/contexts/CityContext";
import { useHeaderSaveAction, useResolvedEventDetail } from "@/contexts/PublicationIntentContext";
import { useScrollDirection } from "@/hooks/useScrollDirection";
import { useBranding } from "@/contexts/BrandingContext";
import { MobileHeaderActions } from "./MobileHeaderActions";
import { MobileEventActions } from "./MobileEventActions";
import { MobileHeaderBackButton } from "./MobileHeaderBackButton";
import { HeaderCityChip } from "./HeaderCityChip";
import { HeaderWeather } from "./HeaderWeather";
import { MamaGoLogoMark } from "@/components/brand/MamaGoLogoMark";

/** Слово в заголовке модалки шеринга для страниц, которые не зарегистрировали своё. */
function shareNounForPath(pathname: string): string | undefined {
  const segments = pathname.split("/").filter(Boolean);
  if (segments.includes("places")) return "местом";
  if (segments.includes("offers")) return "предложением";
  if (segments.includes("routes")) return "маршрутом";
  if (segments.includes("blog") || segments[0] === "preview") return "статьёй";
  if (segments.includes("events") || segments.includes("activity")) return "событием";
  return "страницей";
}

export function MobileHeader() {
  const pathname = usePathname();
  const resolvedEventDetail = useResolvedEventDetail(pathname);
  const { logoUrl } = useBranding();
  const row1Ref = useRef<HTMLDivElement>(null);
  /** Не сворачиваем ряд, пока на нём клавиатурный фокус (иначе фокус «теряется» под inert). */
  const isRow1KeyboardFocused = useCallback(() => {
    const active = document.activeElement;
    return (
      active instanceof HTMLElement &&
      !!row1Ref.current?.contains(active) &&
      active.matches(":focus-visible")
    );
  }, []);
  const scrolledAway = useScrollDirection({ isLocked: isRow1KeyboardFocused, resetKey: pathname });

  const saveAction = useHeaderSaveAction();
  const { citySlug } = useCity();
  const isCityHubRoute = isCityHubPath(pathname);
  const isLanding = getSiteHeaderVariant(pathname, resolvedEventDetail) === "landing";
  // Кнопки посадочной не прячутся при прокрутке.
  const collapsed = scrolledAway && !isLanding;
  // Разделы с лого; остальные внутренние страницы — «←».
  const pathSegments = pathname.split("/").filter(Boolean);
  const isSection = (pathSegments.length <= 2 && pathSegments[0] !== "page") || isCityHubRoute || isEventsListingPath(pathname) || isJournalListingPath(pathname) || pathname === "/me/plan/history" || Boolean(pathname?.startsWith("/me/")) || pathname === "/notifications";
  const homeHref = `/${citySlug}`;

  return (
    <header
      data-header-shell
      inert={collapsed}
      className={cn(
        "sticky top-0 z-50 w-full pt-[env(safe-area-inset-top)] text-foreground antialiased",
        // На посадочной шапки нет: над контентом остаются только стеклянные кнопки, клики мимо них проходят насквозь.
        isLanding
          ? "pointer-events-none bg-transparent [&_a]:pointer-events-auto [&_button]:pointer-events-auto"
          : "bg-white",
        "transition-transform duration-[220ms] ease-out motion-reduce:transition-none",
        collapsed && "-translate-y-full",
      )}
    >
      <div ref={row1Ref} className={cn("flex min-w-0 items-center gap-2", isLanding ? "h-14 px-3" : "h-[68px] px-6")}>
        {isLanding ? (
          <>
            <MobileHeaderBackButton fallbackHref={homeHref} glass />
            <div className="ml-auto flex shrink-0 items-center gap-2">
              <MobileEventActions saveAction={saveAction} fallbackNoun={shareNounForPath(pathname)} />
            </div>
          </>
        ) : (
          <>
            {isSection ? (
              <MamaGoLogoMark href={homeHref} src={logoUrl} priority imageClassName="h-10 w-10 rounded-full object-cover" />
            ) : (
              <MobileHeaderBackButton fallbackHref={homeHref} />
            )}
            {isArticlePath(pathname) ? null : <HeaderCityChip />}
            {isCityHubRoute ? <HeaderWeather citySlug={citySlug} /> : null}
            <div className="ml-auto">
              <MobileHeaderActions />
            </div>
          </>
        )}
      </div>
    </header>
  );
}
