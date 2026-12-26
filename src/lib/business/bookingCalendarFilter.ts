import type { BookingStatus } from "@prisma/client";

/** «day» — записи выбранного дня; остальное показывает заявки за все даты. */
export type CalendarFilter = "day" | "all" | "new" | "confirmed" | "completed" | "cancelled" | "expired" | "undated";
export type CalendarSort = "newest" | "oldest";

export const CALENDAR_FILTERS: ReadonlyArray<{ value: CalendarFilter; label: string }> = [
  { value: "day", label: "За день" },
  { value: "all", label: "Все" },
  { value: "new", label: "Ждут ответа" },
  { value: "confirmed", label: "Подтверждённые" },
  { value: "completed", label: "Завершённые" },
  { value: "cancelled", label: "Отменённые" },
  { value: "expired", label: "Истёкшие" },
  { value: "undated", label: "Без даты" },
];

const STATUSES: Partial<Record<CalendarFilter, readonly BookingStatus[]>> = {
  new: ["NEW"],
  confirmed: ["CONFIRMED"],
  completed: ["COMPLETED"],
  // Для кабинета отказ бизнеса и отмена семьёй — один исход.
  cancelled: ["REJECTED", "CANCELLED"],
  expired: ["EXPIRED"],
};

type Row = {
  status: BookingStatus;
  createdAt: string;
  requestedDate?: string | null;
  campShiftDateFrom?: string | null;
  session?: { startsAt: string } | null;
};

export const bookingDate = (row: Row) => row.session?.startsAt ?? row.requestedDate ?? row.campShiftDateFrom ?? null;

/** Понимает и старые ссылки вида ?status=NEW, ?status=REJECTED. */
export function parseCalendarFilter(value: string | null): CalendarFilter {
  const key = value?.toLowerCase();
  if (key === "rejected") return "cancelled";
  return CALENDAR_FILTERS.find((item) => item.value === key)?.value ?? "day";
}

export function matchesCalendarFilter(row: Row, filter: CalendarFilter): boolean {
  if (filter === "undated") return bookingDate(row) === null;
  return STATUSES[filter]?.includes(row.status) ?? true;
}

/** Заявки по дате визита; у заявок без даты — по дню получения. */
export function filterCalendarBookings<T extends Row>(rows: T[], filter: CalendarFilter, sort: CalendarSort): T[] {
  const time = (row: T) => new Date(bookingDate(row) ?? row.createdAt).getTime();
  const direction = sort === "newest" ? -1 : 1;
  return rows.filter((row) => matchesCalendarFilter(row, filter)).sort((a, b) => direction * (time(a) - time(b)));
}
