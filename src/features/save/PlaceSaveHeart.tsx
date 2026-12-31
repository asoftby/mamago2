"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Heart } from "@/components/icons/solar";
import { PublicationSaveShare } from "@/components/shared/PublicationSaveShare";
import { cn } from "@/lib/utils";
import { toast } from "@/lib/toast";
import { toastAddedToPlan } from "@/lib/my-plan/toastAddedToPlan";
import { planAddUndo, toastRemovedFromPlan } from "@/lib/my-plan/planUndo";
import { SaveActivityFlowAdaptive } from "@/components/activity/SaveActivityFlowAdaptive";
import type { SaveToPlanResult } from "@/components/activity/SaveToPlanModal";
import { useAuthMe } from "@/features/birthday/builder/hooks/useAuthMe";
import { useRegisterHeaderSaveAction } from "@/contexts/PublicationIntentContext";
import { persistPlaceSave } from "@/features/save/persistPlaceSave";
import { shouldFetchOwnSaveStatus, shouldRefetchAfterFlowClose } from "@/features/save/saveStatusFetchGuard";

type PlaceSaveHeartProps = {
  placeId: string;
  placeSlug: string;
  placeTitle: string;
  coverImageUrl?: string | null;
  source?: string;
  className?: string;
  iconClassName?: string;
  /** `text` — «♡ Сохранить» (иконка + подпись) вместо круглой кнопки. */
  variant?: "icon" | "text" | "detail-bar";
  onShare?: () => void;
  /** Зарегистрировать «сохранить» в мобильном хедере публикации (единый источник — этот компонент). */
  registerInHeader?: boolean;
};

