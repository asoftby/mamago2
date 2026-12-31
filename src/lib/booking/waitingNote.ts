import { pluralRu } from "@/lib/text/pluralRu";

const day = (value: string | Date) => new Date(value).toLocaleDateString("en-CA", { timeZone: "Europe/Minsk" });

/** Подсказка админу по неподтверждённой заявке: сколько ждёт и не прошла ли дата записи. */
export function waitingNote(createdAt: string, bookingDate: string | null, now = new Date()) {
  const days = Math.round((Date.parse(day(now)) - Date.parse(day(createdAt))) / 86_400_000);
  const waits = days < 1 ? "Ждёт с сегодняшнего дня" : `Ждёт ${days} ${pluralRu(days, "день", "дня", "дней")}`;
  return bookingDate && day(bookingDate) < day(now) ? `${waits} · дата записи прошла` : waits;
}
