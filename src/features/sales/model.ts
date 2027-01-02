import { addDaysLocal, getLocalDateKey } from "@/lib/date/localDateKey";
import { normalizePhoneToE164 } from "@/lib/phone/e164";
import { adminPath } from "@/lib/routing/surface";

/** Словари раздела «Продажи»: одни и те же подписи на сервере и в интерфейсе. */
export const SALES_STAGES = ["FIRST_CONTACT", "CONTACTED", "OFFER_SENT", "PAYMENT_PENDING", "WON", "LOST"] as const;
export type SalesStage = (typeof SALES_STAGES)[number];
export const SALES_STAGE_LABELS: Record<SalesStage, string> = {
  FIRST_CONTACT: "Новый",
  CONTACTED: "Связались",
  OFFER_SENT: "Предложение",
  PAYMENT_PENDING: "Ждём оплату",
  WON: "Оплатил",
  LOST: "Отказ",
};

export const CONTACT_TYPES = ["CALL", "MESSAGE", "MEETING", "NOTE"] as const;
export type ContactType = (typeof CONTACT_TYPES)[number];
export const CONTACT_TYPE_LABELS: Record<ContactType, string> = {
  CALL: "Звонок", MESSAGE: "Сообщение", MEETING: "Встреча", NOTE: "Заметка",
};

export const CHANNELS = ["TELEGRAM", "VIBER", "EMAIL", "INSTAGRAM", "SMS"] as const;
export const CHANNEL_LABELS: Record<(typeof CHANNELS)[number], string> = {
  TELEGRAM: "Telegram", VIBER: "Viber", EMAIL: "Почта", INSTAGRAM: "Instagram", SMS: "SMS",
};

export const DIRECTIONS = ["OUTBOUND", "INBOUND"] as const;
export const DIRECTION_LABELS: Record<(typeof DIRECTIONS)[number], string> = { OUTBOUND: "Мы", INBOUND: "Клиент" };

export const OUTCOMES = ["AGREED", "THINKING", "NO_ANSWER", "REFUSED"] as const;
export const OUTCOME_LABELS: Record<(typeof OUTCOMES)[number], string> = {
  AGREED: "Договорились", THINKING: "Думает", NO_ANSWER: "Не ответил", REFUSED: "Отказ",
};

export const LOST_REASONS = ["EXPENSIVE", "NOT_NEEDED", "OFF_SEASON", "OTHER_PLATFORM", "OTHER"] as const;
export const LOST_REASON_LABELS: Record<(typeof LOST_REASONS)[number], string> = {
  EXPENSIVE: "Дорого", NOT_NEEDED: "Не нужно", OFF_SEASON: "Не сезон", OTHER_PLATFORM: "Есть другая площадка", OTHER: "Другое",
};

export const LEAD_SOURCES = ["Instagram", "Рекомендация", "Поиск", "Мероприятие"] as const;
export const CATALOG_SOURCE = "Каталог mamaGo";
export const ARTICLE_SOURCE = "Статья mamaGo";

/** Где клиент сейчас на пути «письмо → страница под управлением → PRO». Считается из данных, не хранится. */
export const OFFER_STATUSES = ["need", "nocontact", "wait", "talk", "claim", "own", "pro", "lost", "mute"] as const;
export type OfferStatus = (typeof OFFER_STATUSES)[number];
export const OFFER_STATUS_LABELS: Record<OfferStatus, string> = {
  need: "Нужно предложение", nocontact: "Нет контакта", wait: "Ждём ответ", talk: "Общаемся", claim: "Запросил доступ",
  own: "Управляет сам", pro: "На PRO", lost: "Отказ", mute: "Не беспокоить",
};

export const CLIENT_LIST_FILTERS = ["need", "unset", "wait", "claim", "own", "pro", "silent", "all"] as const;
export type ClientListFilter = (typeof CLIENT_LIST_FILTERS)[number];
export const CLIENT_LIST_FILTER_LABELS: Record<ClientListFilter, string> = {
  need: "Нужно предложение", unset: "Не выбрано", wait: "Ждём ответ", claim: "Запросили доступ", own: "Управляют сами",
  pro: "На PRO", silent: "Без контакта 30 дней", all: "Все",
};

/** Клиент в базе продаж: зарегистрированный бизнес (b-…) или тот, кого ещё нет на сайте (l-…). */
export type StoredRef = { kind: "business" | "lead"; id: string };
/** Ещё и место каталога (p-…), с которым пока не общались: в продажи оно попадает с первой записью. */
export type ClientRef = StoredRef | { kind: "place"; id: string };
const KEY_KINDS = { b: "business", l: "lead", p: "place" } as const;
export function clientKey(ref: ClientRef): string {
  return `${ref.kind[0]}-${ref.id}`;
}
export function parseClientKey(key: string): ClientRef | null {
  const match = /^([blp])-([a-z0-9]{8,40})$/i.exec(key);
  return match ? { kind: KEY_KINDS[match[1]!.toLowerCase() as keyof typeof KEY_KINDS], id: match[2]! } : null;
}
export const salesPath = (path = "") => adminPath(`/sales${path}`);
export const clientPath = (ref: ClientRef) => salesPath(`/${clientKey(ref)}`);

/** Одно поле «телефон, почта или аккаунт»: раскладываем по смыслу, чтобы искать дубли. */
export function parseContactValue(raw: string): { phoneE164: string | null; email: string | null; handle: string | null } | null {
  const value = raw.trim();
  if (!value || value.length > 200) return null;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return { phoneE164: null, email: value.toLowerCase(), handle: null };
  if (!/[a-zа-яё@]/i.test(value)) {
    const phoneE164 = normalizePhoneToE164(value);
    return phoneE164 ? { phoneE164, email: null, handle: null } : null;
  }
  return { phoneE164: null, email: null, handle: value };
}

/** «сегодня», «вчера», «6 января» по Минску; другой год пишем полностью. */
export function salesDay(value: string | Date, now = new Date()): string {
  const date = new Date(value);
  const key = getLocalDateKey(date);
  const today = getLocalDateKey(now);
  if (key === today) return "сегодня";
  if (key === addDaysLocal(today, 1)) return "завтра";
  if (key === addDaysLocal(today, -1)) return "вчера";
  return date.toLocaleDateString("ru-RU", {
    timeZone: "Europe/Minsk", day: "numeric", month: "long",
    ...(key.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }),
  });
}

export function salesTime(value: string | Date): string {
  return new Date(value).toLocaleTimeString("ru-RU", { timeZone: "Europe/Minsk", hour: "2-digit", minute: "2-digit" });
}

/** Момент в виде «YYYY-MM-DDTHH:mm» по Минску — формат поля даты. */
export function toMinskInput(value: string | Date): string {
  return `${getLocalDateKey(new Date(value))}T${salesTime(value)}`;
}

export const isLate = (value: string | Date | null, now = new Date()) =>
  value != null && getLocalDateKey(new Date(value)) < getLocalDateKey(now);
