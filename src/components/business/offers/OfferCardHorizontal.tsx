"use client";

import { offerPublicCitySlug } from "@/lib/offers/offerPublicCity";
import { formatPriceFrom, normalizeUiCurrencyText } from "@/lib/formatters/format-price";
import { getMinCampSessionPrice } from "@/lib/offers/campPricing";
import { useState } from "react";
import Link from "next/link";
import { PublicationStatusChip } from "@/components/business/shared/PublicationStatusChip";
import { Eye, Pencil, Archive, ArchiveRestore, Trash2, Tag, BarChart3, Zap } from "lucide-react";
import { OfferStatus, OfferKind } from "@prisma/client";
import { format } from "date-fns";
import { ru } from "date-fns/locale";
import { BusinessChip } from "@/components/business/ui/BusinessChip";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PublicationStatisticsDialog } from "@/components/business/shared/PublicationStatisticsDialog";
import { BusinessPublicationCard } from "@/components/business/shared/BusinessPublicationCard";
import {
  BUSINESS_PUBLICATION_ACTION_BUTTON,
  BUSINESS_PUBLICATION_ACTION_DANGER_ICON,
  BUSINESS_PUBLICATION_ACTION_ICON,
  BUSINESS_PUBLICATION_ACTION_NEUTRAL,
  BUSINESS_PUBLICATION_ACTION_PROMOTE,
  BUSINESS_PUBLICATION_ACTIONS_ICON_ROW,
  BUSINESS_PUBLICATION_ACTIONS_PRIMARY_ROW,
} from "@/components/business/shared/BusinessPublicationCard";
import { formatUpdatedAgo } from "@/lib/date/formatUpdatedAgo";
import { getOfferPublicUrl } from "@/lib/offers/offerPublicUrl";
import { getOfferPreviewPath } from "@/lib/content-preview/paths";
import { format as fmtDate } from "date-fns";
import { BUSINESS_DASHBOARD_MVP } from "@/config/businessDashboardMvp";
import { BoostLauncher } from "@/components/business/promotion/BoostLauncher";
import { isBoostableOfferProductType } from "@/lib/promotion/boostableOfferTypes";
import {
  PublicationBoostActiveButton,
  PublicationBoostLightningBadge,
} from "@/components/business/shared/PublicationBoostActiveUi";

interface Offer {
  id: string;
  kind: OfferKind;
  productType: string | null;
  durationType?: string | null;
  campProgramType?: string | null;
  title: string;
  description: string | null;
  coverImage: string | null;
  priceFrom: number | null;
  priceText: string | null;
  campSessions?: unknown;
  status: OfferStatus;
  rejectionReason?: string | null;
  archivedAt: Date | null;
  dateFrom: Date | null;
  dateTo: Date | null;
  slug: string | null;
  place: {
    id: string;
    title: string;
    archivedAt: Date | null;
    city?: {
      slug: string;
    } | null;
  } | null;
  updatedAt: Date;
  createdAt: Date;
  classFormat: string | null;
  /** Active Boost window from list payload (`Boost.endAt` while startAt ≤ now < endAt). */
  isPromoted?: boolean;
  /** Server-computed free Boost quota and target eligibility. */
  boostDisabled?: boolean;
  boostNextFreeAt?: string | null;
  boostEndsAt?: Date | string | null;
  metrics: {
    views: number;
    saves: number;
    planAdds: number;
    ctaClicks: number;
  };
}

interface OfferCardHorizontalProps {
  offer: Offer;
  onDelete: (id: string) => Promise<void>;
  onArchive?: (id: string) => Promise<void>;
  onUnarchive?: (id: string) => Promise<void>;
  /** Server-decided release scope: hide Boost CTAs while Offer Boost has no public surface (LX-03). */
  offerBoostAvailable?: boolean;
}

