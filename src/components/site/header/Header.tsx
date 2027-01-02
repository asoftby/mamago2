"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { MamaGoLogoMark } from "@/components/brand/MamaGoLogoMark";
import { SearchIcon } from "@/components/icons/solar";
import { usePathname } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";
import {
  STABLE_HEADER_BLOCK1_DEFAULT_PX,
  STABLE_HEADER_BLOCK2_PX,
  useStableHeaderBehavior,
} from "@/hooks/useStableHeaderBehavior";
import { useStableHeaderFootprint } from "@/hooks/useStableHeaderFootprint";
import {
  getIntentFromPath,
  getDiscoveryIntentForPublicationPath,
  getDiscoveryIntentForMePath,
  isPublicationDetailPath,
  isNonStickyHeaderPath,
  isJournalPath,
} from "@/lib/intent";
import { getSiteHeaderVariant } from "@/lib/site/siteHeaderVariant";
import { shouldShowDesktopHeaderSearch } from "@/lib/site/shouldShowDesktopHeaderSearch";
import { useBranding } from "@/contexts/BrandingContext";
import { useCity } from "@/contexts/CityContext";
import { usePublicationIntent, useResolvedEventDetail } from "@/contexts/PublicationIntentContext";
import { DesktopSearchControl } from "./DesktopSearchControl";
import { HeaderCityChip } from "./HeaderCityChip";
import { HeaderNav } from "./HeaderNav";
import { HeaderPlanLink } from "./HeaderPlanLink";
import { HeaderWeather } from "./HeaderWeather";
import { SITE_CONTENT_CONTAINER_CLASS } from "@/components/ui/Container";
import { HeaderAccountMenu } from "@/components/site/header/HeaderAccountMenu";
import { SearchOverlay } from "@/components/search/SearchOverlay";
import { getCityHomeHref } from "@/lib/header/getCityHomeHref";
import { OPEN_PUBLIC_SEARCH_EVENT, dispatchOpenPublicSearch } from "@/lib/search/openPublicSearchEvent";

/** Плавный кроссфейд табов ↔ компактной капсулы (без «мигания» пустым центром). */
const CENTER_EASE = [0.32, 0.72, 0, 1] as const;

/** Явный maxHeight — на iOS Safari `height: auto` у motion часто даёт рывок вместо анимации. */
const SEARCH_ROW_MAX_PX = STABLE_HEADER_BLOCK1_DEFAULT_PX + 120;

function searchRowTransition(reduceMotion: boolean | null) {
  const d = reduceMotion ? 0.01 : 0.4;
  return { duration: d, ease: CENTER_EASE };
}

/** Внутренние отступы всего блока хедера (сверху и снизу). Должны совпадать с `style` на обёртке. */
const HEADER_INNER_PADDING_Y_PX = 0;

/** «Где / Когда / Для кого» row on listing pages. Hidden during the redesign, kept for return. */
const SHOW_DESKTOP_FILTER_ROW: boolean = false;
const HEADER_INNER_PADDING_TOTAL_PX = HEADER_INNER_PADDING_Y_PX * 2;

export const HEADER_TOP_ROW_PX = STABLE_HEADER_BLOCK2_PX;
export const HEADER_RESERVE_CLOSED_PX = STABLE_HEADER_BLOCK1_DEFAULT_PX;
export const HEADER_RESERVE_OPEN_PX =
  STABLE_HEADER_BLOCK2_PX +
  STABLE_HEADER_BLOCK1_DEFAULT_PX +
  HEADER_INNER_PADDING_TOTAL_PX;
export const HEADER_BAR_HEIGHT = STABLE_HEADER_BLOCK2_PX;
export const HEADER_HEIGHT_EXPANDED = HEADER_RESERVE_OPEN_PX;
export const HEADER_HEIGHT_COMPACT =
  STABLE_HEADER_BLOCK2_PX + HEADER_INNER_PADDING_TOTAL_PX;
export const HEADER_HEIGHT = STABLE_HEADER_BLOCK1_DEFAULT_PX;

