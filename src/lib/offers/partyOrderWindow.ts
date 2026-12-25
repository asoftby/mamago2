/**
 * Order window of a party offer (OfferBooking.leadTimeHours / horizonDays).
 * One rule for the wizard, the public slot preview and the order submission.
 */
/** Platform minimum: a party request always leaves the business more than a day. */
export const PARTY_MIN_LEAD_TIME_HOURS = 24;
export const PARTY_LEAD_TIME_OPTIONS = [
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
export const PARTY_DEFAULT_LEAD_TIME_HOURS = PARTY_MIN_LEAD_TIME_HOURS;
export const PARTY_DEFAULT_HORIZON_DAYS = 60;

export const isPartyLeadTimeHours = (value: number) => PARTY_LEAD_TIME_OPTIONS.some((o) => o.hours === value);
export const isPartyHorizonDays = (value: number) => PARTY_HORIZON_OPTIONS.some((o) => o.days === value);

export type PartyOrderWindow = { leadTimeHours: number; horizonDays: number };

/** What actually applies: defaults without saved settings, never below the platform minimum. */
export function resolvePartyOrderWindow(saved: PartyOrderWindow | null | undefined): PartyOrderWindow {
  return {
    leadTimeHours: Math.max(PARTY_MIN_LEAD_TIME_HOURS, saved?.leadTimeHours ?? PARTY_DEFAULT_LEAD_TIME_HOURS),
    horizonDays: saved?.horizonDays ?? PARTY_DEFAULT_HORIZON_DAYS,
  };
}

export function partyOrderWindowProblem(start: Date, now: Date, window: PartyOrderWindow): "TOO_SOON" | "TOO_FAR" | null {
  const ahead = start.getTime() - now.getTime();
  if (ahead <= window.leadTimeHours * 3_600_000) return "TOO_SOON";
  return ahead > window.horizonDays * 86_400_000 ? "TOO_FAR" : null;
}
