 
import { useResolvedEventDetail } from "@/contexts/PublicationIntentContext";
import { applyEventLandingParams, eventListingFilterHref, legacyEventLandingRedirect, parseEventLandingPath, type EventLanding } from "@/lib/discovery/eventLandings";
import { createContext, createElement, useContext, useMemo, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  useSearchParams,
  useRouter,
  usePathname,
  ReadonlyURLSearchParams,
} from "next/navigation";
import { whenLabel } from "./whenLabel";
import { AGE_GROUPS } from "@/features/filters/age/ageGroups";
import { useOptionalCity } from "@/contexts/CityContext";
import { isScopedEventBrowsing } from "@/lib/city/scopedEventBrowsing";
import {
  getCityFromPath,
  getIntentFromPath,
  getDiscoveryIntentForPublicationPath,
  isDiscoverySessionListingPath,
  isEventCategoryHubPath,
  shouldHideMobileBottomNav,
  type Intent,
} from "@/lib/intent";
import { parseActivityFormatQuery, serializeActivityFormatQuery } from "@/domain/activities/activity-format";
import {
  defaultFilters,
  mergeCatalogPersonaAge,
  parseAppliedFromUrl,
  resetListingPage,
  type DiscoveryFilters,
  type WhenPreset,
} from "./discoveryFilterParams";

export type { WhenPreset, DiscoveryFilters } from "./discoveryFilterParams";
export { defaultFilters, parseAppliedFromUrl } from "./discoveryFilterParams";

export function isDiscoveryFiltersEmpty(f: DiscoveryFilters): boolean {
  return (
    !f.dateFrom &&
    f.categories.length === 0 &&
    f.genres.length === 0 &&
    !f.occasionSlug &&
    !f.profile &&
    !f.dateTo &&
    !f.whenPreset &&
    f.age.length === 0 &&
    !f.format &&
    !f.metro &&
    !f.district &&
    !f.nearby &&
    !f.free &&
    f.priceMin == null &&
    f.priceMax == null &&
    !f.adultOnly
  );
}

export function discoveryFiltersEqual(a: DiscoveryFilters, b: DiscoveryFilters): boolean {
  if (
    a.dateFrom !== b.dateFrom ||
    a.dateTo !== b.dateTo ||
    a.whenPreset !== b.whenPreset ||
    a.format !== b.format ||
    a.metro !== b.metro ||
    a.district !== b.district ||
    a.nearby !== b.nearby ||
    a.free !== b.free ||
    a.priceMin !== b.priceMin ||
    a.priceMax !== b.priceMax ||
    a.adultOnly !== b.adultOnly ||
    a.age.length !== b.age.length ||
    a.categories.length !== b.categories.length ||
    a.genres.length !== b.genres.length ||
    (a.occasionSlug ?? null) !== (b.occasionSlug ?? null) ||
    (a.profile ?? null) !== (b.profile ?? null)
  ) {
    return false;
  }
  return [...a.age].sort().join("\0") === [...b.age].sort().join("\0") &&
    [...a.categories].sort().join("\0") === [...b.categories].sort().join("\0") &&
    [...a.genres].sort().join("\0") === [...b.genres].sort().join("\0");
}

/**
 * Оптимистичное предсказание считается «догнанным» URL-состоянием, если
 * оно эквивалентно после прогона через ту же serialize→parse функцию,
 * которой пишем реальный URL — а не через сырое структурное сравнение.
 * Иначе порядок CSV (контракт параметров нормализует порядок age по
 * справочнику) может развести предсказание и appliedFromUrl навсегда:
 * кликнули «5–7» потом «3–5» → оверлей держит ['5-7','3-5'], а в URL
 * канонически уедет ['3-5','5-7'] — без канонизации оба сравнения не
 * совпали бы никогда, и applied завис бы на устаревшем предсказании
 * до перезагрузки страницы. discoveryFiltersEqual само по себе уже
 * не зависит от порядка (сортирует age), но канонизация через реальный
 * serializer защищает и от будущих изменений нормализации (legacy id,
 * дедуп и т.п.), не только от порядка.
 */