function formatPlanDateRu(iso: string) {
  return new Date(`${iso}T12:00:00`).toLocaleDateString("ru-RU", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

export function PlaceSaveHeart({
  placeId,
  placeSlug,
  placeTitle,
  coverImageUrl,
  source = "place-detail",
  className,
  iconClassName,
  variant = "icon",
  onShare,
  registerInHeader = false,
}: PlaceSaveHeartProps) {
  const { isAuthenticated } = useAuthMe();
  const [flowOpen, setFlowOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const hasOpenedOnceRef = useRef(false);
  const [saveStatus, setSaveStatus] = useState({
    isIdea: false,
    inPlan: false,
    planDate: null as string | null,
    planStartsAt: null as string | null,
    planItemId: null as string | null,
  });

  const isSaved = saveStatus.isIdea || saveStatus.inPlan;

  const checkSaveStatus = useCallback(async () => {
    if (!shouldFetchOwnSaveStatus(isAuthenticated)) {
      setSaveStatus({
        isIdea: false,
        inPlan: false,
        planDate: null,
        planStartsAt: null,
        planItemId: null,
      });
      return;
    }

    try {
      const res = await fetch(`/api/save/status?placeId=${encodeURIComponent(placeId)}`);
      if (!res.ok) return;
      const data = await res.json();
      setSaveStatus({
        isIdea: Boolean(data.isIdea),
        inPlan: Boolean(data.inPlan),
        planDate: data.planDate ?? null,
        planStartsAt: data.planStartsAt ?? null,
        planItemId: data.planItemId ?? null,
      });
    } catch (error) {
      console.error("Failed to check place save status:", error);
    }
  }, [placeId, isAuthenticated]);

  useEffect(() => {
    void checkSaveStatus();
  }, [checkSaveStatus]);

  // Обновляем статус только после того, как пользователь реально открыл и закрыл модалку —
  // на первом рендере эффект выше уже загрузил статус, повторный GET не нужен.
  useEffect(() => {
    if (flowOpen) {
      hasOpenedOnceRef.current = true;
      return;
    }
    if (!shouldRefetchAfterFlowClose({ flowOpen, hasOpenedOnce: hasOpenedOnceRef.current })) return;
    void checkSaveStatus();
  }, [flowOpen, checkSaveStatus]);

  useRegisterHeaderSaveAction(isSaved, () => setFlowOpen(true), placeTitle, {
    entityNoun: "местом",
    enabled: registerInHeader,
  });

  const handlePersist = useCallback(
    async (result: SaveToPlanResult) => {
      setIsLoading(true);
      try {
        const outcome = await persistPlaceSave(result, {
          placeId,
          placeSlug,
          title: placeTitle,
          coverImageUrl,
        });

        if (result.action === "plan") {
          toastAddedToPlan(result.dateISO, {
            time: result.time,
            name: placeTitle,
            // Прежняя дата визита известна не всегда: отменяем только новую запись.
            undo: planAddUndo({
              response: outcome.response ?? null,
              target: { placeId },
              previous: null,
              date: result.dateISO,
              onDone: checkSaveStatus,
            }),
          });
        } else if (result.action === "ideas") {
          toast.success("Сохранено в идеи", {
            description: "Вы сможете вернуться к этому месту позже",
          });
        } else if (result.action === "remove-idea") {
          toast.success("Убрано из идей");
        } else if (result.action === "remove-plan") {
          toastRemovedFromPlan(outcome.restore, checkSaveStatus);
        }
        window.dispatchEvent(new CustomEvent("publication-save-changed", { detail: { kind: "place", id: placeId } }));
        await checkSaveStatus();
      } catch {
        toast.error("Не получилось выполнить действие", {
          description: "Попробуйте ещё раз",
        });
        throw new Error("place_save_failed");
      } finally {
        setIsLoading(false);
      }
    },
    [coverImageUrl, placeId, placeSlug, placeTitle, checkSaveStatus],
  );

  return (
    <>
      {variant === "detail-bar" && onShare ? (
        <PublicationSaveShare publicationKind="place" publicationId={placeId} isSaved={isSaved} isSaving={isLoading} onSave={() => setFlowOpen(true)} onShare={onShare} className={className} />
      ) : variant === "text" ? (
        <button
          type="button"
          onClick={() => setFlowOpen(true)}
          disabled={isLoading}
          aria-pressed={isSaved}
          className={cn(
            "inline-flex items-center gap-2 text-[14px] font-medium text-[rgba(20,18,16,0.55)] transition-colors hover:text-[#141210]",
            isLoading && "cursor-not-allowed opacity-50",
            className,
          )}
        >
          <Heart
            size={18}
            strokeWidth={1.75}
            className={cn(isSaved && "fill-[#E86A3A] text-[#E86A3A]", iconClassName)}
            aria-hidden
          />
          {isSaved ? "Сохранено" : "Сохранить"}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setFlowOpen(true)}
          disabled={isLoading}
          aria-label={isSaved ? "Изменить сохранение" : "Сохранить в план или в идеи"}
          className={cn(
            "flex h-14 w-14 shrink-0 items-center justify-center rounded-full border transition-all",
            isSaved
              ? "border-[#E86A3A] bg-[#FFE8DC] text-[#C24E22]"
              : "border-[rgba(20,18,16,0.18)] bg-transparent text-[rgba(20,18,16,0.45)] hover:border-[#141210] hover:text-[#141210]",
            isLoading && "cursor-not-allowed opacity-50",
            className,
          )}
        >
          <Heart
            className={cn("h-5 w-5", isSaved && "fill-current", iconClassName)}
          />
        </button>
      )}

      <SaveActivityFlowAdaptive
        open={flowOpen}
        onOpenChange={setFlowOpen}
        isAuthenticated={isAuthenticated}
        collectionTarget={{ placeId }}
        scenario={{
          kind: "quickdate",
          title: placeTitle,
        }}
        source={source}
        onPersist={handlePersist}
        showVisibilityToggle
        isIdea={saveStatus.isIdea}
        inPlan={saveStatus.inPlan}
        planDate={saveStatus.planDate}
        planStartsAt={saveStatus.planStartsAt}
        planItemId={saveStatus.planItemId}
      />
    </>
  );
}
