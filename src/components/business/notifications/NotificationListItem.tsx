"use client";

import { useState, type MouseEvent, type ReactNode } from "react";
import { toast } from "@/lib/toast";
import { requestPlanRefetchForDate } from "@/lib/my-plan/myPlanOpenIntent";
import { externalPromptCopy } from "@/features/my-plan/lib/externalParticipation";
import Link from "next/link";
import type { NotificationEntityType, NotificationType } from "@prisma/client";
import { displayWelcomeNotificationTitle } from "@/lib/notifications/welcomeNotification";
import { getNotificationResponsibilityBadge } from "@/lib/notifications/responsibilityBadge";
import type { NotificationApiRow } from "@/lib/notifications/types";
import { resolveNotificationPageUrl } from "@/server/notifications/notification-action-resolver";
import { cn } from "@/lib/utils";
import { NotificationMessageBody } from "./NotificationMessageBody";
import { getNotificationIcon } from "./notificationPresentation";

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

/** Вид строки один на уведомления и сегодняшние дела из плана (по утверждённому макету). */
export const NOTIFICATION_ROW = "px-6 py-3.5";
export const NOTIFICATION_PILL = "min-h-11 rounded-full px-5 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-60";
/** Метка над заголовком: та же у уведомлений и статусов записей. */
export const ROW_EYEBROW = "w-fit rounded-full px-2.5 py-0.5 text-xs leading-snug";
export const NOTIFICATION_TILE = "flex h-14 w-14 items-center justify-center rounded-[18px]";

/** `dot` — цвет точки непрочитанного; без него строка прочитана. `eyebrow` — метка над заголовком. */
export function NotificationRowContent({ tile, title, dot, eyebrow, children }: { tile: ReactNode; title: string; dot?: string; eyebrow?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", eyebrow ? "mt-[6px]" : "mt-[4px]", dot)}>
        {dot ? <span className="sr-only">Не прочитано</span> : null}
      </span>
      <span className="relative h-14 w-14 shrink-0">{tile}</span>
      <div className="flex min-w-0 flex-1 flex-col gap-[5px]">
        {eyebrow}
        <p className={cn("text-sm leading-[1.3] text-[#141210]", dot ? "font-semibold" : "font-normal")}>{title}</p>
        {children}
      </div>
    </div>
  );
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
  const Icon = getNotificationIcon(notification.type);
  // Цвет говорит, откуда сообщение: синий для бизнеса, оранжевый для семьи.
  const { audience, label: audienceLabel } = getNotificationResponsibilityBadge(notification);
  const business = audience === "BUSINESS";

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
    <NotificationRowContent
      tile={
        <span className={cn(NOTIFICATION_TILE, business ? "bg-[#E0F2FE] text-[#0369A1]" : "bg-[#F6F1E9] text-[#141210]")}>
          <Icon className="h-[26px] w-[26px]" />
        </span>
      }
      title={notification.type === "WELCOME" ? displayWelcomeNotificationTitle(notification.title) : notification.title}
      dot={isUnread ? (business ? "bg-[#0369A1]" : "bg-brand") : undefined}
      eyebrow={audience !== "USER" ? (
        <p className={cn(ROW_EYEBROW, "font-normal", business ? "bg-[#E0F2FE] text-[#0369A1]" : "bg-[#E5E5E5] text-[#141210]")} data-notification-audience={audience}>{audienceLabel}</p>
      ) : null}
    >
      <div className={cn(compact && "line-clamp-2")}>
        <NotificationMessageBody body={notification.body} type={notification.type} />
      </div>
    </NotificationRowContent>
  );

  const pill = NOTIFICATION_PILL;

  return (
    <div className={NOTIFICATION_ROW}>
      <div className="flex items-start gap-3">
        {externalQuestion ? <div className="min-w-0 flex-1">{content}</div> : isNavigable ? (
          // External / modified clicks retain the shared server-side resolver.
          <Link
            href={`/n/${notification.id}`} prefetch={false} onClick={handleLinkClick}
            className="min-w-0 flex-1 cursor-pointer rounded-2xl text-left outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            {content}
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => void onClick(notification)}
            className="min-w-0 flex-1 rounded-2xl text-left outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            {content}
          </button>
        )}
        {trailingAction}
      </div>
      {showQuestion && (externalKind === "ticket" || externalKind === "registration") ? (
        <div className="mt-3 flex flex-wrap gap-2 pl-[90px]">
          <button type="button" className={cn(pill, "bg-brand text-white")} disabled={savingAnswer} onClick={() => void answerQuestion("yes")}>{externalPromptCopy(externalKind).yes}</button>
          <button type="button" className={cn(pill, "bg-[#F6F1E9] text-[#141210]")} disabled={savingAnswer} onClick={() => void answerQuestion("no")}>Пока нет</button>
        </div>
      ) : externalQuestion && finalAnswer ? (
        <p className="mt-2 pl-[90px] text-sm text-[#6F675F]">
          {finalAnswer === "yes" ? externalPromptCopy(externalKind as "ticket" | "registration").confirmed : finalAnswer === "no" ? "Пока нет" : "Вопрос больше не актуален"}
        </p>
      ) : null}
      {showCta ? (
        <div className="mt-3 pl-[90px]">
          <button type="button" className={cn(pill, "bg-[#F6F1E9] text-[#141210]")} disabled={ctaDisabled || ctaLoading} onClick={() => void onCtaClick?.(notification)}>
            {resolvedCtaLabel}
          </button>
        </div>
      ) : null}
    </div>
  );
}
