import type { SerializedPlanItem } from "@/app/(public)/me/plan/PlanPageClient";

/** Строка пустого плана: один вид во всех разделах. */
export const PLAN_EMPTY_TEXT = "m-0 text-center text-[13.5px] font-medium text-[#5C544B]";

/** Где запись по отношению к участию. Только по настоящим данным брони и билета. */
export type PlanStatus = "wait" | "todo" | "ok" | "plan";

export const PLAN_STATUS_GROUPS: ReadonlyArray<{ key: PlanStatus; title: string; tile?: string }> = [
  { key: "wait", title: "Ожидают подтверждения", tile: "Ждём" },
  { key: "todo", title: "Не записаны", tile: "Не записаны" },
  { key: "ok", title: "Подтверждено", tile: "Подтверждено" },
  { key: "plan", title: "В плане" },
];

export const PLAN_STATUS_LABEL: Record<PlanStatus, string | undefined> = {
  wait: "Ожидает подтверждения",
  todo: "Не записаны",
  ok: "Подтверждено",
  plan: undefined,
};

export const PLAN_STATUS_TONE: Record<PlanStatus, { bg: string; fg: string }> = {
  wait: { bg: "#F9EFDC", fg: "#8A4B00" },
  todo: { bg: "#FFE8DC", fg: "#A84A22" },
  ok: { bg: "#E3F1E9", fg: "#1B7A50" },
  plan: { bg: "#F6F1E9", fg: "#3A332B" },
};

export function planStatusOf(item: Pick<SerializedPlanItem, "booking" | "externalParticipation" | "activity">): PlanStatus {
  const booking = item.booking?.status;
  if (booking === "NEW") return "wait";
  if (booking === "CONFIRMED" || booking === "COMPLETED") return "ok";
  if (item.externalParticipation?.confirmed) return "ok";
  // Отклонённая, отменённая или просроченная бронь — снова «не записаны».
  if (booking || item.externalParticipation || item.activity?.cta) return "todo";
  return "plan";
}
