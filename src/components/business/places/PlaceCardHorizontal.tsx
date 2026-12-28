"use client";

import { useState } from "react";
import Link from "next/link";
import { ContentStatus } from "@prisma/client";
import { ArchiveIcon, EyeIcon, PencilIcon, TrashIcon, UnarchiveIcon } from "@/components/icons/solar";
import { DASHBOARD_PILL } from "@/components/business/dashboard/dashboardPill";
import { PublicationStatisticsDialog } from "@/components/business/shared/PublicationStatisticsDialog";
import {
  PublicationMenu,
  PublicationRow,
  PublicationStatusLine,
  type PublicationMenuItem,
  type PublicationRowStatus,
} from "@/components/business/shared/PublicationRow";
import { needsPublicationEdit } from "@/lib/business/dashboardPublications";
import { getPlacePreviewPath } from "@/lib/content-preview/paths";
import { resolvePlaceLogoImage } from "@/lib/place/resolvePlaceLogoImage";
import { getPlaceSearchAddressMetaLine } from "@/lib/placeLocationString";
import { getAbsolutePlacePublicUrl } from "@/lib/placePublicUrl";
import { resolvePublicationDisplayStatus } from "@/lib/publication/displayStatus";
import { toast } from "@/lib/toast";

interface PlaceCardData {
  id: string;
  title: string;
  shortAddress?: string | null;
  status: ContentStatus;
  formattedAddr: string | null;
  customAddress: string | null;
  slug: string | null;
  floor?: string | null;
  unit?: string | null;
  unitLabel?: string | null;
  archivedAt?: Date | null;
  logoImageId?: string | null;
  city?: { name: string } | null;
  images: Array<{ id: string; url: string; kind: string }>;
  activeRevision?: { status: string } | null;
  improvementRequests?: Array<{ status: string }>;
}

interface PlaceCardHorizontalProps {
  place: PlaceCardData;
  onDelete?: (placeId: string) => void;
  onArchive?: (placeId: string) => Promise<void> | void;
  onUnarchive?: (placeId: string) => Promise<void> | void;
}

/** Место в той же строке, что и событие. */
export function PlaceCardHorizontal({ place, onDelete, onArchive, onUnarchive }: PlaceCardHorizontalProps) {
  const [busy, setBusy] = useState(false);
  const [statisticsOpen, setStatisticsOpen] = useState(false);

  // Правка опубликованного места живёт отдельной ревизией — показываем её статус.
  const revision = place.activeRevision && ["DRAFT", "PENDING", "NEEDS_REVISION"].includes(place.activeRevision.status)
    ? (place.activeRevision.status as ContentStatus)
    : null;
  const effective = revision && place.status === "PUBLISHED" ? revision : place.status;
  const display = resolvePublicationDisplayStatus({ status: effective, archivedAt: place.archivedAt });
  const needsFix = !place.archivedAt && (needsPublicationEdit(effective) || Boolean(place.improvementRequests?.length));
  const status: PublicationRowStatus = needsFix
    ? { label: "Требует правок", tone: "alert" }
    : { label: display.label, tone: display.tone === "success" ? "success" : display.tone === "muted" ? "muted" : "alert" };

  const address = getPlaceSearchAddressMetaLine({
    city: place.city ? { name: place.city.name } : null,
    shortAddress: place.shortAddress,
    formattedAddr: place.formattedAddr,
    customAddress: place.customAddress,
    floor: place.floor,
    unit: place.unit,
    unitLabel: place.unitLabel,
  });
  const meta = address !== "Место" ? address : place.formattedAddr?.trim() || place.customAddress?.trim() || "Локация не задана";
  const title = place.title || "Без названия";
  const editHref = `/business/places/${place.id}/edit`;
  const preview = getPlacePreviewPath(place.id);
  const viewHref = place.archivedAt || place.status !== "PUBLISHED" || revision
    ? preview
    : getAbsolutePlacePublicUrl({ slug: place.slug, id: place.id }) ?? preview;

  const run = async (action: (id: string) => Promise<void> | void, fallback: string) => {
    setBusy(true);
    try {
      await action(place.id);
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : fallback);
      setBusy(false);
    }
  };

  const menu: PublicationMenuItem[] = [
    { label: "Посмотреть", icon: EyeIcon, href: viewHref, newTab: true },
    ...(!place.archivedAt && effective !== "PENDING" ? [{ label: "Изменить", icon: PencilIcon, href: editHref }] : []),
    ...(!place.archivedAt && onArchive && place.status !== "DRAFT"
      ? [{ label: "В архив", icon: ArchiveIcon, disabled: busy, onClick: () => void run(onArchive, "Не удалось архивировать место") }]
      : []),
    ...(place.archivedAt && onUnarchive
      ? [{ label: "Восстановить", icon: UnarchiveIcon, disabled: busy, onClick: () => void run(onUnarchive, "Не удалось восстановить место") }]
      : []),
    ...(place.status === "DRAFT" && onDelete && !place.archivedAt
      ? [{ label: "Удалить черновик", icon: TrashIcon, danger: true, onClick: () => onDelete(place.id) }]
      : []),
  ];

  return (
    <>
      <PublicationRow
        id={`place-${place.id}`}
        title={title}
        coverUrl={(resolvePlaceLogoImage(place.images, place.logoImageId) ?? place.images[0])?.url ?? null}
        status={status}
        meta={meta}
        open={{ label: `Открыть страницу: ${title}`, href: viewHref, newTab: true }}
        menu={<PublicationMenu title={title} subtitle={<PublicationStatusLine status={status} meta={meta} />} items={menu} />}
      >
        {needsFix && effective !== "PENDING"
          ? <Link href={editHref} className={`relative z-10 ${DASHBOARD_PILL}`}>Исправить</Link>
          : <button type="button" onClick={() => setStatisticsOpen(true)} className={`relative z-10 ${DASHBOARD_PILL}`}>Статистика</button>}
      </PublicationRow>

      <PublicationStatisticsDialog open={statisticsOpen} onOpenChange={setStatisticsOpen} title={title} entityType="PLACE" entityId={place.id} />
    </>
  );
}
