import { BookingStatus } from "@prisma/client";
import { formatRuShortDayMonth } from "@/lib/formatters/date";
import type { ParentBookingItem } from "@/server/services/booking/parentBookings.service";

export type StatusTone = {
  label: string;
  color: string;
  background: string;
};

/** Статус брони → подпись и цвета метки. */
export const STATUS_TONE: Record<BookingStatus, StatusTone> = {
  NEW: { label: "Ожидает подтверждения", color: "#8a4b00", background: "#FFF0D9" },
  CONFIRMED: { label: "Подтверждено", color: "#1b7a50", background: "#E1F3EA" },
  COMPLETED: { label: "Завершено", color: "#5c544b", background: "#F0ECE5" },
  EXPIRED: { label: "Организатор не ответил", color: "#5c544b", background: "#F0ECE5" },
  REJECTED: { label: "Отклонена", color: "#b42318", background: "#FDE7E5" },
  CANCELLED: { label: "Отменена", color: "#5c544b", background: "#F0ECE5" },
};

/** Основная дата брони: запрошенная дата, начало смены лагеря, иначе дата события. */
export function bookingDateISO(b: ParentBookingItem): string | null {
  return b.requestedDate ?? b.campShiftDateFrom ?? b.eventDate ?? null;
}

/** «заявка от 12 июн.» — когда оставлена заявка. */
export function createdAtLabel(createdAt: string): string {
  const label = formatRuShortDayMonth(createdAt);
  return label ? `заявка от ${label}` : "";
}

/** «Чт, 24 дек, 17:00»; без единой даты — расписание или «по согласованию». */
export function whenLabel(b: ParentBookingItem): string {
  const time = b.requestedTime ?? b.display.subtitle ?? null;
  const iso = bookingDateISO(b);
  const date = iso
    ? new Intl.DateTimeFormat("ru-RU", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/Minsk" })
        .format(new Date(iso)).replace(/\./g, "").replace(/^./, (c) => c.toUpperCase())
    : "Дата по согласованию";
  return [date, time].filter(Boolean).join(", ");
}

/** Цена, выбранная при записи (не сегодняшняя цена предложения). */
export function priceLabel(b: ParentBookingItem): string | null {
  if (!b.bookingPrice) return null;
  if (b.bookingPrice.status === "QUOTE_REQUIRED") return "Цена по запросу";
  return b.bookingPrice.totalByn ? `${b.bookingPrice.totalByn} BYN` : null;
}

/** Информация о ребёнке: «Степан, 5 лет». */
export function childLabel(b: ParentBookingItem): string | null {
  const parts = [
    b.childName,
    b.childAge != null ? `${b.childAge} лет` : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : null;
}
