"use client";

import { BusinessContentList } from "@/components/business/shared/BusinessContentList";
import { OfferCardHorizontal } from "@/components/business/offers/OfferCardHorizontal";
import { Tag } from "@/components/icons/solar";
import { OfferStatus, OfferKind } from "@prisma/client";
import { BUSINESS_OFFERS_ENABLED } from "@/lib/business/publicationAvailability";

interface Offer {
  id: string;
  placeId: string | null;
  kind: OfferKind;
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
  productType: string | null;
  classFormat: string | null;
  updatedAt: Date;
  createdAt: Date;
  isPromoted?: boolean;
  boostEndsAt?: Date | string | null;
  metrics: {
    views: number;
    saves: number;
    planAdds: number;
    ctaClicks: number;
  };
}

interface OffersListProps {
  offers: Offer[];
  currentView: "active" | "archived";
  /** Server-decided: Offer Boost has a public surface in this release scope (LX-03). */
  offerBoostAvailable?: boolean;
}

export function OffersList({ offers, currentView, offerBoostAvailable = false }: OffersListProps) {
  const handleDelete = async (id: string) => {
    const response = await fetch(`/api/business/offers/${id}`, {
      method: "DELETE",
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.message || error.error || error.code || "Failed to delete");
    }
  };

  const handleArchive = async (id: string) => {
    const response = await fetch(`/api/business/offers/${id}/archive`, {
      method: "POST",
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.message || error.error || error.code || "Failed to archive");
    }
  };

  const handleUnarchive = async (id: string) => {
    const response = await fetch(`/api/business/offers/${id}/archive`, {
      method: "DELETE",
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.message || error.error || error.code || "Failed to unarchive");
    }
  };

  return (
    <BusinessContentList
      items={offers}
      currentView={currentView}
      emptyIcon={<Tag className="w-8 h-8 text-[#8B837A]" />}
      emptyTitle="Предложений пока нет"
      emptyDescription="Добавьте первое предложение, чтобы семьи могли быстрее понять выгоду и оставить заявку или перейти к записи."
      addButtonText="Добавить предложение"
      addButtonHref="/business/offers/new"
      allowCreate={BUSINESS_OFFERS_ENABLED}
      renderItem={(offer, handlers) => (
        <OfferCardHorizontal
          key={offer.id}
          offer={offer}
          offerBoostAvailable={offerBoostAvailable}
          onDelete={handlers.onDelete}
          onArchive={handlers.onArchive}
          onUnarchive={handlers.onUnarchive}
        />
      )}
      onDelete={handleDelete}
      onArchive={currentView === "active" ? handleArchive : undefined}
      onUnarchive={currentView === "archived" ? handleUnarchive : undefined}
    />
  );
}
