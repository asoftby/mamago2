"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SaveToPlanModal } from "@/components/activity/SaveToPlanModal";
import { persistIdeaCollectionSelection } from "@/features/save/persistIdeaCollectionSelection";
import { requestPlanRefetchForDate } from "@/lib/my-plan/myPlanOpenIntent";
import { AccountPage } from "@/components/account/AccountPage";
import { PlanTabs } from "@/components/account/PlanTabs";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ArrowLeftIcon, CheckIcon, HeartFilledIcon, LightbulbIcon, PlusIcon } from "@/components/icons/solar";
import { toast } from "@/lib/toast";
import { toastAddedToPlan } from "@/lib/my-plan/toastAddedToPlan";
import { planAddUndo, readPlanRestore, toastRemovedFromPlan } from "@/lib/my-plan/planUndo";
import type { IdeaItem } from "@/app/(public)/me/ideas/types";
import { sortIdeasPastLast } from "@/app/(public)/me/ideas/sortIdeas";
import {
  collectionTarget,
  updateCollectionCounts,
  visibleInCollection,
  type CollectionMemberships,
  type CollectionSummary,
} from "@/app/(public)/me/ideas/collectionState";
import { ideaKindLabel, ideaMetaLine, ideaPriceLine, isPastIdea, sortCollections, sortIdeas, type IdeaSort } from "./ideaPresentation";
import { ROW_COVER_CLASS } from "@/components/events/rowCover";

/** Окно коллекции: что в нём сейчас открыто. */
type SheetView = "new" | "menu" | "rename" | "picks" | "delete";

export type IdeasCollectionsHeader = {
  kicker: string;
  title: string;
  onBack: () => void;
};

type Props = {
  layout: "page" | "sheet";
  /** Без initialIdeas компонент сам загружает данные (экран в виджете плана). */
  initialIdeas?: IdeaItem[];
  initialCollections?: CollectionSummary[];
  initialMemberships?: CollectionMemberships;
  initialCollectionId?: string | null;
  discoveryHref?: string;
  /** sheet: шапку рисует хост (PlanScreenHeader), чтобы совпадал ритм с остальными экранами плана. */
  renderHeader?: (header: IdeasCollectionsHeader) => ReactNode;
  /** sheet: «назад» из корневого экрана идей. */
  onBack?: () => void;
  /** sheet: закрыть виджет перед переходом на страницу идеи. */
  onNavigate?: () => void;
  onIdeasCountChange?: (count: number) => void;
};

function ideaEntityKey(idea: IdeaItem): string {
  return `${idea.ideaType}:${idea.activity.id}`;
}

function mergeIdeas(current: IdeaItem[], incoming: IdeaItem[]): IdeaItem[] {
  const byEntity = new Map<string, IdeaItem>();
  for (const idea of [...current, ...incoming]) byEntity.set(ideaEntityKey(idea), idea);
  return sortIdeasPastLast([...byEntity.values()]);
}

function buildRemoveQuery(idea: IdeaItem): string {
  if (idea.ideaType === "OFFER") return `offerId=${idea.activity.id}`;
  if (idea.ideaType === "ROUTE") return `routeId=${idea.activity.id}`;
  if (idea.ideaType === "ARTICLE") return `articleId=${idea.activity.id}`;
  return `activityId=${idea.activity.id}`;
}

