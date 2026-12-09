import { requestPlanRefetchForDate } from "@/lib/my-plan/myPlanOpenIntent";

export async function postExternalParticipation(input: { planItemId: string; activityId: string; date: string; startsAt?: string | null; action: "click" | "yes" | "undo" }) {
  const res = await fetch("/api/plan/external-participation", { method: "POST", credentials: "include", keepalive: true,
    headers: { "content-type": "application/json" }, body: JSON.stringify(input) });
  if (!res.ok) throw new Error("external_participation_failed");
  requestPlanRefetchForDate(input.date);
}
export function trackExternalParticipationClick(input: { planItemId: string; activityId: string; date: string; startsAt?: string | null }) {
  void postExternalParticipation({ ...input, action: "click" }).catch(() => {});
}
