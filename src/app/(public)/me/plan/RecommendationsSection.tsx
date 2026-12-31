"use client";

import React, { useState } from "react";
import { cn } from "@/lib/utils";
import { Plus } from "@/components/icons/solar";
import { toast } from "@/lib/toast";
import { toastAddedToPlan } from "@/lib/my-plan/toastAddedToPlan";
import { persistIdeaCollectionSelection } from "@/features/save/persistIdeaCollectionSelection";
import { AnalyticsCardViewTracker } from "@/components/analytics/AnalyticsCardViewTracker";
import { SaveToPlanModal } from "@/components/activity/SaveToPlanModal";
import type { SaveToPlanResult } from "@/components/activity/SaveToPlanModal";
import type { SerializedPlanItem } from "./PlanPageClient";
import type { ActivityMock } from "@/types/activity";
import { formatPriceFrom } from "@/lib/formatters/format-price";

type RecommendationCardProps = {
  activity: ActivityMock;
  selectedDate: string;
  recommendationBlock: string;
  position: number;
  onAdded: (item: SerializedPlanItem) => void;
};

function formatPrice(activity: ActivityMock): string {
  if (activity.priceMin === 0) return "Бесплатно";
  if (activity.priceMin) return formatPriceFrom(activity.priceMin);
  return "";
}

function RecommendationCard({
  activity,
  selectedDate,
  recommendationBlock,
  position,
  onAdded,
}: RecommendationCardProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleConfirm = async (result: SaveToPlanResult) => {
    if (result.action === "ideas") {
      setSaving(true);
      try {
        const response = await fetch("/api/save/idea", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ activityId: activity.id }),
        });
        if (!response.ok) throw new Error("idea_save_failed");
        await persistIdeaCollectionSelection(result, { activityId: activity.id });
      } catch {
        toast.error("Не удалось сохранить идею в выбранную коллекцию");
      } finally {
        setSaving(false);
      }
      return;
    }
    if (result.action !== "plan") return;
    setSaving(true);
    try {
      const res = await fetch("/api/save/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          activityId: activity.id,
          date: result.dateISO,
          title: activity.title,
          coverImageUrl: activity.image,
          planAddSource: "recommendation",
        }),
      });
      if (res.ok) {
        const data = await res.json();
        onAdded({
          id: data.planItem.id,
          source: "CATALOG",
          entryType: null,
          date: result.dateISO,
          startsAt: null,
          endsAt: null,
          dueAt: null,
          dueHasTime: false,
          effectiveStartsAt: null,
          activityId: activity.id,
          title: activity.title,
          childId: null,
          childName: null,
          locationText: null,
          notes: null,
          coverImageUrl: activity.image,
          planAvailability: "missing_activity",
          activity: null,
        });
        setModalOpen(false);
        toastAddedToPlan(result.dateISO, { name: activity.title });
      }
    } finally {
      setSaving(false);
    }
  };

  const priceLabel = formatPrice(activity);
  const meta = [
    activity.ageFrom !== undefined ? `${activity.ageFrom}+` : null,
    priceLabel || null,
  ]
    .filter(Boolean)
    .join(" • ");

  return (
    <AnalyticsCardViewTracker
      entityType={activity.analyticsEntityType ?? "EVENT"}
      entityId={activity.id}
      vertical="CITY"
      meta={{
        source: "recommendation",
        section: "afisha",
        position,
        recommendationSurface: "plan",
        recommendationBlock,
        selectedDate,
      }}
    >
      <>
        <div className="flex items-center gap-3.5 px-4 py-3.5 rounded-2xl border border-neutral-200 bg-white hover:border-neutral-300 transition-colors">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={activity.image}
            alt={activity.title}
            className="w-12 h-12 rounded-xl object-cover shrink-0"
          />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-neutral-900 leading-tight line-clamp-1">
              {activity.title}
            </p>
            {meta && <p className="text-xs text-neutral-400 mt-0.5">{meta}</p>}
          </div>
          <button
            onClick={() => setModalOpen(true)}
            disabled={saving}
            className={cn(
              "shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors",
              "bg-neutral-900 text-white hover:bg-neutral-700 disabled:opacity-40"
            )}
          >
            <Plus className="w-3.5 h-3.5" />
            Добавить
          </button>
        </div>

        <SaveToPlanModal
          open={modalOpen}
          onOpenChange={setModalOpen}
          scenario={{ kind: "quickdate", title: activity.title }}
          collectionTarget={{ activityId: activity.id }}
          onConfirm={handleConfirm}
        />
      </>
    </AnalyticsCardViewTracker>
  );
}

type Block = {
  key: string;
  title: string;
  subtitle: string;
  activities: ActivityMock[];
};

type Props = {
  selectedDate: string;
  ideaRecs: ActivityMock[];
  familyRecs: ActivityMock[];
  generalRecs: ActivityMock[];
  onItemAdded: (item: SerializedPlanItem) => void;
};

export function RecommendationsSection({
  selectedDate,
  ideaRecs,
  familyRecs,
  generalRecs,
  onItemAdded,
}: Props) {
  const blocks: Block[] = [
    ...(ideaRecs.length > 0
      ? [
          {
            key: "ideas",
            title: "Из ваших идей",
            subtitle: "Вы уже сохранили это — можно быстро добавить в план",
            activities: ideaRecs,
          },
        ]
      : []),
    {
      key: "family",
      title: "Подходит вашим детям",
      subtitle: "Подобрано по возрасту и интересам",
      activities: familyRecs,
    },
    {
      key: "general",
      title: "Что можно добавить",
      subtitle: "Популярные активности в Минске",
      activities: generalRecs,
    },
  ];

  return (
    <div className="space-y-8">
      {blocks.map((block) => (
        <div key={block.key}>
          <div className="mb-3 px-1">
            <p className="text-sm font-semibold text-neutral-900">{block.title}</p>
            <p className="text-xs text-neutral-400 mt-0.5">{block.subtitle}</p>
          </div>
          <div className="space-y-2">
            {block.activities.map((activity, index) => (
              <RecommendationCard
                key={activity.id}
                activity={activity}
                selectedDate={selectedDate}
                recommendationBlock={block.key}
                position={index + 1}
                onAdded={onItemAdded}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
