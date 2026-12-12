/**
 * Pure model of the day-scenario draft screen (BACKLOG-230, PR 2): dates, windows, labels,
 * history and request building. No React, no I/O, so every rule here is unit-tested.
 */
import type { DraftItem, DraftRequest, DraftResponse } from "@/server/services/dayScenarioEngine/draft.service";

import { AGE_KEYS, getAgeShortLabel } from "@/lib/config/ages";
import { MAX_SCENARIO_DAYS, SCENARIO_DATE_HORIZON } from "@/lib/my-plan/scenarioLimits";

export type { DraftItem, DraftResponse };
export type ScenarioMode = "walk" | "car";
export type WhenChoice = "today" | "tomorrow" | "weekend" | "other";

const TZ = "Europe/Minsk";
const MINUTE_MS = 60_000;

// ---------- dates ----------

export function addDaysIso(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** 0 = Sunday ... 6 = Saturday, from a calendar date. */
export function weekdayOf(iso: string): number {
  return new Date(`${iso}T12:00:00Z`).getUTCDay();
}

export const isWeekendIso = (iso: string): boolean => weekdayOf(iso) === 0 || weekdayOf(iso) === 6;

/**
 * "Выходные": Saturday and Sunday of the weekend that is still ahead. On Saturday that is
 * today and tomorrow; on Sunday the day is mostly gone, so the next weekend.
 */
export function weekendDates(todayIso: string): [string, string] {
  const dow = weekdayOf(todayIso);
  const saturday = dow === 6 ? todayIso : addDaysIso(todayIso, (6 - dow + 7) % 7 || 7);
  return [saturday, addDaysIso(saturday, 1)];
}

/** The dates a "when" answer stands for (one day, or the two weekend days). */
export function datesForChoice(choice: WhenChoice, todayIso: string, otherIso: string | null, endIso: string | null = otherIso): string[] {
  if (choice === "today") return [todayIso];
  if (choice === "tomorrow") return [addDaysIso(todayIso, 1)];
  if (choice === "weekend") return weekendDates(todayIso);
  if (!otherIso || !endIso || !validCalendarDate(otherIso) || !validCalendarDate(endIso)) return [];
  const length = Math.round((Date.parse(endIso) - Date.parse(otherIso)) / 86_400_000) + 1;
  if (otherIso < todayIso || endIso > addDaysIso(todayIso, SCENARIO_DATE_HORIZON - 1) || length < 1 || length > MAX_SCENARIO_DAYS) return [];
  return Array.from({ length }, (_, i) => addDaysIso(otherIso, i));
}

/** Fixed day window from the "просто" mockup: weekdays 16-20, weekends 10-20. */
export function windowFor(iso: string): { dayStart: string; dayEnd: string } {
  return isWeekendIso(iso) ? { dayStart: "10:00", dayEnd: "20:00" } : { dayStart: "16:00", dayEnd: "20:00" };
}

const MONTHS_GEN = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const WEEKDAYS = ["Воскресенье", "Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота"];
const WEEKDAYS_SHORT = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];

/** "Суббота, 14 ноября". */
export function dayTitle(iso: string): string {
  const month = Number(iso.slice(5, 7)) - 1;
  return `${WEEKDAYS[weekdayOf(iso)]}, ${Number(iso.slice(8, 10))} ${MONTHS_GEN[month]}`;
}

/** Selected period under the calendar: «18 декабря», «18–20 декабря», «30 декабря – 2 января»; the year is added only when the years differ. */
export function periodLabel(fromIso: string, toIso: string): string {
  const part = (iso: string, withYear: boolean) =>
    `${Number(iso.slice(8, 10))} ${MONTHS_GEN[Number(iso.slice(5, 7)) - 1]}${withYear ? ` ${iso.slice(0, 4)}` : ""}`;
  if (fromIso === toIso) return part(fromIso, false);
  if (fromIso.slice(0, 7) === toIso.slice(0, 7)) return `${Number(fromIso.slice(8, 10))}–${part(toIso, false)}`;
  const years = fromIso.slice(0, 4) !== toIso.slice(0, 4);
  return `${part(fromIso, years)} – ${part(toIso, years)}`;
}

/** "Сб · 14 ноября" for the weekend tabs. */
export function dayTabLabel(iso: string): string {
  const month = Number(iso.slice(5, 7)) - 1;
  return `${WEEKDAYS_SHORT[weekdayOf(iso)]} · ${Number(iso.slice(8, 10))} ${MONTHS_GEN[month]}`;
}

