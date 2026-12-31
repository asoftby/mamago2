"use client";
import { addToGuestPlan, guestPlanEntry, removeFromGuestPlan } from "@/lib/my-plan/guestPlan";
import { toastAddedToPlan } from "@/lib/my-plan/toastAddedToPlan";
import type { HomePlanAttribution } from "@/features/save/planAttribution";

import * as React from "react";
import { useRouter } from "next/navigation";
import { persistIdeaCollectionSelection, type IdeaCollectionTarget } from "@/features/save/persistIdeaCollectionSelection";
import { CheckCircle2 } from "@/components/icons/solar";
import { toast } from "@/lib/toast";
import { ModalCloseButton } from "@/components/ui/modal-close-button";
import { AuthWindowBody } from "@/components/auth/AuthWindow";
import { CompactSaveAuthPanel } from "@/components/auth/CompactSaveAuthPanel";
import { SaveFlowContainer } from "./SaveFlowContainer";
import { ActivityTicketCard } from "./ActivityTicketCard";
import { cn } from "@/lib/utils";
import {
  SaveToPlanPickerBody,
  type SaveScenario,
  type SaveToPlanResult,
} from "@/components/activity/SaveToPlanModal";
import { ProfileCompletionFlow } from "@/components/post-auth/ProfileCompletionFlow";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { DESKTOP_MEDIA } from "@/components/ui/overlay-layout";
import {
  savePostAuthContext,
  finishPostAuthOnboarding,
  runPostAuthPipeline,
  trackAuthCompleted,
} from "@/lib/post-auth";
import { trackPostAuthEvent } from "@/lib/post-auth/analytics";
import type { PendingEntityType } from "@/lib/post-auth/types";
import { buildSavePostAuthContext } from "@/lib/post-auth/saveFlowContext";

export type SaveActivityFlowAdaptiveProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isAuthenticated: boolean;
  scenario: SaveScenario;
  isIdea?: boolean;
  inPlan?: boolean;
  planDate?: string | null;
  planStartsAt?: string | null;
  planItemId?: string | null;
  /** Activity ID for pending action persistence across auth (back-compat; use pendingEntityId for non-activity entities) */
  activityId?: string;
  /** Activity title for pending action (optional, for UX) */
  activityTitle?: string;
  /** Cover image URL for pending action (optional, for UX) */
  coverImageUrl?: string | null;
  /** Entity kind for guest pending-action resume; defaults to "activity" (paired with activityId for back-compat) */
  pendingEntityType?: PendingEntityType;
  /** Entity id for guest pending-action resume; falls back to activityId when omitted */
  pendingEntityId?: string;
  source?: string;
  planAttribution?: HomePlanAttribution;
  collectionTarget?: IdeaCollectionTarget;
  birthdayOfferId?: string;
  onPersist: (result: SaveToPlanResult) => Promise<void>;
  nextHref?: string;
  /** Show "Видно семье"; enable only when onPersist forwards `result.visibility` to the server. */
  showVisibilityToggle?: boolean;
};

type Phase = "select" | "auth" | "completion" | "success";

function authCopy(result: SaveToPlanResult | null): { title: string; subtitle: string } {
  if (!result || result.action === "cancel") {
    return {
      title: "Войдите, чтобы сохранить",
      subtitle: "Сохраняйте события в план и в идеи",
    };
  }
  if (result.action === "plan") {
    return {
      title: "Войдите, чтобы добавить в план",
      subtitle: "После входа выбранная дата сохранится автоматически",
    };
  }
  if (result.action === "ideas") {
    return {
      title: "Войдите, чтобы сохранить в идеи",
      subtitle: "После входа событие появится в вашем списке",
    };
  }
  return {
    title: "Войдите, чтобы продолжить",
    subtitle: "Изменения в идеях синхронизируются с аккаунтом",
  };
}

/**
 * Адаптивный save flow с единым контейнером.
 * 
 * Desktop: Dialog (modal)
 * Mobile: Sheet (full-screen bottom sheet)
 * 
 * Фазы:
 * 1. select — выбор опции (план/идеи)
 * 2. auth — вход/регистрация (если не авторизован)
 * 3. success — успешное сохранение
 * 
 * Все фазы происходят внутри одного контейнера.
 */
