import { PartyItemStatus, PartyOrderStatus } from "@prisma/client";

type PlanItem = { role: string; status: PartyItemStatus };

/** Statuses after which the plan is fixed: no new requests, only confirmed services. */
export const PLAN_FIXED_STATUSES: readonly PartyOrderStatus[] = [
  PartyOrderStatus.AGREED, PartyOrderStatus.CHANGE_PENDING, PartyOrderStatus.COMPLETED,
];

/**
 * Why the parent cannot confirm the plan yet, or null when they can (wave 3.3).
 * Package parts follow their package; cancelled services were removed by the parent.
 */
export function partyPlanAgreeBlocker(order: { status: PartyOrderStatus; items: PlanItem[] }): string | null {
  if (order.status === PartyOrderStatus.AGREED) return null;
  if (order.status !== PartyOrderStatus.ANCHOR_CONFIRMED) {
    return "Сначала основной исполнитель должен подтвердить заявку";
  }
  const services = order.items.filter(item => item.role !== "INCLUDED" && item.status !== PartyItemStatus.CANCELLED);
  if (services.some(item => item.status === PartyItemStatus.PLANNED || item.status === PartyItemStatus.REQUESTED)) {
    return "Ещё не все исполнители ответили";
  }
  if (services.some(item => item.status !== PartyItemStatus.CONFIRMED)) {
    return "Есть услуги без исполнителя: выберите замену или уберите их";
  }
  return null;
}

/** The order becomes COMPLETED the day after the party, if it was confirmed at all. */
export function partyShouldComplete(order: { status: PartyOrderStatus; eventDate: Date | null }, now: Date): boolean {
  if (order.status !== PartyOrderStatus.AGREED && order.status !== PartyOrderStatus.ANCHOR_CONFIRMED) return false;
  if (!order.eventDate) return false;
  const dayAfter = Date.UTC(order.eventDate.getUTCFullYear(), order.eventDate.getUTCMonth(), order.eventDate.getUTCDate() + 1);
  return now.getTime() >= dayAfter;
}