export function optimisticFiltersSettled(
  optimistic: DiscoveryFilters,
  appliedFromUrl: DiscoveryFilters,
): boolean {
  const canonicalOptimistic = parseAppliedFromUrl(
    serializeAppliedToSearchParams(
      new URLSearchParams(),
      optimistic,
    ) as unknown as ReadonlyURLSearchParams,
  );
  return discoveryFiltersEqual(canonicalOptimistic, appliedFromUrl);
}

/** Дебаунс живой записи в URL (чипсы/десктопный попап) — см. optimisticFilters. */
export const WRITE_DEBOUNCE_MS = 150;

const SESSION_PREFIX = "mmg.discovery.filtersByScope.v1";

function discoverySessionKey(city: string, intent: Intent): string {
  return `${SESSION_PREFIX}:${city}:${intent}`;
}

function saveDiscoveryFiltersSession(
  city: string,
  intent: Intent,
  filters: DiscoveryFilters,
): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(discoverySessionKey(city, intent), JSON.stringify(filters));
  } catch {
    /* ignore */
  }
}

function loadDiscoveryFiltersSession(
  city: string,
  intent: Intent,
): DiscoveryFilters | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(discoverySessionKey(city, intent));
    if (!raw) return null;
    return normalizeStoredDiscoveryFilters(JSON.parse(raw) as Partial<DiscoveryFilters>);
  } catch {
    return null;
  }
}

export function normalizeStoredDiscoveryFilters(parsed: Partial<DiscoveryFilters>): DiscoveryFilters {
  return {
    ...defaultFilters,
    ...parsed,
    age: Array.isArray(parsed.age) ? parsed.age : [],
    categories: Array.isArray(parsed.categories) ? parsed.categories : [],
    genres: Array.isArray(parsed.genres) ? parsed.genres : [],
    profile: null,
  };
}

function clearDiscoveryFiltersSession(city: string, intent: Intent): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(discoverySessionKey(city, intent));
  } catch {
    /* ignore */
  }
}

export function shouldClearStoredDiscoveryState(filters: DiscoveryFilters): boolean {
  return isDiscoveryFiltersEmpty(filters);
}

/**
 * Чтобы эффект «восстановить из session» не подставлял старый age после «Для всех» / сброса возраста.
 * Category hub не наследует сессию, поэтому пустой age там — не сброс: стираем,
 * только если пользователь действительно убрал выбранный на хабе возраст.
 */
export function stripAgeFromStoredDiscoverySession(
  cityForSession: string,
  pathname: string,
  next: DiscoveryFilters,
  previousAge: readonly string[] = [],
): void {
  if (next.age.length > 0 || (previousAge.length === 0 && isEventCategoryHubPath(pathname))) return;
  const intent =
    getIntentFromPath(pathname) ?? getDiscoveryIntentForPublicationPath(pathname);
  if (!intent) return;
  const stored = loadDiscoveryFiltersSession(cityForSession, intent);
  if (!stored || stored.age.length === 0) return;
  saveDiscoveryFiltersSession(cityForSession, intent, { ...stored, age: [] });
}

function hasDiscoveryFilterParamsInUrl(
  searchParams: ReadonlyURLSearchParams,
): boolean {
  return !!(
    searchParams.get("from") ||
    searchParams.get("to") ||
    searchParams.get("when") ||
    searchParams.get("preset") ||
    searchParams.get("age") ||
    searchParams.get("category") ||
    searchParams.get("genre") ||
    searchParams.get("occasion") ||
    searchParams.get("profile") ||
    searchParams.get("format") ||
    searchParams.get("metro") ||
    searchParams.get("district") ||
    searchParams.get("nearby") === "true" ||
    searchParams.get("free") === "true" ||
    searchParams.get("priceMin") ||
    searchParams.get("priceMax") ||
    searchParams.get("adultOnly") === "true"
  );
}