/** Совпадает с обёрткой развёрнутой строки поиска (ниже). */
const HEADER_SEARCH_BAR_WRAP_CLASS = "w-full max-w-[760px]";

/**
 * Desktop header: one row (logo, city, search, sections, plan, account). Listing pages add the
 * segmented filter row below it; {@link useStableHeaderFootprint} keeps content still when it collapses.
 */
export function SiteHeaderShell() {
  const pathname = usePathname();
  const resolvedEventDetail = useResolvedEventDetail(pathname);
  const { logoUrl } = useBranding();
  const headerVariant = getSiteHeaderVariant(pathname, resolvedEventDetail);
  const isLandingHeader = headerVariant === "landing";
  const routeIntent = getIntentFromPath(pathname);
  const headerRef = useRef<HTMLElement>(null);
  const searchRowRef = useRef<HTMLDivElement>(null);
  const searchRowInnerRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();
  const hb = useStableHeaderBehavior({
    scrollThreshold: 80,
    // В профиле и «Моём плане» переключение высоты поиска сдвигает документ.
    // Увеличенный гистерезис предотвращает цикл разворачивания/сворачивания.
    scrollHysteresisPx: pathname === "/me" || pathname === "/me/profile" || pathname === "/me/plan" ? 120 : 16,
    headerRef,
  });
  const publicationIntent = usePublicationIntent();
  const isPublicationPage = isPublicationDetailPath(pathname, resolvedEventDetail);
  const searchIntent =
    routeIntent ??
    publicationIntent ??
    getDiscoveryIntentForPublicationPath(pathname) ??
    getDiscoveryIntentForMePath(pathname) ??
    null;
  const isJournalRoute = isJournalPath(pathname);
  const headerSearchIntent = isJournalRoute ? "journal" : searchIntent;
  const tabsIntent = isPublicationPage ? null : routeIntent ?? null;
  const { citySlug } = useCity();
  const [searchOverlayOpen, setSearchOverlayOpen] = useState(false);
  const cityHomeHref = getCityHomeHref(citySlug);
  const isCityHomePage =
    pathname === cityHomeHref || pathname === `${cityHomeHref}/`;

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") {
      console.debug("[Home/Header] mounted", { pathname });
    }
    return () => {
      if (process.env.NODE_ENV !== "production") {
        console.debug("[Home/Header] unmounted", { pathname });
      }
    };
  }, [pathname]);

  useEffect(() => {
    const openSearch = () => {
      if (typeof window === "undefined") return;
      // Один поиск на всех экранах: мобильная кнопка 🔍 открывает эту же панель.
      // Сразу, внутри того же нажатия: иначе iPhone не откроет клавиатуру.
      flushSync(() => setSearchOverlayOpen(true));
    };

    window.addEventListener(OPEN_PUBLIC_SEARCH_EVENT, openSearch);
    return () => window.removeEventListener(OPEN_PUBLIC_SEARCH_EVENT, openSearch);
  }, []);

  /** Вторая строка (сегментированный поиск): на посадочных не показываем. */
  const showExpandedSearchRow = !hb.showAirbnbCompactBar;
  const shouldRenderDesktopSearchRow =
    SHOW_DESKTOP_FILTER_ROW && !isLandingHeader && shouldShowDesktopHeaderSearch(pathname ?? "");

  /** Сворачивание строки поиска не двигает контент: место хедера в потоке постоянно. */
  const onSearchRowAnimationUpdate = useStableHeaderFootprint(
    headerRef,
    searchRowRef,
    searchRowInnerRef,
    shouldRenderDesktopSearchRow,
  );

  const expandedSearchRowInner = (
    <div
      ref={searchRowInnerRef}
      className={cn(
        SITE_CONTENT_CONTAINER_CLASS,
        "pb-3 pt-1",
      )}
    >
      <div className="flex justify-center">
        <div className={HEADER_SEARCH_BAR_WRAP_CLASS}>
          <DesktopSearchControl
            citySlug={citySlug}
            currentIntent={headerSearchIntent}
            compactIconIntent={null}
            mode="expanded"
            activePanel={hb.activePanel}
            onPanelChange={hb.actions.openPanel}
            onPanelClose={hb.actions.closePanel}
            renderPanels={true}
            variant={isJournalRoute ? "cityHub" : "discovery"}
            embeddedInHeader={!hb.showSearchSurface}
          />
        </div>
      </div>
    </div>
  );

  return (
    <>
      <header
        ref={headerRef}
        data-header-shell
        className={cn(
          // На страницах событий и деталях маршрута хедер не sticky — не перекрывает контент при скролле
          isNonStickyHeaderPath(pathname, resolvedEventDetail) ? "relative z-50 m-0 w-full" : "sticky top-0 z-50 m-0 w-full",
          "border-b border-[#ECE6DD] bg-white",
        )}
      >
        <div
          className="relative w-full"
          style={{
            paddingTop: HEADER_INNER_PADDING_Y_PX,
            paddingBottom: HEADER_INNER_PADDING_Y_PX,
          }}
        >
          {/* Верхняя строка: лого · город · поиск · разделы · «Мой план» · аккаунт */}
          <div data-header-chrome data-header-block2 className="w-full shrink-0">
            <div className={cn(SITE_CONTENT_CONTAINER_CLASS, "flex h-[76px] items-center gap-2 xl:gap-3.5")}>
              <MamaGoLogoMark
                href={isCityHomePage ? undefined : cityHomeHref}
                src={logoUrl}
                priority
              />
              <HeaderCityChip />
              <HeaderWeather citySlug={citySlug} />
              <div className="min-w-0 max-w-[300px] flex-1">
                {/* On listing pages the collapsed filters take the search field's place after scroll. */}
                {shouldRenderDesktopSearchRow && hb.showAirbnbCompactBar ? (
                  <DesktopSearchControl
                    className="min-h-11 w-full"
                    citySlug={citySlug}
                    currentIntent={headerSearchIntent}
                    compactIconIntent={null}
                    mode="compact"
                    activePanel="none"
                    onPanelChange={() => {}}
                    onPanelClose={() => {}}
                    onExpand={hb.actions.toggleSearchSurface}
                    variant={isJournalRoute ? "cityHub" : "discovery"}
                    renderPanels={false}
                  />
                ) : (
                  <button
                    type="button"
                    onClick={dispatchOpenPublicSearch}
                    aria-label="Поиск событий и мест"
                    className="flex h-11 w-full items-center gap-2 rounded-full border border-[#CFC8BF] bg-white px-3 text-[15px] text-[#8A8179] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759] xl:px-[18px]"
                  >
                    <SearchIcon className="h-5 w-5 shrink-0" />
                    <span className="truncate">Поиск</span>
                  </button>
                )}
              </div>
              <div className="ml-auto flex shrink-0 items-center gap-2 xl:gap-3.5">
                <HeaderNav city={citySlug} activeId={isJournalRoute ? "journal" : tabsIntent} />
                <HeaderPlanLink />
                <HeaderAccountMenu />
              </div>
            </div>
          </div>

          {/* Вторая строка: сегментированный поиск — не на посадочных */}
          {shouldRenderDesktopSearchRow && (
            <motion.div
              ref={searchRowRef}
              data-header-block1
              data-search-surface
              initial={false}
              animate={{
                maxHeight: showExpandedSearchRow ? SEARCH_ROW_MAX_PX : 0,
                opacity: showExpandedSearchRow ? 1 : 0,
              }}
              transition={searchRowTransition(reduceMotion)}
              onUpdate={onSearchRowAnimationUpdate}
              className="w-full shrink-0 overflow-hidden bg-transparent will-change-[max-height,opacity]"
              style={{
                pointerEvents: showExpandedSearchRow ? "auto" : "none",
              }}
              aria-hidden={!showExpandedSearchRow}
            >
              {expandedSearchRowInner}
            </motion.div>
          )}
        </div>
      </header>
      <SearchOverlay
        open={searchOverlayOpen}
        onOpenChange={setSearchOverlayOpen}
        citySlug={citySlug}
      />
    </>
  );
}

export const Header = SiteHeaderShell;
