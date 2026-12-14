"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { toast } from "@/lib/toast";
import {
  applyAlternative,
  buildDraftBody,
  canGoBack,
  emptyHistory,
  markExhausted,
  popDraft,
  pushDraft,
  removeItem,
  restartVariants,
  toDraft,
  MAX_TARGET_COUNT,
  type DraftHistory,
  type DraftItem,
  type DraftResponse,
  type ScenarioMode,
} from "../lib/dayScenarioUi/model";

export type DraftErrorKind = "rate_limited" | "unavailable" | "requires_auth" | "failed";

export type DateDraftState = {
  history: DraftHistory;
  loading: boolean;
  error: DraftErrorKind | null;
};

type Action =
  | { type: "reset"; dates: string[] }
  | { type: "loading"; date: string }
  | { type: "error"; date: string; error: DraftErrorKind }
  | { type: "history"; date: string; history: DraftHistory };

const fresh = (): DateDraftState => ({ history: emptyHistory(), loading: true, error: null });

function reducer(state: Record<string, DateDraftState>, action: Action): Record<string, DateDraftState> {
  switch (action.type) {
    case "reset":
      return Object.fromEntries(action.dates.map((date) => [date, fresh()]));
    case "loading":
      return { ...state, [action.date]: { ...(state[action.date] ?? fresh()), loading: true, error: null } };
    case "error":
      return { ...state, [action.date]: { ...(state[action.date] ?? fresh()), loading: false, error: action.error } };
    case "history":
      return { ...state, [action.date]: { history: action.history, loading: false, error: null } };
  }
}

class DraftApiError extends Error {
  constructor(readonly kind: DraftErrorKind) {
    super(kind);
  }
}

