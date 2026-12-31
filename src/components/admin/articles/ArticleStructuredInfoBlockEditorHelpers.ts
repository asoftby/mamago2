import { z } from "zod";
import type { SharedContactsData } from "@/domain/contacts/structuredContacts";
import { formatSharedPrice, type SharedPriceData } from "@/domain/pricing/structuredPrice";
import { withHttps } from "@/lib/utils/withHttps";
import type { SharedOpeningHoursData } from "@/domain/opening-hours/structuredOpeningHours";

export function contactsDraftFieldErrors(value: SharedContactsData) {
  return {
    phones: value.phones.map((phone) =>
      !phone.value.trim() && Boolean(phone.label?.trim()) ? "Укажите номер телефона" : null,
    ),
    socials: value.socials.map((social) =>
      social.url.trim() && !z.url().safeParse(social.url.trim()).success
        ? "Введите полную ссылку, например https://instagram.com/..."
        : null,
    ),
    email:
      value.email?.trim() && !z.email().safeParse(value.email.trim()).success
        ? "Введите корректный email"
        : undefined,
    website:
      value.website?.trim() && !z.url().safeParse(value.website.trim()).success
        ? "Введите корректный адрес сайта"
        : undefined,
  };
}

export function priceForMode(value: SharedPriceData, mode: SharedPriceData["mode"]): SharedPriceData {
  const base = { ...value, mode };
  if (mode === "FREE") return { ...base, min: 0, max: 0 };
  if (mode === "EXACT") return { ...base, min: value.min ?? 0, max: value.min ?? 0 };
  if (mode === "FROM") return { ...base, min: value.min ?? 0, max: null };
  if (mode === "RANGE") return { ...base, min: value.min ?? 0, max: value.max ?? value.min ?? 0 };
  return { ...base, min: null, max: null };
}

export function updateExceptionInterval(
  data: SharedOpeningHoursData,
  exceptionIndex: number,
  intervalIndex: number,
  patch: Partial<{ startTime: string; endTime: string }>,
): SharedOpeningHoursData {
  return {
    ...data,
    exceptions: data.exceptions.map((item, i) =>
      i === exceptionIndex
        ? {
            ...item,
            intervals: item.intervals.map((interval, j) =>
              j === intervalIndex ? { ...interval, ...patch } : interval,
            ),
          }
        : item,
    ),
  };
}

export function addExceptionInterval(
  data: SharedOpeningHoursData,
  exceptionIndex: number,
): SharedOpeningHoursData {
  return {
    ...data,
    exceptions: data.exceptions.map((item, i) =>
      i === exceptionIndex
        ? { ...item, intervals: [...item.intervals, { startTime: "09:00", endTime: "18:00" }] }
        : item,
    ),
  };
}

export function removeExceptionInterval(
  data: SharedOpeningHoursData,
  exceptionIndex: number,
  intervalIndex: number,
): SharedOpeningHoursData {
  return {
    ...data,
    exceptions: data.exceptions.map((item, i) =>
      i === exceptionIndex
        ? { ...item, intervals: item.intervals.filter((_, j) => j !== intervalIndex) }
        : item,
    ),
  };
}

const SOCIAL_HOSTS: ReadonlyArray<[SharedContactsData["socials"][number]["kind"], RegExp]> = [
  ["instagram", /(^|\.)instagram\.com$/],
  ["telegram", /(^|\.)(t\.me|telegram\.me)$/],
  ["vk", /(^|\.)(vk\.com|vk\.ru)$/],
  ["tiktok", /(^|\.)tiktok\.com$/],
  ["youtube", /(^|\.)(youtube\.com|youtu\.be)$/],
];

export function socialKindFromUrl(raw: string): SharedContactsData["socials"][number]["kind"] {
  try {
    const host = new URL(withHttps(raw)).hostname.toLowerCase();
    return SOCIAL_HOSTS.find(([, pattern]) => pattern.test(host))?.[0] ?? "other";
  } catch {
    return "other";
  }
}

function plural(count: number, one: string, few: string, many: string): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  const word = mod10 === 1 && mod100 !== 11 ? one : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14) ? few : many;
  return `${count} ${word}`;
}

export function locationsSummary(locations: ReadonlyArray<{ address?: string; label?: string }>): string {
  if (locations.length === 0) return "";
  if (locations.length > 1) return plural(locations.length, "адрес", "адреса", "адресов");
  return locations[0].address || locations[0].label || "1 адрес";
}

export function contactsSummary(value: SharedContactsData): string {
  return [
    value.phones.length ? plural(value.phones.length, "телефон", "телефона", "телефонов") : "",
    value.email ? "почта" : "",
    value.website ? "сайт" : "",
    value.socials.length ? plural(value.socials.length, "соцсеть", "соцсети", "соцсетей") : "",
  ].filter(Boolean).join(", ");
}

export function priceSummary(value: SharedPriceData | undefined): string {
  if (!value) return "";
  if (value.items.length) return plural(value.items.length, "вариант", "варианта", "вариантов");
  return formatSharedPrice(value) || (value.note.trim() ? "Есть примечание" : "");
}

export function hoursSummary(value: SharedOpeningHoursData | undefined): string {
  if (!value) return "";
  if (value.mode === "ALWAYS_OPEN") return "Круглосуточно";
  if (value.mode === "BY_APPOINTMENT") return "По записи";
  if (value.mode === "TEMPORARILY_CLOSED") return "Временно закрыто";
  const open = value.rules.filter((rule) => rule.isOpen).length;
  if (open) return `Открыто: ${plural(open, "день", "дня", "дней")} в неделю`;
  return value.exceptions.length ? "Только особые даты" : "";
}
