"use client";

import { useState } from "react";
import { AccountPage } from "@/components/account/AccountPage";
import { PlanTabs } from "@/components/account/PlanTabs";
import { FilterButton, FilterSheet, filterChipClass } from "@/components/shared/ListFilter";
import { ChevronDownIcon, NoteEditIcon } from "@/components/icons/solar";
import type { ParentBookingsResult, ParentBookingItem } from "@/server/services/booking/parentBookings.service";
import { BookingRecordCard } from "./components/BookingRecordCard";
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

/** «Мои записи»: что впереди, где спросить отзыв и свёрнутый архив. */
export function ParentBookingsClient({ bookings }: Props) {
  const { active, completed, cancelled } = bookings;
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["value"]>("all");
  const [filterOpen, setFilterOpen] = useState(false);
  const toRate = completed.filter((b) => !b.hasFeedback);
  const archive = [...completed.filter((b) => b.hasFeedback), ...cancelled];
  const empty = active.length + completed.length + cancelled.length === 0;

  return (
    <AccountPage heading={<PlanTabs current="bookings" />} className="max-w-xl px-6 py-3 sm:px-6 lg:px-6 lg:py-10"
      actions={empty ? null : <FilterButton label="Отбор записей" active={filter !== "all"} onClick={() => setFilterOpen(true)} />}>
      {empty ? (
        <div className="flex flex-col items-center px-2 py-10 text-center">
          <span className="flex h-20 w-20 items-center justify-center rounded-full bg-[#F6F1E9] text-[#141210]">
            <NoteEditIcon className="h-9 w-9" />
          </span>
          <h2 className="mt-5 text-[21px] font-semibold text-[#141210]">Здесь будут ваши записи</h2>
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
          {bookings[filter].length ? <Cards items={bookings[filter]} /> : <p className="py-4 text-[16px] text-[#6F675F]">Таких записей нет.</p>}
        </>
      ) : (
        <>
          {active.length ? <><h2 className={TITLE}>Скоро</h2><Cards items={active} /></> : null}
          {toRate.length ? <><h2 className={TITLE}>Как сходили?</h2><Cards items={toRate} /></> : null}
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
      <FilterSheet open={filterOpen} onOpenChange={setFilterOpen}>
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
