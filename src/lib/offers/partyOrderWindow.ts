/** Order window of a party offer (OfferBooking.leadTimeHours / horizonDays): wizard chips and API validation. */
export const PARTY_LEAD_TIME_OPTIONS = [
  { hours: 0, label: "Без ограничений" },
  { hours: 2, label: "2 часа" },
  { hours: 12, label: "12 часов" },
  { hours: 24, label: "24 часа" },
  { hours: 72, label: "3 суток" },
] as const;
export const PARTY_HORIZON_OPTIONS = [
  { days: 30, label: "30 дней" },
  { days: 60, label: "60 дней" },
  { days: 90, label: "90 дней" },
  { days: 180, label: "180 дней" },
] as const;
export const PARTY_SLOT_STEP_OPTIONS = [15, 30, 60] as const;
export const PARTY_DEFAULT_LEAD_TIME_HOURS = 24;
export const PARTY_DEFAULT_HORIZON_DAYS = 60;

export const isPartyLeadTimeHours = (value: number) => PARTY_LEAD_TIME_OPTIONS.some((o) => o.hours === value);
export const isPartyHorizonDays = (value: number) => PARTY_HORIZON_OPTIONS.some((o) => o.days === value);
