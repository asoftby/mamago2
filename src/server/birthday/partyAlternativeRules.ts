import type { PartyItemRole, PartyItemStatus, PartyOrderStatus } from "@prisma/client";

/** Request stages where a business may still answer or confirm. */
export const OPEN_PARTY_STAGES = ["SENT", "QUOTED", "AWAITING_RECONFIRM"] as const;

/** Item states after which the parent may pick one other performer. */
const REPLACEABLE_ITEM_STATUSES: readonly PartyItemStatus[] = ["DECLINED", "EXPIRED", "NEEDS_DECISION", "CANCELLED"];

/**
 * Why the parent cannot choose another performer for this service now; null when allowed.
 * A package anchor is replaced as a whole: its included parts leave with it and the new package's
 * parts come in (the service checks them against services already chosen).
 */
export function partyAlternativeBlocker(input: {
  orderStatus: PartyOrderStatus;
  role: PartyItemRole;
  itemStatus: PartyItemStatus;
  confirmed: boolean;
  hasActiveInvites: boolean;
  openStages: ReadonlyArray<string | null>;
}): string | null {
  if (input.orderStatus === "CANCELLED") return "Праздник отменён";
  if (input.confirmed || input.itemStatus === "CONFIRMED") return "Услуга уже подтверждена";
  if (input.openStages.some((stage) => stage !== null && (OPEN_PARTY_STAGES as readonly string[]).includes(stage)) ||
      input.hasActiveInvites) {
    return "Исполнители ещё отвечают на эту заявку";
  }
  if (!REPLACEABLE_ITEM_STATUSES.includes(input.itemStatus)) return "Замена сейчас недоступна";
  if (input.role === "ANCHOR") {
    if (input.orderStatus !== "NEEDS_ALTERNATIVE") return "Замена сейчас недоступна";
    return null;
  }
  if (input.role === "ADDON" || input.role === "STANDALONE") {
    return input.orderStatus === "ANCHOR_CONFIRMED" ? null
      : "Сначала основной исполнитель должен подтвердить праздник";
  }
  return "Эту часть пакета нельзя заменить отдельно";
}
