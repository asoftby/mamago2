import { homePlanAttributionFields, type HomePlanAttribution } from "./planAttribution";
import type { SaveToPlanResult } from "@/components/activity/SaveToPlanModal";
import { readPlanRestore, type PlanRestore } from "@/lib/my-plan/planUndo";

export type PlanSaveOutcome = {
  response?: { planItem?: { id?: string; created?: boolean } } | null;
  restore?: PlanRestore | null;
};

export type PersistActivityMeta = {
  activityId: string;
  planAttribution?: HomePlanAttribution;
  offerId?: string;
  title: string;
  coverImageUrl?: string | null;
};

/**
 * Общая клиентская логика: план / идеи / снять с идей.
 * Вызывается после осознанного выбора (и после входа, если нужен auth).
 */
export async function persistActivitySave(
  result: SaveToPlanResult,
  meta: PersistActivityMeta,
): Promise<PlanSaveOutcome> {
  if (result.action === "cancel") return {};

  if (result.action === "plan") {
    const res = await fetch("/api/save/plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        activityId: meta.activityId,
        date: result.dateISO,
              ...(result.selectedPersonaIds ? { selectedPersonaIds: result.selectedPersonaIds } : {}),
        ...homePlanAttributionFields(meta.planAttribution),
        ...(result.visibility ? { visibility: result.visibility } : {}),
        title: meta.title,
        coverImageUrl: meta.coverImageUrl,
      }),
    });
    if (!res.ok) throw new Error("plan_save_failed");
    return { response: await res.json().catch(() => null) };
  }

  if (result.action === "ideas") {
    const body = meta.offerId
      ? { offerId: meta.offerId }
      : { activityId: meta.activityId };
    const res = await fetch("/api/save/idea", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error("idea_save_failed");
    return {};
  }

  if (result.action === "remove-idea") {
    const query = meta.offerId
      ? `offerId=${encodeURIComponent(meta.offerId)}`
      : `activityId=${encodeURIComponent(meta.activityId)}`;
    const res = await fetch(`/api/save/idea?${query}`, { method: "DELETE" });
    if (!res.ok) throw new Error("idea_remove_failed");
    return {};
  }

  if (result.action === "remove-plan") {
    const res = await fetch(
      `/api/save/plan?planItemId=${encodeURIComponent(result.planItemId)}`,
      { method: "DELETE" },
    );
    if (!res.ok) throw new Error("plan_remove_failed");
    return { restore: await readPlanRestore(res) };
  }
  return {};
}
