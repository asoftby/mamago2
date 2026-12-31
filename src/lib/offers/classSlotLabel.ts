import type { ClassSlot } from "./classUpcoming";

const WEEKDAYS = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
const MONTHS = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];

/** «Вт, 5 янв» — из ключа даты, без зависимости от часового пояса устройства. */
export function classSlotDayLabel(dateKey: string): string {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  return `${WEEKDAYS[date.getUTCDay()]}, ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
}

export const classSlotKey = (slot: ClassSlot) => `${slot.date} ${slot.time}`;

/** Начало занятия по минскому времени (UTC+3 круглый год). */
export const classSlotStart = (slot: ClassSlot) => `${slot.date}T${slot.time}:00+03:00`;
