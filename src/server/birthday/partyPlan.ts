import { pluralRu } from "@/components/save-flow/dateFormat";
import { getZonedDateTimeParts } from "@/lib/formatters/date";
import { PARTY_CATEGORY_LABELS } from "@/lib/offer/offerPagePackageComposition";

/**
 * Wave 3.4: the «План праздника» is derived from the order and its confirmed
 * requests on every read, never stored separately, so it cannot drift from
 * what performers actually confirmed.
 */
export type PartyPlanSource = {
  status: string;
  childName: string | null;
  childAge: number | null;
  venueMode: string;
  eventDate: Date | null;
  timeFrom: string | null;
  timeTo: string | null;
  childrenCount: number | null;
  adultsCount: number | null;
  items: Array<{
    role: string;
    status: string;
    category: string;
    position: number;
    note: string | null;
    prepaidAt: Date | null;
    serviceStart: Date | null;
    serviceEnd: Date | null;
    packageTitle: string | null;
    offer: { title: string; bookingPhone: string | null; contactPhone: string | null;
      place: { title: string; phone: string | null } | null } | null;
    confirmedPriceByn: string | null;
  }>;
};

export type PartyPlanService = {
  title: string;
  performer: string | null;
  phone: string | null;
  priceByn: number | null;
  prepaid: boolean;
  time: string | null;
};

export type PartyPlan = {
  childLine: string;
  dateIso: string | null;
  time: string | null;
  durationMinutes: number | null;
  format: string;
  guests: string | null;
  services: PartyPlanService[];
  packageParts: string[];
  totalByn: number;
  pendingCount: number;
  wishes: string | null;
};

const FORMAT_LABELS: Record<string, string> = {
  VENUE: "На площадке", PACKAGE: "Готовый праздник", HOME: "Дома", OUTDOOR: "На природе",
};

function categoryLabel(category: string): string {
  return PARTY_CATEGORY_LABELS[category as keyof typeof PARTY_CATEGORY_LABELS] ?? "Услуга для праздника";
}

function minutes(value: string): number {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}

/** Service times are stored as instants; parents read them in the product timezone (Europe/Minsk). */
function hhmm(date: Date): string {
  const parts = getZonedDateTimeParts(date);
  return parts ? [parts.hour, parts.minute].map(value => String(value).padStart(2, "0")).join(":") : "";
}

export function buildPartyPlan(source: PartyPlanSource): PartyPlan {
  const confirmed = source.items
    .filter(item => item.role !== "INCLUDED" && item.status === "CONFIRMED")
    .sort((a, b) => (a.serviceStart?.getTime() ?? Infinity) - (b.serviceStart?.getTime() ?? Infinity) ||
      a.position - b.position);
  const services = confirmed.map((item): PartyPlanService => {
    const price = item.confirmedPriceByn == null ? null : Number(item.confirmedPriceByn);
    return {
      title: item.offer?.title ?? categoryLabel(item.category),
      performer: item.offer?.place?.title ?? null,
      phone: item.offer?.bookingPhone?.trim() || item.offer?.contactPhone?.trim() || item.offer?.place?.phone?.trim() || null,
      priceByn: Number.isFinite(price) ? price : null,
      prepaid: Boolean(item.prepaidAt),
      time: item.serviceStart ? hhmm(item.serviceStart) + (item.serviceEnd ? "–" + hhmm(item.serviceEnd) : "") : null,
    };
  });
  const anchorConfirmed = source.items.some(item => item.role === "ANCHOR" && item.status === "CONFIRMED");
  const packageParts = anchorConfirmed
    ? source.items.filter(item => item.role === "INCLUDED" && item.status === "CONFIRMED")
      .map(item => item.packageTitle ?? categoryLabel(item.category))
    : [];
  const pendingCount = source.items.filter(item => item.role !== "INCLUDED" &&
    ["PLANNED", "REQUESTED", "NEEDS_DECISION"].includes(item.status)).length;
  const duration = source.timeFrom && source.timeTo ? minutes(source.timeTo) - minutes(source.timeFrom) : null;
  const guestParts = [
    source.childrenCount != null ? `${source.childrenCount} ${pluralRu(source.childrenCount, ["ребёнок", "ребёнка", "детей"])}` : null,
    source.adultsCount ? `${source.adultsCount} ${pluralRu(source.adultsCount, ["взрослый", "взрослых", "взрослых"])}` : null,
  ].filter(Boolean);
  return {
    childLine: (source.childName || "Именинник") + (source.childAge != null ? `, ${source.childAge} ${pluralRu(source.childAge, ["год", "года", "лет"])}` : ""),
    dateIso: source.eventDate?.toISOString().slice(0, 10) ?? null,
    time: source.timeFrom && source.timeTo ? `${source.timeFrom}–${source.timeTo}` : source.timeFrom,
    durationMinutes: duration != null && duration > 0 ? duration : null,
    format: FORMAT_LABELS[source.venueMode] ?? source.venueMode,
    guests: guestParts.length ? guestParts.join(", ") : null,
    services,
    packageParts,
    totalByn: services.reduce((sum, service) => sum + (service.priceByn ?? 0), 0),
    pendingCount,
    wishes: source.items.find(item => item.role === "ANCHOR")?.note?.trim() || null,
  };
}
