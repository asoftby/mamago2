import { formatVenueAddressForPublicDisplay as publicAddress } from "@/lib/event/formatVenueAddressForDisplay";
import type { ComponentType } from "react";
import {
  Instagram,
  Telegram,
  Tiktok,
  Vk,
  Link2,
  Mail,
  Route,
  Youtube,
} from "@/components/icons/solar";
import { cn } from "@/lib/utils";
import type { SharedContactsData } from "@/domain/contacts/structuredContacts";
import { formatSharedPrice, type SharedPriceData } from "@/domain/pricing/structuredPrice";
import { OPENING_HOURS_DAYS, type SharedOpeningHoursData } from "@/domain/opening-hours/structuredOpeningHours";
import { calendarWeekDate, weekdayOf, weeklyListDayDisplay } from "@/domain/opening-hours/calendarWindows";
import { getOpeningStatus, getTodayIntervals } from "@/server/services/openingHours/openingHours.service";
import {
  compareTime,
  formatDateInTimezone,
  getTimeStringInTimezone,
} from "@/server/services/openingHours/openingHours.utils";
import { normalizeUiCurrencyText } from "@/lib/formatters/format-price";
import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { ContactLinks, type ContactLink } from "./ContactLinks";
import { OpeningHoursSchedule } from "./OpeningHoursSchedule";
import { ArticleCalloutBlock } from "./ArticleCalloutBlock";
import type { ArticleInfoData, ArticleInfoLocation } from "@/lib/publications/articleMvp";

const DAY: Record<(typeof OPENING_HOURS_DAYS)[number], string> = { MON: "Понедельник", TUE: "Вторник", WED: "Среда", THU: "Четверг", FRI: "Пятница", SAT: "Суббота", SUN: "Воскресенье" };
const WEEKDAY_FULL: Record<(typeof OPENING_HOURS_DAYS)[number], string> = { MON: "понедельник", TUE: "вторник", WED: "среда", THU: "четверг", FRI: "пятница", SAT: "суббота", SUN: "воскресенье" };
const SOCIAL_LABEL: Record<SharedContactsData["socials"][number]["kind"], string> = { instagram: "Instagram", telegram: "Telegram", vk: "ВКонтакте", tiktok: "TikTok", youtube: "YouTube", other: "Ссылка" };

const SOCIAL_ICON: Record<SharedContactsData["socials"][number]["kind"], ComponentType<{ className?: string }>> = {
  instagram: Instagram,
  telegram: Telegram,
  vk: Vk,
  tiktok: Tiktok,
  youtube: Youtube,
  other: Link2,
};

const bare = (url: string) => url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");

function contactLinks(website: string | undefined, email: string | undefined, socials: SharedContactsData["socials"]): ContactLink[] {
  return [
    ...(website ? [{ href: website, label: "Сайт", detail: bare(website), icon: <Link2 className="size-5" /> }] : []),
    ...(email ? [{ href: `mailto:${email}`, label: `Написать на ${email}`, detail: email, icon: <Mail className="size-[22px]" /> }] : []),
    ...socials.map((social) => {
      const Icon = SOCIAL_ICON[social.kind];
      const label = SOCIAL_LABEL[social.kind];
      return { href: social.url, label, detail: social.kind === "other" ? bare(social.url) : label, icon: <Icon className="size-5" /> };
    }),
  ];
}

