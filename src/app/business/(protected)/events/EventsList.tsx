"use client";

import type { EventTemporalState } from "@/lib/events/eventTemporalState";
import { BusinessContentList } from "@/components/business/shared/BusinessContentList";
import { EventCardHorizontal } from "@/components/business/events/EventCardHorizontal";
import { Calendar } from "lucide-react";
import { ContentStatus, ActivityType, ScheduleMode } from "@prisma/client";
import type { ActivityPromotionPerformance } from "@/server/services/promotion/boostPerformance.service";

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
  description: string | null;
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
  /** Сервер всегда считает эти поля в getBusinessEventsList (единый источник для обоих маршрутов). */
  displayOccurrenceAt: Date | null;
  temporalState: EventTemporalState;
  isPromoted?: boolean;
  boostDisabled: boolean;
  boostNextFreeAt: string | null;
  promotionPerformance?: ActivityPromotionPerformance | null;
  hasBookingHistory: boolean;
  metrics?: {
    views: number;
    saves: number;
    planAdds: number;
    ctaClicks: number;
  };
}

interface EventsListProps {
  activities: Activity[];
  currentView: "active" | "completed" | "archived";
}

export function EventsList({ activities, currentView }: EventsListProps) {
  const handleDelete = async (id: string) => {
    const response = await fetch(`/api/business/events/${id}`, {
      method: "DELETE",
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      const items = error.dependencySummary?.items;
      if (Array.isArray(items)) {
        const labels = items.filter((item: { blocking?: boolean; label?: string }) => item.blocking && typeof item.label === "string")
          .map((item: { label: string }) => item.label);
        if (labels.length) {
          throw new Error(`Нельзя удалить без потери истории: ${labels.join(", ")}. Событие останется в архиве.`);
        }
      }
      throw new Error(
        typeof error.message === "string"
          ? error.message
          : typeof error.error === "string"
            ? error.error
            : typeof error.code === "string"
              ? error.code
              : "Не удалось удалить событие"
      );
    }

  };

  const handleArchive = async (id: string) => {
    const response = await fetch(`/api/business/events/${id}/archive`, {
      method: "POST",
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(
        typeof error.message === "string"
          ? error.message
          : typeof error.error === "string"
            ? error.error
            : typeof error.code === "string"
              ? error.code
              : "Не удалось архивировать событие",
      );
    }
  };

  const handleUnarchive = async (id: string) => {
    const response = await fetch(`/api/business/events/${id}/archive`, {
      method: "DELETE",
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(
        typeof error.message === "string"
          ? error.message
          : typeof error.error === "string"
            ? error.error
            : typeof error.code === "string"
              ? error.code
              : "Не удалось восстановить событие",
      );
    }
  };

  return (
    <BusinessContentList
      items={activities}
      currentView={currentView}
      enableCompletedView
      emptyIcon={<Calendar className="w-8 h-8 text-gray-400" />}
      emptyTitle="Событий пока нет"
      emptyDescription="Добавьте первое событие, чтобы запустить спрос и увидеть, что именно сохраняют семьи и куда они переходят дальше."
      addButtonText="Добавить событие"
      addButtonHref="/business/events/new"
      renderItem={(activity, handlers) => (
        <div key={activity.id} id={`event-${activity.id}`}>
          <EventCardHorizontal
            activity={activity}
            onDelete={handlers.onDelete}
            onArchive={handlers.onArchive}
            onUnarchive={handlers.onUnarchive}
          />
        </div>
      )}
      onDelete={handleDelete}
      deleteEntityLabel="событие"
      archivedDeleteDescription="Публичная страница и публикация будут удалены без возможности восстановления. Старые ссылки перестанут работать; поисковый трафик может быть потерян. Историческая статистика сохранится."
      getDeleteEntityName={(a) => a.title}
      onArchive={currentView !== "archived" ? handleArchive : undefined}
      onUnarchive={currentView === "archived" ? handleUnarchive : undefined}
    />
  );
}
