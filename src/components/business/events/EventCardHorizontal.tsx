"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ContentStatus, ActivityType, ScheduleMode } from "@prisma/client";
import { format } from "date-fns";
import { ru } from "date-fns/locale";
import { toast } from "@/lib/toast";
import { ArchiveIcon, EyeIcon, PencilIcon, TrashIcon, UnarchiveIcon, UsersIcon } from "@/components/icons/solar";
import { EventParticipantsDialog } from "@/components/business/events/EventParticipantsDialog";
import { PublicationStatisticsDialog } from "@/components/business/shared/PublicationStatisticsDialog";
import {
  PublicationMenu,
  PublicationPromote,
  PublicationRow,
  PublicationStatusLine,
  type PublicationMenuItem,
  type PublicationRowStatus,
} from "@/components/business/shared/PublicationRow";
import { DASHBOARD_PILL } from "@/components/business/dashboard/dashboardPill";
import { needsPublicationEdit } from "@/lib/business/dashboardPublications";
import { publicActivityPath, toAbsolutePublicUrl } from "@/lib/business/eventPublicLink";
import { getEventPromoteBlockReason } from "@/lib/promotion/canPromoteEvent";
import { resolvePublicationDisplayStatus } from "@/lib/publication/displayStatus";
import type { EventTemporalState } from "@/lib/events/eventTemporalState";

interface Activity {
  id: string;
  type: ActivityType;
  status: ContentStatus;
  slug?: string | null;
  city?: {
    slug: string;
  } | null;
  title: string;
  shortDesc: string;
  coverImageUrl?: string | null;
  coverImage?: {
    publicUrl: string | null;
  } | null;
  scheduleMode: ScheduleMode;
  priceFrom: number | null;
  priceTo: number | null;
  priceText: string | null;
  place: {
    id: string;
    title: string;
    shortAddress?: string | null;
    formattedAddr?: string | null;
    customAddress?: string | null;
    city?: {
      slug: string;
      name?: string;
    } | null;
  } | null;
  venue?: {
    title?: string | null;
    addressLine?: string | null;
  } | null;
  images: Array<{
    id: string;
    url: string;
  }>;
  updatedAt: Date;
  createdAt: Date;
  nextOccurrenceAt?: Date | null;
  displayOccurrenceAt?: Date | null;
  /** Сессионное состояние (getEventTemporalState по неотозванным сеансам); считает страница списка. */
  temporalState?: EventTemporalState | null;
  isPromoted?: boolean;
  /** Eligibility must come from the server, not from client-side status. */
  boostDisabled?: boolean;
  boostEndsAt?: Date | string | null;
  /** Historical EVENT bookings, including cancelled/rejected ones. */
  hasBookingHistory?: boolean;
  participants?: number | null;
}

interface EventCardHorizontalProps {
  activity: Activity;
  onDelete: (id: string) => Promise<void>;
  onArchive?: (id: string) => Promise<void>;
  onUnarchive?: (id: string) => Promise<void>;
}

export function canShowEventDeleteAction(status: ContentStatus): boolean {
  return status === ContentStatus.DRAFT || status === ContentStatus.ARCHIVED;
}

export function canShowEventArchiveAction(status: ContentStatus): boolean {
  const archivableStatuses: ContentStatus[] = [
    ContentStatus.PENDING,
    ContentStatus.PUBLISHED,
    ContentStatus.NEEDS_REVISION,
    ContentStatus.REJECTED,
    ContentStatus.PENDING_UPDATE,
    ContentStatus.SCHEDULED,
  ];
  return archivableStatuses.includes(status);
}

