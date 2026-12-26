import type { QuickFilterPreset } from "../../features/filters/discovery/quickFilterPresets";

export const EVENT_DATE_LANDINGS = ["today", "tomorrow", "weekend"] as const;
export const EVENT_LANDING_SLUGS = [...EVENT_DATE_LANDINGS, "new-year"] as const;
export type EventLanding = (typeof EVENT_LANDING_SLUGS)[number];

export function isEventDateLanding(value: string): value is (typeof EVENT_DATE_LANDINGS)[number] {
  return EVENT_DATE_LANDINGS.some((landing) => landing === value);
}

export function isEventLandingSlug(value: string): value is EventLanding {
  return EVENT_LANDING_SLUGS.some((landing) => landing === value);
}

export function eventLandingPath(city: string, landing: EventLanding): string {
  return `/${city}/events/${landing}`;
}

/** A candidate only. The server resolves existing event addresses before rendering a landing. */
export function parseEventLandingPath(pathname: string | null): { city: string; landing: EventLanding } | null {
  const match = pathname?.match(/^\/([a-z0-9-]+)\/events\/([a-z-]+)\/?$/);
  if (!match || match[1] === "belarus" || !isEventLandingSlug(match[2])) return null;
  return { city: match[1], landing: match[2] };
}

export function eventLandingLink(city: string, landing: EventLanding, blocked: readonly EventLanding[]): string {
  if (!blocked.includes(landing)) return eventLandingPath(city, landing);
  const key = landing === "new-year" ? "occasion" : "preset";
  return `/${city}/events?${key}=${landing}`;
}

export function getDateLanding(preset: QuickFilterPreset | null): Exclude<EventLanding, "new-year"> | null {
  const slug = preset?.toLowerCase();
  return slug && isEventDateLanding(slug) ? slug : null;
}

function isTrackingParam(key: string): boolean {
  return key.startsWith("utm_") || ["gclid", "fbclid", "yclid"].includes(key);
}

/** Only dates have identical semantics. The seasonal landing also limits dates to its configured season. */
export function legacyEventLandingRedirect(city: string, params: URLSearchParams): string | null {
  if (!/^[a-z0-9-]+$/.test(city) || city === "belarus" || params.getAll("preset").length !== 1) return null;
  if ([...params.keys()].some((key) => key !== "preset" && !isTrackingParam(key))) return null;
  const landing = params.get("preset")?.toLowerCase();
  if (!landing || !isEventDateLanding(landing)) return null;
  const remaining = new URLSearchParams(params);
  remaining.delete("preset");
  const query = remaining.toString();
  return eventLandingPath(city, landing) + (query ? `?${query}` : "");
}

/** Tracking does not create another indexable variant. All other query states do. */
export function isCleanEventLanding(params: URLSearchParams): boolean {
  return [...params.keys()].every(isTrackingParam);
}

export function applyEventLandingParams(params: URLSearchParams, landing: EventLanding): URLSearchParams {
  const effective = new URLSearchParams(params);
  if (landing === "new-year") {
    effective.set("occasion", landing);
  } else {
    for (const key of ["from", "to", "dateFrom", "dateTo", "when"]) effective.delete(key);
    effective.set("preset", landing);
  }
  return effective;
}

/** Keep the landing URL while its own filter is selected. Clearing/replacing it leaves the landing. */
export function eventListingFilterHref(pathname: string, params: URLSearchParams): string {
  const route = parseEventLandingPath(pathname);
  if (route) {
    const key = route.landing === "new-year" ? "occasion" : "preset";
    if (params.get(key) === route.landing) params.delete(key);
    else pathname = `/${route.city}/events`;
  }
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

/** Афиша города и её посадочные («сегодня», «выходные»…) — экран «Куда пойти». */
export function isEventsListingPath(pathname: string | null): boolean {
  const [city, section, ...rest] = (pathname ?? "").split("/").filter(Boolean);
  if (parseEventLandingPath(pathname)) return true;
  return Boolean(city) && city !== "belarus" && section === "events" && rest.length === 0;
}