function contactMapHref(data: Pick<SharedContactsData, "address" | "coordinates" | "mapUrl">): string | null {
  if (data.mapUrl) return data.mapUrl;
  if (data.coordinates) {
    const query = encodeURIComponent(`${data.coordinates.latitude},${data.coordinates.longitude}`);
    return `https://www.google.com/maps/search/?api=1&query=${query}`;
  }
  // No coordinates on record — still give a working "how to get there" link
  // by letting Google Maps resolve the free-text address itself.
  if (data.address) return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(data.address)}`;
  return null;
}

function intervals(items: Array<{ startTime: string; endTime: string }>) {
  return items.map((item) => `${item.startTime}–${item.endTime}`).join(", ");
}

type WeeklyStatusSummary = {
  isOpen: boolean;
  caption: string;
  todayDate: string;
};

function weeklyStatusSummary(data: SharedOpeningHoursData, now: Date): WeeklyStatusSummary {
  const todayDate = formatDateInTimezone(now, data.timezone);
  const todayLabel = WEEKDAY_FULL[weekdayOf(todayDate)];
  const todayIntervals = getTodayIntervals(data, now);
  const currentTime = getTimeStringInTimezone(now, data.timezone);
  const status = getOpeningStatus(data, now);
  const nextIntervalToday = status.isOpen
    ? undefined
    : todayIntervals.find((interval) => compareTime(currentTime, interval.startTime) === -1);
  // When closed with nothing left to open today, the weekday alone doesn't
  // say whether today is a day off or already closed for the day — keep
  // that distinction visible even while the weekly list stays collapsed.
  const todayClosedDetail = nextIntervalToday
    ? null
    : todayIntervals.length === 0
      ? "выходной"
      : `закрылось в ${todayIntervals[todayIntervals.length - 1].endTime}`;
  const caption = status.isOpen
    ? [status.statusShort ?? null, todayLabel].filter(Boolean).join(", ")
    : [nextIntervalToday ? `откроется в ${nextIntervalToday.startTime}` : null, todayLabel, todayClosedDetail].filter(Boolean).join(", ");
  return { isOpen: status.isOpen, caption, todayDate };
}

type WeeklyDayRow = {
  day: (typeof OPENING_HOURS_DAYS)[number];
  isToday: boolean;
  isOpen: boolean;
  allDay: boolean;
  intervals: Array<{ startTime: string; endTime: string }>;
};

function weeklyDayRows(data: SharedOpeningHoursData, todayDate: string): WeeklyDayRow[] {
  return OPENING_HOURS_DAYS.flatMap(day => {
    const date = calendarWeekDate(todayDate, day);
    const display = weeklyListDayDisplay(data, todayDate, day);
    if (!display.isOpen && !data.rules.some(rule => rule.dayOfWeek === day) &&
        !(date === todayDate && data.exceptions.some(exception => exception.date === date))) return [];
    return [{ day, isToday: date === todayDate, ...display }];
  });
}

function isPriceDataEmpty(data: SharedPriceData | undefined): boolean {
  if (!data) return true;
  return !formatSharedPrice(data) && data.items.length === 0 && !data.note.trim();
}

function isOpeningHoursDataEmpty(data: SharedOpeningHoursData | undefined): boolean {
  if (!data) return true;
  return data.mode === "WEEKLY" && !data.rules.some((rule) => rule.isOpen) && data.exceptions.length === 0 && !data.note;
}

const ROUND = "flex size-11 shrink-0 items-center justify-center rounded-full bg-white !text-[#141210] !no-underline transition-colors hover:bg-[#ECE6DD]";

/** Примечание — та же врезка «Информация», что и в тексте статьи. */
const Note = ({ text }: { text: string }) => <ArticleCalloutBlock variant="info" text={text} className="!mb-0 !mt-2 !bg-transparent !p-3 border border-[#E6DED0] [&_div]:!text-[13px] [&_p]:!m-0 !gap-1.5 [&>svg]:!mt-1 [&>svg]:!size-[13px]" />;

const dayValue = (row: WeeklyDayRow) => !row.isOpen ? "выходной" : row.allDay ? "Круглосуточно" : intervals(row.intervals);

/** Соседние дни с одинаковыми часами — одной строкой: «Вторник – пятница». */
function groupedDays(rows: WeeklyDayRow[]) {
  const groups: Array<{ first: WeeklyDayRow; last: WeeklyDayRow; isToday: boolean }> = [];
  for (const row of rows) {
    const group = groups.at(-1);
    if (group && dayValue(group.last) === dayValue(row) &&
        OPENING_HOURS_DAYS.indexOf(row.day) === OPENING_HOURS_DAYS.indexOf(group.last.day) + 1) {
      group.last = row;
      group.isToday ||= row.isToday;
    } else groups.push({ first: row, last: row, isToday: row.isToday });
  }
  return groups;
}

/** Каждый промежуток — отдельной строкой, чтобы время не разрывалось. */
const timeLines = (value: string) => value.split(", ").map((part) => <span key={part} className="block whitespace-nowrap">{part}</span>);

const exceptionDate = (date: string) =>
  new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));

function HoursRows({ data, todayDate }: { data: SharedOpeningHoursData; todayDate: string }) {
  return (
    <div className="pb-2">
      {groupedDays(weeklyDayRows(data, todayDate)).map(({ first, last, isToday }) => (
        <div key={first.day} className={cn("flex justify-between gap-3 py-1 text-sm", isToday && "font-semibold")}>
          <span>{first === last ? DAY[first.day] : `${DAY[first.day]} – ${DAY[last.day].toLowerCase()}`}</span>
          <span className={cn("text-right", !first.isOpen && "text-[#6F675F]")}>{timeLines(dayValue(first))}</span>
        </div>
      ))}
      {data.exceptions.map((item) => (
        <div key={item.date} className="flex justify-between gap-3 py-1 text-sm text-[#B4481F]">
          <span>{exceptionDate(item.date)}</span>
          <span className="text-right">{timeLines(item.isClosed ? "закрыто" : item.allDay ? "Круглосуточно" : intervals(item.intervals))}</span>
        </div>
      ))}
      {data.note && <Note text={data.note} />}
    </div>
  );
}

function Hours({ data, now }: { data: SharedOpeningHoursData; now: Date }) {
  if (data.mode !== "WEEKLY") {
    return (
      <div>
        <span className="sr-only">Режим работы: </span>
        <p className="!m-0 text-base font-semibold">{data.mode === "ALWAYS_OPEN" ? "Круглосуточно" : data.mode === "BY_APPOINTMENT" ? "По записи" : "Временно закрыто"}</p>
        {data.note && <Note text={data.note} />}
      </div>
    );
  }
  const { isOpen, caption, todayDate } = weeklyStatusSummary(data, now);
  return (
    <OpeningHoursSchedule summary={
      <span className="flex min-w-0 items-start gap-2.5">
        <span aria-hidden="true" className={cn("mt-[7px] size-2.5 shrink-0 rounded-full", isOpen ? "bg-success" : "bg-destructive")} />
        <span className="min-w-0">
          <span className="sr-only">Режим работы: </span>
          <span className="block text-base font-semibold">{isOpen ? "Открыто сейчас" : "Закрыто сейчас"}</span>
          {caption && <span className="block text-sm text-[#6F675F]">{caption}</span>}
        </span>
      </span>
    }>
      <HoursRows data={data} todayDate={todayDate} />
    </OpeningHoursSchedule>
  );
}

function Price({ data }: { data: SharedPriceData }) {
  const summary = formatSharedPrice(data);
  return (
    <div>
      <p className="sr-only">Стоимость</p>
      {data.items.length > 0 ? data.items.map((item) => (
        <div key={item.id} className="flex items-baseline justify-between gap-3 py-1.5">
          <span className="min-w-0 text-[15px]">
            {item.label}
            {item.description && <small className="block text-sm text-[#6F675F]">{item.description}</small>}
          </span>
          <span className={cn("whitespace-nowrap text-[22px] font-semibold", /бесплатно|free/i.test(item.price) && "text-success")}>
            {item.price}
            {item.unit && <span className="ml-1">{renderCurrencyText(normalizeUiCurrencyText(item.unit), { iconSize: "text" })}</span>}
          </span>
        </div>
      )) : summary ? (
        <p className={cn("!m-0 text-[22px] font-semibold", data.mode === "FREE" && "text-success")}>{renderCurrencyText(summary, { iconSize: "text" })}</p>
      ) : null}
      {data.note.trim() && <Note text={data.note} />}
    </div>
  );
}

/** Линия отрыва билета с двумя вырезами по краям. */
function Perforation() {
  return (
    <div aria-hidden="true" className="relative -mx-4 border-t-2 border-dashed border-[#DDD3C4]">
      <span className="absolute -left-1.5 -top-[7px] size-3 rounded-full bg-white" />
      <span className="absolute -right-1.5 -top-[7px] size-3 rounded-full bg-white" />
    </div>
  );
}

/**
 * Canonical articles pass one ArticleInfoData object. The legacy props remain
 * temporarily for old contentJson and live Place cards, and are adapted to the
 * same visual model here so every surface keeps one public implementation.
 */
export function ArticleInfoCard({
  data,
  contacts,
  price,
  openingHours,
  now = new Date(),
}: {
  data?: ArticleInfoData;
  /** @deprecated legacy/live-place compatibility */
  contacts?: SharedContactsData;
  /** @deprecated legacy/live-place compatibility */
  price?: SharedPriceData;
  /** @deprecated legacy/live-place compatibility */
  openingHours?: SharedOpeningHoursData;
  now?: Date;
}) {
  const resolved: ArticleInfoData = data ?? {
    locations: contacts && (contacts.address || contacts.coordinates || contacts.mapUrl) ? [{
      id: "legacy-location",
      ...(contacts.address ? { address: contacts.address } : {}),
      ...(contacts.coordinates ? { coordinates: contacts.coordinates } : {}),
      ...(contacts.mapUrl ? { mapUrl: contacts.mapUrl } : {}),
    }] : [],
    phones: contacts?.phones ?? [],
    ...(contacts?.email ? { email: contacts.email } : {}),
    ...(contacts?.website ? { website: contacts.website } : {}),
    socials: contacts?.socials ?? [],
    ...(price ? { price } : {}),
    ...(openingHours ? { openingHours } : {}),
  };
  const { locations, phones, email, website, socials } = resolved;
  const hasPrice = !isPriceDataEmpty(resolved.price);
  const hasHours = !isOpeningHoursDataEmpty(resolved.openingHours);
  const hasLinks = Boolean(website || email || socials.length);
  if (!hasPrice && !hasHours && !hasLinks && !locations.length && !phones.length) return null;

  const hasTop = hasHours || hasPrice;
  const hasBottom = hasLinks || locations.length > 0 || phones.length > 0;

  return (
    <section className="not-prose my-8 font-sans text-[#141210] md:my-10">
      <div className="flex flex-col gap-4 rounded-[24px] bg-[#F6F1E9] p-4">
        {hasHours && resolved.openingHours && <Hours data={resolved.openingHours} now={now} />}
        {hasPrice && resolved.price && <Price data={resolved.price} />}
        {hasTop && hasBottom && <Perforation />}

        {locations.length > 0 && (
          <div className="flex flex-col gap-3">
            <p className="sr-only">{locations.length > 1 ? "Адреса" : "Адрес"}</p>
            {locations.map((location: ArticleInfoLocation) => {
              const mapHref = contactMapHref(location);
              return (
                <div key={location.id} className="flex items-center justify-between gap-3">
                  <p className="!m-0 min-w-0 break-words text-[15px]">
                    {location.address && <span className="block">{publicAddress(location.address)}</span>}
                    {location.label && <span className="block text-[13px] text-[#6F675F]">{location.label}</span>}
                  </p>
                  {mapHref && <a href={mapHref} target="_blank" rel="noreferrer" aria-label="Как добраться" className={ROUND}><Route className="size-5" /></a>}
                </div>
              );
            })}
          </div>
        )}

        {phones.length > 0 && (
          <div className="flex flex-col gap-3">
            {phones.map((phone, index) => (
              <a key={`${phone.value}-${index}`} href={`tel:${phone.value}`} className="flex items-center justify-between gap-3 !text-[#141210] !no-underline">
                <span className="min-w-0">
                  <span className="block whitespace-nowrap text-[17px] font-semibold">{phone.value}</span>
                  {phone.label && <span className="block text-[13px] text-[#6F675F]">{phone.label}</span>}
                </span>
                <span className={cn("flex h-11 shrink-0 items-center rounded-full px-4 text-sm font-semibold", index === 0 ? "bg-[#E86A3A] text-white" : "bg-white")}>
                  Позвонить
                </span>
              </a>
            ))}
          </div>
        )}

        {hasLinks && <ContactLinks links={contactLinks(website, email, socials)} />}
      </div>
    </section>
  );
}
