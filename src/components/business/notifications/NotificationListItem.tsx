"use client";

import { useState, type MouseEvent, type ReactNode } from "react";
import { toast } from "@/lib/toast";
import { requestPlanRefetchForDate } from "@/lib/my-plan/myPlanOpenIntent";
import { externalPromptCopy } from "@/features/my-plan/lib/externalParticipation";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { NotificationEntityType, NotificationType } from "@prisma/client";
import { formatDistanceToNow } from "date-fns";
import { ru } from "date-fns/locale";
import { displayWelcomeNotificationTitle } from "@/lib/notifications/welcomeNotification";
import { getNotificationProductDomainBadge } from "@/lib/notifications/productDomains";
import { getNotificationResponsibilityBadge } from "@/lib/notifications/responsibilityBadge";
import type { NotificationApiRow } from "@/lib/notifications/types";
import { resolveNotificationPageUrl } from "@/server/notifications/notification-action-resolver";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { NotificationMessageBody } from "./NotificationMessageBody";
import {
  getNotificationIcon,
  getNotificationTypeLabel,
} from "./notificationPresentation";

type NotificationListItemProps = {
  notification: NotificationApiRow;
  onClick: (notification: NotificationApiRow) => void | Promise<void>;
  onCtaClick?: (notification: NotificationApiRow) => void | Promise<void>;
  ctaLabel?: string | null;
  ctaLoading?: boolean;
  ctaDisabled?: boolean;
  trailingAction?: ReactNode;
  compact?: boolean;
  onParticipationAnswered?: () => void | Promise<void>;
};

function isUnreadRow(notification: NotificationApiRow): boolean {
  return notification.readAt == null;
}

/** Contextual label for the single navigate-through CTA on navigable cards. */
function resolveNavigableCtaLabel(type: string): string {
  switch (type) {
    case "BOOKING_REQUEST":
    case "BOOKING_CREATED":
      return "Открыть заявку";
    case "DIRECT_THREAD_CREATED":
    case "DIRECT_NEW_MESSAGE":
    case "DIRECT_CLIENT_WAITING":
    case "DIRECT_COMPLAINT_RESOLVED":
      return "Открыть диалог";
    case "BOOKING_CONFIRMED":
    case "BOOKING_COMPLETED":
    case "BOOKING_FEEDBACK_REQUEST":
      return "Смотреть заказ";
    case "PLACE_APPROVED":
    case "PLACE_NEEDS_CHANGES":
    case "PLACE_REJECTED":
    case "PLACE_UPDATE_APPROVED":
    case "PLACE_UPDATE_NEEDS_REVISION":
    case "PLACE_IMPROVEMENT_REQUESTED":
    case "PLACE_UPDATE_REJECTED":
    case "OFFER_APPROVED":
    case "OFFER_NEEDS_CHANGES":
    case "OFFER_REJECTED":
    case "ACTIVITY_APPROVED":
    case "ACTIVITY_NEEDS_CHANGES":
    case "ACTIVITY_REJECTED":
      return "Открыть";
    case "BUSINESS_VERIFIED":
    case "BUSINESS_REJECTED":
    case "BUSINESS_NEEDS_INFO":
      return "Перейти";
    default:
      return "Перейти";
  }
}

