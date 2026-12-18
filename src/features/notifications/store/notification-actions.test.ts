import assert from "node:assert/strict";
import {
  fetchNotificationsPageApi,
  postMarkNotificationsOpenApi,
} from "./notification-actions";

const originalFetch = globalThis.fetch;
const requestedUrls: string[] = [];

globalThis.fetch = (async (input: string | URL | Request) => {
  requestedUrls.push(typeof input === "string" ? input : input.toString());
  return new Response(
    JSON.stringify({
      notifications: [],
      hasMore: false,
      showTelegramPrompt: false,
    }),
    {
      status: 200,
      headers: { "Content-Type": "application/json" },
    },
  );
}) as typeof fetch;


/** Exercise the actual bridge without real timers or network requests. */
async function checkVisibilityPolling() {
  const { mountNotificationEventBridge, unmountNotificationEventBridge, setNotificationEventBridgeUnreadStream } = await import("./notification-sync");
  const { useNotificationStore } = await import("./notification-store");
  const windowDescriptor = Object.getOwnPropertyDescriptor(globalThis, "window");
  const documentDescriptor = Object.getOwnPropertyDescriptor(globalThis, "document");
  const previousState = useNotificationStore.getState();
  const fakeDocument = Object.assign(new EventTarget(), { visibilityState: "hidden" });
  let activeTimer: (() => void) | null = null;
  let refreshes = 0;
  let userRefreshes = 0;
  const fakeWindow = Object.assign(new EventTarget(), {
    setInterval(callback: () => void, delay: number) {
      assert.equal(delay, 60_000);
      assert.equal(activeTimer, null, "must never mount two polling timers");
      activeTimer = callback;
      return 1;
    },
    clearInterval(id: number) {
      assert.equal(id, 1);
      activeTimer = null;
    },
  });
  const visibility = (value: string) => {
    fakeDocument.visibilityState = value;
    fakeDocument.dispatchEvent(new Event("visibilitychange"));
  };
  Object.defineProperty(globalThis, "window", { configurable: true, value: fakeWindow });
  Object.defineProperty(globalThis, "document", { configurable: true, value: fakeDocument });
  useNotificationStore.setState({
    authenticated: true,
    refreshBusinessUnreadOnly: async () => { refreshes++; },
    refreshUnreadOnly: async () => { userRefreshes++; },
  });
  try {
    setNotificationEventBridgeUnreadStream("business");
    mountNotificationEventBridge();
    assert.equal(activeTimer, null, "hidden tab must not poll");
    visibility("visible");
    assert.equal(refreshes, 1, "return to tab refreshes immediately");
    assert.ok(activeTimer, "visible business tab resumes polling");
    (activeTimer as unknown as () => void)();
    assert.equal(refreshes, 2);
    visibility("hidden");
    assert.equal(activeTimer, null, "leaving tab stops periodic requests");
    visibility("visible");
    assert.equal(refreshes, 3);
    assert.ok(activeTimer);
    setNotificationEventBridgeUnreadStream("user");
    assert.equal(activeTimer, null, "user stream must not poll");
    visibility("hidden");
    visibility("visible");
    assert.equal(userRefreshes, 1, "user refresh on return is preserved");
    setNotificationEventBridgeUnreadStream("business");
    assert.ok(activeTimer);
    unmountNotificationEventBridge();
    assert.equal(activeTimer, null, "unmount clears timer");
  } finally {
    unmountNotificationEventBridge();
    setNotificationEventBridgeUnreadStream("none");
    useNotificationStore.setState(previousState, true);
    if (windowDescriptor) Object.defineProperty(globalThis, "window", windowDescriptor);
    else Reflect.deleteProperty(globalThis, "window");
    if (documentDescriptor) Object.defineProperty(globalThis, "document", documentDescriptor);
    else Reflect.deleteProperty(globalThis, "document");
  }
}

async function main() {
  try {
    await fetchNotificationsPageApi(0, 7, "user", "unread");
      const userFeedUrl = new URL(requestedUrls.at(-1)!, "https://mamago.by");
      assert.equal(userFeedUrl.pathname, "/api/notifications");
      assert.equal(
        userFeedUrl.searchParams.has("stream"),
        false,
        "User/admin header feed must stay unified so it matches the unified unread badge",
      );
      assert.equal(userFeedUrl.searchParams.get("tab"), "unread");
    
      await fetchNotificationsPageApi(0, 7, "business", "unread");
      const businessFeedUrl = new URL(requestedUrls.at(-1)!, "https://mamago.by");
      assert.equal(businessFeedUrl.searchParams.get("stream"), "business");
    
      await fetchNotificationsPageApi(0, 15, "user", "inbox", undefined, null);
      const inboxUrl = new URL(requestedUrls.at(-1)!, "https://mamago.by");
      assert.equal(inboxUrl.searchParams.get("tab"), "inbox");
      assert.equal(inboxUrl.searchParams.get("cursor"), "");

      await fetchNotificationsPageApi(0, 15, "business", "archived", undefined, "last-id");
      const archiveUrl = new URL(requestedUrls.at(-1)!, "https://mamago.by");
      assert.equal(archiveUrl.searchParams.get("tab"), "archived");
      assert.equal(archiveUrl.searchParams.get("cursor"), "last-id");
      assert.equal(archiveUrl.searchParams.get("stream"), "business");

      await postMarkNotificationsOpenApi("user");
      const userOpenUrl = new URL(requestedUrls.at(-1)!, "https://mamago.by");
      assert.equal(
        userOpenUrl.searchParams.has("stream"),
        false,
        "Opening the unified user/admin feed must mark the same accessible audiences as opened",
      );
    
      await postMarkNotificationsOpenApi("business");
      const businessOpenUrl = new URL(requestedUrls.at(-1)!, "https://mamago.by");
      assert.equal(businessOpenUrl.searchParams.get("stream"), "business");
    
      await checkVisibilityPolling();
      console.log("notification unified-feed and visibility polling client contract: OK");
  } finally {
    globalThis.fetch = originalFetch;
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
