import * as Sentry from "@sentry/nextjs";

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,

  // Adjust this value in production, or use tracesSampler for greater control
  tracesSampleRate: 1,

  // Setting this option to true will print useful information to the console while you're setting up Sentry.
  debug: false,

  replaysOnErrorSampleRate: 1.0,

  // This sets the sample rate to be 10%. You may want this to be 100% while
  // in development and sample at a lower rate in production
  replaysSessionSampleRate: 0.1,
});

// Replay is the heaviest part of the SDK and is not needed to render a page:
// load it once the browser is idle. Errors thrown before that carry no replay.
function addSessionReplay() {
  void import("@/lib/monitoring/sentryReplay")
    .then(({ replayIntegration }) => {
      Sentry.addIntegration(replayIntegration({ maskAllText: true, blockAllMedia: true }));
    })
    .catch(() => {
      // A stale or unavailable chunk must not create an unhandled rejection.
      Sentry.captureMessage("Deferred Session Replay failed to initialize", "warning");
    });
}

if (typeof window !== "undefined") {
  const whenLoaded = () =>
    "requestIdleCallback" in window ? window.requestIdleCallback(addSessionReplay, { timeout: 2000 }) : setTimeout(addSessionReplay, 2000);
  if (document.readyState === "complete") whenLoaded();
  else window.addEventListener("load", whenLoaded, { once: true });
}