export function NotificationListItem({
  notification,
  onClick,
  onCtaClick,
  ctaLabel,
  ctaLoading = false,
  ctaDisabled = false,
  trailingAction,
  compact = false,
  onParticipationAnswered,
}: NotificationListItemProps) {
  const isUnread = isUnreadRow(notification);
  const externalKind = notification.metadata?.externalParticipation;
  const externalQuestion = notification.type === "REMINDER" && notification.entityType === "PLAN_ITEM" &&
    (externalKind === "ticket" || externalKind === "registration");
  const [answer, setAnswer] = useState<"yes" | "no" | "closed" | null>(null);
  const [savingAnswer, setSavingAnswer] = useState(false);
  const finalAnswer = answer ?? notification.metadata?.answer;
  const showQuestion = externalQuestion && !finalAnswer && !notification.archivedAt;

  async function answerQuestion(value: "yes" | "no") {
    setSavingAnswer(true);
    try {
      const res = await fetch(`/api/notifications/${encodeURIComponent(notification.id)}/external-participation`, {
        method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ answer: value }),
      });
      if (!res.ok) throw new Error("answer_failed");
      const data = await res.json() as { applied: boolean; date: string | null; answer?: "yes" | "no" | "closed" };
      setAnswer(data.answer ?? (data.applied ? value : "closed"));
      if (data.date) requestPlanRefetchForDate(data.date);
      await onParticipationAnswered?.();
    } catch { toast.error("Не удалось сохранить ответ"); }
    finally { setSavingAnswer(false); }
  }
  const icon = getNotificationIcon(notification.type);
  const typeLabel = getNotificationTypeLabel(notification.type);
  const contextBadge = getNotificationProductDomainBadge(notification);
  const responsibilityBadge = getNotificationResponsibilityBadge(notification);

  const resolvedCtaLabel = ctaLabel ?? notification.ctaLabel;
  const showCta = Boolean(resolvedCtaLabel && onCtaClick && notification.actionUrl != null);

  const destination = resolveNotificationPageUrl({
    type: notification.type as NotificationType,
    entityType: notification.entityType as NotificationEntityType | null,
    actionUrl: notification.actionUrl,
    entityId: notification.entityId,
  });
  const isNavigable = !externalQuestion && (
    !!destination ||
    notification.actionMode === "PAGE" ||
    notification.actionMode === "EXTERNAL_URL");

  // Preserve native open-in-new-tab behavior but ordinary clicks use the POST
  // resolver and update the live bell before navigating.
  const handleLinkClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey ||
        event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    void onClick(notification);
  };

  const content = (
    <div className="flex gap-3">
      <div className={cn("shrink-0", compact ? "text-xl" : "text-2xl")}>{icon}</div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-600">
                {typeLabel}
              </span>
              <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", responsibilityBadge.color)} data-notification-audience={responsibilityBadge.audience}>
                {responsibilityBadge.label}
              </span>
              {contextBadge ? (
                <span className={cn("rounded-full px-2 py-0.5 text-xs", contextBadge.color)}>
                  {contextBadge.label}
                </span>
              ) : null}
            </div>
            <p
              className={cn(
                "mt-2 text-sm text-gray-900",
                isUnread ? "font-semibold" : "font-medium text-gray-700",
              )}
            >
              {notification.type === "WELCOME"
                ? displayWelcomeNotificationTitle(notification.title)
                : notification.title}
            </p>
          </div>
          {isUnread ? (
            <span className="mt-0.5 shrink-0 rounded-full bg-[#EF8759]/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#C65D2E]">
              Новое
            </span>
          ) : null}
        </div>
        <div className={cn(compact && "line-clamp-2")}>
          <NotificationMessageBody body={notification.body} type={notification.type} />
        </div>
        <p className="mt-1 text-xs text-gray-400">
          {formatDistanceToNow(new Date(notification.createdAt), {
            addSuffix: true,
            locale: ru,
          })}
        </p>
      </div>
    </div>
  );

  return (
    <div
      className={cn(
        "transition-colors hover:bg-gray-50/90",
        compact ? "px-4 py-3" : "p-4",
        isUnread
          ? "border-l-[3px] border-[#EF8759] bg-[#FFF8F4]"
          : "border-l border-transparent bg-white",
        notification.isPinned && isUnread && "bg-amber-50/50",
      )}
    >
      <div className="flex items-start gap-3">
        {externalQuestion ? <div className="min-w-0 flex-1">{content}</div> : isNavigable ? (
          // External / modified clicks retain the shared server-side resolver.
          <Link
            href={`/n/${notification.id}`} prefetch={false} onClick={handleLinkClick}
            className="min-w-0 flex-1 cursor-pointer text-left"
          >
            {content}
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => void onClick(notification)}
            className="min-w-0 flex-1 text-left"
          >
            {content}
          </button>
        )}
        {isNavigable && compact ? (
          // Dropdown (compact): chevron affordance instead of a full CTA button.
          <ChevronRight className="w-4 h-4 text-muted-foreground flex-shrink-0" />
        ) : null}
        {trailingAction}
      </div>
      {showQuestion && (externalKind === "ticket" || externalKind === "registration") ? (
        <div className="mt-3 flex flex-wrap gap-2 pl-8">
          <Button type="button" size="sm" disabled={savingAnswer} onClick={() => void answerQuestion("yes")}>{externalPromptCopy(externalKind).yes}</Button>
          <Button type="button" size="sm" variant="outline" disabled={savingAnswer} onClick={() => void answerQuestion("no")}>Пока нет</Button>
        </div>
      ) : externalQuestion && finalAnswer ? (
        <p className="mt-2 pl-8 text-xs text-neutral-500">
          {finalAnswer === "yes" ? externalPromptCopy(externalKind as "ticket" | "registration").confirmed : finalAnswer === "no" ? "Пока нет" : "Вопрос больше не актуален"}
        </p>
      ) : null}
      {isNavigable && !showCta && !compact ? (
        // Full-page feed: single navigate-through CTA. Rendered as a sibling of
        // the card <Link> (not nested inside the anchor) and is itself a link to
        // the same click handler / external fallback as the card body.
        <div className="mt-2 pl-9">
          <Button asChild type="button" variant="outline" size="xs">
            <Link href={`/n/${notification.id}`} prefetch={false} onClick={handleLinkClick}>
              {resolveNavigableCtaLabel(notification.type)}
            </Link>
          </Button>
        </div>
      ) : null}
      {showCta ? (
        <div className={cn("mt-2", compact ? "pl-8" : "pl-9")}>
          <Button
            type="button"
            variant="outline"
            size="xs"
            disabled={ctaDisabled || ctaLoading}
            onClick={() => void onCtaClick?.(notification)}
          >
            {resolvedCtaLabel}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