/**
 * Основной канал трафика приходит с utm-метками (Instagram) — они не влияют
 * на выдачу, поэтому не должны блокировать восстановление фильтров из
 * localStorage при возврате на страницу листинга без явных discovery-параметров.
 */
const TRACKING_PARAM_PREFIXES = ["utm_"];
/** igshid/igsh — Instagram (основной канал трафика, Татьяна); остальные — стандартные click-id. */
const TRACKING_PARAM_KEYS = new Set([
  "gclid",
  "fbclid",
  "yclid",
  "ymclid",
  "msclkid",
  "igshid",
  "igsh",
  "_openstat",
]);

function isTrackingParamKey(key: string): boolean {
  return (
    TRACKING_PARAM_KEYS.has(key) ||
    TRACKING_PARAM_PREFIXES.some((prefix) => key.startsWith(prefix))
  );
}

export function hasAnyNonTrackingUrlParams(searchParams: ReadonlyURLSearchParams): boolean {
  return Array.from(searchParams.keys()).some((key) => !isTrackingParamKey(key));
}

export type OpenKey = "date" | "age" | "metro" | "district" | null;

export function mergeDiscoveryPatch(
  base: DiscoveryFilters,
  patch: Partial<DiscoveryFilters>,
): DiscoveryFilters {
  const next: DiscoveryFilters = { ...base, ...patch };

  if (Object.prototype.hasOwnProperty.call(patch, "whenPreset")) {
    if (patch.whenPreset !== null && patch.whenPreset !== undefined) {
      next.dateFrom = null;
      next.dateTo = null;
    }
  }

  if (
    Object.prototype.hasOwnProperty.call(patch, "dateFrom") ||
    Object.prototype.hasOwnProperty.call(patch, "dateTo")
  ) {
    if (next.dateFrom || next.dateTo) {
      next.whenPreset = null;
    }
  }

  if (next.format === "ONLINE") {
    next.nearby = false;
  }

  return next;
}


function writeAppliedToUrl(
  router: ReturnType<typeof useRouter>,
  pathname: string,
  searchParams: ReadonlyURLSearchParams,
  next: DiscoveryFilters,
  mode: "replace" | "push" = "replace",
  blockedEventLandings?: readonly EventLanding[],
) {
  const params = serializeAppliedToSearchParams(searchParams, next);

  let url = eventListingFilterHref(pathname, params);
  const city = blockedEventLandings && url.match(/^\/([a-z0-9-]+)\/events\?/u)?.[1];
  if (city && blockedEventLandings) {
    const destination = legacyEventLandingRedirect(city, params);
    const landing = destination && parseEventLandingPath(destination.split("?")[0])?.landing;
    if (destination && landing && !blockedEventLandings.includes(landing)) url = destination;
  }

  if (mode === "push") router.push(url, { scroll: false });
  else router.replace(url, { scroll: false });
}

