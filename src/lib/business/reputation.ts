/**
 * The one reputation formula: the cabinet, its «Как считается» window and the
 * ranking of discovery feeds all read it. Only what a business controls counts.
 */
export const REPUTATION_POINTS = { cards: 30, speed: 30, confirmed: 25, visits: 15 } as const;
export const REPUTATION_PERIOD_DAYS = 30;

/** Answer time counts from 9:00 to 21:00 Minsk, so a night request costs nothing. */
const WORK_FROM = 9 * 60;
const WORK_MINUTES = 12 * 60;
const MINSK_MS = 3 * 3_600_000;
const DAY_MS = 86_400_000;
const OVERDUE_MS = DAY_MS;

export type ReputationTier = "BRONZE" | "SILVER" | "GOLD";

export type ReputationRequest = {
  status: "NEW" | "EXPIRED" | "CONFIRMED" | "REJECTED" | "CANCELLED" | "COMPLETED";
  createdAt: Date;
  firstResponseAt: Date | null;
  rejectedAt: Date | null;
  serviceEndsAt: Date | null;
};

export type Reputation = {
  score: number;
  tier: ReputationTier;
  /** New requests waiting for an answer. */
  waiting: number;
  /** Past visits without «состоялось / не состоялось». */
  unmarked: number;
};

function workClock(date: Date) {
  const local = date.getTime() + MINSK_MS;
  const days = Math.floor(local / DAY_MS);
  const minute = (local - days * DAY_MS) / 60_000;
  return days * WORK_MINUTES + Math.min(WORK_MINUTES, Math.max(0, minute - WORK_FROM));
}

export function workingMinutes(from: Date, to: Date) {
  return Math.max(0, workClock(to) - workClock(from));
}

/** Share of the speed points one answer earns. */
function speedShare(minutes: number) {
  if (minutes <= 60) return 1;
  if (minutes <= 4 * 60) return 2 / 3;
  if (minutes <= WORK_MINUTES) return 1 / 3;
  return 0;
}

const points = (part: number, whole: number, max: number) => (whole ? Math.round((part / whole) * max) : 0);

export function reputationScore(cards: { complete: number; total: number }, requests: ReputationRequest[], now = new Date()): Reputation {
  let waiting = 0, unmarked = 0, marked = 0;
  let speed = 0, speedOf = 0, confirmed = 0, confirmedOf = 0;

  for (const request of requests) {
    const { status, createdAt, firstResponseAt, rejectedAt } = request;
    const overdue = status === "EXPIRED" || (status === "NEW" && now.getTime() - createdAt.getTime() > OVERDUE_MS);
    if (status === "NEW") waiting += 1;
    // Cancelled by the family before any answer: not the business's doing.
    if (status === "CANCELLED" && !firstResponseAt) continue;

    const answeredAt = firstResponseAt ?? rejectedAt;
    if (answeredAt) {
      speed += speedShare(workingMinutes(createdAt, answeredAt));
      speedOf += 1;
    } else if (overdue) speedOf += 1;

    const wasConfirmed = status === "CONFIRMED" || status === "COMPLETED" || status === "CANCELLED";
    if (wasConfirmed || status === "REJECTED" || overdue) {
      confirmedOf += 1;
      if (wasConfirmed) confirmed += 1;
    }

    const past = request.serviceEndsAt !== null && request.serviceEndsAt.getTime() <= now.getTime();
    if (wasConfirmed && past) {
      if (status === "CONFIRMED") unmarked += 1;
      else marked += 1;
    }
  }

  const score =
    points(cards.complete, cards.total, REPUTATION_POINTS.cards) +
    points(speed, speedOf, REPUTATION_POINTS.speed) +
    points(confirmed, confirmedOf, REPUTATION_POINTS.confirmed) +
    points(marked, marked + unmarked, REPUTATION_POINTS.visits);

  return { score, tier: score >= 75 ? "GOLD" : score >= 45 ? "SILVER" : "BRONZE", waiting, unmarked };
}