export function IdeasCollections({
  layout,
  initialIdeas,
  initialCollections = [],
  initialMemberships = {},
  initialCollectionId = null,
  discoveryHref = "/minsk",
  renderHeader,
  onBack,
  onNavigate,
  onIdeasCountChange,
}: Props) {
  const router = useRouter();
  const [ideas, setIdeas] = useState<IdeaItem[]>(initialIdeas ?? []);
  const [collections, setCollections] = useState<CollectionSummary[]>(initialCollections);
  const [memberships, setMemberships] = useState<CollectionMemberships>(initialMemberships);
  const [loaded, setLoaded] = useState(initialIdeas !== undefined);
  const [loadFailed, setLoadFailed] = useState(false);
  const [filter, setFilter] = useState(initialCollectionId ?? "all");
  const [sheet, setSheet] = useState<SheetView | null>(null);
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<IdeaSort>("new");
  const [planModalId, setPlanModalId] = useState<string | null>(null);

  // Идеи (кроме статей) приходят с сервера страницы или из /api/me/ideas; статьи догружаем отдельно, как раньше.
  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (initialIdeas === undefined) {
        try {
          const response = await fetch("/api/me/ideas", { cache: "no-store" });
          if (!response.ok) throw new Error("load_failed");
          const data = (await response.json()) as {
            ideas?: IdeaItem[];
            collections?: CollectionSummary[];
            memberships?: CollectionMemberships;
          };
          if (cancelled) return;
          setIdeas(data.ideas ?? []);
          setCollections(data.collections ?? []);
          setMemberships(data.memberships ?? {});
          setLoaded(true);
        } catch {
          if (cancelled) return;
          setLoadFailed(true);
          setLoaded(true);
          return;
        }
      }
      // Статьи — необязательная догрузка: её сбой не должен прятать уже загруженные идеи.
      try {
        const articles = await fetch("/api/ideas/articles");
        if (!articles.ok) return;
        const data = (await articles.json()) as { items?: IdeaItem[] };
        if (cancelled) return;
        if (Array.isArray(data.items) && data.items.length > 0) {
          setIdeas((current) => mergeIdeas(current, data.items ?? []));
        }
      } catch {
        // оставляем основной список как есть
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [initialIdeas]);

  useEffect(() => {
    if (loaded) onIdeasCountChange?.(ideas.length);
  }, [ideas.length, loaded, onIdeasCountChange]);

  useEffect(() => {
    if (loaded) onIdeasCountChange?.(ideas.length);
  }, [ideas.length, loaded, onIdeasCountChange]);

  // Выбранной коллекции больше нет (удалена/не найдена) — показываем все идеи.
  const current = collections.find((item) => item.id === filter) ?? null;
  // Поиск находит и саму идею, и коллекцию, в которой она лежит.
  const needle = query.trim().toLowerCase();
  const matches = (title: string) => title.toLowerCase().includes(needle);
  const inCurrent = current ? ideas.filter((idea) => visibleInCollection(idea, current.id, memberships)) : ideas;
  const visible = sortIdeas(needle ? inCurrent.filter((idea) => matches(idea.activity.title)) : inCurrent, sort);
  const shownCollections = sortCollections(collections, sort).filter((item) =>
    !needle || item.id === current?.id || matches(item.title) ||
    ideas.some((idea) => matches(idea.activity.title) && visibleInCollection(idea, item.id, memberships)));

  const refreshCollections = useCallback(async () => {
    try {
      const response = await fetch("/api/collections", { cache: "no-store" });
      if (!response.ok) return;
      const data = (await response.json()) as { collections?: CollectionSummary[] };
      if (Array.isArray(data.collections)) setCollections(data.collections);
    } catch {
      // Оставляем оптимистичные счётчики — обновятся при следующем действии.
    }
  }, []);

  async function putMembership(idea: IdeaItem, ids: string[]): Promise<boolean> {
    try {
      const response = await fetch("/api/save/idea/collections", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...collectionTarget(idea), collectionIds: ids }),
      });
      if (!response.ok) throw new Error("membership_failed");
      const unique = [...new Set(ids)];
      const previous = memberships[idea.id] ?? [];
      setMemberships((current) => ({ ...current, [idea.id]: unique }));
      setCollections((current) => updateCollectionCounts(current, previous, unique));
      void refreshCollections();
      return true;
    } catch {
      toast.error("Не удалось сохранить коллекции", { description: "Повторите попытку — идея не удалена" });
      return false;
    }
  }

  async function createCollection(title: string): Promise<CollectionSummary | null> {
    try {
      const response = await fetch("/api/collections", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title }),
      });
      if (!response.ok) {
        const json = (await response.json().catch(() => ({}))) as { error?: string };
        toast.error(
          json.error === "COLLECTION_EXISTS"
            ? "Такая коллекция уже есть"
            : json.error === "COLLECTION_LIMIT"
              ? "Можно создать не больше 50 коллекций"
              : "Не удалось создать коллекцию",
        );
        return null;
      }
      const result = (await response.json()) as { collection: { id: string; title: string } };
      const collection = { ...result.collection, count: 0 };
      setCollections((current) => [...current, collection]);
      void refreshCollections();
      return collection;
    } catch {
      toast.error("Не удалось создать коллекцию");
      return null;
    }
  }

  const inCollection = (collectionId: string) =>
    ideas.filter((idea) => (memberships[idea.id] ?? []).includes(collectionId)).map((idea) => idea.id);

  function openSheet(view: SheetView) {
    setName(view === "new" ? "" : (current?.title ?? ""));
    setPicked(view === "new" || !current ? [] : inCollection(current.id));
    setSheet(view);
  }

  /** Раскладывает отмеченные идеи в коллекцию и убирает снятые. */
  async function savePicks(collectionId: string) {
    for (const idea of ideas) {
      const ids = memberships[idea.id] ?? [];
      const want = picked.includes(idea.id);
      if (want === ids.includes(collectionId)) continue;
      const ok = await putMembership(idea, want ? [...ids, collectionId] : ids.filter((id) => id !== collectionId));
      if (!ok) return false;
    }
    return true;
  }

  async function renameCollection(id: string, title: string) {
    try {
      const response = await fetch(`/api/collections/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title }),
      });
      if (!response.ok) {
        const json = (await response.json().catch(() => ({}))) as { error?: string };
        toast.error(json.error === "COLLECTION_EXISTS" ? "Такая коллекция уже есть" : "Не удалось переименовать");
        return false;
      }
      setCollections((items) => items.map((item) => (item.id === id ? { ...item, title } : item)));
      return true;
    } catch {
      toast.error("Не удалось переименовать");
      return false;
    }
  }

  async function saveSheet() {
    const title = name.trim();
    if (saving || (sheet !== "picks" && !title)) return;
    setSaving(true);
    try {
      if (sheet === "new") {
        const collection = await createCollection(title);
        if (!collection) return;
        setFilter(collection.id);
        await savePicks(collection.id);
      } else if (current && sheet === "rename") {
        if (title !== current.title && !(await renameCollection(current.id, title))) return;
      } else if (current && sheet === "picks") {
        if (!(await savePicks(current.id))) return;
      }
      setSheet(null);
    } finally {
      setSaving(false);
    }
  }

  async function deleteCollection() {
    const id = current?.id;
    if (!id) return;
    try {
      const response = await fetch(`/api/collections/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!response.ok) throw new Error("delete_failed");
      setSheet(null);
      setFilter("all");
      setCollections((items) => items.filter((item) => item.id !== id));
      setMemberships((all) =>
        Object.fromEntries(Object.entries(all).map(([ideaId, ids]) => [ideaId, ids.filter((item) => item !== id)])),
      );
      toast.success("Коллекция удалена. Идеи сохранены.");
    } catch {
      toast.error("Не удалось удалить коллекцию");
    }
  }

  /** Возвращает только что убранную идею вместе с её коллекциями (маршруты API не восстанавливает). */
  async function restoreIdea(idea: IdeaItem, collectionIds: string[]) {
    const key = idea.ideaType === "OFFER" ? "offerId" : idea.ideaType === "ARTICLE" ? "articleId" : "activityId";
    try {
      const response = await fetch("/api/save/idea", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ [key]: idea.activity.id, collectionIds }),
      });
      if (!response.ok) throw new Error("restore_failed");
      setIdeas((items) => mergeIdeas(items, [idea]));
      setMemberships((all) => ({ ...all, [idea.id]: collectionIds }));
      void refreshCollections();
      router.refresh();
    } catch {
      toast.error("Не удалось вернуть идею");
    }
  }

  async function removeIdea(idea: IdeaItem, silent = false) {
    const previous = ideas;
    const collectionIds = memberships[idea.id] ?? [];
    setIdeas((items) => items.filter((item) => item.id !== idea.id));
    try {
      const response = await fetch(`/api/save/idea?${buildRemoveQuery(idea)}`, { method: "DELETE" });
      if (!response.ok) throw new Error("remove_failed");
      setMemberships((all) => {
        const next = { ...all };
        delete next[idea.id];
        return next;
      });
      void refreshCollections();
      if (!silent) {
        toast.success(
          "Убрали из идей",
          idea.ideaType === "ROUTE" ? undefined : { action: { label: "Вернуть", onClick: () => void restoreIdea(idea, collectionIds) } },
        );
      }
    } catch {
      setIdeas(previous);
      toast.error("Не удалось удалить из идей", { description: "Попробуйте ещё раз" });
    }
  }

  async function persistPlanChange(
    idea: IdeaItem,
    result: { action: "plan"; dateISO: string; visibility?: "PRIVATE" | "FAMILY" } | { action: "remove-plan"; planItemId: string },
  ) {
    try {
      const response =
        result.action === "plan"
          ? await fetch("/api/save/plan", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                ...(idea.ideaType === "ROUTE" ? { routeId: idea.activity.id } : { activityId: idea.activity.id }),
                date: result.dateISO,
                title: idea.activity.title,
                coverImageUrl: idea.activity.coverImageUrl,
                ...(result.visibility ? { visibility: result.visibility } : {}),
              }),
            })
          : await fetch(`/api/save/plan?planItemId=${encodeURIComponent(result.planItemId)}`, { method: "DELETE" });
      if (!response.ok) throw new Error("plan_change_failed");
      const reload = () => router.refresh();
      if (result.action === "remove-plan") {
        toastRemovedFromPlan(await readPlanRestore(response), reload);
      } else {
        toastAddedToPlan(result.dateISO, {
          name: idea.activity.title,
          undo: planAddUndo({
            response: await response.json().catch(() => null),
            target: idea.ideaType === "ROUTE"
              ? { routeId: idea.activity.id }
              : { activityId: idea.activity.id, title: idea.activity.title, coverImageUrl: idea.activity.coverImageUrl },
            previous: idea.isPlanned ? { date: idea.plannedDate ?? null } : null,
            date: result.dateISO,
            onDone: reload,
          }),
        });
      }
      setIdeas((current) =>
        current.map((item) =>
          item.id !== idea.id
            ? item
            : result.action === "plan"
              ? { ...item, isPlanned: true, plannedDate: result.dateISO, planStatus: "PLANNED_UPCOMING" }
              : { ...item, isPlanned: false, plannedDate: undefined, planItemId: undefined, planStatus: "UNPLANNED" },
        ),
      );
      // Стор виджета плана живёт на клиенте — просим перезагрузить затронутые даты.
      for (const date of new Set([idea.plannedDate, result.action === "plan" ? result.dateISO : undefined])) {
        if (date) requestPlanRefetchForDate(date);
      }
      router.refresh();
    } catch {
      toast.error("Не удалось изменить план", { description: "Попробуйте ещё раз" });
    }
  }

  const planningIdea = ideas.find((idea) => idea.id === planModalId) ?? null;

  function openIdea(event: React.MouseEvent<HTMLAnchorElement>, href: string) {
    if (!onNavigate) return;
    event.preventDefault();
    onNavigate();
    window.setTimeout(() => router.push(href), 0);
  }

  const chip = "flex h-11 shrink-0 items-center rounded-full px-[18px] text-[15.5px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759]";
  const main = "flex min-h-14 w-full items-center justify-center rounded-full bg-[#EF8759] text-[17px] font-semibold text-white disabled:opacity-60";
  const row = "flex min-h-14 w-full items-center text-left text-[18px] font-medium";

  const ideaRow = (idea: IdeaItem) => {
    const past = isPastIdea(idea);
    const href = past ? null : (idea.activity.publicHref ?? null);
    const meta = ideaMetaLine(idea);
    const price = ideaPriceLine(idea);
    const cover = (
      <span className={`${ROW_COVER_CLASS} flex items-center justify-center overflow-hidden rounded-2xl bg-[#F6F1E9] text-[#857B71]`}>
        {idea.activity.coverImageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={idea.activity.coverImageUrl} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
        ) : (
          <LightbulbIcon className="h-6 w-6" />
        )}
      </span>
    );
    return (
      <article key={idea.id} className={`flex items-start gap-3.5 py-2.5 ${past ? "opacity-60" : ""}`}>
        {href ? (
          <Link href={href} onClick={(event) => openIdea(event, href)} aria-hidden tabIndex={-1} className="shrink-0">{cover}</Link>
        ) : (
          <span className="shrink-0">{cover}</span>
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[14px] text-[#5C544B]">{[ideaKindLabel(idea), idea.activity.ageLabel].filter(Boolean).join(", ")}</span>
          {href ? (
            <Link href={href} onClick={(event) => openIdea(event, href)} className="text-[17px] font-semibold leading-tight text-[#141210]">{idea.activity.title}</Link>
          ) : (
            <span className="text-[17px] font-semibold leading-tight text-[#141210]">{idea.activity.title}</span>
          )}
          {meta ? <span className="text-[15px] text-[#5C544B]">{meta}</span> : null}
          {price ? <span className="text-[15px] font-semibold text-[#141210]">{price}</span> : null}
          {idea.isPlanned ? <span className="text-[15px] font-medium text-[#1b7a50]">В плане</span> : null}
          {past ? (
            <span className="text-[15px] text-[#5C544B]">Уже прошло</span>
          ) : (
            <button type="button" onClick={() => setPlanModalId(idea.id)} className="mt-1.5 h-11 self-start rounded-full bg-[#FFE8DC] px-5 text-[15px] font-semibold text-[#A84A22]">
              {idea.isPlanned ? "Изменить" : "Добавить в план"}
            </button>
          )}
        </div>
        <button type="button" onClick={() => void removeIdea(idea)} aria-label={`Убрать из идей: ${idea.activity.title}`} className="-mr-2.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#EF8759]">
          <HeartFilledIcon className="h-6 w-6" />
        </button>
      </article>
    );
  };

  const body = !loaded ? (
    <p className="py-10 text-center text-[16px] text-[#5C544B]">Загружаем идеи…</p>
  ) : loadFailed ? (
    <p className="py-10 text-center text-[16px] text-[#5C544B]">Не удалось загрузить идеи. Проверьте соединение и откройте экран ещё раз.</p>
  ) : (
    <>
      {ideas.length > 1 || collections.length > 1 ? (
        <>
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Найти идею или коллекцию" aria-label="Поиск по идеям"
            className="mb-2 h-14 w-full rounded-[20px] bg-[#F6F1E9] px-5 text-[18px] text-[#141210] outline-none focus:ring-2 focus:ring-[#EF8759]" />
          <div role="group" aria-label="Сортировка" className="-mx-6 flex gap-2 overflow-x-auto px-6 py-1 [scrollbar-width:none]">
            {([["new", "Новые"], ["az", "А–Я"], ...(collections.length > 1 ? [["big", "Больше идей"] as const] : [])] as const).map(([key, label]) => (
              <button key={key} type="button" aria-pressed={sort === key} onClick={() => setSort(key)}
                className={`${chip} ${sort === key ? "bg-[#FFE8DC] text-[#A84A22]" : "bg-[#F6F1E9] text-[#141210]"}`}>
                {label}
              </button>
            ))}
          </div>
        </>
      ) : null}
      <div className="-mx-6 flex gap-2 overflow-x-auto px-6 py-1 [scrollbar-width:none]">
        {[{ id: "all", title: "Все" }, ...shownCollections].map((item) => {
          const on = item.id === (current?.id ?? "all");
          return (
            <button key={item.id} type="button" aria-pressed={on} onClick={() => setFilter(item.id)} className={`${chip} ${on ? "bg-[#EF8759] text-white" : "bg-[#F6F1E9] text-[#141210]"}`}>
              {item.title}
            </button>
          );
        })}
        <button type="button" aria-label="Новая коллекция" onClick={() => openSheet("new")} className={`${chip} w-11 justify-center bg-[#F6F1E9] !px-0 text-[#141210]`}>
          <PlusIcon className="h-5 w-5" />
        </button>
      </div>

      {current ? (
        <div className="mt-4 flex items-center justify-between gap-3">
          <h2 className="min-w-0 break-words text-[24px] font-semibold leading-tight tracking-tight text-[#141210]">{current.title}</h2>
          <button type="button" aria-label="Действия с коллекцией" onClick={() => openSheet("menu")} className="-mr-2.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[22px] font-bold tracking-widest text-[#141210]">
            ⋯
          </button>
        </div>
      ) : null}

      {visible.length ? (
        <div className="mt-3">{visible.map(ideaRow)}</div>
      ) : needle ? (
        <p className="mt-4 text-[17px] text-[#5C544B]">Ничего не нашли. Попробуйте другое слово.</p>
      ) : current ? (
        <p className="mt-4 text-[17px] text-[#5C544B]">Здесь пока пусто.</p>
      ) : (
        <div className="flex flex-col items-center px-2 py-10 text-center">
          <span className="flex h-20 w-20 items-center justify-center rounded-full bg-[#F6F1E9] text-[#141210]">
            <LightbulbIcon className="h-9 w-9" />
          </span>
          <h2 className="mt-5 text-[21px] font-semibold text-[#141210]">Идей пока нет</h2>
          <p className="mt-2 text-[16px] text-[#5C544B]">Нажимайте на сердечко, чтобы сохранить сюда.</p>
          <Link href={discoveryHref} onClick={(event) => openIdea(event, discoveryHref)} className={`${main} mt-6`}>Куда пойти</Link>
        </div>
      )}
    </>
  );

  const deeper = sheet === "rename" || sheet === "picks" || sheet === "delete";
  const sheetTitle =
    sheet === "new" ? "Новая коллекция"
    : sheet === "rename" ? "Переименовать"
    : sheet === "delete" ? `Удалить «${current?.title ?? ""}»?`
    : (current?.title ?? "");

  const collectionSheet = (
    <Dialog open={sheet !== null} onOpenChange={(open) => { if (!open) setSheet(null); }}>
      <DialogContent className="flex max-h-[92vh] max-w-md flex-col overflow-hidden bg-white p-0 pt-6" aria-describedby={undefined}>
        <div className="min-h-0 overflow-y-auto px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          <div className="flex items-center gap-2 pr-12">
            {deeper ? (
              <button type="button" aria-label="Назад" onClick={() => setSheet("menu")} className="-ml-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-full">
                <ArrowLeftIcon className="h-6 w-6" />
              </button>
            ) : null}
            <DialogTitle className="min-w-0 break-words text-left text-[26px] font-semibold leading-tight tracking-tight text-[#141210]">{sheetTitle}</DialogTitle>
          </div>

          {sheet === "menu" ? (
            <div className="mt-3">
              <button type="button" className={row} onClick={() => openSheet("rename")}>Переименовать</button>
              <button type="button" className={row} onClick={() => openSheet("picks")}>Добавить или убрать идеи</button>
              <button type="button" className={`${row} text-[#B3261E]`} onClick={() => setSheet("delete")}>Удалить</button>
            </div>
          ) : sheet === "delete" ? (
            <div className="mt-3">
              <p className="mb-5 text-[17px] text-[#5C544B]">Сами идеи не пропадут, они останутся во «Все».</p>
              <button type="button" className={`${main} !bg-[#B3261E]`} onClick={() => void deleteCollection()}>Удалить</button>
              <button type="button" className="min-h-[52px] w-full text-[16px] font-medium" onClick={() => setSheet("menu")}>Оставить</button>
            </div>
          ) : (
            <form className="mt-4" onSubmit={(event) => { event.preventDefault(); void saveSheet(); }}>
              {sheet === "picks" ? null : (
                <input value={name} maxLength={60} onChange={(event) => setName(event.target.value)} placeholder="Название" aria-label="Название коллекции"
                  className="h-14 w-full rounded-[20px] bg-[#F6F1E9] px-5 text-[18px] text-[#141210] outline-none focus:ring-2 focus:ring-[#EF8759]" />
              )}
              {sheet === "rename" ? null : (
                <div className="mt-2">
                  {ideas.map((idea) => {
                    const on = picked.includes(idea.id);
                    return (
                      <button key={idea.id} type="button" aria-pressed={on} onClick={() => setPicked(on ? picked.filter((id) => id !== idea.id) : [...picked, idea.id])}
                        className="flex min-h-12 w-full items-center justify-between gap-3 py-1 text-left text-[16px] text-[#141210]">
                        <span>{idea.activity.title}</span>
                        <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white ${on ? "bg-[#EF8759]" : "bg-[#E8E1D8]"}`}>
                          <CheckIcon className="h-4 w-4" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
              <button type="submit" className={`${main} mt-4`} disabled={saving || (sheet !== "picks" && !name.trim())}>Сохранить</button>
            </form>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );

  const root = (
    <div>
      {layout === "sheet"
        ? renderHeader?.({ kicker: "Мои идеи", title: "Идеи", onBack: onBack ?? (() => undefined) })
        : null}
      <div className={layout === "sheet" ? "px-6 pb-6" : ""}>{body}</div>
      {collectionSheet}

      <SaveToPlanModal
        open={planModalId !== null}
        onOpenChange={(open) => {
          if (!open) setPlanModalId(null);
        }}
        scenario={{
          kind: "quickdate",
          title: planningIdea?.activity.title ?? "",
          eventPlanDateISO: planningIdea?.activity.dateStart ?? undefined,
          eventPlanDateEndISO: planningIdea?.activity.dateEnd ?? undefined,
          ticket: planningIdea
            ? {
                title: planningIdea.activity.title,
                imageUrl: planningIdea.activity.coverImageUrl,
                venue: planningIdea.activity.placeTitle,
                address: planningIdea.activity.addressLabel,
                priceMode: planningIdea.activity.priceFrom === 0 ? "FREE" : planningIdea.activity.priceFrom != null ? "FROM" : "UNKNOWN",
                priceValue: planningIdea.activity.priceFrom,
              }
            : undefined,
          ideaOnly: planningIdea?.ideaType === "ARTICLE" || planningIdea?.ideaType === "OFFER",
        }}
        isIdea={true}
        inPlan={planningIdea?.isPlanned ?? false}
        planDate={planningIdea?.plannedDate ?? null}
        planItemId={planningIdea?.planItemId ?? null}
        source="ideas"
        collectionTarget={planningIdea ? collectionTarget(planningIdea) : undefined}
        onConfirm={(result) => {
          if ((result.action === "plan" || result.action === "remove-plan") && planningIdea) {
            void persistPlanChange(planningIdea, result);
          } else if (result.action === "remove-idea" && planningIdea) {
            void removeIdea(planningIdea, true);
          } else if (result.action === "ideas" && planningIdea) {
            const idea = planningIdea;
            const target = collectionTarget(idea);
            void persistIdeaCollectionSelection(result, target)
              .then(async () => {
                const response = await fetch("/api/save/idea/collections?" + new URLSearchParams(target), { cache: "no-store" });
                if (response.ok) {
                  const json = (await response.json()) as { collectionIds?: string[] };
                  if (Array.isArray(json.collectionIds)) {
                    setMemberships((current) => ({ ...current, [idea.id]: json.collectionIds ?? [] }));
                  }
                }
                await refreshCollections();
              })
              .catch(() => toast.error("Не удалось обновить коллекцию"));
          }
          setPlanModalId(null);
        }}
      />
    </div>
  );

  if (layout !== "page") return root;
  return (
    <AccountPage heading={<PlanTabs current="ideas" />} className="max-w-xl px-6 py-3 sm:px-6 lg:px-6 lg:py-10">
      {root}
    </AccountPage>
  );
}
