"use client";

import { PLAN_EMPTY_TEXT } from "@/features/my-plan/lib/planStatus";
import { SECTION_TITLE_CLASS } from "@/features/city-home/components/HomeHeading";
import { cn } from "@/lib/utils";
import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuthMe } from "@/features/birthday/builder/hooks/useAuthMe";
import { Container } from "@/components/ui/Container";
import { PlanCalendar } from "@/features/plan-calendar";
import { buildAuthUrl } from "@/lib/auth/redirectTo";
import { publicActivityPath } from "@/lib/business/eventPublicLink";
import { todayKey } from "@/lib/date/dateKey";
import { GUEST_PLAN_EVENT, readGuestPlan, removeFromGuestPlan } from "@/lib/my-plan/guestPlan";
import type { SerializedPlanItem } from "./PlanPageClient";
import { GuestDayScenario } from "./PlanDayScenario";
import { appear, PlanPreview } from "./PlanPreview";
import { DayHeading, TimelineRow } from "./PlanTimeline";
import { sortUpcoming } from "./PlanUpcoming";

/** «Мой план» без регистрации: записи этого браузера, те же календарь и карточка «Дальше». */
export function GuestPlan() {
  const router = useRouter();
  const { isAuthenticated } = useAuthMe();
  const [items, setItems] = useState<SerializedPlanItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  // Пока день не выбран, открываем ближайший с планами.
  const [pickedDate, setSelectedDate] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const entries = readGuestPlan();
      const response = await fetch("/api/plan/guest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entries }),
      });
      if (!response.ok) throw new Error("guest_plan_failed");
      const { items: loaded } = (await response.json()) as { items: SerializedPlanItem[] };
      setItems(sortUpcoming(loaded));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
    window.addEventListener(GUEST_PLAN_EVENT, load);
    return () => window.removeEventListener(GUEST_PLAN_EVENT, load);
  }, [load]);

  // Вошли, не уходя со страницы: сервер отдаст обычный план.
  useEffect(() => {
    if (isAuthenticated) router.refresh();
  }, [isAuthenticated, router]);

  const selectedDate = pickedDate ?? items?.[0]?.date ?? todayKey();
  const markers = Object.fromEntries((items ?? []).map((item) => [item.date, ["family"]]));

  return (
    <div className="min-h-screen bg-white">
      <Container className="pb-10 pt-2 max-lg:px-6 lg:pt-4">
        <div className="flex max-w-[716px] flex-col gap-4">
          <h1 className={cn(SECTION_TITLE_CLASS, "mb-2 lg:mb-0")}>Мой план</h1>

          {items && items.length > 0 ? (
            <div className="flex items-center justify-between gap-3 rounded-[18px] bg-[#F6F1E9] py-2 pl-4 pr-2">
              <span className="text-[15px] leading-snug text-[#5C544B]">План только на этом устройстве</span>
              <Link href={buildAuthUrl({ mode: "register", redirectTo: "/me/plan" })} className="flex h-11 shrink-0 items-center rounded-full bg-primary px-4 text-[15px] font-semibold text-white">
                Сохранить
              </Link>
            </div>
          ) : null}

          {failed ? (
            <button type="button" onClick={() => void load()} className="min-h-11 text-left text-[17px] text-[#5C544B]">
              Не удалось загрузить план. Повторить
            </button>
          ) : items === null ? (
            <span role="status" className="text-sm text-neutral-500">Загрузка…</span>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-start gap-5">
              <p className="m-0 text-[17px] leading-relaxed text-[#5C544B]">Нажмите на сердце у события и выберите день — план соберётся сам.</p>
              <GuestDayScenario />
              <PlanPreview />
              <div className="flex w-full flex-col items-center gap-1">
                <Link href="/minsk/events" style={appear(1).style} className={`flex h-12 w-full items-center justify-center rounded-full bg-primary text-[16px] font-semibold text-white ${appear(1).className}`}>Выбрать событие</Link>
                <Link href={buildAuthUrl({ redirectTo: "/me/plan" })} style={appear(2).style} className={`flex min-h-11 items-center text-[15px] text-[#5C544B] ${appear(2).className}`}>
                  Уже есть аккаунт?&nbsp;<span className="font-semibold text-[#141210]">Войти</span>
                </Link>
              </div>
            </div>
          ) : (
            <>
              <PlanCalendar value={selectedDate} onChange={setSelectedDate} variant="page" dayMarkers={markers} />
              {[selectedDate, ...new Set(items.map((item) => item.date).filter((date) => date > selectedDate))].map((date) => (
                <GuestDay key={date} date={date} items={items.filter((item) => item.date === date)} />
              ))}
              <GuestDayScenario />
            </>
          )}
        </div>
      </Container>
    </div>
  );
}

function GuestDay({ date, items }: { date: string; items: SerializedPlanItem[] }) {
  return (
    <section>
      <DayHeading date={date} />
      {items.length === 0 ? <p className={PLAN_EMPTY_TEXT}>На этот день планов нет.</p> : null}
      {items.map((item, index) => {
        const activity = item.activity!;
        const time = item.startsAt ? new Date(item.startsAt).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" }) : null;
        const address = activity.venueAddress || activity.venueName;
        return (
          <TimelineRow key={item.id} time={time} last={index === items.length - 1}>
            <Link href={publicActivityPath(activity.id, "minsk", activity.slug)} className="line-clamp-2 text-[17px] font-semibold leading-6 text-[#141210]">
              {activity.title}
            </Link>
            {address ? <span className="text-sm leading-snug text-[#5C544B]">{address}</span> : null}
            <button type="button" onClick={() => removeFromGuestPlan(activity.id)} className="min-h-9 text-[13px] font-medium text-[#8A8178]">
              Убрать
            </button>
          </TimelineRow>
        );
      })}
    </section>
  );
}
