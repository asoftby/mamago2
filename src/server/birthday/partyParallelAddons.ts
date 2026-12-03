import { PartyCategory, PartyOrderStatus } from "@prisma/client";

type Env = Readonly<Record<string, string | undefined>>;

/**
 * Wave 3.2 (owner decision D-UX1): independent add-ons are requested together
 * with the main service instead of after its confirmation. Off by default;
 * enabled per environment with PARTY_PARALLEL_ADDONS_ENABLED=true.
 */
export function isPartyParallelAddonsEnabled(env: Env = process.env): boolean {
  return env.PARTY_PARALLEL_ADDONS_ENABLED === "true";
}

/** Services that need the venue (address, setup on site) still wait for the main service. */
const VENUE_DEPENDENT_CATEGORIES: ReadonlySet<PartyCategory> = new Set([PartyCategory.DECOR, PartyCategory.VENUE]);

export function isParallelAddonCategory(category: PartyCategory): boolean {
  return !VENUE_DEPENDENT_CATEGORIES.has(category);
}

/**
 * Order statuses in which a performer may reply to (or the parent decide on)
 * a request for this item. With parallel add-ons an add-on stays answerable
 * while the main service is pending or being replaced.
 */
export function partyRespondStatuses(isAnchor: boolean, env: Env = process.env): PartyOrderStatus[] {
  const base: PartyOrderStatus[] = [PartyOrderStatus.ANCHOR_PENDING, PartyOrderStatus.ANCHOR_CONFIRMED];
  return !isAnchor && isPartyParallelAddonsEnabled(env) ? [...base, PartyOrderStatus.NEEDS_ALTERNATIVE] : base;
}

/** Order statuses in which the business may confirm this item. */
export function partyConfirmStatuses(isAnchor: boolean, env: Env = process.env): PartyOrderStatus[] {
  if (isAnchor) return [PartyOrderStatus.ANCHOR_PENDING];
  return isPartyParallelAddonsEnabled(env)
    ? [PartyOrderStatus.ANCHOR_CONFIRMED, PartyOrderStatus.ANCHOR_PENDING, PartyOrderStatus.NEEDS_ALTERNATIVE]
    : [PartyOrderStatus.ANCHOR_CONFIRMED];
}