async function postDraft(body: unknown, signal: AbortSignal): Promise<DraftResponse> {
  const res = await fetch("/api/plan/day-scenario/draft", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (res.status === 429) throw new DraftApiError("rate_limited");
  if (res.status === 404) throw new DraftApiError("unavailable");
  // A guest used up the allowance of built days: the way on is signing in.
  if (res.status === 403) throw new DraftApiError("requires_auth");
  if (!res.ok) throw new DraftApiError("failed");
  return (await res.json()) as DraftResponse;
}

export type DayScenarioDraftApi = {
  byDate: Record<string, DateDraftState>;
  /** All initially requested days are settled (including empty or quota-blocked days). */
  pending: boolean;
  /** "Другой вариант": a new variant that does not repeat a filler place already shown; may answer "exhausted". */
  another: (date: string) => void;
  /** "Показать заново" after "Мы показали всё, что подходит". */
  restart: (date: string) => void;
  /** "Вернуть прошлый": restore the previous draft, no request. */
  goBack: (date: string) => void;
  /** "Убрать": drop one point locally. */
  remove: (date: string, activityId: string) => void;
  /** "Добавить ещё": keep the points, ask for one more. */
  addMore: (date: string) => void;
  /** "Заменить": up to 3 whole-day variants, one request. Resolves to null on failure. */
  loadAlternatives: (date: string, activityId: string) => Promise<DraftItem[][] | null>;
  /** The chosen alternative replaces the draft. */
  chooseAlternative: (date: string, items: DraftItem[]) => void;
  retry: (date: string) => void;
  /** «Изменить день»: saved points the draft cannot show (no longer in the pool); a save keeps them as they are. */
  kept: { kind: "event" | "place"; activityId: string }[];
};

/**
 * Drafts for one or two days (the weekend). Everything that changes the audience, the mode or
 * the days starts every day over with a fresh build; the actions then work on one day.
 * Stale answers are dropped: only the newest request of a day may change its state.
 */
export function useDayScenarioDraft(input: {
  enabled: boolean;
  city: string;
  dates: string[];
  /** undefined until the user picks: the first build then uses the family's saved mode and every later request the mode it reported. */
  mode?: ScenarioMode;
  ageRanges: string[];
  personaIds: string[];
  /** A guest's anonymous id: the server counts the first build of each date against the guest quota. Undefined for a member. */
  anonymousId?: string;
  /**
   * «Изменить день»: the saved points of the first day. The first draft of that day is a rebuild around them (all
   * pinned, as many points as were saved) instead of a fresh build, so the day opens as it is in the plan.
   */
  seed?: { kind: "event" | "place"; activityId: string; startsAt: string }[] | null;
}): DayScenarioDraftApi {
  const { enabled, city, dates, mode, ageRanges, personaIds, seed, anonymousId } = input;
  const [kept, setKept] = useState<{ kind: "event" | "place"; activityId: string }[]>([]);
  const seedRef = useRef(seed);
  seedRef.current = seed;
  const firstDateRef = useRef(dates[0]);
  firstDateRef.current = dates[0];
  const [byDate, dispatch] = useReducer(reducer, {} as Record<string, DateDraftState>);
  const generation = useRef(0);
  const [initialPending, setInitialPending] = useState(false);
  const currentItems = useRef<Record<string, DraftItem[]>>({});
  const requests = useRef<Promise<unknown>>(Promise.resolve());
  const alternativeControllers = useRef(new Set<AbortController>());
  const stateRef = useRef(byDate);
  stateRef.current = byDate;
  const seq = useRef<Record<string, number>>({});
  const controllers = useRef<Record<string, AbortController>>({});

  const queryKey = JSON.stringify([enabled, city, dates, mode, ageRanges, personaIds, anonymousId]);
  const query = useMemo(
    () => (date: string) => ({ city, date, mode, ageRanges, personaIds, anonymousId, editScenario: Boolean(seedRef.current?.length) }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- queryKey is the serialized identity of these inputs
    [queryKey],
  );
  const queryRef = useRef(query);
  queryRef.current = query;
  /** The query of a later action: the user's pick, else the mode the day's first answer reported (never silently the car). */
  const queryFor = useCallback((date: string) => {
    const q = queryRef.current(date);
    return { ...q, mode: q.mode ?? stateRef.current[date]?.history.current?.mode };
  }, []);

  // One network computation at a time per screen, even during a mode/parameter change.
  // Exclusions are read when the request actually starts, not from stale render state.
  const enqueue = useCallback((date: string, body: ReturnType<typeof buildDraftBody>, signal: AbortSignal) => {
    const run = requests.current.then(async () => {
      if (signal.aborted) throw new DOMException("Aborted", "AbortError");
      const excludeActivityIds = Object.entries(currentItems.current)
        .filter(([other]) => other !== date)
        .flatMap(([, items]) => items.map(item => item.activityId));
      return postDraft({ ...body, excludeActivityIds: [...new Set([...(body.excludeActivityIds ?? []), ...excludeActivityIds])].slice(0, 100) }, signal);
    });
    requests.current = run.catch(() => undefined);
    return run;
  }, []);

  const updateHistory = useCallback((date: string, history: DraftHistory) => {
    currentItems.current[date] = history.current?.items ?? [];
    dispatch({ type: "history", date, history });
  }, []);

  const request = useCallback(async (date: string, body: ReturnType<typeof buildDraftBody>): Promise<DraftResponse | null> => {
    controllers.current[date]?.abort();
    const controller = new AbortController();
    controllers.current[date] = controller;
    const mine = (seq.current[date] = (seq.current[date] ?? 0) + 1);
    dispatch({ type: "loading", date });
    try {
      const response = await enqueue(date, body, controller.signal);
      return !controller.signal.aborted && seq.current[date] === mine ? response : null;
    } catch (error) {
      if (!controller.signal.aborted && seq.current[date] === mine && !(error instanceof DOMException && error.name === "AbortError")) {
        dispatch({ type: "error", date, error: error instanceof DraftApiError ? error.kind : "failed" });
      }
      return null;
    }
  }, [enqueue]);

  const build = useCallback(
    async (date: string) => {
      const saved = seedRef.current;
      const seeded = saved && saved.length > 0 && date === firstDateRef.current;
      const run = generation.current;
      const response = await request(
        date,
        seeded
          ? buildDraftBody(queryRef.current(date), "rebuild", { items: saved as unknown as DraftItem[], pinAll: true, targetCount: saved.length })
          : buildDraftBody(queryRef.current(date), "build"),
      );
      if (response && generation.current === run) {
        updateHistory(date, pushDraft(emptyHistory(), toDraft(response), 0));
        // Saved points the pool no longer holds cannot be drawn, but they stay in the day: remembered for the save.
        if (seeded) {
          const missing = new Set(response.unpooledPinnedIds ?? []);
          setKept(saved.filter((point) => missing.has(point.activityId)).map((point) => ({ kind: point.kind, activityId: point.activityId })));
        }
      }
    },
    [request, updateHistory],
  );

  // A new audience / mode / day set: start every day over.
  useEffect(() => {
    if (!enabled || dates.length === 0) return;
    const run = ++generation.current;
    currentItems.current = {};
    setKept([]);
    setInitialPending(true);
    dispatch({ type: "reset", dates });
    void (async () => {
      // Sequential builds ensure later dates cannot repeat earlier points.
      for (const date of dates) {
        if (generation.current !== run) return;
        await build(date);
      }
      if (generation.current === run) setInitialPending(false);
    })();
    return () => {
      generation.current++;
      for (const controller of Object.values(controllers.current)) controller.abort();
      for (const controller of alternativeControllers.current) controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- queryKey covers enabled/city/dates/mode/ages/personas
  }, [queryKey, build]);

  const another = useCallback(
    async (date: string) => {
      const history = stateRef.current[date]?.history;
      if (!history?.current) return;
      const variant = history.variant + 1;
      const run = generation.current;
      const response = await request(
        date,
        buildDraftBody(queryFor(date), "another", { variant, items: history.current.items, shown: history.shown }),
      );
      if (!response || generation.current !== run) return;
      const latest = stateRef.current[date]?.history ?? history;
      updateHistory(date, response.exhausted ? markExhausted(latest) : pushDraft(latest, toDraft(response), response.variant));
    },
    [request, queryFor, updateHistory],
  );

  const restart = useCallback((date: string) => {
    const history = stateRef.current[date]?.history;
    if (history) updateHistory(date, restartVariants(history));
  }, [updateHistory]);

  const goBack = useCallback((date: string) => {
    const history = stateRef.current[date]?.history;
    if (history && canGoBack(history)) {
      const restored = popDraft(history);
      const usedElsewhere = new Set(Object.entries(currentItems.current).filter(([other]) => other !== date).flatMap(([, items]) => items.map(item => item.activityId)));
      if (!restored.current?.items.some(item => usedElsewhere.has(item.activityId))) updateHistory(date, restored);
      else toast.message("Этот вариант уже используется в другом дне плана");
    }
  }, [updateHistory]);

  const remove = useCallback((date: string, activityId: string) => {
    const history = stateRef.current[date]?.history;
    if (history) updateHistory(date, removeItem(history, activityId));
  }, [updateHistory]);

  const addMore = useCallback(
    async (date: string) => {
      const history = stateRef.current[date]?.history;
      if (!history?.current || history.current.items.length >= MAX_TARGET_COUNT) return;
      const items = history.current.items;
      const run = generation.current;
      const response = await request(
        date,
        buildDraftBody(queryFor(date), "rebuild", { variant: history.variant, items, pinAll: true, targetCount: items.length + 1 }),
      );
      if (response && generation.current === run) updateHistory(date, pushDraft(stateRef.current[date]?.history ?? history, toDraft(response), history.variant));
    },
    [request, queryFor, updateHistory],
  );

  const loadAlternatives = useCallback(async (date: string, activityId: string): Promise<DraftItem[][] | null> => {
    const history = stateRef.current[date]?.history;
    if (!history?.current) return null;
    const controller = new AbortController();
    alternativeControllers.current.add(controller);
    try {
      // Not routed through `request`: opening the sheet must not blank the draft behind it.
      const response = await enqueue(
        date, buildDraftBody(queryFor(date), "alternatives", { items: history.current.items, replaceActivityId: activityId }),
        controller.signal,
      );
      return controller.signal.aborted ? null : response.alternatives;
    } catch {
      return null;
    } finally { alternativeControllers.current.delete(controller); }
  }, [queryFor, enqueue]);

  const chooseAlternative = useCallback((date: string, items: DraftItem[]) => {
    const history = stateRef.current[date]?.history;
    if (history) {
      const usedElsewhere = new Set(Object.entries(currentItems.current).filter(([other]) => other !== date).flatMap(([, points]) => points.map(item => item.activityId)));
      if (!items.some(item => usedElsewhere.has(item.activityId))) updateHistory(date, applyAlternative(history, items));
      else toast.message("Выберите другой вариант: это место уже есть в другом дне");
    }
  }, [updateHistory]);

  const retry = useCallback(
    (date: string) => {
      const history = stateRef.current[date]?.history;
      if (history?.current) void another(date);
      else void build(date);
    },
    [another, build],
  );

  const pending = enabled && (initialPending || dates.some(date => !byDate[date] || byDate[date].loading));
  return useMemo(
    () => ({
      byDate,
      pending,
      another: (date: string) => void another(date),
      restart,
      goBack,
      remove,
      addMore: (date: string) => void addMore(date),
      loadAlternatives,
      chooseAlternative,
      retry,
      kept,
    }),
    [byDate, pending, another, restart, goBack, remove, addMore, loadAlternatives, chooseAlternative, retry, kept],
  );
}