export function EventCardHorizontal({
  activity,
  onDelete,
  onArchive,
  onUnarchive,
}: EventCardHorizontalProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [statisticsOpen, setStatisticsOpen] = useState(false);
  const [participantsOpen, setParticipantsOpen] = useState(false);

  const currentSearch = searchParams.toString();
  const returnTo = `${pathname}${currentSearch ? `?${currentSearch}` : ""}`;
  const editHref = `/business/events/${activity.id}/edit?returnTo=${encodeURIComponent(returnTo)}`;
  const isLive =
    activity.status === ContentStatus.PUBLISHED ||
    activity.status === ContentStatus.PENDING_UPDATE ||
    activity.status === ContentStatus.SCHEDULED;
  const preview = `/me/events/${activity.id}/preview`;
  const viewHref = isLive
    ? toAbsolutePublicUrl(publicActivityPath(activity.id, activity.city?.slug ?? activity.place?.city?.slug ?? null, activity.slug ?? null)) ?? preview
    : preview;

  const run = async (action: (id: string) => Promise<void>, fallback: string) => {
    setBusy(true);
    try {
      await action(activity.id);
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : fallback);
      setBusy(false);
    }
  };

  const display = resolvePublicationDisplayStatus({ status: activity.status, temporalState: activity.temporalState });
  const fix = needsPublicationEdit(activity.status);
  const date = activity.displayOccurrenceAt ?? activity.nextOccurrenceAt;
  const status: PublicationRowStatus = { label: display.label, tone: display.tone === "success" ? "success" : display.tone === "muted" ? "muted" : "alert" };
  const meta = date ? format(new Date(date), "d MMMM", { locale: ru }) : null;

  const menu: PublicationMenuItem[] = [
    { label: "Посмотреть", icon: EyeIcon, href: viewHref, newTab: true },
    { label: "Изменить", icon: PencilIcon, href: editHref },
    ...(onArchive && canShowEventArchiveAction(activity.status)
      ? [{ label: "В архив", icon: ArchiveIcon, disabled: busy, onClick: () => void run(onArchive, "Не удалось архивировать событие") }]
      : []),
    ...(onUnarchive ? [{ label: "Восстановить", icon: UnarchiveIcon, disabled: busy, onClick: () => void run(onUnarchive, "Не удалось восстановить событие") }] : []),
    ...(canShowEventDeleteAction(activity.status)
      ? [{ label: activity.status === ContentStatus.ARCHIVED ? "Удалить навсегда" : "Удалить черновик", icon: TrashIcon, danger: true, onClick: () => void onDelete(activity.id) }]
      : []),
  ];

  return (
    <>
      <PublicationRow
        id={`event-${activity.id}`}
        title={activity.title}
        coverUrl={activity.coverImage?.publicUrl ?? activity.coverImageUrl ?? activity.images[0]?.url ?? null}
        status={status}
        meta={meta}
        open={{ label: `Открыть страницу: ${activity.title}`, href: viewHref, newTab: true }}
        menu={<PublicationMenu title={activity.title} subtitle={<PublicationStatusLine status={status} meta={meta} />} items={menu} />}
      >
        {fix
          ? <Link href={editHref} className={`relative z-10 ${DASHBOARD_PILL}`}>Исправить</Link>
          : <button type="button" onClick={() => setStatisticsOpen(true)} className={`relative z-10 ${DASHBOARD_PILL}`}>Статистика</button>}
        {activity.participants != null && (
          <button type="button" aria-label={`Участники: ${activity.participants}`} onClick={() => setParticipantsOpen(true)}
            className={`relative z-10 gap-1 !px-3 tabular-nums ${DASHBOARD_PILL}`}>
            <UsersIcon className="h-5 w-5" />
            {activity.participants}
          </button>
        )}
        <PublicationPromote
          target={{ id: activity.id, publicationType: "EVENT" }}
          endsAt={activity.isPromoted ? (activity.boostEndsAt ?? null) : null}
          available={!getEventPromoteBlockReason(activity.status, activity.temporalState) && activity.boostDisabled === false}
        />
      </PublicationRow>

      {participantsOpen && (
        <EventParticipantsDialog open onOpenChange={setParticipantsOpen} onChanged={() => router.refresh()} activityId={activity.id} title={activity.title}
          subtitle={<PublicationStatusLine status={status} meta={meta} />} />
      )}

      <PublicationStatisticsDialog
        open={statisticsOpen}
        onOpenChange={setStatisticsOpen}
        title={activity.title}
        entityType="EVENT"
        entityId={activity.id}
      />
    </>
  );
}
