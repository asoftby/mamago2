"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { SaveActivityFlowAdaptive } from "@/components/activity/SaveActivityFlowAdaptive";
import type { SaveToPlanResult } from "@/components/activity/SaveToPlanModal";
import { addDaysLocal, getLocalDateKey } from "@/lib/date/localDateKey";
import { requestPlanRefetchForDate } from "@/lib/my-plan/myPlanOpenIntent";
import { toast } from "@/lib/toast";
import type { PlanItemWithActivity } from "../../types/event";
import { isLinkedEntityMove } from "../../lib/planMoveEligibility";
export { canMovePlanItem } from "../../lib/planMoveEligibility";

/** Заметке доступны любые даты — берём ближайшие два месяца, остальное листается в «Показать все даты». */
const NOTE_DATE_HORIZON_DAYS = 60;

/** What the sheet needs of an entry. The plan page has no catalog ids, so it says itself that the entry is a linked one. */
export type PlanMoveItem = Pick<PlanItemWithActivity, "id" | "source" | "date" | "activityId"> &
  Partial<Pick<PlanItemWithActivity, "articleId" | "routeId" | "planRouteSlug" | "placeId" | "planPlaceSlug" | "offerId" | "title" | "coverImageUrl">> & {
    activity?: { title: string } | null;
    updatedAt?: Date | string | null;
    linkedEntity?: boolean;
  };

type SessionsByDate = Record<string, Array<{ id: string; time: string }>>;

function formatMovedTo(dateISO: string): string {
  return new Date(`${dateISO}T12:00:00`).toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
}

/**
 * «Перенести» — та же шторка выбора даты, что и «Сохранить событие»
 * (SaveActivityFlowAdaptive), только с доступными датами записи:
 * для события — даты и сеансы из расписания, для заметки — любые даты.
 */
export function PlanMoveSheet({
  item,
  onClose,
  onMoved,
}: {
  item: PlanMoveItem | null;
  onClose: () => void;
  onMoved: (dateISO: string) => void;
}) {
  const isEntity = item ? (item.linkedEntity ?? isLinkedEntityMove({ articleId: null, routeId: null, planRouteSlug: null, placeId: null, planPlaceSlug: null, ...item })) : false;
  // A note and a place/offer/route entry accept any date; an event moves along its sessions.
  const isNote = item?.source === "MANUAL" || isEntity;
  const itemId = item?.id ?? null;
  const activityId = item?.activityId ?? null;
  const [catalog, setCatalog] = useState<{ itemId: string; dates: string[]; sessionsByDate: SessionsByDate } | null>(null);

  useEffect(() => {
    if (!itemId || isNote || !activityId) return;
    let cancelled = false;
    void fetch(`/api/save/available-plan-dates?activityId=${encodeURIComponent(activityId)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((payload: { dates?: string[]; sessionsByDate?: SessionsByDate } | null) => {
        if (cancelled) return;
        setCatalog({
          itemId,
          dates: Array.isArray(payload?.dates) ? payload.dates : [],
          sessionsByDate: payload?.sessionsByDate ?? {},
        });
      })
      .catch(() => {
        if (!cancelled) setCatalog({ itemId, dates: [], sessionsByDate: {} });
      });
    return () => {
      cancelled = true;
    };
  }, [itemId, isNote, activityId]);

  const noteDates = useMemo(() => {
    const today = getLocalDateKey();
    return Array.from({ length: NOTE_DATE_HORIZON_DAYS }, (_, i) => addDaysLocal(today, i));
  }, []);

  if (!item) return null;
  const ready = isNote || catalog?.itemId === item.id;
  if (!ready) return null;

  const title = item.title || item.activity?.title || "Запись";
  const dates = isNote ? noteDates : (catalog?.dates ?? []);
  const sessionsByDate = isNote ? undefined : catalog?.sessionsByDate;

  async function persist(result: SaveToPlanResult) {
    if (!item || result.action !== "plan") return;
    const previousDate = item.date;
    try {
      let response: Response;
      if (isEntity) {
        response = await fetch(`/api/plan/items/${item.id}/date`, {
          method: "PATCH",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            date: result.dateISO,
            expectedUpdatedAt: new Date(item.updatedAt ?? Date.now()).toISOString(),
          }),
        });
      } else if (isNote) {
        response = await fetch(`/api/plan/manual/${item.id}`, {
          method: "PATCH",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            date: result.dateISO,
            expectedUpdatedAt: new Date(item.updatedAt ?? Date.now()).toISOString(),
          }),
        });
      } else {
        response = await fetch("/api/save/plan", {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            activityId: item.activityId,
            date: result.dateISO,
            activitySessionId: result.timeSlotId ?? null,
            title: item.title ?? item.activity?.title ?? undefined,
            coverImageUrl: item.coverImageUrl ?? undefined,
          }),
        });
      }
      if (!response.ok) throw new Error("move_failed");
      requestPlanRefetchForDate(previousDate);
      requestPlanRefetchForDate(result.dateISO);
      toast.success(`Перенесли на ${formatMovedTo(result.dateISO)}`);
      onMoved(result.dateISO);
    } catch (error) {
      toast.error("Не получилось перенести", { description: "Попробуйте ещё раз" });
      throw error;
    }
  }

  return (
    <>
      {/* Затемняем «Мой план» под шторкой переноса, чтобы акцент был на ней. */}
      {typeof document !== "undefined"
        ? createPortal(
            <div
              aria-hidden
              onClick={onClose}
              className="fixed inset-0 z-[75] bg-black/45 pointer-events-auto"
            />,
            document.body,
          )
        : null}
      <SaveActivityFlowAdaptive
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      isAuthenticated
      scenario={{
        kind: "quickdate",
        title,
        moveMode: true,
        eventPlanDateOptions: dates,
        eventPlanSessionsByDate: sessionsByDate,
      }}
      source="my_plan_move"
      onPersist={persist}
    />
    </>
  );
}
