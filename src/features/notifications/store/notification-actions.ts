import type { NotificationItem } from "./notification-types";

const JSON_HEADERS = { "Content-Type": "application/json" };

export async function fetchUnreadCountFromApi(
  stream?: "business",
): Promise<number> {
  const qs =
    stream === "business" ? `?${new URLSearchParams({ stream: "business" }).toString()}` : "";
  const res = await fetch(`/api/notifications/unread-count${qs}`, {
    credentials: "include",
    cache: "no-store",
  });
  if (!res.ok) return 0;
  const data = (await res.json()) as { unreadCount?: number };
  return typeof data.unreadCount === "number" ? data.unreadCount : 0;
}

export type NotificationsPageResult = {
  notifications: NotificationItem[];
  hasMore: boolean;
  nextCursor?: string | null;
  showTelegramPrompt?: boolean;
  accessibleAudiences?: Array<"USER" | "BUSINESS" | "ADMIN">;
};

export async function fetchNotificationsPageApi(
  offset: number,
  limit: number,
  stream: "user" | "business",
  tab: "inbox" | "unread" | "archived",
  audience?: "USER" | "BUSINESS" | "ADMIN",
  cursor?: string | null,
): Promise<NotificationsPageResult> {
  const params = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
    tab,
  });
  // The "user" header/feed is the unified feed: USER plus every audience
  // the current account may access (e.g. ADMIN for staff). This must match
  // the unified unread badge, which intentionally calls unread-count without
  // a stream filter. The business cabinet remains an explicitly filtered feed.
  if (stream === "business") {
    params.set("stream", "business");
  }
  if (audience) params.set("audience", audience);
  if (cursor !== undefined) params.set("cursor", cursor ?? "");
  const res = await fetch(`/api/notifications?${params.toString()}`, {
    credentials: "include",
    cache: "no-store",
  });
  if (res.status === 401) {
    return { notifications: [], hasMore: false };
  }
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      text ? `GET /api/notifications failed (${res.status})` : `HTTP ${res.status}`,
    );
  }
  const data = (await res.json()) as {
    notifications?: NotificationItem[];
    hasMore?: boolean;
    nextCursor?: string | null;
    showTelegramPrompt?: boolean;
    accessibleAudiences?: Array<"USER" | "BUSINESS" | "ADMIN">;
  };
  const notifications = Array.isArray(data.notifications) ? data.notifications : [];
  return {
    notifications,
    hasMore: Boolean(data.hasMore),
    nextCursor: data.nextCursor,
    accessibleAudiences: data.accessibleAudiences,
    showTelegramPrompt:
      typeof data.showTelegramPrompt === "boolean"
        ? data.showTelegramPrompt
        : undefined,
  };
}

export async function postMarkNotificationsOpenApi(
  stream: "user" | "business",
): Promise<{
  showTelegramPrompt?: boolean;
}> {
  const params = new URLSearchParams();
  if (stream === "business") {
    params.set("stream", "business");
  }
  const query = params.toString();
  const res = await fetch(`/api/notifications/mark-open${query ? `?${query}` : ""}`, {
    method: "POST",
    credentials: "include",
    headers: JSON_HEADERS,
  });
  if (!res.ok) return {};
  const data = (await res.json()) as { showTelegramPrompt?: boolean };
  return data ?? {};
}

export async function postReadAllNotificationsApi(): Promise<void> {
  const res = await fetch("/api/notifications/read-all", {
    method: "POST",
    credentials: "include",
    headers: JSON_HEADERS,
  });
  if (!res.ok) throw new Error(`Read all failed (${res.status})`);
}

export async function postArchiveReadNotificationsApi(): Promise<void> {
  await fetch("/api/notifications/archive-read", {
    method: "POST",
    credentials: "include",
    headers: JSON_HEADERS,
  });
}
