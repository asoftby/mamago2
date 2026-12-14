import type { PlanTomorrowDigestContext } from "@/lib/notifications/domainContracts";
import { createTelegramLinkButton } from "@/lib/telegram/webAppButton";
import { formatDigestAddress } from "./notification-renderer-core";

/** Compact per-event actions; the complete plan remains available via the primary CTA. */
export function buildDigestTelegramRows(context: PlanTomorrowDigestContext, baseUrl: string) {
  return context.items.slice().sort((a, b) =>
    (a.startsAt?.getTime() ?? Number.MAX_SAFE_INTEGER) - (b.startsAt?.getTime() ?? Number.MAX_SAFE_INTEGER),
  ).slice(0, 10).flatMap((item) => {
    const rows: Array<Array<{ text: string; url?: string; web_app?: { url: string } }>> = [];
    const title = Array.from(item.eventTitle).slice(0, 38).join("");
    if (item.eventPath?.startsWith("/") && !item.eventPath.startsWith("//") && !item.eventPath.includes("\\")) {
      rows.push([createTelegramLinkButton(
        `Подробнее: ${title}`, new URL(item.eventPath, baseUrl).toString(), baseUrl,
        "browser", "notification_plan_tomorrow_digest",
      )]);
    }
    const address = item.address?.trim() ? formatDigestAddress(item) : "";
    if (address) {
      const maps = new URL("https://www.google.com/maps/search/");
      maps.searchParams.set("api", "1");
      maps.searchParams.set("query", address);
      rows.push([{ text: `📍 ${Array.from(address).slice(0, 60).join("")}`, url: maps.toString() }]);
    }
    return rows;
  });
}