export function serializeAppliedToSearchParams(
  searchParams: Pick<URLSearchParams, "toString">,
  next: DiscoveryFilters,
): URLSearchParams {
  // A new filter combination always starts from the first listing page.
  const params = resetListingPage(new URLSearchParams(searchParams.toString()));

  if (next.dateFrom) params.set("from", next.dateFrom);
  else params.delete("from");
  if (next.dateTo) params.set("to", next.dateTo);
  else params.delete("to");
  params.delete("when");
  params.delete("dateFrom");
  params.delete("dateTo");

  if (next.whenPreset) params.set("preset", next.whenPreset.toLowerCase());
  else params.delete("preset");

  if (next.age.length > 0) params.set("age", next.age.join(","));
  else params.delete("age");

  if (next.categories.length > 0) params.set("category", next.categories.join(","));
  else params.delete("category");
  if (next.genres.length > 0) params.set("genre", next.genres.join(","));
  else params.delete("genre");
  if (next.occasionSlug && /^[a-z0-9-]{1,80}$/.test(next.occasionSlug)) params.set("occasion", next.occasionSlug);
  else params.delete("occasion");
  // Legacy persona identifiers must never be exposed in shareable URLs.
  params.delete("profile");

  const formatQuery = serializeActivityFormatQuery(next.format);
  if (formatQuery) params.set("format", formatQuery);
  else params.delete("format");

  if (next.metro) params.set("metro", next.metro);
  else params.delete("metro");

  if (next.district) params.set("district", next.district);
  else params.delete("district");

  if (next.nearby) params.set("nearby", "true");
  else params.delete("nearby");

  if (next.free) params.set("free", "true");
  else params.delete("free");
  if (!next.free && next.priceMin != null) params.set("priceMin", String(next.priceMin));
  else params.delete("priceMin");
  if (!next.free && next.priceMax != null) params.set("priceMax", String(next.priceMax));
  else params.delete("priceMax");
  if (next.adultOnly) params.set("adultOnly", "true");
  else params.delete("adultOnly");

  return params;
}

export function getDiscoveryFilterActiveCount(filters: DiscoveryFilters): number {
  return (
    (filters.dateFrom || filters.dateTo || filters.whenPreset ? 1 : 0) +
    (filters.categories.length > 0 ? 1 : 0) +
    (filters.genres.length > 0 ? 1 : 0) +
    (filters.occasionSlug ? 1 : 0) +
    (filters.age.length > 0 || filters.profile ? 1 : 0) +
    (filters.format ? 1 : 0) +
    (filters.metro ? 1 : 0) +
    (filters.district ? 1 : 0) +
    (filters.nearby ? 1 : 0) +
    (filters.free || filters.priceMin != null || filters.priceMax != null ? 1 : 0)
    + (filters.adultOnly ? 1 : 0)
  );
}

/**
 * Групп, которыми владеет модалка «Фильтры»: {ages (вкл. 18+), format,
 * area+metro, price}. Даты/city намеренно не считаются — они видны на
 * экране отдельно, и клики по ряду быстрых чипсов (Сегодня/Завтра/Выходные)
 * не должны зажигать badge на иконке модалки.
 */
export function getModalFilterCount(filters: DiscoveryFilters): number {
  return (
    (filters.categories.length > 0 ? 1 : 0) +
    (filters.genres.length > 0 ? 1 : 0) +
    (filters.occasionSlug ? 1 : 0) +
    (filters.dateFrom || filters.dateTo || filters.whenPreset ? 1 : 0) +
    (filters.age.length > 0 || filters.profile || filters.adultOnly ? 1 : 0) +
    (filters.format ? 1 : 0) +
    (filters.metro || filters.district ? 1 : 0) +
    (filters.free || filters.priceMin != null || filters.priceMax != null ? 1 : 0)
  );
}

type LocalFilters = { value: DiscoveryFilters; onChange: (next: DiscoveryFilters) => void };
const LocalFiltersContext = createContext<LocalFilters | null>(null);

/**
 * Те же окно и чипы фильтров, но поверх состояния блока, а не адреса страницы:
 * афиша внутри статьи фильтруется на месте и не перезагружает статью.
 */
export function LocalDiscoveryFilters({ value, onChange, children }: LocalFilters & { children: React.ReactNode }) {
  return createElement(LocalFiltersContext.Provider, { value: { value, onChange } }, children);
}

