import { NextResponse } from "next/server";
import { disabledFeatureForPagePath } from "@/lib/release/publicReleaseScope";
import { resolveLegacyProgramsListingRedirect } from "@/lib/seo/releaseSectionSeo";
import type { NextRequest } from "next/server";
import {
  resolveLegacyProdPreviewRedirect,
  resolveSubdomainMiddlewareDecision,
} from "@/lib/routing/subdomainMiddleware";
import { isDevLocalHost, resolveSurfaceFromHostAndPathname } from "@/lib/routing/surface";
import { stripPublicDiscoverySearchParams } from "@/lib/routing/publicDiscoverySearchParams";
import { isGlobalNoindexEnabled } from "@/lib/seo/globalNoindex";
import { resolvePrestreamEditorialRouteLocation } from "@/lib/routing/prestreamEditorialRouteRedirect";
import {
  isPermanentlyNoindexPath,
  isPermanentlyNoindexSurface,
} from "@/lib/seo/indexingPolicy";
import {
  REQUEST_PATHNAME_HEADER,
  REQUEST_SEARCH_HEADER,
} from "@/lib/auth/requireAuthRedirect";
import {
  shouldSkipTrailingSlashRedirect,
  removeTrailingSlash,
} from "@/lib/routing/trailingSlashPolicy";
import { prismaBase } from "@/lib/prisma";
import { resolveDeletedEventUrl } from "@/server/services/events/eventDeletedUrlResolution";
import { prestreamEventGone, eventGoneHttpResponse } from "@/lib/routing/prestreamEventGone";
import { resolveReadyLegacyEditorialRouteArticlePath } from "@/server/routes/legacyEditorialRouteCutover";

let didLogDevLocalHostDetection = false;

function shouldBypassSeoHeader(pathname: string): boolean {
  return (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api") ||
    pathname.startsWith("/favicon") ||
    pathname.startsWith("/robots.txt") ||
    pathname.startsWith("/sitemap.xml") ||
    pathname.startsWith("/manifest") ||
    pathname.startsWith("/assets") ||
    pathname.startsWith("/images") ||
    pathname.startsWith("/uploads") ||
    pathname.includes(".")
  );
}

function withRequestPathHeaders(request: NextRequest): Headers {
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(REQUEST_PATHNAME_HEADER, request.nextUrl.pathname);
  requestHeaders.set(REQUEST_SEARCH_HEADER, request.nextUrl.search);
  return requestHeaders;
}

function nextWithRequestPath(request: NextRequest): NextResponse {
  return NextResponse.next({
    request: { headers: withRequestPathHeaders(request) },
  });
}

function rewriteWithRequestPath(request: NextRequest, url: URL): NextResponse {
  return NextResponse.rewrite(url, {
    request: { headers: withRequestPathHeaders(request) },
  });
}

function applyRobotsHeader(
  response: NextResponse,
  params: {
    pathname: string;
    surface: string;
  },
): NextResponse {
  if (shouldBypassSeoHeader(params.pathname)) {
    return response;
  }

  if (
    isGlobalNoindexEnabled() ||
    isPermanentlyNoindexSurface(params.surface) ||
    isPermanentlyNoindexPath(params.pathname) ||
    Boolean(disabledFeatureForPagePath(params.pathname))
  ) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  }

  return response;
}

