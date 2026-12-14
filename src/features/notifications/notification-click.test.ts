import assert from "node:assert/strict";
import { test } from "node:test";
import { handleNotificationClick } from "./notification-click";
import type { NotificationApiRow } from "@/lib/notifications/types";

test("CTA persists read before navigation and a failed resolve preserves the unread row", async () => {
  const original = globalThis.fetch;
  const events: string[] = [];
  const notification = { id: "synthetic-notice" } as NotificationApiRow;
  const params = {
    notification,
    router: { push: () => events.push("navigate") } as unknown as Parameters<typeof handleNotificationClick>[0]["router"],
    onAfterRead: async () => { await Promise.resolve(); events.push("refresh-bell"); },
    onClose: () => events.push("close"),
  };
  try {
    globalThis.fetch = async (url, options) => {
      assert.equal(url, "/api/notifications/synthetic-notice/resolve-action");
      assert.equal(options?.method, "POST");
      events.push("persist-read");
      return Response.json({ notificationId: notification.id, actionMode: "PAGE", actionUrl: "/business/bookings" });
    };
    await handleNotificationClick(params);
    assert.deepEqual(events, ["persist-read", "refresh-bell", "navigate", "close"]);
    events.length = 0;
    globalThis.fetch = async () => new Response(null, { status: 403 });
    await assert.rejects(handleNotificationClick(params));
    assert.deepEqual(events, []);
  } finally { globalThis.fetch = original; }
});

test("external destination uses the current tab after read; a cross-surface plan keeps date and focus", async () => {
  const originalFetch = globalThis.fetch;
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const events: string[] = [];
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { location: {
      host: "business.dev.mamago.by",
      protocol: "https:",
      origin: "https://business.dev.mamago.by",
      assign: (url: string) => events.push(url),
    } },
  });
  const params = {
    notification: { id: "synthetic-cross-surface" } as NotificationApiRow,
    router: { push: (url: string) => events.push(url) } as unknown as Parameters<typeof handleNotificationClick>[0]["router"],
    onAfterRead: async () => { events.push("read"); },
    onClose: () => { events.push("close"); },
  };
  try {
    globalThis.fetch = async () => Response.json({
      actionMode: "PAGE", actionUrl: "/me/plan?date=2026-12-12&focus=plan_123",
    });
    await handleNotificationClick(params);
    assert.deepEqual(events, ["read", "https://dev.mamago.by/me/plan?date=2026-12-12&focus=plan_123", "close"]);
    events.length = 0;
    globalThis.fetch = async () => Response.json({
      actionMode: "EXTERNAL_URL", actionUrl: "https://example.com/help",
    });
    await handleNotificationClick(params);
    assert.deepEqual(events, ["read", "https://example.com/help", "close"]);
    events.length = 0;
    globalThis.fetch = async () => Response.json({
      actionMode: "PAGE", actionUrl: "/business/bookings?id=booking_123",
    });
    await handleNotificationClick(params);
    assert.deepEqual(events, ["read", "/bookings?id=booking_123", "close"]);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("notification feed ignores obsolete requests across tabs, streams and accounts", async () => {
  const { useNotificationStore } = await import("./store/notification-store");
  const originalFetch = globalThis.fetch;
  const pending: Array<{ url: string; resolve: (response: Response) => void; reject: (error: Error) => void }> = [];
  globalThis.fetch = (input) => new Promise<Response>((resolve, reject) => {
    pending.push({ url: String(input), resolve, reject });
  });
  const reply = (index: number, id: string, hasMore = false) => pending[index].resolve(
    Response.json({ notifications: [{ id }], hasMore }),
  );
  const store = () => useNotificationStore.getState();
  const ids = () => store().items.map((item) => item.id);
  try {
    store().reset();
    store().setAuthenticated(true, "synthetic-account");
    const inbox = store().openPanel();
    store().setActiveTab("archived");
    const archive = store().openPanel();
    assert.equal(pending.length, 2, "new tab loads without waiting for old request");
    assert.match(pending[1].url, /tab=archived/);
    reply(1, "archive", true);
    await archive;
    reply(0, "old-inbox");
    await inbox;
    assert.deepEqual(ids(), ["archive"]);
    const loadMore = store().fetchMoreNotifications();
    store().setActiveTab("inbox");
    const newInbox = store().openPanel();
    assert.equal(pending.length, 4);
    reply(2, "old-page");
    await loadMore;
    assert.equal(store().inflight.fetchList, true, "old request cannot clear new loading flag");
    reply(3, "new-inbox");
    await newInbox;
    assert.deepEqual(ids(), ["new-inbox"]);
    const stale = store().fetchNotifications({ force: true });
    store().setActiveStream("business");
    const business = store().openPanel();
    assert.match(pending[5].url, /stream=business/);
    pending[4].reject(new Error("obsolete failure"));
    await stale;
    assert.equal(store().error, null);
    reply(5, "business");
    await business;
    assert.deepEqual(ids(), ["business"]);
    const previousAccount = store().fetchNotifications({ force: true });
    store().setAuthenticated(true, "other-account");
    const nextAccount = store().openPanel();
    reply(7, "other-account");
    await nextAccount;
    reply(6, "previous-account");
    await previousAccount;
    assert.deepEqual(ids(), ["other-account"]);
  } finally {
    store().reset();
    globalThis.fetch = originalFetch;
  }
});
