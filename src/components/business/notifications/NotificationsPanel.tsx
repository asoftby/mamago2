"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeftIcon, BellIcon, CloseIcon } from "@/components/icons/solar";
import { cn } from "@/lib/utils";
import { toast } from "@/lib/toast";
import {
  handleNotificationClick,
  type ResolvedNotificationAction,
} from "@/features/notifications/notification-click";
import {
  fetchNotificationsPageApi,
  postReadAllNotificationsApi,
  postArchiveReadNotificationsApi,
} from "@/features/notifications/store/notification-actions";
import { useNotificationStore } from "@/features/notifications/store";
import type { NotificationApiRow } from "@/lib/notifications/types";
import { useRouter } from "next/navigation";
import { NotificationDetailDialog } from "./NotificationDetailDialog";
import { markTodaySeen, useTodaySeen } from "@/features/my-plan/hooks/useTodaySeen";
import { TodayInPlan } from "./TodayInPlan";
import { usePlanEntry } from "@/features/my-plan/hooks/usePlanEntry";
import { NotificationListItem } from "./NotificationListItem";
import { useOnboardingNotificationCta } from "@/features/notifications/hooks/useOnboardingNotificationCta";
import { FilterButton, FilterSheet, filterChipClass } from "@/components/shared/ListFilter";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { BusinessBackButton } from "@/components/business/layout/BusinessBackButton";
import { BellBadge } from "@/components/site/header/BellBadge";
import { canArchiveNotificationRow } from "@/lib/notifications/notificationLifecycle";
import { getVisibleNotificationAudienceFilters } from "@/lib/notifications/responsibilityBadge";

export type NotificationsPanelProps = {
  /** Вызывается при закрытии popover/sheet (кнопка X и т.д.) */
  onClose: () => void;
  stream?: "user" | "business";
  pageHref?: string;
  onNotificationRead?: () => void | Promise<void>;
  /** Родительское открытие — при закрытии сбрасываем list/settings */
  open?: boolean;
  /** В dropdown (popover) закрытие снаружи — кнопку X в шапке не показываем */
  showHeaderClose?: boolean;
  /** Отдельная страница: без закрытия и своей прокрутки. */
  page?: boolean;
};