/** Next `count` days from today (inclusive), for the "другой день" picker. */
export function upcomingDays(todayIso: string, count = 21): string[] {
  return Array.from({ length: count }, (_, i) => addDaysIso(todayIso, i));
}

function validCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T12:00:00Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

// ---------- ages ----------

/** The DB-backed age signal API supplies the label and ordering. Never remap one chip to several ranges. */
export type GuestAgeOption = { value: string; label: string; order: number; active: boolean };

export function parseGuestAgeOptions(raw: unknown): GuestAgeOption[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  return raw.filter((option): option is GuestAgeOption => {
    if (!option || typeof option !== "object" || option.active !== true ||
      typeof option.value !== "string" ||
      !AGE_KEYS.some(key => key === option.value) || typeof option.label !== "string" ||
      !option.label.trim() || !Number.isFinite(option.order) || seen.has(option.value)) return false;
    seen.add(option.value);
    return true;
  }).sort((a, b) => a.order - b.order || a.value.localeCompare(b.value));
}

/** All canonical age chips, including 18+, are independently selectable. */
export function toggleGuestAge(keys: readonly string[], value: string): string[] {
  if (keys.includes(value)) return keys.filter(key => key !== value);
  return [...keys, value];
}

export function guestAgeLabel(option: GuestAgeOption): string {
  if (option.value !== "18+") return option.label;
  const tag = getAgeShortLabel(option.value);
  return option.label.toLowerCase().includes(tag.toLowerCase()) ? option.label : `${tag} ${option.label}`;
}

export function rangesForAnswers(keys: readonly string[], options: readonly GuestAgeOption[]): string[] {
  return options.filter(option => keys.includes(option.value)).map(option => option.value);
}

// ---------- labels ----------

export function formatTime(iso: string): string {
  return new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TZ }).format(new Date(iso));
}

/** "на машине · 15 мин" / "пешком · 10 мин"; null without a leg. */
export function legLabel(travel: DraftItem["travel"]): string | null {
  if (!travel) return null;
  const minutes = Math.max(1, Math.round(travel.minutes));
  return `${travel.mode === "walk" ? "пешком" : "на машине"} · ${minutes} мин`;
}

/** Small notes under a point: what the parent should double-check. */
export function itemNotes(item: DraftItem): string[] {
  const notes: string[] = [];
  if (item.hoursUnconfirmed) notes.push("уточните часы работы");
  if (item.scheduleUnconfirmed) notes.push("время по расписанию — уточните у организатора");
  if (item.approximatePlace) notes.push("примерное место");
  if (item.far) notes.push("далеко — заменить?");
  return notes;
}

const PLACES = ["место", "места", "мест"];
export function pluralPlaces(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  const word = mod10 === 1 && mod100 !== 11 ? PLACES[0]! : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14) ? PLACES[1]! : PLACES[2]!;
  return `${n} ${word}`;
}

/** "3 места · с 10:30 до 17:40". */
export function summaryLine(items: readonly DraftItem[]): string {
  if (items.length === 0) return "";
  const sorted = [...items].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const n = items.length;
  const mod10 = n % 10, mod100 = n % 100;
  const label = mod10 === 1 && mod100 !== 11 ? "событие" : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14) ? "события" : "событий";
  const count = items.every(item => item.kind === "event") ? `${n} ${label}` : pluralPlaces(n);
  return `${count} · с ${formatTime(sorted[0]!.startsAt)} до ${formatTime(sorted[sorted.length - 1]!.endsAt)}`;
}

/** "от 12 BYN" / the free-text price of the card; null when the card carries none. */
export function priceLabel(card: DraftItem["card"]): string | null {
  if (card.priceText?.trim()) return card.priceText.trim();
  if (card.priceFrom == null) return null;
  return `${card.priceTo != null && card.priceTo !== card.priceFrom ? "от " : ""}${card.priceFrom} ${card.currency ?? "BYN"}`;
}

/** "Музей · 3+ · от 12 BYN" from whatever the card carries. */
export function metaLine(card: DraftItem["card"]): string {
  return [card.categoryName, card.ageLabel, priceLabel(card)].filter((part): part is string => Boolean(part)).join(" · ");
}

/** Calendar date (YYYY-MM-DD) of an instant in the Minsk time zone. */
export function isoDateOf(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: TZ }).format(new Date(iso));
}