export function useDiscoveryFilters(blockedEventLandings?: readonly EventLanding[]) {
  const local = useContext(LocalFiltersContext);
  const router = useRouter();
  const pathname = usePathname();
  const resolvedEventDetail = useResolvedEventDetail(pathname);
  const rawSearchParams = useSearchParams();
  // Next can return null in hybrid/SSR contexts before router search state exists.
  const searchParams = useMemo(() => rawSearchParams ??
    (new URLSearchParams() as unknown as ReadonlyURLSearchParams), [rawSearchParams]);
  const optionalCity = useOptionalCity();
  const hasMounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  const cityForSession = useMemo(() => {
    return getCityFromPath(pathname) ?? optionalCity?.citySlug ?? "minsk";
  }, [pathname, optionalCity?.citySlug]);

  const appliedFromUrl = useMemo(
    () => {
      const route = resolvedEventDetail ? null : parseEventLandingPath(pathname);
      return parseAppliedFromUrl(route ? applyEventLandingParams(new URLSearchParams(searchParams), route.landing) : searchParams);
    },
    [pathname, resolvedEventDetail, searchParams],
  );

  const publicationIntent = useMemo(
    () => getDiscoveryIntentForPublicationPath(pathname, resolvedEventDetail),
    [pathname, resolvedEventDetail],
  );

  /** На страницах публикаций без query — подставляем последние фильтры этого раздела из sessionStorage.
   * Category hubs are listings with a route-implied category: never hydrate stale
   * occasion/date/age from a previous «Все события» visit onto a clean hub URL. */
  const resolvedApplied = useMemo(() => {
    if (!isDiscoveryFiltersEmpty(appliedFromUrl)) {
      return appliedFromUrl;
    }
    if (!hasMounted || typeof window === "undefined") {
      return appliedFromUrl;
    }
    if (isEventCategoryHubPath(pathname)) {
      return appliedFromUrl;
    }
    if (
      publicationIntent &&
      cityForSession &&
      shouldHideMobileBottomNav(pathname, resolvedEventDetail)
    ) {
      const stored = loadDiscoveryFiltersSession(
        cityForSession,
        publicationIntent,
      );
      if (stored && !isDiscoveryFiltersEmpty(stored)) {
        return stored;
      }
    }
    return appliedFromUrl;
  }, [appliedFromUrl, hasMounted, publicationIntent, cityForSession, pathname, resolvedEventDetail]);

  /**
   * Живые фильтры (чипсы, десктопный попап) пишут в URL напрямую — без
   * дебаунса три быстрых клика подряд дают три router.replace и три
   * перезапроса выдачи. optimisticFilters — то, что уже видно в UI сразу
   * по клику; сама запись в URL уезжает с задержкой (см. patchFilters).
   * Снимается через optimisticFiltersSettled() прямо при рендере (без
   * setState в эффекте — react-hooks/set-state-in-effect), плюс аварийно
   * по таймеру ниже, если что-то всё же разошлось.
   */
  const [optimisticFilters, setOptimisticFilters] = useState<DiscoveryFilters | null>(null);
  const writeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const overlayFailsafeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingWriteRef = useRef<{
    next: DiscoveryFilters;
    pathname: string;
    searchParams: ReadonlyURLSearchParams;
    cityForSession: string;
  } | null>(null);

  const clearOverlayFailsafe = useCallback(() => {
    if (overlayFailsafeTimerRef.current) {
      clearTimeout(overlayFailsafeTimerRef.current);
      overlayFailsafeTimerRef.current = null;
    }
  }, []);

  /**
   * Страховка на случай, если оверлей всё же не снялся сам (например,
   * appliedFromUrl не догнал предсказание по неучтённой причине) — сбросить
   * безусловно через 2× дебаунса после реальной записи. Оверлей должен
   * самоизлечиваться, а не требовать F5.
   */
  const scheduleOverlayFailsafe = useCallback(() => {
    clearOverlayFailsafe();
    overlayFailsafeTimerRef.current = setTimeout(() => {
      overlayFailsafeTimerRef.current = null;
      setOptimisticFilters(null);
    }, WRITE_DEBOUNCE_MS * 2);
  }, [clearOverlayFailsafe]);

  useEffect(() => {
    return () => {
      if (writeTimerRef.current) {
        clearTimeout(writeTimerRef.current);
        writeTimerRef.current = null;
      }
      if (overlayFailsafeTimerRef.current) {
        clearTimeout(overlayFailsafeTimerRef.current);
        overlayFailsafeTimerRef.current = null;
      }
      const pending = pendingWriteRef.current;
      if (!pending) return;
      pendingWriteRef.current = null;
      /**
       * Компонент размонтировался раньше, чем сработал дебаунс — типично:
       * кликнули чип, тут же тапнули карточку события. router.replace()
       * здесь опасен: гонка с уже стартовавшим переходом на карточку может
       * откатить навигацию обратно на листинг. Спасает именно сейв в
       * localStorage — вернувшись на чистый листинг, гидратация его
       * подхватит. history.replaceState — best-effort бонус (нормально
       * закрыть таб / уйти вне SPA-навигации), но к моменту, когда этот
       * cleanup реально выполняется, React (и Next) уже мог закоммитить
       * переход на URL карточки; переписывать в этот момент чужой URL
       * нельзя — получим адрес карточки с фильтрами листинга в query.
       */
      const intent = getIntentFromPath(pending.pathname);
      if (
        intent &&
        pending.cityForSession &&
        isDiscoverySessionListingPath(pending.pathname) &&
        !isDiscoveryFiltersEmpty(pending.next)
      ) {
        saveDiscoveryFiltersSession(pending.cityForSession, intent, pending.next);
      }
      if (typeof window !== "undefined" && window.location.pathname === pending.pathname) {
        const params = serializeAppliedToSearchParams(pending.searchParams, pending.next);
        const url = eventListingFilterHref(pending.pathname, params);
        if (url.split("?")[0] === pending.pathname) window.history.replaceState(window.history.state, "", url);
      }
    };
  }, []);

  const applied = useMemo(() => {
    if (local) return local.value;
    if (optimisticFilters && !optimisticFiltersSettled(optimisticFilters, appliedFromUrl)) {
      return optimisticFilters;
    }
    return resolvedApplied;
  }, [local, optimisticFilters, appliedFromUrl, resolvedApplied]);

  /** Сохраняем фильтры раздела при просмотре списка discovery */
  useEffect(() => {
    const intent = getIntentFromPath(pathname);
    if (!intent || !cityForSession) return;
    if (!isDiscoverySessionListingPath(pathname)) return;
    if (isDiscoveryFiltersEmpty(appliedFromUrl)) return;
    saveDiscoveryFiltersSession(cityForSession, intent, appliedFromUrl);
  }, [pathname, cityForSession, appliedFromUrl]);

  /** Возврат в список без query — восстанавливаем из sessionStorage.
   * Clean category hubs must stay clean (route owns category; no inherited occasion). */
  useEffect(() => {
    const intent = getIntentFromPath(pathname);
    if (!intent || !cityForSession) return;
    if (!isDiscoverySessionListingPath(pathname)) return;
    // Any non-tracking query params in the URL take precedence over local
    // storage — keeps shared links stable even when they carry non-filter
    // params. utm/gclid/fbclid/yclid are exempt: the main traffic channel
    // (Instagram) always arrives with utm_*, and it never affects results.
    if (hasAnyNonTrackingUrlParams(searchParams)) {
      return;
    }
    if (hasDiscoveryFilterParamsInUrl(searchParams)) return;
    const stored = loadDiscoveryFiltersSession(cityForSession, intent);
    if (!stored || isDiscoveryFiltersEmpty(stored)) return;
    if (process.env.NODE_ENV !== "production") {
      console.debug("[DiscoveryFilters] restoring stored filters into listing URL", {
        pathname,
        cityForSession,
        intent,
      });
    }
    writeAppliedToUrl(router, pathname, searchParams, stored, "replace");
  }, [pathname, cityForSession, searchParams, router]);

  const clearSessionForCurrentRoute = useCallback(() => {
    if (isEventCategoryHubPath(pathname)) return;
    const intent =
      getIntentFromPath(pathname) ?? getDiscoveryIntentForPublicationPath(pathname);
    if (!intent || !cityForSession) return;
    clearDiscoveryFiltersSession(cityForSession, intent);
  }, [pathname, cityForSession]);

  const patchFilters = useCallback(
    (patch: Partial<DiscoveryFilters>) => {
      const next = mergeDiscoveryPatch(applied, patch);
      if (local) return local.onChange(next);
      clearOverlayFailsafe();
      setOptimisticFilters(next);
      if (writeTimerRef.current) clearTimeout(writeTimerRef.current);
      pendingWriteRef.current = { next, pathname, searchParams, cityForSession };
      writeTimerRef.current = setTimeout(() => {
        writeTimerRef.current = null;
        pendingWriteRef.current = null;
        writeAppliedToUrl(router, pathname, searchParams, next, "replace", blockedEventLandings);
        if (shouldClearStoredDiscoveryState(next)) clearSessionForCurrentRoute();
        stripAgeFromStoredDiscoverySession(cityForSession, pathname, next, [...appliedFromUrl.age, ...applied.age]);
        scheduleOverlayFailsafe();
      }, WRITE_DEBOUNCE_MS);
    },
    [router, pathname, searchParams, applied, appliedFromUrl, cityForSession, clearOverlayFailsafe, scheduleOverlayFailsafe, clearSessionForCurrentRoute, blockedEventLandings, local],
  );

  const actions = useMemo(
    () => ({
      /** @deprecated Кнопки Go больше нет — оставлено для совместимости */
      apply: () => {},
      /**
       * An explicit family-chip change must survive immediate navigation from
       * the city homepage to the events catalog. Home has no discovery intent,
       * so its debounced URL update would otherwise never update kuda's saved
       * filters. Persist only the age facet; preserve catalog-specific choices.
       */
      persistPersonaAudience: (age: string[]) => {
        if (local) return;
        const previous = loadDiscoveryFiltersSession(cityForSession, "kuda") ?? defaultFilters;
        saveDiscoveryFiltersSession(cityForSession, "kuda", mergeCatalogPersonaAge(previous, age));
      },
      /** Немедленная запись в URL (реактивные фильтры), с дебаунсом 150мс */
      setDraft: patchFilters,
      resetAll: () => {
        if (local) return local.onChange(defaultFilters);
        if (writeTimerRef.current) {
          clearTimeout(writeTimerRef.current);
          writeTimerRef.current = null;
        }
        pendingWriteRef.current = null;
        clearOverlayFailsafe();
        setOptimisticFilters(defaultFilters);
        clearSessionForCurrentRoute();
        stripAgeFromStoredDiscoverySession(cityForSession, pathname, defaultFilters, [...appliedFromUrl.age, ...applied.age]);
        writeAppliedToUrl(
          router,
          pathname,
          (isScopedEventBrowsing(pathname, searchParams.get("explore"))
            ? new URLSearchParams({ explore: "1" })
            : new URLSearchParams()) as unknown as ReadonlyURLSearchParams,
          defaultFilters,
          "replace",
        );
        scheduleOverlayFailsafe();
      },
      resetKey: (key: keyof DiscoveryFilters) => {
        if (local) return local.onChange({ ...applied, [key]: defaultFilters[key] });
        if (writeTimerRef.current) {
          clearTimeout(writeTimerRef.current);
          writeTimerRef.current = null;
        }
        pendingWriteRef.current = null;
        clearOverlayFailsafe();
        const base = applied;
        const next = { ...base, [key]: defaultFilters[key] };
        if (key === "dateFrom" || key === "dateTo") {
          next.dateFrom = null;
          next.dateTo = null;
        }
        setOptimisticFilters(next);
        writeAppliedToUrl(router, pathname, searchParams, next, "replace");
        if (shouldClearStoredDiscoveryState(next)) clearSessionForCurrentRoute();
        stripAgeFromStoredDiscoverySession(cityForSession, pathname, next, [...appliedFromUrl.age, ...applied.age]);
        scheduleOverlayFailsafe();
      },
      /** Одна замена URL: полное состояние фильтров + при необходимости другой pathname (моб. шит «Готово»). */
      commitFilters: (
        next: DiscoveryFilters,
        pathnameOverride?: string,
      ) => {
        if (local) return local.onChange(next);
        if (writeTimerRef.current) {
          clearTimeout(writeTimerRef.current);
          writeTimerRef.current = null;
        }
        pendingWriteRef.current = null;
        clearOverlayFailsafe();
        const path = pathnameOverride ?? pathname;
        setOptimisticFilters(next);
        const empty = isScopedEventBrowsing(path, searchParams.get("explore"))
          ? new URLSearchParams({ explore: "1" })
          : new URLSearchParams();
        // Язык и направление занятий живут вне окна «Фильтры»: «Готово» не должно их сбрасывать.
        if (path === pathname) {
          for (const key of ["lang", "dir"]) {
            const value = searchParams.get(key);
            if (value) empty.set(key, value);
          }
        }
        writeAppliedToUrl(
          router,
          path,
          empty as unknown as ReadonlyURLSearchParams,
          next,
          "replace",
        );
        if (shouldClearStoredDiscoveryState(next)) clearSessionForCurrentRoute();
        stripAgeFromStoredDiscoverySession(cityForSession, path, next, [...appliedFromUrl.age, ...applied.age]);
        scheduleOverlayFailsafe();
      },
      /** Cancel a debounced URL write before navigation to another territory. */
      cancelPendingWrite: () => {
        if (writeTimerRef.current) {
          clearTimeout(writeTimerRef.current);
          writeTimerRef.current = null;
        }
        pendingWriteRef.current = null;
        clearOverlayFailsafe();
      },
      /** Закрыть панель без отката URL */
      close: () => {},
    }),
    [
      router,
      pathname,
      searchParams,
      applied,
      patchFilters,
      appliedFromUrl,
      clearSessionForCurrentRoute,
      cityForSession,
      clearOverlayFailsafe,
      scheduleOverlayFailsafe,
      local,
    ],
  );

  const derived = useMemo(() => {
    const filters = applied;

    const isDirty =
      !!filters.dateFrom ||
      filters.categories.length > 0 ||
      filters.genres.length > 0 ||
      !!filters.occasionSlug ||
      !!filters.profile ||
      !!filters.dateTo ||
      !!filters.whenPreset ||
      filters.age.length > 0 ||
      !!filters.format ||
      !!filters.metro ||
      !!filters.district ||
      filters.nearby ||
      filters.free ||
      filters.priceMin != null ||
      filters.priceMax != null ||
      filters.adultOnly;

    const activeCount = getDiscoveryFilterActiveCount(filters);

    const dateLabel = whenLabel(filters);

    const ageLabel =
      filters.age.length > 0
        ? filters.age.length === 1
          ? filters.age[0]
          : `Возраст: ${filters.age.length}`
        : "Возраст";

    const formatLabel =
      filters.format === "OFFLINE"
        ? "Офлайн"
        : filters.format === "ONLINE"
          ? "Онлайн"
          : filters.format === "HYBRID"
            ? "Микс"
            : "Формат";

    const metroLabel = filters.metro || "Метро";

    const districtLabel = filters.district || "Район";

    return {
      isDirty,
      activeCount,
      labels: {
        dateLabel,
        ageLabel,
        formatLabel,
        metroLabel,
        districtLabel,
      },
    };
  }, [applied]);

  const setDraft = patchFilters;

  return {
    applied,
    /** Алиас для совместимости; совпадает с applied */
    draft: applied,
    openKey: null as OpenKey | null,
    setOpenKey: (_: OpenKey | null) => {},
    beginDraft: (_key: unknown) => {},
    setDraft,
    patchFilters,
    actions,
    derived,
  };
}
