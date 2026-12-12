/**
 * Public release scope (AUDIT-XR-19).
 *
 * The first public PROD release excludes «Занятия» (classes/programs),
 * «Праздники» and the birthday constructor, and has no standalone public
 * place catalogue. Code and data stay in place for later releases: this module
 * only decides what the *public* surface exposes. It is pure and edge/proxy
 * safe (no Prisma, no Node-only imports).
 *
 * Each excluded feature is OFF unless explicitly enabled with an env flag set
 * to "true". Place records keep serving allowed scenarios (event venues,
 * articles, search, B2B); only the catalogue promotion (sitemap) is withheld.
 */

import { isDeferredPublicFeatureEnabled, hasFullPublicReleaseScope } from "@/lib/config/publicReleaseScope";

export type PublicReleaseFeature = "classes" | "birthday" | "birthdayBuilder" | "camps" | "placesCatalog";

type Env = Record<string, string | undefined>;

/**
 * Single public release policy (AUDIT LX-06). Deferred features delegate to
 * lib/config/publicReleaseScope so pages, APIs, SQL scope and sitemap can
 * never disagree. Flags:
 *   ENABLE_PUBLIC_CLASSES            «Занятия» catalogue, class booking, Offer Boost surface
 *   ENABLE_PUBLIC_CAMPS              camps (independent of classes)
 *   ENABLE_PUBLIC_BIRTHDAY           «Праздники» catalogue and party offers
 *   ENABLE_PUBLIC_BIRTHDAY_BUILDER   new party requests (requires ENABLE_PUBLIC_BIRTHDAY)
 *   ENABLE_PUBLIC_PLACES_CATALOG     standalone place catalogue in sitemap
 */
export function isPublicReleaseFeatureEnabled(feature: PublicReleaseFeature, env: Env = process.env): boolean {
  // DEV/test environments keep deferred sections available for UAT; PROD
  // remains fail-closed unless its feature is explicitly enabled.
  if (feature === "placesCatalog") {
    return hasFullPublicReleaseScope({ APP_ENV: env.APP_ENV }) ||
      env.ENABLE_PUBLIC_PLACES_CATALOG?.trim().toLowerCase() === "true";
  }
  return isDeferredPublicFeatureEnabled(feature, env);
}

/**
 * First path segments that are never a city slug. A `/{segment}/classes`
 * path under one of these is someone else's route (for example an article
 * slug) and must not be gated.
 */
const NON_CITY_SEGMENTS = new Set([
  "admin", "api", "auth", "blog", "business", "d", "editor", "ideas", "invite",
  "legal", "login", "me", "notifications", "offers", "p", "page", "places",
  "preview", "profile", "profile-entry", "register", "routes", "search", "ui-lab",
  "ui-test", "w",
]);

/** True when the first path segment can be a city slug (not a global section). */
export function isCityPathSegment(segment: string | undefined): boolean {
  return Boolean(segment) && !NON_CITY_SEGMENTS.has(segment as string);
}

const CITY_SECTION_FEATURE: Record<string, PublicReleaseFeature> = {
  classes: "classes",
  programs: "classes",
  birthday: "birthday",
};

/** Page paths (proxy-level) that belong to a disabled public feature. */
export function disabledFeatureForPagePath(pathname: string, env: Env = process.env): PublicReleaseFeature | null {
  const segments = pathname.split("/").filter(Boolean);
  // /me/birthdays is the parent's view of existing orders: it stays reachable
  // when the sections are switched off (AUDIT LX-07). The page itself 404s for
  // users without orders while the builder is off.
  if (segments.length >= 2 && !NON_CITY_SEGMENTS.has(segments[0])) {
    const feature = CITY_SECTION_FEATURE[segments[1]];
    if (feature && !isPublicReleaseFeatureEnabled(feature, env)) return feature;
    if (feature === "birthday" && segments[2] === "make" && !isPublicReleaseFeatureEnabled("birthdayBuilder", env)) {
      return "birthdayBuilder";
    }
  }
  return null;
}

/** Minimal, real 404 for gated pages (independent of streaming boundaries). */
export function releaseScopeNotFoundHtml(): string {
  return '<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Страница не найдена — mamaGo</title></head><body><main style="font-family:system-ui,sans-serif;max-width:40rem;margin:4rem auto;padding:0 1rem"><h1>Страница не найдена</h1><p>Этот раздел пока недоступен.</p><p><a href="/">На главную</a></p></main></body></html>';
}

/**
 * Offer detail/sitemap gate by public section: «Занятия» (programs) and
 * «Праздники» (birthday) offers are withheld while their feature is off.
 * Camps follow ENABLE_PUBLIC_CAMPS; services and single events stay public.
 */
export function isOfferSectionPublic(section: string, env: Env = process.env): boolean {
  if (section === "programs") return isPublicReleaseFeatureEnabled("classes", env);
  if (section === "birthday") return isPublicReleaseFeatureEnabled("birthday", env);
  if (section === "camps") return isPublicReleaseFeatureEnabled("camps", env);
  return true;
}