/** "18:00–19:30". */
export function timeRange(startsAt: string, endsAt: string): string {
  return `${formatTime(startsAt)}–${formatTime(endsAt)}`;
}

/**
 * A swipe that goes "back" like on a phone: it starts at the left edge, travels right far enough and
 * stays mostly horizontal (a vertical scroll that starts near the edge must not count).
 */
export function isEdgeSwipeBack(start: { x: number; y: number }, end: { x: number; y: number }): boolean {
  const dx = end.x - start.x;
  const dy = Math.abs(end.y - start.y);
  return start.x <= 28 && dx >= 64 && dy <= 48 && dx >= dy * 1.5;
}

// ---------- draft state ----------

export type Draft = {
  items: DraftItem[];
  status: DraftResponse["status"];
  suggestMode: DraftResponse["suggestMode"];
  mode: ScenarioMode;
};

export const HISTORY_LIMIT = 5;

export type DraftHistory = {
  current: Draft | null;
  /** Newest first. "Вернуть прошлый" pops the head. */
  past: Draft[];
  /** Counter for "Другой вариант": variant k asks the engine for the k-th deterministic alternative. */
  variant: number;
  /** Every point this day has shown so far (any variant): seen filler places are not offered again. */
  shown: string[];
  /** The engine has no new variant: "Мы показали всё, что подходит". */
  exhausted: boolean;
};

export const emptyHistory = (): DraftHistory => ({ current: null, past: [], variant: 0, shown: [], exhausted: false });

const unionIds = (a: readonly string[], b: readonly string[]) => [...new Set([...a, ...b])];

/** A freshly computed draft becomes current; the previous one is kept for "Вернуть прошлый". */
export function pushDraft(history: DraftHistory, next: Draft, variant = history.variant): DraftHistory {
  const past = history.current && history.current.items.length > 0 ? [history.current, ...history.past].slice(0, HISTORY_LIMIT) : history.past;
  return { current: next, past, variant, shown: unionIds(history.shown, next.items.map((i) => i.activityId)), exhausted: false };
}

export const canGoBack = (history: DraftHistory): boolean => history.past.length > 0;

/** "Вернуть прошлый": no request, the previous draft simply comes back (what was shown stays shown). */
export function popDraft(history: DraftHistory): DraftHistory {
  const [previous, ...rest] = history.past;
  if (!previous) return history;
  return { ...history, current: previous, past: rest, exhausted: false };
}

/** The engine answered "nothing new": keep the draft on screen and say so. */
export function markExhausted(history: DraftHistory): DraftHistory {
  return history.exhausted ? history : { ...history, exhausted: true };
}

/** "Показать заново": forget what was shown, keep the draft, so «Другой вариант» can cycle again. */
export function restartVariants(history: DraftHistory): DraftHistory {
  if (!history.current) return history;
  return { ...history, variant: 0, shown: history.current.items.map((i) => i.activityId), exhausted: false };
}

/**
 * "Убрать": drops one point locally (the engine is not asked); the old draft stays undoable.
 * A travel leg describes the pair (previous point -> this point). When the neighbour changes the leg
 * no longer says anything true, so it is dropped (the first point never has one) rather than shown wrong.
 */
export function removeItem(history: DraftHistory, activityId: string): DraftHistory {
  if (!history.current) return history;
  const before = history.current.items;
  const kept = before.filter((item) => item.activityId !== activityId);
  if (kept.length === before.length) return history;
  const items = kept.map((item, index) => {
    const previousBefore = before[before.findIndex((x) => x.activityId === item.activityId) - 1];
    const unchanged = index > 0 && previousBefore?.activityId === kept[index - 1]!.activityId;
    return unchanged ? item : { ...item, travel: null };
  });
  return pushDraft(history, { ...history.current, items, status: items.length > 0 ? history.current.status : "empty" });
}

/** A chosen alternative replaces the draft by the whole variant the engine computed for it. */
export function applyAlternative(history: DraftHistory, items: DraftItem[]): DraftHistory {
  if (!history.current) return history;
  return pushDraft(history, { ...history.current, items, status: items.length > 0 ? "ok" : "empty" });
}

/** The alternative a variant offers: the point that is not in the current draft. */
export function freshItemOf(variantItems: readonly DraftItem[], currentIds: ReadonlySet<string>, replacedId: string): DraftItem | null {
  return variantItems.find((item) => !currentIds.has(item.activityId) && item.activityId !== replacedId) ?? null;
}

// ---------- requests ----------

