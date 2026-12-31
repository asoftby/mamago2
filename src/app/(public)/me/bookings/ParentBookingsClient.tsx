"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PlanFeedbackCard } from "@/features/my-plan/components/v3/PlanFeedbackCard";
import { MY_PLAN_V3_TOKENS } from "@/features/my-plan/components/v3/myPlanV3Tokens";
import { fetchPlanExperienceFeed, type PlanExperienceFeed } from "@/features/my-plan/components/v3/planExperienceApi";
import { todayKey } from "@/lib/date/dateKey";
import { AccountPage } from "@/components/account/AccountPage";
import { PlanTabs } from "@/components/account/PlanTabs";
import { FilterButton, FilterSheet, filterChipClass } from "@/components/shared/ListFilter";
import { ChevronDownIcon, NoteEditIcon } from "@/components/icons/solar";
import type { ParentBookingsResult, ParentBookingItem } from "@/server/services/booking/parentBookings.service";
import { BookingRecordCard } from "./components/BookingRecordCard";
import { isPastBooking } from "./components/bookingRecord";
import { BookingEmptyStateActions } from "./BookingEmptyStateActions";

interface Props {
  bookings: ParentBookingsResult;
}

const TITLE = "mb-1 mt-5 text-[21px] font-semibold tracking-tight text-[#141210]";

const FILTERS = [
  { value: "all", label: "Все" },
  { value: "active", label: "Активные" },
  { value: "completed", label: "Завершённые" },
  { value: "cancelled", label: "Отменённые" },
] as const;

function Cards({ items }: { items: ParentBookingItem[] }) {
  return items.map((booking) => <BookingRecordCard key={booking.id} booking={booking} />);
}

/** Та же лента «Как вам …?», что в «Моём плане»: визиты из плана и завершённые записи. */
function RateStrip({ completed }: { completed: ParentBookingItem[] }) {
  const router = useRouter();
  const [feed, setFeed] = useState<PlanExperienceFeed | null>(null);
  const reload = useCallback(() => { void fetchPlanExperienceFeed().then(setFeed); }, []);
  useEffect(reload, [reload]);
  const bookings = completed.filter((booking) => !booking.hasFeedback).map((booking) => ({
    id: booking.id,
    title: booking.offer?.title ?? booking.activity?.title ?? booking.place?.title ?? booking.businessName ?? "занятие",
    date: (booking.requestedDate ?? booking.eventDate ?? booking.completedAt ?? booking.createdAt).slice(0, 10),
    imageUrl: booking.coverImageUrl,
  }));
  return (
    <div style={MY_PLAN_V3_TOKENS} className="mt-4 min-w-0 empty:hidden">
      <PlanFeedbackCard feed={feed} bookings={bookings} todayIso={todayKey()}
        onChanged={() => { reload(); router.refresh(); }} onOpenVisits={() => router.push("/me/plan/history")} />
    </div>
  );
}

/** «Мои записи»: оценка прошедшего, что впереди и свёрнутый архив. */
export function ParentBookingsClient({ bookings }: Props) {
  const { active, completed, cancelled } = bookings;
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["value"]>("all");
  const [filterOpen, setFilterOpen] = useState(false);
  const upcoming = active.filter((booking) => !isPastBooking(booking));
  const past = [...active.filter((booking) => isPastBooking(booking)), ...completed];
  const archive = [...past, ...cancelled];
  const groups = { active: upcoming, completed: past, cancelled };
  const empty = active.length + completed.length + cancelled.length === 0;

  return (
    <AccountPage heading={<PlanTabs current="bookings" />} className="max-w-xl px-6 py-3 sm:px-6 lg:px-6 lg:py-10"
      actions={empty ? null : <FilterButton label="Отбор записей" active={filter !== "all"} onClick={() => setFilterOpen(true)} />}>
      {filter === "all" ? <RateStrip completed={completed} /> : null}
      {empty ? (
        <div className="flex flex-col items-center px-2 py-10 text-center">
          <span className="flex h-20 w-20 items-center justify-center rounded-full bg-[#F6F1E9] text-[#141210]">
            <NoteEditIcon className="h-9 w-9" />
          </span>
          <h2 className="t-section mt-5 text-[#141210]">Здесь будут ваши записи</h2>
          <p className="mt-2 text-[16px] text-[#5C544B]">О решении организатора придёт уведомление.</p>
          <div className="mt-6 flex w-full flex-col gap-2">
            <BookingEmptyStateActions
              classesButtonClassName="flex min-h-14 items-center justify-center rounded-full bg-[#F6F1E9] text-[16px] font-semibold text-[#141210]"
              kudaButtonClassName="flex min-h-14 items-center justify-center gap-2 rounded-full bg-[#EF8759] text-[16px] font-semibold text-white"
            />
          </div>
        </div>
      ) : filter !== "all" ? (
        <>
          <h2 className={TITLE}>{FILTERS.find((item) => item.value === filter)!.label}</h2>
          {groups[filter].length ? <Cards items={groups[filter]} /> : <p className="py-4 text-[16px] text-[#6F675F]">Таких записей нет.</p>}
        </>
      ) : (
        <>
          {upcoming.length ? <><h2 className={TITLE}>Скоро</h2><Cards items={upcoming} /></> : null}
          {archive.length ? (
            <div className="-mx-3 mt-4 rounded-3xl bg-[#FAFAFA] px-3">
              <button type="button" aria-expanded={archiveOpen} onClick={() => setArchiveOpen(!archiveOpen)}
                className="flex min-h-14 w-full items-center justify-between rounded-2xl text-[17px] font-medium text-[#5C544B] outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759]">
                Архив
                <span className="flex items-center gap-2 text-[15px]">
                  {archive.length}
                  <ChevronDownIcon className={`h-5 w-5 ${archiveOpen ? "rotate-180" : ""}`} />
                </span>
              </button>
              {archiveOpen ? <Cards items={archive} /> : null}
            </div>
          ) : null}
        </>
      )}
      <FilterSheet open={filterOpen} onOpenChange={setFilterOpen} title="Какие записи показать">
        <div role="group" aria-label="Какие записи" className="flex flex-wrap gap-2">
          {FILTERS.map(({ value, label }) => (
            <button key={value} type="button" aria-pressed={filter === value} className={filterChipClass(filter === value)}
              onClick={() => { setFilter(value); setFilterOpen(false); }}>
              {label}
            </button>
          ))}
        </div>
      </FilterSheet>
    </AccountPage>
  );
}
