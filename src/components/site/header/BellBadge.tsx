"use client";

import { usePlanEntry } from "@/features/my-plan/hooks/usePlanEntry";
import { useTodaySeen } from "@/features/my-plan/hooks/useTodaySeen";
import { useUserNotificationBadgeCount } from "@/features/notifications/hooks/useUserNotificationBadgeCount";
import { cn } from "@/lib/utils";

/**
 * Число на колокольчике: непрочитанные плюс непросмотренные сегодняшние дела, которые ещё впереди.
 * Одно на телефон и десктоп.
 */
export function useBellBadge() {
  const { displayUnreadCount, refreshUnreadCount } = useUserNotificationBadgeCount();
  const { today } = usePlanEntry();
  const seen = useTodaySeen();
  const fresh = today.filter((entry) => !seen.has(entry.id)).length;
  const count = displayUnreadCount + fresh;
  const label = [
    "Уведомления",
    displayUnreadCount > 0 ? `непрочитанных: ${displayUnreadCount}` : null,
    fresh > 0 ? `дел на сегодня: ${fresh}` : null,
  ]
    .filter(Boolean)
    .join(", ");
  return { count, label, refreshUnreadCount };
}

export function BellBadge({ count, className }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return (
    <span
      className={cn(
        "absolute flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#B42318] px-1 text-[10px] font-semibold leading-none text-white",
        className,
      )}
      aria-hidden
    >
      {count > 9 ? "9+" : count}
    </span>
  );
}
