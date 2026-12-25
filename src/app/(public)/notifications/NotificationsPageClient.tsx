"use client";

import { NotificationsPanel } from "@/components/business/notifications/NotificationsPanel";

/** Тот же список, что и в окне уведомлений, только на всю страницу. */
export function NotificationsPageClient({ stream }: { stream?: "business" }) {
  return <NotificationsPanel page stream={stream} onClose={() => {}} />;
}
