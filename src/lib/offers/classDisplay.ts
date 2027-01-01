/** Подписи занятия для карточки и мастера. Чистые функции без Prisma и React. */
import { getAgeLabel } from "@/lib/config/ages";
import { formatPrice, formatPriceFrom } from "@/lib/formatters/format-price";
import type { ClassTariffKind } from "./offerClassSchedule";

const DAY_LABELS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

export function pluralRu(count: number, one: string, few: string, many: string): string {
  const tens = count % 100;
  const units = count % 10;
  const word = units === 1 && tens !== 11 ? one : units >= 2 && units <= 4 && (tens < 10 || tens >= 20) ? few : many;
  return `${count} ${word}`;
}

/** «2 года 5 месяцев»; пусто, если стаж не указан. */
export function formatExperience(months: number | null | undefined): string {
  if (!months || months < 1) return "";
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return [
    years ? pluralRu(years, "год", "года", "лет") : "",
    rest ? pluralRu(rest, "месяц", "месяца", "месяцев") : "",
  ].filter(Boolean).join(" ");
}

export function teacherInitials(name: string): string {
  return name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}

export function formatClassDays(days: readonly number[]): string {
  return [...new Set(days)].sort((a, b) => a - b).map((day) => DAY_LABELS[day - 1]).filter(Boolean).join(", ");
}

export function formatClassAges(ageGroups: readonly string[]): string {
  // Общая подпись «#nokids» хороша для событий, а в строке «Возраст» непонятна.
  return ageGroups.map((value) => value === "18+" ? "18+" : getAgeLabel(value)).join(", ");
}

type TariffView = {
  kind?: ClassTariffKind | null;
  title: string;
  price: string;
  periodDays?: number | null;
  visitsCount?: number | null;
};

export function tariffPriceNumber(price: string): number | null {
  const value = price.trim().replace(",", ".");
  return /^\d+(?:\.\d{1,2})?$/.test(value) ? Number(value) : null;
}

/** «Абонемент: 8 занятий, 30 дней». У старых тарифов без вида остаётся их название. */
export function classTariffLabel(tariff: TariffView): string {
  const title = tariff.title.trim();
  if (tariff.kind !== "PASS") return title;
  const details = [
    tariff.visitsCount ? pluralRu(tariff.visitsCount, "занятие", "занятия", "занятий") : "",
    tariff.periodDays ? pluralRu(tariff.periodDays, "день", "дня", "дней") : "",
  ].filter(Boolean).join(", ");
  return details ? `${title || "Абонемент"}: ${details}` : title;
}

export const isFreeTrial = (tariff: TariffView) => tariff.kind === "TRIAL" && tariffPriceNumber(tariff.price) === 0;

/** За что цена «от N»: подпись тарифа ровно с этой суммой. Совпадения нет — подписи нет. */
export function classPriceCaption(tariffs: readonly { price: string; label: string }[], amount: string): string {
  const price = tariffPriceNumber(amount.replace(/\s/g, ""));
  if (!price) return "";
  return tariffs.find((item) => tariffPriceNumber(item.price) === price)?.label ?? "";
}

/** Цена группы или предложения: пробное занятие не занижает «от», если есть платные тарифы. */
export function classPriceFrom(tariffs: readonly TariffView[]): string {
  const prices = tariffs.flatMap((tariff) => {
    const price = tariffPriceNumber(tariff.price);
    return price === null ? [] : [price];
  });
  if (prices.length === 0) return "";
  const paid = prices.filter((price) => price > 0);
  if (paid.length === 0) return formatPrice(0);
  return paid.length === 1 && prices.length === 1 ? formatPrice(paid[0]) : formatPriceFrom(Math.min(...paid));
}