export function SaveActivityFlowAdaptive({
  open,
  onOpenChange,
  isAuthenticated,
  scenario,
  isIdea = false,
  inPlan = false,
  planDate = null,
  planStartsAt = null,
  planItemId = null,
  activityId,
  activityTitle,
  coverImageUrl,
  pendingEntityType = "activity",
  pendingEntityId,
  source,
  planAttribution,
  collectionTarget,
  birthdayOfferId,
  onPersist,
  nextHref,
  showVisibilityToggle = false,
}: SaveActivityFlowAdaptiveProps) {
  const router = useRouter();
  const isMobile = !useMediaQuery(DESKTOP_MEDIA);
  const isIdeaOnly = scenario.kind === "quickdate" && scenario.ideaOnly === true;
  const [phase, setPhase] = React.useState<Phase>("select");
  const [pending, setPending] = React.useState<SaveToPlanResult | null>(null);
  const [returned, setReturned] = React.useState(false);

  React.useEffect(() => {
    if (!open) {
      setPhase("select");
      setPending(null);
      setReturned(false);
    }
  }, [open]);

  const resolvedNext =
    nextHref ??
    (typeof window !== "undefined"
      ? `${window.location.pathname}${window.location.search}`
      : "/");

  const runPersist = React.useCallback(
    async (result: SaveToPlanResult) => {
      if (result.action === "cancel") return;
      await onPersist(result);
      if (result.action === "ideas") {
        try {
          await persistIdeaCollectionSelection(result, collectionTarget);
        } catch (error) {
          toast.error("Идея сохранена, но коллекцию обновить не удалось. Попробуйте ещё раз.");
          throw error;
        }
      }
    },
    [onPersist, collectionTarget],
  );

  const handleCommit = React.useCallback(
    async (result: SaveToPlanResult) => {
      if (result.action === "cancel") return;

      if (isAuthenticated) {
        try {
          await runPersist(result);
          onOpenChange(false);
        } catch {
          // тост ошибки — у родителя (onPersist)
        }
        return;
      }

      // Гость добавляет событие в план без входа: запись остаётся в этом браузере.
      const guestActivityId = pendingEntityType === "activity" && !collectionTarget?.offerId
        ? (pendingEntityId ?? activityId ?? collectionTarget?.activityId)
        : undefined;
      if (result.action === "plan" && guestActivityId) {
        const previous = guestPlanEntry(guestActivityId);
        if (addToGuestPlan({ activityId: guestActivityId, date: result.dateISO, timeSlotId: result.timeSlotId ?? null })) {
          toastAddedToPlan(result.dateISO, {
            time: result.time,
            name: scenario.title,
            undo: () => { if (previous) addToGuestPlan(previous); else removeFromGuestPlan(guestActivityId); },
          });
          onOpenChange(false);
          return;
        }
      }

      // Сохраняем pending action и переходим на auth
      setPending(result);

      // Always replace any stale auth context. Callback-backed hosts have no
      // serializable entity id, but still need the current source/returnTo.
      const entityId = pendingEntityId ?? activityId;
      if (
        typeof window !== "undefined" &&
        (result.action === "ideas" || result.action === "plan")
      ) {
        savePostAuthContext(
          buildSavePostAuthContext({
            result,
            planAttribution,
            returnTo: resolvedNext,
            entityId,
            entityType: pendingEntityType,
            title: activityTitle,
            coverImageUrl,
          }),
        );
      }
      setPhase("auth");
    },
    [
      isAuthenticated,
      onOpenChange,
      runPersist,
      activityId,
      activityTitle,
      coverImageUrl,
      pendingEntityType,
      pendingEntityId,
      planAttribution,
      resolvedNext,
      collectionTarget,
      scenario.title,
    ],
  );

  const finishSuccess = React.useCallback(() => {
    setPhase("success");
    window.setTimeout(() => {
      onOpenChange(false);
    }, 1000);
  }, [onOpenChange]);

  const handleAuthSuccess = React.useCallback(async () => {
    if (!pending || pending.action === "cancel") {
      setPhase("select");
      return;
    }
    try {
      trackAuthCompleted(
        pending.action === "ideas" ? "save_idea" : "save_plan",
      );
      const result = await runPostAuthPipeline({
        defaultSource: pending.action === "ideas" ? "save_idea" : "save_plan",
        isMobile,
        router,
        pendingActionExecutor: () => runPersist(pending),
      });
      if (result.kind === "completion") {
        setPhase("completion");
        return;
      }
      finishSuccess();
    } catch {
      // тост у onPersist; остаёмся на шаге входа
    }
  }, [pending, runPersist, finishSuccess, isMobile, router]);

  const handleCompletionFinished = React.useCallback(
    (opts?: { alreadyComplete?: boolean }) => {
      if (!pending || pending.action === "cancel") {
        finishSuccess();
        return;
      }
      finishPostAuthOnboarding(
        pending.action === "ideas" ? "save_idea" : "save_plan",
        {
          alreadyComplete: opts?.alreadyComplete,
          isMobile,
          router,
          returnTo:
            typeof window !== "undefined"
              ? `${window.location.pathname}${window.location.search}`
              : null,
          toast,
        },
      );
      router.refresh();
      finishSuccess();
    },
    [pending, finishSuccess, isMobile, router],
  );

  const body = (
    <div
      className={cn(
        "flex flex-col",
        phase === "completion"
          ? "h-full"
          : phase === "auth"
            ? "overflow-x-clip"
          : isIdeaOnly
            ? "min-h-[300px]"
            : "min-h-[420px]",
      )}
    >
      {phase === "select" && (
        <div className={returned ? "animate-in slide-in-from-left duration-300" : undefined}>
        <SaveToPlanPickerBody
          key="pick"
          scenario={scenario}
          isIdea={isIdea}
          inPlan={inPlan}
          planDate={planDate}
          planStartsAt={planStartsAt}
          planItemId={planItemId}
          source={source}
          collectionTarget={collectionTarget}
          birthdayOfferId={birthdayOfferId}
          onCommit={handleCommit}
          onClose={() => onOpenChange(false)}
          showVisibilityToggle={false}
        />
        </div>
      )}
      {phase === "auth" && pending && (
        // Шаг входа приезжает сбоку, «Назад» возвращает к выбору даты.
        <AuthWindowBody className="animate-in slide-in-from-right duration-300">
          <CompactSaveAuthPanel
            embedded
            resetKey="auth"
            title={authCopy(pending).title}
            subtitle={authCopy(pending).subtitle}
            cover={scenario.kind === "quickdate" && scenario.ticket ? <ActivityTicketCard source={scenario.ticket} /> : null}
            skipRedirect
            nextHref={resolvedNext}
            onAuthSuccess={handleAuthSuccess}
          />
        </AuthWindowBody>
      )}
      {phase === "completion" && pending && (
        <div className="flex flex-col h-full overflow-y-auto">
          <div className="flex items-center justify-between px-5 pt-5 pb-2 shrink-0">
            <div className="w-16" />
            <ModalCloseButton
              onClick={() => {
                trackPostAuthEvent("completion_abandoned", {
                  entryPoint:
                    pending.action === "ideas" ? "save_idea" : "save_plan",
                });
                onOpenChange(false);
              }}
            />
          </div>
          <ProfileCompletionFlow
            entryPoint={pending.action === "ideas" ? "save_idea" : "save_plan"}
            returnTo={
              typeof window !== "undefined"
                ? `${window.location.pathname}${window.location.search}`
                : null
            }
            onFinished={handleCompletionFinished}
          />
        </div>
      )}
      {phase === "success" && (
        <div className="flex flex-col items-center justify-center flex-1 gap-3 px-6 py-12">
          <CheckCircle2 className="h-14 w-14 text-green-500" aria-hidden />
          <p className="text-center text-[15px] font-semibold text-neutral-900">
            Сохранено
          </p>
          <p className="text-center text-sm text-neutral-500">
            Готово — можно продолжать просмотр
          </p>
        </div>
      )}
    </div>
  );

  return (
    <SaveFlowContainer
      open={open}
      onOpenChange={onOpenChange}
      title={isIdeaOnly ? "Сохранить статью" : "Сохранить активность"}
      fixedHeight={phase === "completion"}
      showCloseButton={phase !== "completion"}
      onBack={phase === "auth" ? () => { setPhase("select"); setPending(null); setReturned(true); } : undefined}
    >
      {body}
    </SaveFlowContainer>
  );
}
