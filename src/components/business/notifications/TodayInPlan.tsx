import Link from "next/link";
import { BellIcon, CalendarIcon } from "@/components/icons/solar";
import { markTodaySeen } from "@/features/my-plan/hooks/useTodaySeen";
import type { TodayEntry } from "@/features/my-plan/lib/todayPlan";
import { MY_PLAN_FULL_PAGE_HREF } from "@/features/my-plan/lib/upcomingPlanItems";
import { NOTIFICATION_ROW, NOTIFICATION_TILE, NotificationRowContent } from "./NotificationListItem";
import { NotificationMessageBody } from "./NotificationMessageBody";

/** Сегодняшние дела со временем — прямо из плана, отдельных уведомлений не создаётся. */
export function TodayInPlan({ entries, seen, onOpen }: { entries: TodayEntry[]; seen: ReadonlySet<string>; onOpen: () => void }) {
  return (
    <section aria-label="Сегодня в плане">
      {entries.map((entry) => (
        <Link key={entry.id} href={MY_PLAN_FULL_PAGE_HREF} onClick={() => { markTodaySeen([entry.id]); onOpen(); }}
          className={`${NOTIFICATION_ROW} block outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand`}>
          <NotificationRowContent
            title={entry.title}
            dot={seen.has(entry.id) ? undefined : "bg-brand"}
            tile={<>
              {entry.cover ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={entry.cover} alt="" className="block h-14 w-14 rounded-[18px] bg-[#F6F1E9] object-cover" />
              ) : (
                <span className={`${NOTIFICATION_TILE} bg-[#F6F1E9] text-[#141210]`}>
                  <CalendarIcon className="h-[26px] w-[26px]" />
                </span>
              )}
              <span aria-hidden className="absolute -bottom-[5px] -right-[5px] flex h-[26px] w-[26px] items-center justify-center rounded-full border-2 border-white bg-[#141210] text-white">
                <BellIcon className="h-[13px] w-[13px]" />
              </span>
            </>}
          >
            <NotificationMessageBody body={`Сегодня в ${entry.time}`} type="REMINDER" />
          </NotificationRowContent>
        </Link>
      ))}
    </section>
  );
}