export type ScenarioQuery = {
  /** City slug of the page the screen was opened on; the engine's pool is per city. */
  city: string;
  date: string;
  /** Not chosen yet: the request leaves it out and the server answers with the family's saved mode (else the car). */
  mode?: ScenarioMode;
  /** Guest answers; ignored for a signed-in user, who sends `personaIds`. */
  ageRanges: string[];
  personaIds: string[];
  /** A guest's anonymous id: the server counts the first build of each date against the guest quota. */
  anonymousId?: string;
  /** «Изменить день»: every request of the session treats the saved scenario's own entries as the draft, not as busy time. */
  editScenario?: boolean;
};

type DraftRequestInput = Pick<DraftRequest, "date" | "action" | "mode" | "ageRanges" | "personaIds" | "variant" | "targetCount" | "dayStart" | "dayEnd"> &
  Partial<Pick<DraftRequest, "current" | "pinnedActivityIds" | "replaceActivityId" | "city" | "shownActivityIds" | "excludeActivityIds" | "editScenario" | "anonymousId">>;

export const DEFAULT_TARGET_COUNT = 3;
export const MAX_TARGET_COUNT = 4;

/** Request body for the draft API. Guests send age ranges, members send persona ids. */
export function buildDraftBody(
  query: ScenarioQuery,
  action: DraftRequest["action"],
  options: { variant?: number; items?: readonly DraftItem[]; pinAll?: boolean; targetCount?: number; replaceActivityId?: string; shown?: readonly string[]; exclude?: readonly string[]; editScenario?: boolean } = {},
): DraftRequestInput {
  const { dayStart, dayEnd } = windowFor(query.date);
  const items = options.items ?? [];
  return {
    city: query.city,
    date: query.date,
    action,
    mode: query.mode,
    ageRanges: query.personaIds.length > 0 ? [] : query.ageRanges,
    personaIds: query.personaIds,
    variant: options.variant ?? 0,
    targetCount: Math.min(MAX_TARGET_COUNT, Math.max(1, options.targetCount ?? DEFAULT_TARGET_COUNT)),
    dayStart,
    dayEnd,
    current: items.map((item) => ({ activityId: item.activityId, startsAt: item.startsAt })),
    pinnedActivityIds: options.pinAll ? items.map((item) => item.activityId) : [],
    ...(options.replaceActivityId ? { replaceActivityId: options.replaceActivityId } : {}),
    ...(options.shown ? { shownActivityIds: [...options.shown].slice(-100) } : {}),
    ...(options.exclude ? { excludeActivityIds: [...new Set(options.exclude)].slice(0, 100) } : {}),
    ...(options.editScenario || query.editScenario ? { editScenario: true } : {}),
    ...(query.anonymousId ? { anonymousId: query.anonymousId } : {}),
  };
}

export function toDraft(response: DraftResponse): Draft {
  return { items: response.items, status: response.status, suggestMode: response.suggestMode, mode: response.mode === "walk" ? "walk" : "car" };
}

/** Wall-clock minutes between two ISO instants (non-negative). */
export function minutesBetween(fromIso: string, toIso: string): number {
  return Math.max(0, Math.round((Date.parse(toIso) - Date.parse(fromIso)) / MINUTE_MS));
}

/**
 * "С кем идём?" starts from the page's "Для кого?" choice: the people chosen there that are in this
 * family. Nobody chosen (or everybody) is the "Все" chip, which is the empty selection.
 */
export function initialPersonSelection(peopleIds: readonly string[], pageSelectedIds: readonly string[]): string[] {
  const chosen = pageSelectedIds.filter((id, index, all) => peopleIds.includes(id) && all.indexOf(id) === index);
  return chosen.length === peopleIds.length ? [] : chosen;
}

/**
 * Public page of a point of the draft. It lives under the city the item is published in
 * (`card.citySlug`): the pool also holds items of cities below the listing city, and a slug can exist in
 * both. An event whose city is unknown opens by id (globally unique) under the listing city; a place
 * falls back to the listing city. null when no safe path can be made (the card is then not a link).
 */
export function itemHref(item: Pick<DraftItem, "kind" | "activityId" | "card">, listingCity: string | undefined): string | null {
  const safeCity = (value: string | null | undefined) => (value && /^[a-z-]+$/i.test(value) ? value : null);
  const slug = (item.card.slug ?? "").trim();
  if (slug.includes("/")) return null;
  const own = safeCity(item.card.citySlug);
  if (item.kind === "event") {
    if (own && slug) return `/${own}/events/${encodeURIComponent(slug)}`;
    const city = own ?? safeCity(listingCity);
    return city ? `/${city}/events/${encodeURIComponent(item.activityId)}` : null;
  }
  const city = own ?? safeCity(listingCity);
  return city && slug ? `/${city}/places/${encodeURIComponent(slug)}` : null;
}

