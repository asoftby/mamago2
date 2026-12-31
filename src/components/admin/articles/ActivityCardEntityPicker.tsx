"use client";

import { useEffect, useState } from "react";
import { ArticleActivityCard } from "@/components/article/ArticleActivityCard";
import { QuickPlaceCreate } from "@/components/business/wizard/event/steps/location/QuickPlaceCreate";
import { Search } from "@/components/icons/solar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ResponsiveOverlay } from "@/components/ui/responsive-overlay";
import type { ArticleMvpResolvedBlock } from "@/lib/article/articleMvpRenderData";
import type { ArticleBlockEntityType } from "@/lib/publications/articleMvp";
import { toast } from "@/lib/toast";

type SearchResult = { id: string; type: ArticleBlockEntityType; title: string; subtitle?: string; hidden: boolean };
type CardBlock = Extract<ArticleMvpResolvedBlock, { type: "activityCard" }>;

const TYPE_LABELS: Record<ArticleBlockEntityType, string> = {
  PLACE: "Место",
  EVENT: "Событие",
  OFFER: "Предложение",
  ROUTE: "Маршрут",
  ARTICLE: "Статья",
};

/** Выбор объекта для карточки: один поиск по всем типам и предпросмотр «как увидит читатель». */
export function ActivityCardEntityPicker({
  entityType,
  entityId,
  onChange,
}: {
  entityType: ArticleBlockEntityType;
  entityId: string;
  onChange: (type: ArticleBlockEntityType, id: string) => void;
}) {
  const [picking, setPicking] = useState(false);
  const id = entityId.trim();

  return (
    <div className="space-y-3">
      {id ? <CardPreview key={`${entityType}:${id}`} type={entityType} id={id} /> : null}
      <Button type="button" variant="outline" className="min-h-11 w-full sm:w-auto" onClick={() => setPicking(true)}>
        {id ? "Заменить" : "Выбрать"}
      </Button>
      <ResponsiveOverlay open={picking} onOpenChange={setPicking} a11yTitle="Что показать в карточке" title="Что показать в карточке">
        <EntitySearch
          onSelect={(type, nextId) => {
            onChange(type, nextId);
            setPicking(false);
          }}
        />
      </ResponsiveOverlay>
    </div>
  );
}

function CardPreview({ type, id }: { type: ArticleBlockEntityType; id: string }) {
  const [state, setState] = useState<{ loading: boolean; block: CardBlock | null }>({ loading: true, block: null });

  useEffect(() => {
    const abort = new AbortController();
    fetch(`/api/admin/content/entity-card?type=${type}&id=${encodeURIComponent(id)}`, { credentials: "include", signal: abort.signal })
      .then((r) => r.json())
      .then((data: { block?: CardBlock | null }) => setState({ loading: false, block: data.block ?? null }))
      .catch(() => {
        if (!abort.signal.aborted) setState({ loading: false, block: null });
      });
    return () => abort.abort();
  }, [type, id]);

  if (state.loading) return <p className="text-sm text-muted-foreground">Загрузка…</p>;
  if (!state.block?.card) {
    return (
      <p role="alert" className="rounded-xl bg-[var(--warning-soft)] px-4 py-3 text-sm">
        {TYPE_LABELS[type]}: читатели эту карточку не увидят — не опубликовано или недоступно.
      </p>
    );
  }
  // inert: ссылки и кнопки предпросмотра не должны уводить из редактора.
  return (
    <div inert>
      <ArticleActivityCard block={state.block} />
    </div>
  );
}

function EntitySearch({ onSelect }: { onSelect: (type: ArticleBlockEntityType, id: string) => void }) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ query: string; results: SearchResult[] }>({ query: "", results: [] });
  const [creatingPlace, setCreatingPlace] = useState(false);
  const q = query.trim();

  useEffect(() => {
    if (q.length < 2) return;
    const abort = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/admin/content/entity-search?q=${encodeURIComponent(q)}`, { credentials: "include", signal: abort.signal })
        .then((r) => r.json())
        .then((data: { results?: SearchResult[] }) => setFound({ query: q, results: data.results ?? [] }))
        .catch(() => {
          if (!abort.signal.aborted) setFound({ query: q, results: [] });
        });
    }, 300);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [q]);

  if (creatingPlace) {
    return (
      <QuickPlaceCreate
        embedded
        mapLayout="inline"
        placeCreateSource="article_editor"
        initialName={q}
        onCancel={() => setCreatingPlace(false)}
        onPlaceCreated={(place) => {
          if (!place.id) return;
          onSelect("PLACE", place.id);
          toast.success(`Место «${place.title}» создано и выбрано`);
        }}
      />
    );
  }

  const searching = q.length >= 2 && found.query !== q;
  const results = q.length >= 2 ? found.results : [];

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 rounded-full border border-border px-4">
        <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        <Input
          autoFocus
          aria-label="Поиск по названию"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Название…"
          className="h-12 border-0 p-0 text-base shadow-none focus-visible:ring-0"
        />
      </div>
      {searching ? <p className="text-sm text-muted-foreground">Ищем…</p> : null}
      {!searching && q.length >= 2 && !results.length ? <p className="text-sm text-muted-foreground">Ничего не найдено</p> : null}
      <ul>
        {results.map((r) => (
          <li key={`${r.type}:${r.id}`}>
            <button
              type="button"
              className="min-h-12 w-full cursor-pointer rounded-xl px-3 py-2 text-left hover:bg-muted/50"
              onClick={() => onSelect(r.type, r.id)}
            >
              <span className="block text-base font-medium">{r.title}</span>
              <span className="block text-xs text-muted-foreground">
                {[TYPE_LABELS[r.type], r.subtitle].filter(Boolean).join(" · ")}
                {r.hidden ? <span className="font-medium text-[var(--warning-hover)]"> · не видно читателям</span> : null}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <Button type="button" variant="secondary" className="min-h-11 w-full" onClick={() => setCreatingPlace(true)}>
        Создать новое место
      </Button>
    </div>
  );
}
