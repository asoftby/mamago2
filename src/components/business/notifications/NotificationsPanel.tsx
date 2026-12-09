"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Bell, CheckCheck, Settings } from "lucide-react";
import { ModalCloseButton } from "@/components/ui/modal-close-button";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { toast } from "@/lib/toast";
import {
  handleNotificationClick,
  type ResolvedNotificationAction,
} from "@/features/notifications/notification-click";
import {
  fetchNotificationsPageApi,
  postReadAllNotificationsApi,
} from "@/features/notifications/store/notification-actions";
import { useNotificationStore } from "@/features/notifications/store";
import type { NotificationApiRow } from "@/lib/notifications/types";
import { useRouter } from "next/navigation";
import { NotificationDetailDialog } from "./NotificationDetailDialog";
import { NotificationListItem } from "./NotificationListItem";
import { NotificationSettingsInModal } from "./NotificationSettingsInModal";
import { useOnboardingNotificationCta } from "@/features/notifications/hooks/useOnboardingNotificationCta";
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
};

export function NotificationsPanel({
  onClose,
  stream = "user",
  pageHref,
  onNotificationRead,
  open = true,
  showHeaderClose = true,
}: NotificationsPanelProps) {
  const router = useRouter();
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
  const [view, setView] = useState<"list" | "settings">("list");
  const [detailAction, setDetailAction] = useState<ResolvedNotificationAction | null>(null);
  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const backButtonRef = useRef<HTMLButtonElement>(null);

  const handleClosePanel = () => {
    setView("list");
    setDetailAction(null);
    onClose();
  };

  useEffect(() => {
    if (!open) {
      setTab("inbox");
      setView("list");
      setDetailAction(null);
    }
  }, [open]);

  const notificationsPageHref = pageHref ?? (stream === "business" ? "/business/notifications" : "/notifications");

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
        0, 15, stream, tab,
        isAdminBell && audienceFilter !== "ALL" ? audienceFilter : undefined,
        null,
      );
      // An earlier response must not overwrite the selected audience.
      if (fetchId !== latestFetchId.current) return;
      setItems(page.notifications);
      setNextCursor(page.nextCursor ?? null);
      if (isAdminBell) {
        setAvailableAudiences(page.accessibleAudiences ?? []);
      }
    } catch (error) {
      if (fetchId !== latestFetchId.current) return;
      console.error(error);
      toast.error("Не удалось загрузить уведомления");
    } finally {
      if (fetchId === latestFetchId.current) setLoading(false);
    }
  }, [stream, isAdminBell, audienceFilter, tab]);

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
      await postReadAllNotificationsApi();
      await refreshCounts();
      await refreshRecent();
    } catch (error) {
      console.error(error);
      toast.error("Не удалось отметить уведомления как прочитанные");
    } finally {
      setMarkingAllRead(false);
    }
  }, [refreshCounts, refreshRecent]);

  const loadMore = useCallback(async () => {
    if (!nextCursor || loadingMore) return;
    const fetchId = latestFetchId.current;
    setLoadingMore(true);
    try {
      const page = await fetchNotificationsPageApi(
        0, 15, stream, tab,
        isAdminBell && audienceFilter !== "ALL" ? audienceFilter : undefined,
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
  }, [nextCursor, loadingMore, stream, tab, isAdminBell, audienceFilter]);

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

  const openSettings = useCallback(() => {
    setView("settings");
    window.setTimeout(() => backButtonRef.current?.focus(), 0);
  }, []);

  const backToList = useCallback(() => {
    setView("list");
    void refreshPanel();
    window.setTimeout(() => settingsButtonRef.current?.focus(), 0);
  }, [refreshPanel]);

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

  return (
    <>
      <div className="flex h-full min-h-[320px] min-w-0 flex-col overflow-hidden bg-white md:h-auto md:max-h-[min(85vh,640px)]">
        <span className="sr-only" aria-live="polite">
          {view === "list" ? "Уведомления" : "Настройки уведомлений"}
        </span>
        {view === "list" ? (
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-neutral-200/90 px-4 py-3 sm:px-5">
            <div className="min-w-0">
              <h2 className="text-lg font-semibold text-neutral-900">Уведомления</h2>
            </div>
            <div className="flex items-center gap-2">
              <button
                ref={settingsButtonRef}
                type="button"
                onClick={openSettings}
                aria-label="Настройки уведомлений"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-neutral-600 shadow-sm transition-colors hover:bg-neutral-50 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900/20"
              >
                <Settings className="h-[18px] w-[18px] shrink-0" aria-hidden />
              </button>
              {showHeaderClose ? (
                <ModalCloseButton
                  type="button"
                  className="shrink-0"
                  aria-label="Закрыть уведомления"
                  onClick={handleClosePanel}
                />
              ) : null}
            </div>
          </div>
        ) : (
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-neutral-200/90 px-4 py-3 sm:px-5">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <button
                ref={backButtonRef}
                type="button"
                onClick={backToList}
                aria-label="Назад к списку"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-neutral-600 shadow-sm transition-colors hover:bg-neutral-50 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900/20"
              >
                <ArrowLeft className="h-[18px] w-[18px] shrink-0" aria-hidden />
              </button>
              <h2 className="truncate text-lg font-semibold text-neutral-900">
                Настройки уведомлений
              </h2>
            </div>
            {showHeaderClose ? (
              <ModalCloseButton
                type="button"
                className="shrink-0"
                aria-label="Закрыть уведомления"
                onClick={handleClosePanel}
              />
            ) : null}
          </div>
        )}

        {view === "settings" ? (
          <div className="min-h-0 flex-1 overflow-y-auto bg-neutral-50 px-4 pb-4 pt-0 sm:px-5 sm:pb-5">
            <NotificationSettingsInModal
              mode={stream === "business" ? "business" : "user"}
            />
          </div>
        ) : (
          <>
            <div className="flex shrink-0 gap-2 border-b border-neutral-100 px-4 py-2" aria-label="Раздел уведомлений">
              {([["inbox", "Уведомления"], ["archived", "Архив"]] as const).map(([value, label]) => (
                <button key={value} type="button" aria-pressed={tab === value}
                  onClick={() => setTab(value)}
                  className={cn("flex-1 rounded-xl px-3 py-2 text-sm font-medium", tab === value ? "bg-neutral-100 text-neutral-900" : "text-neutral-500 hover:bg-neutral-50")}>
                  {label}
                </button>
              ))}
            </div>
            {isAdminBell ? (
              <div className="flex flex-wrap gap-2 border-b border-neutral-100 px-4 py-2" aria-label="Зона ответственности">
                {getVisibleNotificationAudienceFilters(availableAudiences).map(([value, label]) => (
                  <button key={value} type="button" onClick={() => setAudienceFilter(value)} aria-pressed={audienceFilter === value}
                    className={cn("rounded-full border px-3 py-1 text-xs font-medium", audienceFilter === value ? "border-neutral-800 bg-neutral-900 text-white" : "border-neutral-200 bg-white text-neutral-700")}>
                    {label}
                  </button>
                ))}
              </div>
            ) : null}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-white">
              {loading ? (
                <div className="space-y-3 p-4">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="h-20 animate-pulse rounded-lg bg-gray-100" />
                  ))}
                </div>
              ) : items.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center px-6 py-16 text-center">
                  <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-gray-100">
                    <Bell className="h-8 w-8 text-gray-300" />
                  </div>
                  <p className="text-base font-medium text-gray-900">{tab === "archived" ? "Архив пуст" : "Пока нет уведомлений"}</p>
                  <p className="mt-1 text-sm text-gray-500">
                    {tab === "archived" ? "Здесь будут прочитанные архивные уведомления." : "Здесь появятся важные обновления."}
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-gray-100 bg-white">
                  {items.map((notification) => {
                    const ctaProps = getCtaProps(notification);
                    return (
                      <NotificationListItem
                        key={notification.id}
                        notification={notification}
                        compact
                        onParticipationAnswered={async () => { await refreshCounts(); await refreshRecent(); router.refresh(); }}
                        onClick={handleRowClick}
                        onCtaClick={handleCtaClick}
                        ctaLabel={ctaProps.label}
                        ctaLoading={ctaProps.loading}
                        ctaDisabled={ctaProps.disabled}
                      />
                    );
                  })}
                  {nextCursor ? (
                    <div className="p-3 text-center">
                      <Button type="button" variant="ghost" disabled={loadingMore} onClick={() => void loadMore()}>
                        {loadingMore ? "Загрузка…" : "Показать ещё"}
                      </Button>
                    </div>
                  ) : null}
                </div>
              )}
            </div>

            <div className="flex shrink-0 flex-col gap-2 border-t border-neutral-200/90 bg-white px-4 py-3 sm:px-5">
              {tab === "inbox" && !isAdminBell && unreadCount > 0 ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={markingAllRead}
                  onClick={() => void handleMarkAllRead()}
                >
                  <CheckCheck className="h-4 w-4" />
                  Отметить все прочитанными
                </Button>
              ) : null}
              <div className="flex min-h-8 items-center justify-center sm:justify-end">
                <Button
                  asChild
                  type="button"
                  variant="ghost"
                  className="h-9 px-3 text-sm font-medium text-neutral-700 hover:bg-neutral-50 hover:text-[#EF8759]"
                >
                  <Link href={notificationsPageHref} onClick={handleClosePanel}>
                    Смотреть все уведомления →
                  </Link>
                </Button>
              </div>
            </div>
          </>
        )}
      </div>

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
