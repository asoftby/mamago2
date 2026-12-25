"use client";

import { ActivityTicketCard, type ActivityTicketSource } from "./ActivityTicketCard";
import { CollectionCover } from "@/components/ideas/CollectionCover";
import * as React from "react";
import { ArrowLeftIcon, CheckIcon, PlusIcon } from "@/components/icons/solar";
import { SETTINGS_ERROR, SETTINGS_HINT, SETTINGS_INPUT, SETTINGS_LABEL } from "@/components/settings/settingsUi";
import type { IdeaCollectionSelection, IdeaCollectionTarget } from "@/features/save/persistIdeaCollectionSelection";

type Collection = { id: string; title: string; count: number; covers?: string[] };
type Props = {
  title: string;
  ticket?: ActivityTicketSource;
  isIdea: boolean;
  target?: IdeaCollectionTarget;
  /** Нет стрелки, когда это первый и единственный шаг (статья). */
  onBack?: () => void;
  /** «Убрать из идей» для уже сохранённого. */
  onRemove?: () => void;
  onApply: (selection: IdeaCollectionSelection) => void | Promise<void>;
};

/** The shared "save to ideas" screen of the Save dialog (second slide for events, the only one for articles). An idea belongs to My Ideas
 * whether it has zero, one or several collection memberships. */
export function IdeaCollectionStep({ title, ticket, isIdea, target, onBack, onRemove, onApply }: Props) {
  const [collections, setCollections] = React.useState<Collection[]>([]);
  const [selected, setSelected] = React.useState<string[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState(false);
  const [guest, setGuest] = React.useState(false);
  const [creating, setCreating] = React.useState(false);
  const [newTitle, setNewTitle] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const response = await fetch("/api/collections", { cache: "no-store", signal: controller.signal });
        if (response.status === 401) {
          setGuest(true);
          return;
        }
        if (!response.ok) throw new Error("collections_load_failed");
        const data = (await response.json()) as { collections?: Collection[] };
        if (controller.signal.aborted) return;
        setCollections(Array.isArray(data.collections) ? data.collections : []);
        if (isIdea && target && Object.values(target).some(Boolean)) {
          const url = new URLSearchParams(Object.entries(target).filter(([, v]) => Boolean(v)) as [string, string][]);
          const membership = await fetch("/api/save/idea/collections?" + url, { cache: "no-store", signal: controller.signal });
          if (!membership.ok) throw new Error("memberships_load_failed");
          const json = (await membership.json()) as { collectionIds?: string[] };
          if (!controller.signal.aborted) setSelected(Array.isArray(json.collectionIds) ? json.collectionIds : []);
        }
      } catch {
        if (!controller.signal.aborted) setLoadError(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [isIdea, target?.activityId, target?.offerId, target?.routeId, target?.placeId, target?.articleId]);

  const trimmed = newTitle.trim();
  const selectionIsEmpty = selected.length === 0 && !trimmed;
  const submit = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await onApply({
        collectionIds: selected,
        newCollectionTitle: trimmed || undefined,
        syncCollections: isIdea,
      });
    } finally {
      setSubmitting(false);
    }
  };

  // Без списка коллекций «Применить» стёрло бы прежний выбор; новую идею это не задевает.
  const blocked = submitting || (isIdea && (loading || loadError)) || (creating && !trimmed);
  const row = "flex min-h-[68px] w-full items-center gap-4 rounded-2xl text-left";

  return (
    <div className="max-h-[85dvh] overflow-y-auto px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-5 text-[#141210]" aria-label="Выбор коллекции">
      {/* Стрелка назад и заголовок в одной строке, крестик окна — справа. */}
      <div className="flex items-center gap-3 pr-12">
        {onBack && (
          <button type="button" onClick={onBack} aria-label="Назад"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#F6F1E9] outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759]">
            <ArrowLeftIcon className="h-5 w-5" />
          </button>
        )}
        <h2 className="text-[26px] font-semibold leading-tight tracking-[-0.025em]">Куда сохранить?</h2>
      </div>
      <div className="mt-4">
        <ActivityTicketCard source={ticket ?? { title }} />
      </div>

      <div className="mt-4">
        {loading && <p role="status" className={SETTINGS_HINT}>Загружаем коллекции…</p>}
        {loadError && <p role="alert" className={SETTINGS_ERROR}>Не удалось загрузить коллекции. Закройте окно и попробуйте ещё раз.</p>}
        {guest && <p className={SETTINGS_HINT}>Коллекции появятся после входа. Новую можно назвать сейчас.</p>}
        {collections.map((item) => {
          const checked = selected.includes(item.id);
          return (
            <label key={item.id} className={`${row} cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#EF8759]`}>
              <CollectionCover covers={item.covers} className="size-12 shrink-0 rounded-xl" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[17px] font-semibold">{item.title}</span>
                <span className="block text-[14px] text-[#6F675F]">Идей: {item.count}</span>
              </span>
              <input type="checkbox" className="sr-only" checked={checked} aria-label={item.title}
                onChange={(e) => setSelected((value) => e.target.checked ? [...new Set([...value, item.id])] : value.filter((id) => id !== item.id))} />
              <span aria-hidden className={`flex size-7 shrink-0 items-center justify-center rounded-full ${checked ? "bg-[#EF8759] text-white" : "bg-[#F6F1E9]"}`}>
                {checked ? <CheckIcon className="size-4" /> : null}
              </span>
            </label>
          );
        })}
        {creating ? (
          <div className="space-y-2 pt-2">
            <label htmlFor="stp-new-collection" className={`block ${SETTINGS_LABEL}`}>Название коллекции</label>
            <input id="stp-new-collection" autoFocus maxLength={60} value={newTitle} onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Например, идеи на выходные" className={SETTINGS_INPUT} />
            <button type="button" className="min-h-11 text-[15px] font-medium text-[#6F675F]" onClick={() => { setCreating(false); setNewTitle(""); }}>Отмена</button>
          </div>
        ) : (
          <button type="button" className={`${row} text-[17px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759]`} onClick={() => setCreating(true)}>
            <span className="flex size-12 shrink-0 items-center justify-center rounded-xl border-2 border-dashed border-[#EF8759] bg-[#FFF6F1] text-[#EF8759]">
              <PlusIcon className="h-6 w-6" />
            </span>
            Новая коллекция
          </button>
        )}
      </div>

      <button type="button" disabled={blocked} onClick={() => void submit()}
        className="mt-5 h-[60px] w-full rounded-full bg-[#EF8759] text-[17px] font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-[#141210] disabled:bg-[#8A8179]">
        {submitting ? "Сохраняем…" : isIdea ? "Применить" : selectionIsEmpty ? "Сохранить в идеи" : "Сохранить в коллекцию"}
      </button>
      {isIdea && onRemove && (
        <button type="button" onClick={onRemove} className="mt-1 min-h-11 w-full text-[15px] font-medium text-[#6F675F]">
          Убрать из идей
        </button>
      )}
    </div>
  );
}
