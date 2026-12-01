import type { NotificationApiRow } from "./types";
import { getNotificationRegistryEntry } from "./notificationRegistry";

type Audience = "USER" | "BUSINESS" | "ADMIN";
const BADGES: Record<Audience, { audience: Audience; label: string; color: string }> = {
  USER: { audience: "USER", label: "Личное", color: "bg-teal-100 text-teal-800" },
  BUSINESS: { audience: "BUSINESS", label: "Бизнес", color: "bg-blue-100 text-blue-800" },
  ADMIN: { audience: "ADMIN", label: "Администрирование", color: "bg-violet-100 text-violet-800" },
};

/** Use persisted audience first: the same type can belong to different roles. */
export function getNotificationResponsibilityBadge(
  notification: Pick<NotificationApiRow, "type" | "audience">,
): { audience: Audience; label: string; color: string } {
  const audience = notification.audience ?? getNotificationRegistryEntry(notification.type)?.audience;
  return BADGES[audience as Audience] ?? BADGES.USER;
}

/** Only show filter choices the API confirms as accessible to this session. */
export function getVisibleNotificationAudienceFilters(
  accessible: readonly ("USER" | "BUSINESS" | "ADMIN")[],
): Array<readonly ["ALL" | "USER" | "BUSINESS" | "ADMIN", string]> {
  const options = [
    ["ALL", "Все"],
    ["USER", "Личное"],
    ["BUSINESS", "Бизнес"],
    ["ADMIN", "Администрирование"],
  ] as const;
  return options.filter(([audience]) => audience === "ALL" || accessible.includes(audience));
}