export function NotificationsPanel({
  onClose,
  stream = "user",
  pageHref,
  onNotificationRead,
  open = true,
  showHeaderClose = true,
  page = false,
}: NotificationsPanelProps) {
  const router = useRouter();
  const { today } = usePlanEntry();
  const seen = useTodaySeen();
  const isAdminBell = pageHref === "/admin/notifications";
  const [audienceFilter, setAudienceFilter] = useState<"ALL" | "USER" | "BUSINESS" | "ADMIN">("ALL");
  const [availableAudiences, setAvailableAudiences] = useState<Array<"USER" | "BUSINESS" | "ADMIN">>([]);
  const latestFetchId = useRef(0);
  const unreadCount = useNotificationStore((s) =>
    stream === "business" ? s.businessUnreadCount : s.unreadCount,
  );
  const [items, setItems] = useState<NotificationApiRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<"inbox" | "archived">("inbox");
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [markingAllRead, setMarkingAllRead] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [detailAction, setDetailAction] = useState<ResolvedNotificationAction | null>(null);
  const dragStart = useRef<number | null>(null);

  // Личный раздел: в бизнес- и админ-ленте и архиве сегодняшних дел нет; они считаются непрочитанными.
  const freshToday = today.filter((entry) => !seen.has(entry.id));
  const todayRows = unreadOnly ? freshToday : today;
  const showToday = todayRows.length > 0 && stream === "user" && !isAdminBell && tab === "inbox"
    && audienceFilter !== "BUSINESS";

  // То же число, что на колокольчике: непрочитанные и сегодняшние дела (на любой вкладке).
  const countsToday = stream === "user" && !isAdminBell && audienceFilter !== "BUSINESS";
  const freshCount = unreadCount + (countsToday ? freshToday.length : 0);

  const handleClosePanel = () => {
    setDetailAction(null);
    onClose();
  };

  useEffect(() => {
    if (!open) {
      setTab("inbox");
      setDetailAction(null);
    }
  }, [open]);

  const notificationsPageHref = pageHref ?? (stream === "business" ? "/business/notifications" : "/notifications");

  const feed = tab === "inbox" && unreadOnly ? "unread" : tab;

  const refreshCounts = useCallback(async () => {
    if (onNotificationRead) {
      await onNotificationRead();
      return;
    }
    if (stream === "business") {
      await useNotificationStore.getState().refreshBusinessUnreadOnly({ force: true });
    } else {
      await useNotificationStore.getState().refreshUnreadOnly({ force: true });
    }
  }, [onNotificationRead, stream]);

  const refreshRecent = useCallback(async () => {
    const fetchId = ++latestFetchId.current;
    setLoading(true);
    setItems([]);
    setNextCursor(null);
    setLoadingMore(false);
    try {
      const page = await fetchNotificationsPageApi(
        0, 15, stream, feed,
        audienceFilter !== "ALL" ? audienceFilter : undefined,
        null,
      );
      // An earlier response must not overwrite the selected audience.
      if (fetchId !== latestFetchId.current) return;
      setItems(page.notifications);
      setNextCursor(page.nextCursor ?? null);
      if (isAdminBell || page.accessibleAudiences) {
        setAvailableAudiences(page.accessibleAudiences ?? []);
      }
    } catch (error) {
      if (fetchId !== latestFetchId.current) return;
      console.error(error);
      toast.error("Не удалось загрузить уведомления");
    } finally {
      if (fetchId === latestFetchId.current) setLoading(false);
    }
  }, [stream, isAdminBell, audienceFilter, feed]);

  useEffect(() => {
    if (!open) {
      latestFetchId.current += 1;
      return;
    }
    void refreshRecent();
    return () => { latestFetchId.current += 1; };
  }, [open, refreshRecent]);

  const handleMarkAllRead = useCallback(async () => {
    setMarkingAllRead(true);
    try {
      markTodaySeen(today.map((entry) => entry.id));
      await postReadAllNotificationsApi();
      await refreshCounts();
      await refreshRecent();
    } catch (error) {
      console.error(error);
      toast.error("Не удалось отметить уведомления как прочитанные");
    } finally {
      setMarkingAllRead(false);
    }
  }, [refreshCounts, refreshRecent, today]);

  const archiveRead = useCallback(async () => {
    try {
      await postArchiveReadNotificationsApi();
      await refreshCounts();
      await refreshRecent();
    } catch (error) {
      console.error(error);
      toast.error("Не удалось убрать в архив");
    }
  }, [refreshCounts, refreshRecent]);

  const restore = useCallback(async (id: string) => {
    const response = await fetch(`/api/notifications/${id}/restore`, { method: "POST", credentials: "include" });
    if (!response.ok) {
      toast.error("Не удалось вернуть уведомление");
      return;
    }
    await refreshCounts();
    await refreshRecent();
  }, [refreshCounts, refreshRecent]);

  const loadMore = useCallback(async () => {
    if (!nextCursor || loadingMore) return;
    const fetchId = latestFetchId.current;
    setLoadingMore(true);
    try {
      const page = await fetchNotificationsPageApi(
        0, 15, stream, feed,
        audienceFilter !== "ALL" ? audienceFilter : undefined,
        nextCursor,
      );
      if (fetchId !== latestFetchId.current) return;
      setItems((current) => {
        const ids = new Set(current.map((item) => item.id));
        return [...current, ...page.notifications.filter((item) => !ids.has(item.id))];
      });
      setNextCursor(page.nextCursor ?? null);
    } catch (error) {
      if (fetchId === latestFetchId.current) toast.error("Не удалось загрузить уведомления");
    } finally {
      if (fetchId === latestFetchId.current) setLoadingMore(false);
    }
  }, [nextCursor, loadingMore, stream, feed, audienceFilter]);

  const markItemAsReadLocally = useCallback(
    async (notification: NotificationApiRow) => {
      // resolve-action persisted readAt; keep the row in its existing feed.
      setItems((current) => current.map((item) =>
        item.id === notification.id && !item.readAt
          ? { ...item, readAt: new Date().toISOString() }
          : item,
      ));
      await refreshCounts();
    },
    [refreshCounts],
  );

  const refreshPanel = useCallback(async () => {
    await refreshCounts();
    await refreshRecent();
  }, [refreshCounts, refreshRecent]);

  const { handleCtaClick: handleOnboardingCta, getCtaProps } =
    useOnboardingNotificationCta({
      onRefresh: refreshPanel,
    });

  const handleCtaClick = useCallback(
    async (notification: NotificationApiRow) => {
      const handled = await handleOnboardingCta(notification);
      if (handled) {
        return;
      }

      // The CTA must follow the same server-side read path as clicking
      // the row. A direct router.push left the notification unread.
      try {
        await handleNotificationClick({
          notification,
          router,
          onAfterRead: () => markItemAsReadLocally(notification),
          onModal: setDetailAction,
          onClose,
        });
      } catch (error) {
        console.error(error);
        toast.error("Не удалось открыть уведомление");
      }
    },
    [handleOnboardingCta, markItemAsReadLocally, onClose, router],
  );

  const handleRowClick = useCallback(
    async (notification: NotificationApiRow) => {
      try {
        await handleNotificationClick({
          notification,
          router,
          onAfterRead: () => markItemAsReadLocally(notification),
          onModal: setDetailAction,
          onClose,
        });
      } catch (error) {
        console.error(error);
        toast.error("Не удалось открыть уведомление");
      }
    },
    [markItemAsReadLocally, onClose, router],
  );

  const archived = tab === "archived";
  const canArchiveRead = !archived && audienceFilter === "ALL" && items.some((item) => item.readAt && canArchiveNotificationRow(item));
  const Title = page ? "h1" : "h2";
  const filtered = (!archived && unreadOnly) || audienceFilter !== "ALL";
  const goBack = archived && !page ? () => setTab("inbox") : null;
  const title = archived && !page ? "Архив" : "Уведомления";
  const round = "flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#F6F1E9] text-[#141210] outline-none focus-visible:ring-2 focus-visible:ring-brand";
  const quiet = "min-h-11 rounded-full px-3 text-[15px] font-medium text-[#6F675F] underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-brand";

  // На странице кнопка стоит напротив заголовка, в окне — напротив счётчика: там справа крестик.
  const filterButton = isAdminBell ? null : <FilterButton label="Отбор уведомлений" active={filtered} onClick={() => setFiltersOpen(true)} />;

  const markAllButton = archived || freshCount === 0 ? null : (
    <button type="button" disabled={markingAllRead} onClick={() => void handleMarkAllRead()} className={cn(quiet, stream === "business" ? "text-[#0369A1]" : "text-[#A84A22]")}>
      Прочитать все
    </button>
  );

  // В кабинете бизнеса «назад» стоит в строке заголовка, поля — как у остальных разделов.
  const inCabinet = page && stream === "business";

  return (
    <>
      <div className={cn("flex min-w-0 flex-col bg-white", !page && "h-full min-h-[320px] overflow-hidden md:h-auto md:max-h-[min(85vh,640px)]")}>
        {/* Потянуть шапку вниз = закрыть (телефон). */}
        <div
          className={cn("shrink-0", !page && "touch-none md:touch-auto")}
          onPointerDown={(event) => { dragStart.current = event.clientY; }}
          onPointerUp={(event) => {
            if (!page && dragStart.current != null && event.pointerType === "touch" && event.clientY - dragStart.current > 80) handleClosePanel();
            dragStart.current = null;
          }}
        >
          {page ? null : <span aria-hidden className="mx-auto mt-2 block h-1 w-10 rounded-full bg-[#141210]/20 md:hidden" />}
          <div data-business-title={inCabinet || undefined} className={cn("flex items-center pb-4", inCabinet ? "gap-3 px-4" : "gap-2 px-6 pt-4")}>
            {inCabinet ? <BusinessBackButton /> : null}
            {goBack ? (
              <button type="button" onClick={goBack} aria-label="Назад к списку" className={round}>
                <ArrowLeftIcon className="h-5 w-5" />
              </button>
            ) : null}
            <Title className={cn("!m-0 min-w-0 flex-1 truncate !text-[32px] font-semibold !leading-[1.12] tracking-[-0.03em] text-[#141210]", !page && "md:!text-[22px]")}>{title}</Title>
            {page ? filterButton : null}
            {showHeaderClose && !page ? (
              <button type="button" onClick={handleClosePanel} aria-label="Закрыть уведомления" className={round}>
                <CloseIcon className="h-5 w-5" />
              </button>
            ) : null}
          </div>
        </div>

        {page ? (
          <div className={cn("pb-2 pt-1", inCabinet ? "px-4" : "px-5")}>
            <SegmentedControl
              aria-label="Какие уведомления показать"
              options={[
                {
                  value: "inbox",
                  label: <>Входящие<BellBadge count={freshCount} className="static ml-2 inline-flex align-middle" />{freshCount > 0 ? <span className="sr-only">, непрочитанных: {freshCount}</span> : null}</>,
                },
                { value: "archived", label: "Архив" },
              ]}
              value={tab}
              onChange={setTab}
            />
          </div>
        ) : null}
        {page || isAdminBell ? null : (
          <div className="flex min-h-11 shrink-0 items-center justify-between gap-3 px-6 pb-2">
            <p className="text-[16px] font-medium text-[#5C544B]">{archived || freshCount === 0 ? "" : `${freshCount} ${freshCount === 1 ? "непрочитанное" : "непрочитанных"}`}</p>
            <div className="flex items-center gap-1">
              {markAllButton}
              {filterButton}
            </div>
          </div>
        )}
        {isAdminBell ? (
          <div className="flex shrink-0 flex-wrap gap-2 px-5 py-2" aria-label="Зона ответственности">
            {getVisibleNotificationAudienceFilters(availableAudiences).map(([value, label]) => (
              <button key={value} type="button" onClick={() => setAudienceFilter(value)} aria-pressed={audienceFilter === value}
                className={cn("rounded-full border px-3 py-1 text-xs font-medium", audienceFilter === value ? "border-neutral-800 bg-neutral-900 text-white" : "border-neutral-200 bg-white text-neutral-700")}>
                {label}
              </button>
            ))}
          </div>
        ) : null}
        <div className={cn(!page && "min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]")}>
          {showToday ? <TodayInPlan entries={todayRows} seen={seen} onOpen={handleClosePanel} /> : null}
          {loading ? (
            <div className="space-y-3 p-5">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-20 animate-pulse rounded-2xl bg-[#F6F1E9]" />
              ))}
            </div>
          ) : items.length === 0 ? showToday ? null : (
            <div className="flex flex-col items-center px-8 py-14 text-center">
              <span className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-[#F6F1E9] text-[#141210]">
                <BellIcon className="h-7 w-7" />
              </span>
              <p className="text-[18px] font-semibold text-[#141210]">{filtered ? "Ничего нет" : archived ? "Архив пуст" : "Пока тихо"}</p>
              <p className="mt-1 text-[15px] text-[#6F675F]">
                {filtered ? "Под этот отбор ничего не подходит." : archived ? "Здесь будут архивные уведомления." : stream === "business" || isAdminBell ? "Здесь появятся важные обновления." : "Напомним о событиях из вашего плана."}
              </p>
            </div>
          ) : (
            <div>
              {items.map((notification) => {
                const ctaProps = getCtaProps(notification);
                return (
                  <NotificationListItem
                    key={notification.id}
                    notification={notification}
                    compact
                    onParticipationAnswered={async () => { await refreshCounts(); await refreshRecent(); }}
                    onClick={handleRowClick}
                    onCtaClick={handleCtaClick}
                    ctaLabel={ctaProps.label}
                    ctaLoading={ctaProps.loading}
                    ctaDisabled={ctaProps.disabled}
                    trailingAction={archived ? (
                      <button type="button" onClick={() => void restore(notification.id)} className={cn(quiet, "-mr-3 shrink-0")}>
                        Вернуть
                      </button>
                    ) : null}
                  />
                );
              })}
              {nextCursor ? (
                <div className="px-5 pt-2">
                  <button type="button" disabled={loadingMore} onClick={() => void loadMore()}
                    className="min-h-12 w-full rounded-full bg-[#F6F1E9] text-[16px] font-semibold text-[#141210] outline-none focus-visible:ring-2 focus-visible:ring-brand">
                    {loadingMore ? "Загрузка…" : "Показать ещё"}
                  </button>
                </div>
              ) : null}
            </div>
          )}
          {!loading && !archived ? (
            <div className="flex flex-wrap justify-center gap-2 py-3">
              {page ? markAllButton : null}
              {canArchiveRead ? (
                <button type="button" onClick={() => void archiveRead()} className={quiet}>Убрать прочитанные</button>
              ) : null}
              {page && stream === "business" ? (
                <Link href="/business/settings/notifications" className={cn(quiet, "inline-flex items-center")}>Настройки уведомлений</Link>
              ) : null}
              {page ? null : (
                <>
                  <button type="button" onClick={() => setTab("archived")} className={quiet}>Архив</button>
                  <Link href={notificationsPageHref} onClick={handleClosePanel} className={cn(quiet, "inline-flex items-center")}>
                    Все уведомления
                  </Link>
                </>
              )}
            </div>
          ) : null}
        </div>
      </div>

      {isAdminBell ? null : (
        <FilterSheet open={filtersOpen} onOpenChange={setFiltersOpen}>
            {stream === "user" && availableAudiences.includes("BUSINESS") ? (
              <div role="group" aria-label="Чьи уведомления" className="flex flex-wrap gap-2">
                {([["ALL", "Все"], ["USER", "Личные"], ["BUSINESS", "Бизнес"]] as const).map(([value, label]) => (
                  <button key={value} type="button" aria-pressed={audienceFilter === value} onClick={() => setAudienceFilter(value)} className={filterChipClass(audienceFilter === value)}>
                    {label}
                  </button>
                ))}
              </div>
            ) : null}
            {archived ? null : (
              <button type="button" aria-pressed={unreadOnly} onClick={() => setUnreadOnly((value) => !value)} className={filterChipClass(unreadOnly)}>
                Только непрочитанные
              </button>
            )}
        </FilterSheet>
      )}

      <NotificationDetailDialog
        open={detailAction != null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setDetailAction(null);
        }}
        title={detailAction?.modalTitle ?? null}
        body={detailAction?.modalBody ?? null}
      />
    </>
  );
}
