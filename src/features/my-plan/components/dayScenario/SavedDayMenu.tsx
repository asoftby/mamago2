"use client";

import { useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { toast } from "@/lib/toast";
import { invalidatePlanDayMarkers } from "@/features/plan-calendar/usePlanDayCounts";
import { requestPlanRefetchForDate } from "@/lib/my-plan/myPlanOpenIntent";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { PLAN_FOCUS } from "../v3/planChipStyles";
import { pairLinkLabel, savedDayMenuLabel, type PairDay } from "../../lib/dayScenarioUi/model";

const MENU_ITEM = `mp-font-ui flex min-h-11 w-full items-center rounded-xl px-3 text-left text-[15px] font-medium text-[var(--mp-tx)] transition-colors hover:bg-[var(--mp-bg)] ${PLAN_FOCUS}`;

/**
 * The ⋯ menu at the day's heading, shown only when the day is a saved «День от mamaGo»: go to the other day of the
 * weekend, change the day, delete this day or the weekend. Only what the scenario created is removed; the user's own
 * entries stay. (It replaces the separate banner that used to sit above the heading.)
 */
export function SavedDayMenu({
  date,
  count,
  pair,
  onOpenDate,
  onEdit,
}: {
  date: string;
  count: number;
  pair: PairDay | null;
  onOpenDate: (date: string) => void;
  /** «Изменить день»: opens the draft with the saved points. */
  onEdit?: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmWeekend, setConfirmWeekend] = useState(false);
  const [busy, setBusy] = useState(false);
  const label = savedDayMenuLabel(count);
  const scope = pair ? "group" : "day";

  // «Поделиться»: the link to the day (to the weekend when it is one) goes to the system share sheet or the clipboard.
  const share = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/plan/day-scenario/share?date=${encodeURIComponent(date)}&scope=${scope}`, { method: "POST", credentials: "include" });
      if (!response.ok) throw new Error(String(response.status));
      const { path } = (await response.json()) as { path: string };
      const url = `${window.location.origin}${path}`;
      if (typeof navigator.share === "function") {
        try {
          await navigator.share({ title: pair ? "План от mamaGo" : "День от mamaGo", url });
          return;
        } catch (error) {
          if (error instanceof DOMException && error.name === "AbortError") return; // the user closed the sheet
        }
      }
      await navigator.clipboard.writeText(url);
      toast.success("Ссылка скопирована");
    } catch {
      toast.error("Не удалось получить ссылку. Попробуйте ещё раз.");
    } finally {
      setBusy(false);
      setMenuOpen(false);
    }
  };

  const unshare = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/plan/day-scenario/share?date=${encodeURIComponent(date)}&scope=${scope}`, { method: "DELETE", credentials: "include" });
      if (!response.ok) throw new Error(String(response.status));
      toast.success("Ссылка закрыта");
    } catch {
      toast.error("Не удалось закрыть ссылку. Попробуйте ещё раз.");
    } finally {
      setBusy(false);
      setMenuOpen(false);
    }
  };

  const remove = async (scope: "day" | "group") => {
    if (busy) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/plan/day-scenario/saved?date=${encodeURIComponent(date)}&scope=${scope}`, { method: "DELETE", credentials: "include" });
      if (!response.ok) throw new Error(String(response.status));
      const { dates } = (await response.json()) as { dates: string[] };
      invalidatePlanDayMarkers();
      for (const changed of dates) requestPlanRefetchForDate(changed);
      toast.success(scope === "group" ? "Период удалён из плана" : "День удалён из плана");
    } catch {
      toast.error("Не удалось удалить. Попробуйте ещё раз.");
    } finally {
      setBusy(false);
      setMenuOpen(false);
      setConfirmWeekend(false);
    }
  };

  return (
    <>
      <Popover open={menuOpen} onOpenChange={setMenuOpen}>
        <PopoverTrigger asChild>
          <button type="button" aria-label={`Действия с днём: ${label}`} disabled={busy} className={`-my-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--mp-tx)] transition-colors hover:bg-[var(--mp-card)] disabled:opacity-40 ${PLAN_FOCUS}`}>
            <MoreHorizontal className="h-5 w-5" strokeWidth={1.8} aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-[250px] rounded-2xl border border-[var(--mp-line)] bg-[var(--surface)] p-1.5 shadow-lg">
          <p className="mp-font-ui m-0 px-3 pb-1 pt-1.5 text-[12.5px] font-semibold text-[var(--mp-ac-dark)]">✦ {label}</p>
          {pair ? (
            <button
              type="button"
              className={MENU_ITEM}
              onClick={() => {
                setMenuOpen(false);
                onOpenDate(pair.date);
              }}
            >
              {pairLinkLabel(pair)}
            </button>
          ) : null}
          {onEdit ? (
            <button
              type="button"
              className={MENU_ITEM}
              onClick={() => {
                setMenuOpen(false);
                onEdit();
              }}
            >
              Изменить день
            </button>
          ) : null}
          <button type="button" className={MENU_ITEM} onClick={() => void share()}>{pair ? "Поделиться периодом" : "Поделиться"}</button>
          <button type="button" className={MENU_ITEM} onClick={() => void unshare()}>Закрыть ссылку</button>
          <button type="button" className={MENU_ITEM} onClick={() => void remove("day")}>Удалить день от mamaGo</button>
          {pair ? (
            <button
              type="button"
              className={MENU_ITEM}
              onClick={() => {
                setMenuOpen(false);
                setConfirmWeekend(true);
              }}
            >
              Удалить весь период
            </button>
          ) : null}
        </PopoverContent>
      </Popover>
      <AlertDialog open={confirmWeekend} onOpenChange={setConfirmWeekend}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить весь период?</AlertDialogTitle>
            <AlertDialogDescription>Все дни этого сохранённого периода «от mamaGo» уйдут из плана. Ваши собственные записи останутся.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Оставить</AlertDialogCancel>
            <AlertDialogAction onClick={() => void remove("group")}>Удалить</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
