"use client";

import type { AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import type { NotificationApiRow } from "@/lib/notifications/types";
import { resolveNotificationClickthroughDestination } from "@/lib/notifications/notificationClickthroughDestination";

function navigateToNotificationPage(router: AppRouterInstance, destination: string) {
  const location = typeof window !== "undefined" ? window.location : undefined;
  const resolved = resolveNotificationClickthroughDestination({
    destination,
    currentHost: location?.host,
    currentProtocol: location?.protocol,
  });
  if (!resolved) return;
  if (location && /^https?:\/\//i.test(resolved)) {
    const url = new URL(resolved);
    if (url.origin !== location.origin) {
      location.assign(resolved);
      return;
    }
    router.push(url.pathname + url.search + url.hash);
    return;
  }
  router.push(resolved);
}

export type ResolvedNotificationAction = {
  notificationId: string;
  actionMode: "NONE" | "MODAL" | "PAGE" | "EXTERNAL_URL";
  actionUrl: string | null;
  modalTitle: string | null;
  modalBody: string | null;
};

export async function fetchResolvedNotificationAction(
  notificationId: string,
): Promise<ResolvedNotificationAction> {
  const response = await fetch(`/api/notifications/${notificationId}/resolve-action`, {
    method: "POST",
    credentials: "include",
  });

  if (!response.ok) {
    throw new Error(`Failed to resolve notification action (${response.status})`);
  }

  return response.json() as Promise<ResolvedNotificationAction>;
}

export async function handleNotificationClick(params: {
  notification: NotificationApiRow;
  router: AppRouterInstance;
  onAfterRead?: (notificationId: string) => void | Promise<void>;
  onModal?: (action: ResolvedNotificationAction) => void;
  onClose?: () => void;
}): Promise<ResolvedNotificationAction> {
  const action = await fetchResolvedNotificationAction(params.notification.id);
  await params.onAfterRead?.(params.notification.id);

  // A normal click opens the resolved destination in the current tab.
  // Avoid async window.open (blocked by browsers after awaiting the read).
  // Modified clicks on the original link retain native new-tab behavior.
  if ((action.actionMode === "PAGE" || action.actionMode === "EXTERNAL_URL") && action.actionUrl) {
    navigateToNotificationPage(params.router, action.actionUrl);
    params.onClose?.();
    return action;
  }

  if (action.actionMode === "MODAL") {
    if (action.actionUrl) {
      navigateToNotificationPage(params.router, action.actionUrl);
      params.onClose?.();
    } else {
      params.onModal?.(action);
    }
    return action;
  }

  params.onClose?.();
  return action;
}
