import { decorateStoredTicketLink } from "@/lib/abws/saleframeUrl";
import { normalizeSessionTicketUrl } from "./sessionTicketUrl";
import type { EventPageSession } from "./eventPageTypes";

export function resolveSessionPurchaseUrl(
  session: Pick<EventPageSession, "purchaseUrl" | "purchaseClosed"> | null | undefined,
  generalUrl?: string,
): string | undefined {
  if (session?.purchaseClosed) return undefined;
  const individual = normalizeSessionTicketUrl(session?.purchaseUrl);
  return individual ? decorateStoredTicketLink(individual) : generalUrl;
}
