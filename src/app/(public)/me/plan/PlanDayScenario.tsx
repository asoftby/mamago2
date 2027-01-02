"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowRightIcon, SearchIcon } from "@/components/icons/solar";
import { useOptionalCity } from "@/contexts/CityContext";
import { useFamilyPersona } from "@/contexts/FamilyPersonaContext";
import { DayScenarioOverlay } from "@/features/my-plan/components/dayScenario/DayScenarioOverlay";
import { SavedDayMenu } from "@/features/my-plan/components/dayScenario/SavedDayMenu";
import { MY_PLAN_V3_TOKENS } from "@/features/my-plan/components/v3/myPlanV3Tokens";
import { useDayScenarioEnabled } from "@/features/my-plan/hooks/useDayScenarioEnabled";
import { entryLabel, pairOf } from "@/features/my-plan/lib/dayScenarioUi/model";
import { usePlanScenarioDays } from "@/features/plan-calendar/usePlanDayCounts";
import { addDays, todayKey } from "@/lib/date/dateKey";
import { applyGuestDayScenarioAndAnnounce } from "@/lib/my-plan/applyGuestDayScenario";
import { toast } from "@/lib/toast";
import type { SerializedPlanItem } from "./PlanPageClient";
import { SELF_LABEL } from "@/lib/family/selfLabel";

type Seed = { kind: "event" | "place"; activityId: string; startsAt: string }[];

/** Запись дня уже есть среди точек подборки. У мест календарь не отдаёт id, поэтому сверяем время. */
function isSeedPoint(point: Seed[number], item: SerializedPlanItem) {
  if (point.kind === "event") return point.activityId === item.activityId;
  return !item.activityId && item.startsAt != null && new Date(item.startsAt).getTime() === new Date(point.startsAt).getTime();
}

function ScenarioEntry({ label, hint, onClick }: { label: string; hint: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-[72px] w-full items-center gap-3 rounded-[22px] bg-[#F6F1E9] px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
      <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-white"><SearchIcon width={22} height={22} /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[17px] font-semibold leading-6 text-[#141210]">{label}</span>
        <span className="block text-sm leading-snug text-[#5C544B]">{hint}</span>
      </span>
      <ArrowRightIcon aria-hidden width={20} height={20} className="shrink-0 text-[#5C544B]" />
    </button>
  );
}

/** Гость: подборка по датам и возрасту. Собранный день сохранится после входа. */
export function GuestDayScenario() {
  const enabled = useDayScenarioEnabled();
  const city = useOptionalCity()?.citySlug ?? "minsk";
  const [open, setOpen] = useState(false);
  if (!enabled) return null;
  const today = todayKey();
  return (
    <>
      <ScenarioEntry label="Собрать день" hint="Подберём места и события на выходные" onClick={() => setOpen(true)} />
      <DayScenarioOverlay open={open} onClose={() => setOpen(false)} audience="guest" city={city} todayIso={today} initialDate={today} />
    </>
  );
}

/** День, который гость собрал и сохранил до входа: обычная страница входа его не сохраняет, поэтому сохраняем здесь, один раз. */
export function useGuestDayRecovery(onSaved: (date: string) => void) {
  const enabled = useDayScenarioEnabled();
  useEffect(() => {
    if (!enabled) return;
    void applyGuestDayScenarioAndAnnounce()
      .then((outcome) => { if (outcome.kind === "saved" && outcome.dates[0]) onSaved(outcome.dates[0]); })
      .catch((error) => console.error("[my-plan] guest day scenario recovery failed", error));
    // Once per visit: the save itself is idempotent and deduplicated.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);
}

/** Вошедший: «Собрать день» / «Дополнить день» и меню сохранённого дня. `menu` ставится у заголовка дня. */
export function useMemberDayScenario({ date, items, selectedPeople, familyChildren, onOpenDate }: {
  date: string;
  items: SerializedPlanItem[];
  /** Выбор «Для кого» на странице: `adult:<id>` / `child:<id>`. */
  selectedPeople: string[];
  familyChildren: Array<{ id: string; name: string }>;
  onOpenDate: (date: string) => void;
}) {
  const enabled = useDayScenarioEnabled();
  const city = useOptionalCity()?.citySlug ?? "minsk";
  const family = useFamilyPersona();
  const [open, setOpen] = useState(false);
  const [seed, setSeed] = useState<Seed | null>(null);
  // Те же порции меток, что у календаря страницы: лишних запросов нет.
  const savedDays = usePlanScenarioDays(enabled ? { from: addDays(date, -6), to: addDays(date, 6) } : null, { enabled });
  const saved = enabled ? savedDays[date] : undefined;

  const startEdit = useCallback(async () => {
    try {
      const response = await fetch(`/api/plan/day-scenario/saved?date=${encodeURIComponent(date)}`, { credentials: "include" });
      if (!response.ok) throw new Error(String(response.status));
      const { points } = (await response.json()) as { points: Seed };
      if (points.length === 0) throw new Error("empty");
      setSeed(points.map(({ kind, activityId, startsAt }) => ({ kind, activityId, startsAt })));
      setOpen(true);
    } catch {
      toast.error("Не удалось открыть день для изменения. Попробуйте ещё раз.");
    }
  }, [date]);

  const today = todayKey();
  if (!enabled) return { menu: null, entry: null };

  const people: Array<{ id: string; label: string; kind: "adult" | "child" }> = (family?.personas ?? []).map((person) => ({
    id: person.id,
    label: person.kind === "adult" ? SELF_LABEL : person.displayName?.trim() || "Ребёнок",
    kind: person.kind === "adult" ? "adult" : "child",
  }));
  for (const child of familyChildren) {
    if (!people.some((person) => person.id === child.id)) people.push({ id: child.id, label: child.name, kind: "child" });
  }

  return {
    menu: saved ? (
      <span style={MY_PLAN_V3_TOKENS} className="ml-auto self-center">
        <SavedDayMenu date={date} count={saved.count} pair={pairOf(date, savedDays)} onOpenDate={onOpenDate} onEdit={() => void startEdit()} />
      </span>
    ) : null,
    entry: date < today ? null : (
      <>
        <ScenarioEntry
          label={entryLabel(items.length > 0)}
          hint={`Места и события на ${date === today ? "сегодня" : date === addDays(today, 1) ? "завтра" : "этот день"}`}
          onClick={() => { setSeed(null); setOpen(true); }}
        />
        <DayScenarioOverlay
          key={date}
          open={open}
          onClose={() => setOpen(false)}
          audience="member"
          city={city}
          todayIso={today}
          initialDate={date}
          people={people}
          initialPersonaIds={selectedPeople.map((value) => value.slice(value.indexOf(":") + 1))}
          seed={seed}
          ownEntries={items
            .filter((item) => !seed?.some((point) => isSeedPoint(point, item)))
            .map((item) => ({ startsAt: item.startsAt, title: item.title?.trim() || item.activity?.title || "Запись" }))}
          hasPlanItems={items.length > 0}
        />
      </>
    ),
  };
}