// Next.js 16 Proxy uses Node.js; a static Prisma import makes bundling errors fatal.
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // ── Absolute hard exit for API routes and Next.js internals ─────────────
  // Must come FIRST — before any redirect, rewrite, or header logic.
  // The config.matcher already excludes /api/* via the negative lookahead, but
  // this guard is a second line of defence (e.g. internal server-side fetches
  // or rewrite chains that bypass the matcher).
  if (
    pathname.startsWith("/api/") ||
    pathname === "/api" ||
    pathname.startsWith("/_next/")
  ) {
    return NextResponse.next();
  }

  // Deferred sections remain accessible via direct links. Their discoverability
  // is controlled separately by navigation/search/sitemap release flags.
  // Never grant authorization here: detail pages and APIs enforce their own ACLs.

  // ── «Занятия» canonical listing (AUDIT LX-11) ──────────────────────────
  const classesListing = resolveLegacyProgramsListingRedirect(pathname);
  if (classesListing && (request.method === "GET" || request.method === "HEAD")) {
    const redirectUrl = new URL(request.url);
    redirectUrl.pathname = classesListing;
    return NextResponse.redirect(redirectUrl, { status: 301 });
  }

  const host = request.headers.get("host") || "";
  const url = request.nextUrl;
  const hostname = host.split(":")[0]?.toLowerCase() ?? "";

  // ── Legacy PROD preview host canonicalization (301) ─────────────────────
  // The public production origin is now mamago.by. Keep prod.mamago.by only
  // for non-HTML infrastructure probes (/api is already hard-exited above).
  // Combine host + trailing-slash canonicalization into one hop where possible.
  const legacyProdRedirect = resolveLegacyProdPreviewRedirect({
    host,
    pathname,
    search: url.search,
  });
  if (legacyProdRedirect && (request.method === "GET" || request.method === "HEAD")) {
    const redirectUrl = new URL(legacyProdRedirect);
    if (pathname.endsWith("/") && !shouldSkipTrailingSlashRedirect(pathname)) {
      redirectUrl.pathname = removeTrailingSlash(redirectUrl.pathname);
    }
    return NextResponse.redirect(redirectUrl, { status: 301 });
  }

  // Resolve only approved legacy editorial routes before HTML starts streaming.
  // Existing resolver preserves the archived Route + published Article guards.
  const legacyLocation = await resolvePrestreamEditorialRouteLocation(
    { pathname, search: url.search, origin: url.origin, method: request.method },
    (slug) => resolveReadyLegacyEditorialRouteArticlePath(prismaBase, slug),
  );
  if (legacyLocation) {
    return applyRobotsHeader(NextResponse.redirect(legacyLocation, { status: 308 }), {
      pathname,
      surface: resolveSurfaceFromHostAndPathname(host, pathname),
    });
  }

  // ── Trailing-slash canonical redirect (301) ──────────────────────────────
  // Runs before subdomain/surface logic so SEO crawlers always land on the
  // no-slash canonical. Fires only on GET/HEAD to avoid breaking form POSTs.
  if (
    pathname.endsWith("/") &&
    !shouldSkipTrailingSlashRedirect(pathname) &&
    (request.method === "GET" || request.method === "HEAD")
  ) {
    const redirectUrl = new URL(request.url);
    redirectUrl.pathname = removeTrailingSlash(pathname);
    return NextResponse.redirect(redirectUrl, { status: 301 });
  }

  // Unmapped URLs must reach route resolution (and its notFound), rather than
  // redirecting unrelated content to /minsk. Verified legacy redirects run
  // in next.config.ts before this middleware.

  if (shouldBypassSeoHeader(pathname)) {
    return nextWithRequestPath(request);
  }

  if (
    !didLogDevLocalHostDetection &&
    isDevLocalHost(hostname) &&
    process.env.NODE_ENV === "development"
  ) {
    didLogDevLocalHostDetection = true;
    console.info("[dev-host] Local network host detected, using public surface");
  }

  const surface = resolveSurfaceFromHostAndPathname(host, pathname);
  const search =
    surface === "admin" ? stripPublicDiscoverySearchParams(url.search) : url.search;

  const decision = resolveSubdomainMiddlewareDecision({
    host,
    protocol: url.protocol,
    pathname,
    search,
    publicAppUrl: process.env.NEXT_PUBLIC_APP_URL,
  });

  if (process.env.NODE_ENV === "development") {
    console.info(`[middleware] ${host}${pathname} -> ${decision.kind}`, decision);
  }

  if (decision.kind === "redirect") {
    return NextResponse.redirect(decision.location);
  }

  if (surface === "public" && decision.kind === "next") {
    const gone = await prestreamEventGone({ pathname, method: request.method }, resolveDeletedEventUrl);
    if (gone) {
      const response = eventGoneHttpResponse(gone,url.origin,request.method);
      if (isGlobalNoindexEnabled()) response.headers.set("X-Robots-Tag","noindex, nofollow");
      return response;
    }
  }

  if (decision.kind === "rewrite") {
    url.pathname = decision.pathname;
    url.search = search;
    return applyRobotsHeader(rewriteWithRequestPath(request, url), {
      pathname,
      surface,
    });
  }

  if (surface === "admin" && search !== url.search) {
    url.search = search;
    return NextResponse.redirect(url);
  }

  return applyRobotsHeader(nextWithRequestPath(request), {
    pathname,
    surface,
  });
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|_next/webpack-hmr|favicon.ico|robots.txt|sitemap.xml|manifest.webmanifest|.*\\..*).*)",
  ],
};
