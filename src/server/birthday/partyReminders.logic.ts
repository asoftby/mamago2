export type PartyReminderKind = "48h" | "3h";

/**
 * Which reminder is due now. Only the nearest one: if the job first runs two
 * hours before the party, the parent gets the 3-hour reminder only.
 */
export function dueReminder(start: Date, now: Date): PartyReminderKind | null {
  const hours = (start.getTime() - now.getTime()) / 3_600_000;
  if (hours <= 0) return null;
  if (hours <= 3) return "3h";
  if (hours <= 48) return "48h";
  return null;
}
