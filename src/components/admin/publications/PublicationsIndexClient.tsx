"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { ru } from "date-fns/locale";
import { NoteEditIcon, Pin, SlidersHorizontal, Star } from "@/components/icons/solar";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { ResponsiveOverlay } from "@/components/ui/responsive-overlay";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { PublicationRow, PublicationStatusLine, type PublicationRowStatus } from "@/components/business/shared/PublicationRow";
import { StickyAddButton } from "@/components/business/shared/StickyAddButton";
import { BusinessEmptyState } from "@/components/business/ui/BusinessEmptyState";
import { DASHBOARD_PILL } from "@/components/business/dashboard/dashboardPill";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  PublicationStatus,
  PublicationTabFilter,
  PublicationType,
  type PublicationListRow,
} from "@/lib/publications/domain";
import { PUBLICATION_STATUS_LABEL, PUBLICATION_TYPE_LABEL } from "@/lib/publications/labels";
import { EDITORIAL_SEASON_LABELS, needsEditorialAttention, type EditorialSeasonStatus } from "@/lib/journal/editorialSeasonStatus";
import { PublicationStatsDrawer } from "./PublicationStatsDrawer";
import type { PublicationStatsDrawerProps } from "./PublicationStatsDrawer";
import { resolveContentLinks } from "@/lib/content-success/resolver";
import { ContentLifecycleActionsMenu } from "@/components/contentLifecycle/ContentLifecycleActionsMenu";
import { AdminPagination } from "@/components/admin/AdminPagination";
import { getAdminPagination } from "@/lib/admin/pagination";
import {
  buildAdminArticleLifecycleInput,
  buildAdminLifecycleViewModel,
} from "@/lib/contentLifecycle/buildAdminLifecycleViewModel";
import {
  blockingDependencyItems,
  type ContentDependencySummary,
} from "@/lib/admin/contentDependencySummary";
import type {
  deriveArticleArchivedDeletePreflight,
  deriveArticleDeletePreflight,
} from "@/server/services/contentDependencySummary.service";

type ArticleLifecycleMeta = {
  deletePreflight: ReturnType<typeof deriveArticleDeletePreflight>;
  archivedDeletePreflight: ReturnType<typeof deriveArticleArchivedDeletePreflight>;
};

const EMPTY_DEPENDENCY_SUMMARY: ContentDependencySummary = {
  total: 0,
  blockingTotal: 0,
  items: [],
};

function matchesTab(row: PublicationListRow, tab: PublicationTabFilter): boolean {
  if (tab === PublicationTabFilter.ALL) return true;
  return row.type === tab;
}

/** Все типы журнала живут в `Article`; короткий редактор — только для новостей с маркером. */
function publicationEditHref(row: PublicationListRow): string | null {
  if (row.usesNewsEditor) {
    return `/admin/content/publications/new?type=news&id=${encodeURIComponent(row.id)}`;
  }
  return `/admin/content/articles/${row.id}/edit`;
}

function hasArticleLikeActions(row: PublicationListRow): boolean {
  return (
    row.type === PublicationType.ARTICLE ||
    row.type === PublicationType.NEWS ||
    row.type === PublicationType.COLLECTION
  );
}

type SeasonFilter = "all" | "ATTENTION" | EditorialSeasonStatus;

type JournalFlags = { featured: boolean; pinned: boolean };

