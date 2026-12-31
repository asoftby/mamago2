import type { OfferMetaItem } from "@/lib/offer/offerPageTypes";
import { formatDuration } from "@/lib/offer/offerPageFormat";
import { PARTY_LEAD_TIME_OPTIONS } from "@/lib/offers/partyOrderWindow";

type PartyFacts = {
  category: string | null;
  partyLocationType: "ON_SITE" | "OFF_SITE" | "BOTH" | null;
  minChildren: number | null;
  maxChildren: number | null;
  occasions?: readonly ("BIRTHDAY" | "GRADUATION")[] | null;
  details: unknown;
  offerBooking?: {
    leadTimeHours?: number | null;
    maxExtensionHours?: number | null;
    extensionHourPriceByn?: { toString(): string } | number | null;
  } | null;
};

const OCCASIONS = { BIRTHDAY: "День рождения", GRADUATION: "Выпускной" } as const;

/** То, что бизнес заполнил о празднике и что нужно родителю для решения. Пустое не показывается. */
export function partyOfferFacts(offer: PartyFacts): OfferMetaItem[] {
  const facts: OfferMetaItem[] = [];
  const add = (id: string, label: string, value: string | null) => { if (value) facts.push({ id, label, value }); };

  const minutes = (offer.details as { durationMinutes?: unknown } | null)?.durationMinutes;
  add("duration", "Длительность", typeof minutes === "number" && minutes > 0 ? formatDuration(minutes) : null);
  const { minChildren: min, maxChildren: max } = offer;
  add("children", "Детей", min && max ? `${min}–${max}` : max ? `до ${max}` : min ? `от ${min}` : null);
  const places = offer.category === "CAKE"
    ? { ON_SITE: "Самовывоз", OFF_SITE: "Доставка", BOTH: "Самовывоз или доставка" }
    : { ON_SITE: "На площадке", OFF_SITE: "С выездом", BOTH: "На площадке или с выездом" };
  add("location", "Где проходит", offer.partyLocationType ? places[offer.partyLocationType] : null);
  // Один «День рождения» повторяет то, что и так ясно: показываем, только когда поводов больше.
  if (offer.occasions?.some((item) => item !== "BIRTHDAY")) {
    add("occasions", "Поводы", offer.occasions.map((item) => OCCASIONS[item]).join(", "));
  }
  const lead = PARTY_LEAD_TIME_OPTIONS.find((item) => item.hours === offer.offerBooking?.leadTimeHours);
  add("lead", "Заказать не позже чем за", lead?.label ?? null);
  const hours = offer.offerBooking?.maxExtensionHours;
  const hourPrice = offer.offerBooking?.extensionHourPriceByn;
  add("extension", "Продление", hours && hourPrice != null ? `до ${hours} ч, ${Number(hourPrice.toString())} BYN за час` : null);
  return facts;
}
