import { trackExternalParticipationClick } from "@/features/my-plan/lib/externalParticipationClient";
import { homePlanAttributionFields, type HomePlanAttribution } from "@/features/save/planAttribution";
import { linkedEventPlanCaption } from "@/lib/event/eventCardCta";
import { requestOpenMyPlan } from "@/lib/my-plan/myPlanOpenIntent";
import { toast } from "@/lib/toast";

/**
 * A tap on an outside «Купить билет» / «Записаться» link also keeps the event
 * in the parent's plan (decision 2026-12-08). We cannot see whether they bought
 * a ticket, so the caption says so honestly. Never moves an event that is
 * already planned (`keepExisting`); guests are skipped silently (401).
 * Fire-and-forget: the link opens in a new tab at the same time.
 */
export function addLinkedEventToPlan(input: {
  activityId: string;
  dateISO: string;
  planAttribution?: HomePlanAttribution;
  label: string;
  title?: string;
  sessionId?: string;
  startsAt?: string;
  coverImageUrl?: string | null;
  onAdded?: () => void;
}): void {
  void fetch("/api/save/plan", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    keepalive: true,
    body: JSON.stringify({
      activityId: input.activityId,
      date: input.dateISO,
      keepExisting: true,
      ...homePlanAttributionFields(input.planAttribution),
      ...(input.sessionId ? { activitySessionId: input.sessionId } : {}),
      ...(input.title ? { title: input.title } : {}),
      ...(input.coverImageUrl ? { coverImageUrl: input.coverImageUrl } : {}),
    }),
  })
    .then(async (res) => {
      if (!res.ok) return;
      const json = (await res.json().catch(() => null)) as { kept?: boolean; planItem?: { id?: string; created?: boolean } } | null;
      if (json?.planItem?.id) trackExternalParticipationClick({ planItemId: json.planItem.id, activityId: input.activityId, date: input.dateISO, startsAt: input.startsAt });
      if (!json || json.kept || json.planItem?.created === false) return;
      toast.success("Событие в Плане", {
        description: linkedEventPlanCaption(input.label),
        action: { label: "Открыть", onClick: () => requestOpenMyPlan() },
        duration: 6000,
      });
      window.dispatchEvent(new CustomEvent("publication-save-changed", { detail: { kind: "event", id: input.activityId } }));
      input.onAdded?.();
    })
    .catch(() => {});
}