function buildOfferSubtitle(offer: Offer): string {
  const parts: string[] = [offer.place?.title ?? "Онлайн, без места"];
  if (offer.dateFrom && offer.dateTo) {
    parts.push(
      `${format(new Date(offer.dateFrom), "d MMM", { locale: ru })} — ${format(new Date(offer.dateTo), "d MMM", { locale: ru })}`,
    );
  } else if (offer.dateFrom) {
    parts.push(
      format(new Date(offer.dateFrom), "d MMM yyyy", { locale: ru }),
    );
  }
  const campPriceFrom = offer.campProgramType
    ? getMinCampSessionPrice(offer.campSessions)
    : null;
  const effectivePriceFrom = offer.campProgramType ? campPriceFrom : offer.priceFrom;

  if (!offer.campProgramType && offer.priceText) {
    parts.push(normalizeUiCurrencyText(offer.priceText));
  } else if (effectivePriceFrom != null) {
    parts.push(formatPriceFrom(effectivePriceFrom, { hideZero: true }));
  } else if (offer.campProgramType) {
    parts.push("Цена зависит от смены");
  }
  return parts.join(" · ");
}

export function OfferCardHorizontal({
  offer,
  offerBoostAvailable = false,
  onDelete,
  onArchive,
  onUnarchive,
}: OfferCardHorizontalProps) {
  const [isArchiving, setIsArchiving] = useState(false);
  const [statisticsOpen, setStatisticsOpen] = useState(false);
  const getErrorMessage = (error: unknown, fallback: string) =>
    error instanceof Error ? error.message : fallback;

  const handleArchive = async () => {
    if (!onArchive) return;

    setIsArchiving(true);
    try {
      await onArchive(offer.id);
    } catch (error: unknown) {
      alert(getErrorMessage(error, "Не удалось архивировать предложение"));
      setIsArchiving(false);
    }
  };

  const handleUnarchive = async () => {
    if (!onUnarchive) return;

    setIsArchiving(true);
    try {
      await onUnarchive(offer.id);
    } catch (error: unknown) {
      alert(getErrorMessage(error, "Не удалось восстановить предложение"));
      setIsArchiving(false);
    }
  };

  const kindLabel = offer.kind === "EVENT" ? "Мероприятие" : "Услуга";
  const updatedLine = formatUpdatedAgo(offer.updatedAt, offer.createdAt);
  const createdLine = `Создано: ${fmtDate(new Date(offer.createdAt), "d MMMM yyyy", { locale: ru })}`;
  /** Для Next/Image: внешние URL как есть; /api/media через img в карточке */
  const offerImageForCard = offer.coverImage;

  const citySlug = offerPublicCitySlug(offer);
  const publicOfferHref = (
    !offer.archivedAt &&
    !offer.place?.archivedAt &&
    offer.status === "PUBLISHED" &&
    citySlug &&
    offer.slug
  )
    ? getOfferPublicUrl(offer, citySlug)
    : null;
  const viewOfferHref = publicOfferHref ?? getOfferPreviewPath(offer.id);

  const cardMetrics = {
    views: offer.metrics.views,
    saves: offer.metrics.saves,
    planAdds: offer.metrics.planAdds,
    ctaClicks: offer.metrics.ctaClicks,
  };

  const tip = offerBoostAvailable && BUSINESS_DASHBOARD_MVP.businessPaidPromotionUiEnabled && offer.status === "PUBLISHED" && offer.metrics.views < 100
    ? {
        text: "Продвигайте предложение, чтобы получить больше заявок и увеличить охват.",
        ctaLabel: "Узнать больше",
        ctaHref: `/business/offers/${offer.id}/boost`,
      }
    : null;

  const isBoostActive = Boolean(offer.isPromoted);
  const canShowPromote =
    offerBoostAvailable &&
    offer.status === "PUBLISHED" &&
    !offer.archivedAt &&
    // Boost works by the place's region, so a class without a place has none.
    Boolean(offer.place && !offer.place.archivedAt) &&
    isBoostableOfferProductType(offer.kind, offer.productType ?? null);

  return (
    <>
      <BusinessPublicationCard
        type="offer"
        imageUrl={offerImageForCard}
        imageAlt={offer.title}
        placeholderIcon={Tag}
        title={offer.title}
        titleHref={viewOfferHref}
        imageHref={viewOfferHref}
        isPromoted={isBoostActive}
        typeChip={
          <BusinessChip tone="muted" size="compact">
            {kindLabel}
          </BusinessChip>
        }
        subtitle={buildOfferSubtitle(offer)}
        statusRow={
          <PublicationStatusChip
            status={offer.status}
            archivedAt={offer.archivedAt}
            reason={offer.status === "REJECTED" ? offer.rejectionReason : null}
          />
        }
        statusTrailing={
          isBoostActive ? <PublicationBoostLightningBadge /> : null
        }
        updatedLine={updatedLine}
        createdLine={createdLine}
        metrics={cardMetrics}
        tip={tip}
        actions={
          <>
            <div className={BUSINESS_PUBLICATION_ACTIONS_PRIMARY_ROW}>
              <button
                type="button"
                onClick={() => setStatisticsOpen(true)}
                className={cn(
                  BUSINESS_PUBLICATION_ACTION_BUTTON,
                  BUSINESS_PUBLICATION_ACTION_NEUTRAL,
                )}
              >
                <BarChart3 className="h-4 w-4 shrink-0" />
                Статистика
              </button>

              {isBoostActive ? (
                <PublicationBoostActiveButton endsAt={offer.boostEndsAt} />
              ) : canShowPromote ? (
                <BoostLauncher
                  target={{ id: offer.id, publicationType: "OFFER", title: offer.title }}
                  disabled={offer.boostDisabled !== false}
                  cooldownUntil={offer.boostNextFreeAt}
                  className={cn(
                    BUSINESS_PUBLICATION_ACTION_BUTTON,
                    BUSINESS_PUBLICATION_ACTION_PROMOTE,
                  )}
                >
                  <Zap className="h-4 w-4 shrink-0" />
                  Продвигать
                </BoostLauncher>
              ) : null}
            </div>

            <div className={BUSINESS_PUBLICATION_ACTIONS_ICON_ROW}>
              <Link
                href={viewOfferHref}
                target="_blank"
                rel="noopener noreferrer"
                className={BUSINESS_PUBLICATION_ACTION_ICON}
                title="Просмотр"
                aria-label="Просмотр"
              >
                <Eye className="h-4 w-4" />
              </Link>

              <Link
                href={`/business/offers/${offer.id}/edit`}
                className={BUSINESS_PUBLICATION_ACTION_ICON}
                title="Редактировать"
                aria-label="Редактировать"
              >
                <Pencil className="h-4 w-4" />
              </Link>

              {onArchive && offer.status !== "DRAFT" ? (
                <button
                  type="button"
                  onClick={handleArchive}
                  disabled={isArchiving}
                  className={BUSINESS_PUBLICATION_ACTION_ICON}
                  title="В архив"
                  aria-label="В архив"
                >
                  <Archive className="h-4 w-4" />
                </button>
              ) : null}

              {onUnarchive ? (
                <button
                  type="button"
                  onClick={handleUnarchive}
                  disabled={isArchiving}
                  className={BUSINESS_PUBLICATION_ACTION_ICON}
                  title="Восстановить"
                  aria-label="Восстановить"
                >
                  <ArchiveRestore className="h-4 w-4" />
                </button>
              ) : null}

              {offer.status === "DRAFT" ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => void onDelete(offer.id)}
                  className={BUSINESS_PUBLICATION_ACTION_DANGER_ICON}
                  title="Удалить черновик"
                  aria-label="Удалить черновик"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              ) : null}
            </div>
          </>
        }
      />
      <PublicationStatisticsDialog
        open={statisticsOpen}
        onOpenChange={setStatisticsOpen}
        title={offer.title}
        entityType="OFFER"
        entityId={offer.id}
      />
    </>
  );
}