/** Entry label of the widget button: a day with something in it is "extended", an empty one "built". */
export function entryLabel(hasPlanItems: boolean): "Собрать день" | "Дополнить день" {
  return hasPlanItems ? "Дополнить день" : "Собрать день";
}

// ---------- saving the day

export type SaveFailure = "duplicate" | "sign_in" | "rate_limited" | "past_day" | "stale" | "failed";

/** The body of POST /api/plan/day-scenario/save for one or two days of the draft (only what the server needs). */
export function buildSaveBody(days: readonly { date: string; items: readonly DraftItem[]; keep?: readonly { kind: "event" | "place"; activityId: string }[] }[]) {
  return {
    days: days.map((day) => ({
      date: day.date,
      ...(day.keep && day.keep.length > 0 ? { keep: day.keep.map((point) => ({ kind: point.kind, activityId: point.activityId })) } : {}),
      items: [...day.items]
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
        .map((item) => ({ kind: item.kind, activityId: item.activityId, startsAt: item.startsAt, endsAt: item.endsAt, pinned: item.pinned, travel: item.travel })),
    })),
  };
}

/** Maps the save endpoint's answer to what the screen tells the user. */
export function saveFailureOf(status: number, code: string | null | undefined): SaveFailure {
  if (status === 401) return "sign_in";
  if (status === 429) return "rate_limited";
  if (code === "DUPLICATE_ACTIVITY" || code === "DUPLICATE_PLACE" || code === "DUPLICATE_POINT") return "duplicate";
  if (code === "PAST_DAY") return "past_day";
  if (code === "INVALID_POINT" || code === "INVALID_OCCURRENCE" || code === "INVALID_TIME") return "stale";
  return "failed";
}

export const SAVE_FAILURE_TEXT: Record<SaveFailure, string> = {
  duplicate: "Часть этих вариантов уже есть в вашем плане. Нажмите «Другой вариант» или уберите их из дня.",
  sign_in: "Войдите, чтобы сохранить день в план.",
  rate_limited: "Слишком частые сохранения. Подождите минуту.",
  past_day: "Этот день уже прошёл — выберите другой.",
  stale: "Данные одного из вариантов изменились. Нажмите «Другой вариант», чтобы собрать день заново.",
  failed: "Не удалось сохранить. Попробуйте ещё раз.",
};

/** Label of the save button: one day or the two days of a weekend. */
export const saveLabel = (days: number, weekend = days === 2): string => days > 1 ? (weekend ? "Сохранить выходные" : `Сохранить план на ${days} дн.`) : "Сохранить в план";

// ---------- the saved day in the plan widget

/** "Воскресенье" from a calendar date (nominative, capitalised). */
export const weekdayName = (iso: string): string => WEEKDAYS[weekdayOf(iso)]!;

/** What the day menu calls the day: «День от mamaGo · 3 места». */
export const savedDayMenuLabel = (count: number): string => `День от mamaGo · ${pluralPlaces(count)}`;

export type PairDay = { date: string; count: number; direction: "prev" | "next" };

/**
 * The other day of the saved group among the neighbouring days of the selected one (the weekend's pair is the
 * adjacent day). null when the day has no group or its pair is gone (deleted, emptied).
 */
export function pairOf(
  date: string,
  saved: Readonly<Record<string, { groupId: string | null; count: number }>>,
): PairDay | null {
  const own = saved[date];
  if (!own?.groupId) return null;
  for (const direction of ["next", "prev"] as const) {
    for (let distance = 1; distance < MAX_SCENARIO_DAYS; distance++) {
      const other = addDaysIso(date, direction === "next" ? distance : -distance);
      if (saved[other]?.groupId === own.groupId) return { date: other, count: saved[other]!.count, direction };
    }
  }
  return null;
}

/** Label of the link to the other day: "Воскресенье: 3 места →" / "← Суббота". */
export function pairLinkLabel(pair: PairDay): string {
  return pair.direction === "next" ? `${weekdayName(pair.date)}: ${pluralPlaces(pair.count)} →` : `← ${weekdayName(pair.date)}`;
}