/** Отметки «Главное» / «Закрепить» прямо в строке списка. */
function JournalFlagToggles({ row, onChanged }: { row: PublicationListRow; onChanged: (id: string, flags: JournalFlags) => void }) {
  const [busy, setBusy] = useState(false);
  const update = async (patch: Partial<JournalFlags>) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/articles/${encodeURIComponent(row.id)}/journal-flags`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error();
      const data = (await res.json()) as JournalFlags;
      onChanged(row.id, { featured: data.featured, pinned: data.pinned });
    } catch {
      toast.error("Не удалось обновить отметку");
    } finally {
      setBusy(false);
    }
  };
  const toggle = (label: string, on: boolean, Icon: typeof Star, patch: Partial<JournalFlags>) => (
    <button
      type="button"
      disabled={busy}
      aria-pressed={on}
      aria-label={label}
      title={label}
      onClick={() => void update(patch)}
      className={cn("relative z-10 flex h-9 w-9 items-center justify-center rounded-full disabled:opacity-50", on ? "bg-[#FFE27A] text-[#141210]" : "bg-[#F6F1E9] text-[#6F675F]")}
    >
      <Icon className="h-4 w-4" aria-hidden fill={on ? "currentColor" : "none"} />
    </button>
  );
  return (
    <>
      {toggle("Главное", Boolean(row.featured), Star, { featured: !row.featured })}
      {toggle("Закрепить", Boolean(row.pinned), Pin, { pinned: !row.pinned })}
    </>
  );
}

function resolveArticleLikeLinks(row: PublicationListRow) {
  return resolveContentLinks({
    kind: row.usesNewsEditor ? "breaking-news" : "article",
    surface: "admin",
    outcome: "published",
    id: row.id,
    slug: row.slug,
    geoScope: row.geoScope ?? null,
    citySlug: row.citySlug ?? null,
  });
}

const STATUS_TONE: Record<PublicationStatus, PublicationRowStatus["tone"]> = {
  [PublicationStatus.PUBLISHED]: "success",
  [PublicationStatus.PENDING]: "alert",
  [PublicationStatus.REJECTED]: "alert",
  [PublicationStatus.DRAFT]: "muted",
  [PublicationStatus.SCHEDULED]: "muted",
  [PublicationStatus.ARCHIVED]: "muted",
};

type SortKey = "updatedAt_desc" | "publishedAt_desc" | "title_asc";

const SORT_LABEL: Record<SortKey, string> = {
  updatedAt_desc: "Обновлено (сначала новые)",
  publishedAt_desc: "Дата публикации (сначала новые)",
  title_asc: "Заголовок (А→Я)",
};

export function PublicationsIndexClient({
  initialRows,
  cities,
  articleLifecycleMeta = {},
}: {
  initialRows: PublicationListRow[];
  cities: { id: string; name: string; slug: string }[];
  articleLifecycleMeta?: Record<string, ArticleLifecycleMeta>;
}) {
  const [flagOverrides, setFlagOverrides] = useState<Record<string, JournalFlags>>({});
  const rows = useMemo(
    () => initialRows.map((row) => (flagOverrides[row.id] ? { ...row, ...flagOverrides[row.id] } : row)),
    [initialRows, flagOverrides],
  );
  const handleFlagsChanged = useCallback((id: string, flags: JournalFlags) => {
    setFlagOverrides((prev) => ({ ...prev, [id]: flags }));
  }, []);
  const [tab, setTab] = useState<PublicationTabFilter>(PublicationTabFilter.ALL);
  const [status, setStatus] = useState<string>("all");
  const [seasonStatus, setSeasonStatus] = useState<SeasonFilter>("all");
  /** id пользователя-автора; пусто = все (как справочник в редакторе статьи) */
  const [authorUserIdFilter, setAuthorUserIdFilter] = useState("");
  const [authorOptions, setAuthorOptions] = useState<
    { id: string; label: string; email: string }[]
  >([]);
  /** id города из справочника или "" — все города */
  const [cityId, setCityId] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [sort, setSort] = useState<SortKey>("updatedAt_desc");
  const [titleSearch, setTitleSearch] = useState("");
  const [quickNoCover, setQuickNoCover] = useState(false);
  const [quickNoSlug, setQuickNoSlug] = useState(false);
  const [quickProblemArticles, setQuickProblemArticles] = useState(false);
  const [quickFeatured, setQuickFeatured] = useState(false);
  const [quickPinned, setQuickPinned] = useState(false);
  const filterKey = JSON.stringify([
    tab, status, seasonStatus, authorUserIdFilter, cityId, dateFrom, sort,
    titleSearch, quickNoCover, quickNoSlug, quickProblemArticles,
    quickFeatured, quickPinned,
  ]);
  const [pageSelection, setPageSelection] = useState({ filterKey, page: 1 });
  const page = pageSelection.filterKey === filterKey ? pageSelection.page : 1;
  const setPage = (nextPage: number) => setPageSelection({ filterKey, page: nextPage });
  const resetPageForFilters = () => setPageSelection({ filterKey: "", page: 1 });

  // Drawer статистики
  const [statsDrawer, setStatsDrawer] = useState<PublicationStatsDrawerProps["publication"] | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/admin/articles/editor-options");
        if (!res.ok || cancelled) return;
        const data = (await res.json().catch(() => null)) as {
          authors?: { id: string; label: string; email: string }[];
        } | null;
        if (!data?.authors || cancelled) return;
        setAuthorOptions(data.authors);
      } catch (error) {
        if (cancelled) return;
        console.warn(
          "[PublicationsIndexClient] failed to load article editor options",
          error,
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const cityNameFilter = useMemo(() => {
    if (!cityId) return "";
    return cities.find((c) => c.id === cityId)?.name?.trim() ?? "";
  }, [cityId, cities]);

  const filtered = useMemo(() => {
    const q = titleSearch.trim().toLowerCase();
    return rows.filter((row) => {
      if (!matchesTab(row, tab)) return false;
      if (
        q &&
        ![row.title, row.slug, row.authorLabel, row.cityOrContext]
          .filter(Boolean)
          .some((value) => value!.toLowerCase().includes(q))
      ) {
        return false;
      }
      if (quickNoCover && row.hasCover) return false;
      if (quickNoSlug && row.hasSlug) return false;
      if (quickProblemArticles && !row.missingJournalCategory) return false;
      if (quickFeatured && !row.featured) return false;
      if (quickPinned && !row.pinned) return false;
      if (status !== "all" && row.status !== status) return false;
      if (seasonStatus === "ATTENTION") {
        if (!needsEditorialAttention(row)) return false;
      } else if (seasonStatus !== "all" && row.editorialSeasonStatus !== seasonStatus) return false;
      if (authorUserIdFilter && row.authorUserId !== authorUserIdFilter) {
        return false;
      }
      if (
        cityNameFilter &&
        !row.cityOrContext.toLowerCase().includes(cityNameFilter.toLowerCase())
      ) {
        return false;
      }
      if (dateFrom && row.updatedAt < `${dateFrom}T00:00:00.000Z`) return false;
      return true;
    });
  }, [
    rows,
    tab,
    status,
    seasonStatus,
    authorUserIdFilter,
    cityNameFilter,
    dateFrom,
    titleSearch,
    quickNoCover,
    quickNoSlug,
    quickProblemArticles,
    quickFeatured,
    quickPinned,
  ]);

  const sorted = useMemo(() => {
    const arr = [...filtered];
    arr.sort((a, b) => {
      switch (sort) {
        case "updatedAt_desc":
          return b.updatedAt.localeCompare(a.updatedAt);
        case "publishedAt_desc": {
          const ap = a.publishedAt || "";
          const bp = b.publishedAt || "";
          const empty = "1970-01-01T00:00:00.000Z";
          return (bp || empty).localeCompare(ap || empty);
        }
        case "title_asc":
          return a.title.localeCompare(b.title, "ru");
        default:
          return 0;
      }
    });
    return arr;
  }, [filtered, sort]);

  const pagination = useMemo(
    () => getAdminPagination({ page, total: sorted.length }),
    [page, sorted.length],
  );
  const pageRows = useMemo(
    () => sorted.slice(pagination.skip, pagination.skip + pagination.take),
    [sorted, pagination.skip, pagination.take],
  );

  /** Пустой список: куда вести «Создать публикацию» — по текущей вкладке */
  const emptyListCreate = useMemo(() => {
    switch (tab) {
      case PublicationTabFilter.NEWS:
        return {
          hint: "Создайте Breaking news — откроется редактор, черновик сохранится в БД.",
          path: "/admin/content/publications/new?type=news",
        };
      case PublicationTabFilter.ARTICLE:
        return {
          hint: "Создайте статью — откроется редактор с блоками, черновик сохранится в БД.",
          path: "/admin/content/articles/new",
        };
      case PublicationTabFilter.COLLECTION:
        return {
          hint: "Создайте подборку — откроется редактор статьи с типом «Подборка».",
          path: "/admin/content/articles/new?type=collection",
        };
      case PublicationTabFilter.ALL:
        return {
          hint: "На следующей странице выберите формат: новость, статью или подборку.",
          path: "/admin/content/publications/new",
        };
    }
  }, [tab]);

  /** Публичный путь публикации для запроса статистики */
  function publicationPath(row: PublicationListRow): string {
    const { publicUrl } = resolveArticleLikeLinks(row);
    if (publicUrl) {
      return new URL(publicUrl).pathname;
    }
    return `/publications/${row.id}`;
  }

  const openStatsDrawer = (row: PublicationListRow) => {
    setStatsDrawer({
      id: row.id,
      title: row.title,
      type: row.type,
      status: row.status,
      slug: row.slug,
      path: publicationPath(row),
      updatedAt: row.updatedAt,
    });
  };

  const [filtersOpen, setFiltersOpen] = useState(false);
  const activeFilters = [
    status !== "all", seasonStatus !== "all", Boolean(authorUserIdFilter), Boolean(cityId), Boolean(dateFrom),
    quickNoCover, quickNoSlug, quickProblemArticles, quickFeatured, quickPinned,
  ].filter(Boolean).length;
  const resetFilters = () => {
    resetPageForFilters();
    setStatus("all");
    setSeasonStatus("all");
    setAuthorUserIdFilter("");
    setCityId("");
    setDateFrom("");
    setSort("updatedAt_desc");
    setQuickNoCover(false);
    setQuickNoSlug(false);
    setQuickProblemArticles(false);
    setQuickFeatured(false);
    setQuickPinned(false);
  };
  const chip = (label: string, on: boolean, set: (value: boolean) => void) => (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => { resetPageForFilters(); set(!on); }}
      className={cn("h-11 rounded-full px-4 text-sm font-semibold", on ? "bg-[var(--brand)] text-white" : "bg-[#F6F1E9] text-[#141210]")}
    >
      {label}
    </button>
  );
  const select = (label: string, value: string, onValueChange: (value: string) => void, options: [string, string][]) => (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-[#141210]">{label}</span>
      <Select value={value} onValueChange={(v) => { resetPageForFilters(); onValueChange(v); }}>
        <SelectTrigger className="w-full" aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map(([v, text]) => <SelectItem key={v} value={v}>{text}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <h1 className="t-page text-[#141210]">Статьи и новости</h1>

      {statsDrawer && (
        <PublicationStatsDrawer
          open={statsDrawer !== null}
          onOpenChange={(open) => {
            if (!open) setStatsDrawer(null);
          }}
          publication={statsDrawer}
        />
      )}

      <SegmentedControl
        aria-label="Какие показывать"
        className="max-w-xl [&_button]:px-1 [&_button]:text-[15px]"
        options={[
          { value: PublicationTabFilter.ALL, label: "Все" },
          { value: PublicationTabFilter.NEWS, label: "Новости" },
          { value: PublicationTabFilter.ARTICLE, label: "Статьи" },
          { value: PublicationTabFilter.COLLECTION, label: "Подборки" },
        ]}
        value={tab}
        onChange={(v) => { resetPageForFilters(); setTab(v); }}
      />

      <div className="soft-form flex max-w-xl items-center gap-2">
        <Input
          aria-label="Поиск"
          placeholder="Заголовок, автор, город"
          value={titleSearch}
          onChange={(e) => { resetPageForFilters(); setTitleSearch(e.target.value); }}
          className="min-w-0 flex-1"
        />
        <button
          type="button"
          aria-label={activeFilters ? `Фильтры: выбрано ${activeFilters}` : "Фильтры"}
          onClick={() => setFiltersOpen(true)}
          className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#F6F1E9] text-[#141210]"
        >
          <SlidersHorizontal className="h-5 w-5" aria-hidden />
          {activeFilters ? (
            <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--brand)] px-1 text-xs font-semibold text-white">{activeFilters}</span>
          ) : null}
        </button>
      </div>

      <ResponsiveOverlay
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        a11yTitle="Фильтры"
        title="Фильтры"
        heightMode="content"
        bodyClassName="soft-form overflow-y-auto overscroll-contain p-4"
        footer={
          <div className="soft-form flex items-center gap-2">
            <Button type="button" variant="ghost" className="h-14 rounded-full px-4 text-base font-semibold" onClick={resetFilters}>Сбросить</Button>
            <Button type="button" className="h-14 flex-1 rounded-full text-base font-semibold" onClick={() => setFiltersOpen(false)}>Показать: {sorted.length}</Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {chip("Главное", quickFeatured, setQuickFeatured)}
            {chip("Закреплённые", quickPinned, setQuickPinned)}
            {chip("Без обложки", quickNoCover, setQuickNoCover)}
            {chip("Без slug", quickNoSlug, setQuickNoSlug)}
            {chip(`Без раздела (${initialRows.filter((row) => row.missingJournalCategory).length})`, quickProblemArticles, setQuickProblemArticles)}
          </div>
          {select("Статус", status, setStatus, [["all", "Все статусы"], ...Object.values(PublicationStatus).map((v): [string, string] => [v, PUBLICATION_STATUS_LABEL[v]])])}
          {select("Актуальность", seasonStatus, (v) => setSeasonStatus(v as SeasonFilter), [["all", "Все материалы"], ["ATTENTION", "Требуют внимания"], ...Object.entries(EDITORIAL_SEASON_LABELS)])}
          {select("Автор", authorUserIdFilter || "all", (v) => setAuthorUserIdFilter(v === "all" ? "" : v), [["all", "Все авторы"], ...authorOptions.map((a): [string, string] => [a.id, a.label])])}
          {select("Город", cityId || "all", (v) => setCityId(v === "all" ? "" : v), [["all", "Все города"], ...cities.map((c): [string, string] => [c.id, c.name])])}
          {select("Сортировка", sort, (v) => setSort(v as SortKey), Object.entries(SORT_LABEL))}
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-[#141210]">Обновлено не раньше</span>
            <DateField aria-label="Обновлено не раньше" value={dateFrom} disablePast={false} clearable onChange={(v) => { resetPageForFilters(); setDateFrom(v); }} />
          </div>
        </div>
      </ResponsiveOverlay>

      {sorted.length === 0 ? (
        <BusinessEmptyState
          icon={<NoteEditIcon className="h-8 w-8" />}
          title={rows.length ? "Ничего не нашлось" : "Пока нет публикаций"}
          description={rows.length ? "Измените поиск или фильтры." : emptyListCreate.hint}
        />
      ) : (
        <div className="divide-y divide-[#ECE6DD]">
          {pageRows.map((row) => {
            const editHref = publicationEditHref(row);
            const links = resolveArticleLikeLinks(row);
            const viewHref = row.status === PublicationStatus.PUBLISHED ? links.publicUrl : links.previewUrl;
            const rowMeta = articleLifecycleMeta[row.id] ?? {
              deletePreflight: {
                allowed: row.status === PublicationStatus.DRAFT,
                reasons: [],
                message: undefined,
                dependencySummary: EMPTY_DEPENDENCY_SUMMARY,
              },
              archivedDeletePreflight: {
                allowed: row.status === PublicationStatus.ARCHIVED,
                reasons: [],
                message: undefined,
                dependencySummary: EMPTY_DEPENDENCY_SUMMARY,
              },
            };
            const blockingItems = blockingDependencyItems(rowMeta.deletePreflight.dependencySummary);
            const lifecycleViewModel = buildAdminLifecycleViewModel({
              ...buildAdminArticleLifecycleInput({
                status: row.status,
                deletePreflight: rowMeta.deletePreflight,
                archivedDeletePreflight: rowMeta.archivedDeletePreflight,
              }),
              navigationLinks: { edit: Boolean(editHref), preview: Boolean(viewHref) },
              actorRoles: ["ADMIN", "MODERATOR"],
            });
            const rowStatus: PublicationRowStatus = { label: PUBLICATION_STATUS_LABEL[row.status], tone: STATUS_TONE[row.status] };
            const meta = [
              PUBLICATION_TYPE_LABEL[row.type],
              row.publishedAt ? format(new Date(row.publishedAt), "d MMM yyyy", { locale: ru }) : null,
              row.views ? `${row.views.toLocaleString("ru-RU")} просм.` : null,
              row.cityOrContext === "—" ? null : row.cityOrContext,
              row.authorLabel,
            ].filter(Boolean).join(" · ");
            const warnings = [
              row.missingJournalCategory ? "Нет раздела" : null,
              row.editorialSeasonStatus ? [EDITORIAL_SEASON_LABELS[row.editorialSeasonStatus], row.editorialOccasionName].filter(Boolean).join(": ") : null,
              row.staleReferences?.length ? `Устаревшие ссылки: ${row.staleReferences.length}` : null,
            ].filter(Boolean);
            return (
              <PublicationRow
                key={row.id}
                title={row.title}
                coverUrl={row.coverUrl ?? null}
                status={rowStatus}
                meta={meta}
                open={editHref ? { label: `Редактировать: ${row.title}`, href: editHref } : { label: `Статистика: ${row.title}`, onClick: () => openStatsDrawer(row) }}
                menu={hasArticleLikeActions(row) ? (
                  <ContentLifecycleActionsMenu
                    viewModel={lifecycleViewModel}
                    contentId={row.id}
                    contentType="article"
                    surface="admin"
                    sheet={{ title: row.title, subtitle: <PublicationStatusLine status={rowStatus} meta={meta} /> }}
                    links={{
                      edit: editHref ? { href: editHref, label: "Редактировать" } : undefined,
                      preview: viewHref
                        ? { href: viewHref, newTab: true, label: row.status === PublicationStatus.PUBLISHED ? "Открыть на сайте" : "Открыть предпросмотр" }
                        : undefined,
                    }}
                    deletePreflight={{
                      deleteDraft: {
                        blockedDialog: !rowMeta.deletePreflight.allowed
                          ? { title: "Нельзя удалить черновик", description: rowMeta.deletePreflight.message, items: blockingItems }
                          : null,
                      },
                      deleteArchived: {
                        blockedDialog: !rowMeta.archivedDeletePreflight.allowed
                          ? { title: "Нельзя удалить из архива", description: rowMeta.archivedDeletePreflight.message, items: blockingItems }
                          : null,
                      },
                    }}
                  />
                ) : undefined}
              >
                <button type="button" onClick={() => openStatsDrawer(row)} className={`relative z-10 ${DASHBOARD_PILL}`}>Статистика</button>
                <JournalFlagToggles row={row} onChanged={handleFlagsChanged} />
                {warnings.length ? <span className="w-full text-sm text-[#9B1C31]">{warnings.join(" · ")}</span> : null}
              </PublicationRow>
            );
          })}
        </div>
      )}

      {sorted.length > 0 ? (
        <AdminPagination
          page={pagination.page}
          totalPages={pagination.totalPages}
          total={pagination.total}
          start={pagination.start}
          end={pagination.end}
          onPageChange={setPage}
        />
      ) : null}

      <StickyAddButton label="Добавить публикацию" href={emptyListCreate.path} />
    </div>
  );
}
