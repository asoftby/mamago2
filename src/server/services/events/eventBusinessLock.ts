import type { Prisma } from "@prisma/client";

export class EventBusinessChangedError extends Error {
  readonly code = "EVENT_BUSINESS_CHANGED";
  constructor() {
    super("EVENT_BUSINESS_CHANGED");
    this.name = "EventBusinessChangedError";
  }
}

/** Serialize event writes with admin reassignment and return the current organizer. */
export async function lockEventBusinessForWrite(
  tx: Prisma.TransactionClient,
  activityId: string,
): Promise<{ businessId: string | null }> {
  await tx.$queryRaw`SELECT "id" FROM "Activity" WHERE "id" = ${activityId} AND type = 'EVENT' FOR UPDATE`;
  const event = await tx.activity.findFirst({
    where: { id: activityId, type: "EVENT", status: { not: "DELETED" } },
    select: { businessId: true },
  });
  if (!event) throw new EventBusinessChangedError();
  return event;
}

export function assertLockedEventBusiness(
  locked: { businessId: string | null },
  expectedBusinessId: string | null,
): void {
  if (locked.businessId !== expectedBusinessId) throw new EventBusinessChangedError();
}
