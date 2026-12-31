import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs";
import { join } from "node:path";
import { parseEventLandingPath } from "./src/lib/discovery/eventLandings";
import {
  deriveAllowedSectionsFromAppDir,
  loadRedirectManifest,
} from "./src/lib/seo/redirectManifest";
import { resolveLegacySeoDestination } from "./src/lib/seo/legacySeoRedirectOverrides";
import { NEXT_IMAGE_REMOTE_PATTERNS } from "./src/lib/media/nextImagePolicy";

const defaultDevOrigins = [
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://mamago.local:3000",
  "http://admin.mamago.local:3000",
  "http://business.mamago.local:3000",
  "http://192.168.0.106:3000",
  "localhost:3000",
  "127.0.0.1:3000",
  "mamago.local:3000",
  "admin.mamago.local:3000",
  "business.mamago.local:3000",
  "192.168.0.106:3000",
  "192.168.0.106",
  "mamago.local",
  "admin.mamago.local",
  "business.mamago.local",
];

const envDevOrigins = (process.env.NEXT_DEV_ALLOWED_ORIGINS ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const allowedDevOrigins = Array.from(
  new Set([...defaultDevOrigins, ...envDevOrigins]),
);

/**
 * SEO migration redirects: manifest.csv (wp_journal + slug_history + wp_map
 * rows) → Next.js redirect rules. Parsing and validation live in
 * src/lib/seo/redirectManifest.ts.
 *
 * Fail-loud: REQUIRE_REDIRECT_MANIFEST=1 (set in the production Docker build)
 * aborts the build when the manifest is missing, has fewer redirect rows than
 * REDIRECT_MANIFEST_MIN_ROWS (default 850), or fails validation (duplicate
 * sources, cycles, destinations off the new URL scheme). Without the flag
 * (local dev) problems are logged and invalid rows are dropped.
 */
function loadManifestRedirects(): Array<{ source: string; destination: string; permanent: boolean }> {
  const { rules, totalRedirectRows } = loadRedirectManifest({
    manifestPath: join(process.cwd(), "manifest.csv"),
    require: process.env.REQUIRE_REDIRECT_MANIFEST === "1",
    minRows: Number(process.env.REDIRECT_MANIFEST_MIN_ROWS ?? "850"),
    allowedSections: deriveAllowedSectionsFromAppDir(join(process.cwd(), "src", "app")),
  });

  const effectiveRules = rules.map((rule) => ({
    ...rule,
    destination: resolveLegacySeoDestination(rule.source, rule.destination),
  }));

  console.info(
    `[redirect-manifest] Loaded ${effectiveRules.length} redirect rules ` +
      `(${totalRedirectRows} redirect rows in manifest.csv)`,
  );

  return effectiveRules;
}

const manifestRedirects = loadManifestRedirects();
const nextConfig: NextConfig = {
  env: {
    EVENT_LANDING_REDIRECT_PATHS: JSON.stringify(manifestRedirects
      .flatMap(({ source, destination }) => [source, destination])
      .map((path) => path.toLowerCase().replace(/\/$/, ""))
      .filter((path) => parseEventLandingPath(path))),
  },
  /* config options here */
  // No-trailing-slash policy: canonical URLs never end with `/`.
  // Incoming requests with a trailing slash are redirected (301) by middleware.
  trailingSlash: false,
  // Let exact manifest rules match legacy URLs before middleware normalises
  // slashes; Next's default 308 otherwise adds an unnecessary redirect hop.
  skipTrailingSlashRedirect: true,
  // Изолированная папка сборки (pre-push gate): сборка не трогает кэш работающего `next dev`.
  distDir: process.env.NEXT_DIST_DIR || ".next",

  // В dev React Compiler сильно раздувает время компиляции страниц (десятки секунд TTFB).
  // В production оставляем включённым.
  reactCompiler: process.env.NODE_ENV === "production",

  // Standalone output для Docker-сборки
  output: "standalone",

  // Картинка окна входа: грузится один раз. Изменилась — поменяйте версию в имени файла.
  async headers() {
    return [{ source: "/auth/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] }];
  },
  async redirects() {
    // permanent: true → Next.js responds with 308 (not 301). Deliberate:
    // Google treats 308 as a permanent redirect, click equity transfers.
    return [
      // Static legacy redirects (pre-mamaGo 2.0 paths)
      { source: "/birthday", destination: "/minsk/birthday/make", permanent: true },
      { source: "/birthday/builder", destination: "/minsk/birthday/make", permanent: true },
      // SEO migration: wp_journal + slug_history + wp_map from manifest.csv.
      // A tiny traffic-prioritized override layer may preserve high-value
      // category-hub intent or correct a confirmed migration geography error.
      // Regenerate: pnpm build-migration-manifest → pnpm build
      ...manifestRedirects,
    ];
  },

  // Exclude sharp from client bundle (server-only image processing)
  serverExternalPackages: ['sharp'],

  images: {
    qualities: [75, 85],
    // The card rails are 44vw on phones. Including the supported 390px viewport
    // lets Next emit a 256px candidate instead of starting their srcset at 384px.
    deviceSizes: [390, 640, 750, 828, 1080, 1200, 1920, 2048, 3840],
    remotePatterns: [...NEXT_IMAGE_REMOTE_PATTERNS],
  },

  experimental: {
    // Set body size limit for API routes (10MB for image uploads)
    serverActions: {
      bodySizeLimit: '10mb',
    },
    // Inlines per-page critical CSS as <style> instead of render-blocking
    // <link rel="stylesheet">. Cuts the render-blocking CSS requests on first
    // load (e.g. /minsk); client navigations still use normal stylesheets.
    //
    // Enabled after a real-network A/B (Lighthouse --throttling-method=devtools,
    // mobile Slow-4G + 4x CPU, 5 runs/variant on /minsk): eliminates 3
    // render-blocking CSS requests (~3069ms opportunity) and cut median mobile
    // LCP 1552ms -> 1012ms, FCP 1552ms -> 962ms, with no CLS/TBT/desktop
    // regression. Trade-off: the external stylesheet's cacheable
    // `public, max-age=31536000, immutable` response is no longer reused
    // across page navigations (HTML itself is `no-store` either way), so the
    // ~53-108KB compressed cost repeats on every SSR page load instead of
    // being paid once per browser session. Accepted given the measured LCP/FCP
    // win; simulated (Lantern) throttling had shown no benefit and was
    // actively misleading here.
    inlineCss: true,
  },

  /** Доступ к dev с localhost / кастомного local-domain / LAN без поломанной загрузки `/_next/*`. */
  allowedDevOrigins,
};

export default withSentryConfig(nextConfig, {
  // For all available options, see:
  // https://github.com/getsentry/sentry-webpack-plugin#options

  org: "mamago",
  project: "mamago2",

  // Only print logs for uploading source maps in CI
  silent: !process.env.CI,

  // For all available options, see:
  // https://docs.sentry.io/platforms/javascript/guides/nextjs/manual-setup/

  // Upload a larger set of source maps for better stack traces (increases build time)
  widenClientFileUpload: true,

  // Automatically annotate React components to show their full name in breadcrumbs and error reports
  reactComponentAnnotation: {
    enabled: true,
  },

  // Route browser requests to Sentry through a Next.js rewrite to circumvent ad-blockers.
  // This can increase your server load as well as your Sentry bill.
  tunnelRoute: "/monitoring",

  // Automatically tree-shake Sentry logger statements to reduce bundle size
  disableLogger: true,

  // Skip sourcemap upload when no auth token is present (e.g. Docker CI builds)
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },

  // Enables automatic instrumentation of Vercel Cron Monitors. (Does not yet work with App Router route handlers.)
  // See the following for more information:
  // https://docs.sentry.io/product/crons/
  // https://vercel.com/docs/cron-jobs
  automaticVercelMonitors: true,
});
