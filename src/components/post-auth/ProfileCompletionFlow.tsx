"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ChipsRow, type ChipItem } from "@/components/ui/chips-row";
import { KidForm, type SavedKid } from "@/components/family/FamilyMemberSheet";
import { cn } from "@/lib/utils";
import { FAMILY_ROLE_OPTIONS } from "@/lib/family/adultPersonaOptions";
import { notifyFamilyPersonasChanged } from "@/lib/family/familyPersonaEvents";
import type {
  AuthEntryPoint,
  ProfileCompletionStepId,
  ProfileStatePayload,
} from "@/lib/post-auth/types";
import {
  trackPostAuthEvent,
  type PostAuthAnalyticsEvent,
} from "@/lib/post-auth/analytics";
import {
  trackFamilyOnboardingStarted,
  trackChildContextCompleted,
  trackOnboardingCompleted,
} from "@/lib/onboarding/firstPartyEvents";
import {
  nextStepAfterAdultSave,
  nextStepAfterChildSave,
  resolveInitialProfileFlowAction,
} from "@/lib/post-auth/profileCompletionFlow";

function CompletionProgressBar({
  step,
}: {
  step: ProfileCompletionStepId;
}) {
  const labels = ["Взрослый", "Ребёнок", "Готово"];
  const activeIndex = step === "adult" ? 0 : step === "child" ? 1 : 2;

  return (
    <div className="mb-6 flex gap-1.5">
      {labels.map((label, i) => (
        <div key={label} className="flex flex-1 flex-col gap-1">
          <div
            className={cn(
              "h-1 rounded-full transition-colors",
              i <= activeIndex ? "bg-neutral-900" : "bg-neutral-200",
            )}
          />
          <span
            className={cn(
              "text-[10px] font-medium leading-tight text-center",
              i === activeIndex ? "text-neutral-900" : "text-neutral-400",
            )}
          >
            {label}
          </span>
        </div>
      ))}
    </div>
  );
}

export interface ProfileCompletionFlowProps {
  entryPoint: AuthEntryPoint;
  returnTo: string | null;
  /**
   * После завершения flow. `alreadyComplete` — профиль уже был usable при открытии
   * (не вызывать повторно post-auth outcome у родителя).
   */
  onFinished: (options?: { alreadyComplete?: boolean }) => void;
}

export function ProfileCompletionFlow({
  entryPoint,
  onFinished,
}: ProfileCompletionFlowProps) {
  const router = useRouter();
  const onFinishedRef = React.useRef(onFinished);
  onFinishedRef.current = onFinished;

  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");
  const [snapshot, setSnapshot] = React.useState<ProfileStatePayload | null>(null);
  const [step, setStep] = React.useState<ProfileCompletionStepId>("adult");

  const [familyRole, setFamilyRole] = React.useState<string>("");

  const [activeChildId, setActiveChildId] = React.useState<string | null>(null);
  const [addingAnotherChild, setAddingAnotherChild] = React.useState(false);

  const stepRef = React.useRef(step);
  stepRef.current = step;

  const track = React.useCallback(
    (event: PostAuthAnalyticsEvent, props?: Record<string, unknown>) => {
      trackPostAuthEvent(event, { entryPoint, step: stepRef.current, ...props });
    },
    [entryPoint],
  );

  const refreshState = React.useCallback(async () => {
    const res = await fetch("/api/me/profile-state", { credentials: "include" });
    if (!res.ok) throw new Error("profile_state");
    const data = (await res.json()) as ProfileStatePayload;
    setSnapshot(data);
    return data;
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await refreshState();
        if (cancelled) return;
        const initialAction = resolveInitialProfileFlowAction(data);
        if (initialAction.kind === "finish") {
          onFinishedRef.current({ alreadyComplete: initialAction.alreadyComplete });
          return;
        }
        track("completion_started", {});
        trackFamilyOnboardingStarted();
        const start = initialAction.step;
        setStep(start);
        track("completion_step_viewed", { completionStep: start });
        setFamilyRole(data.user.familyRole ?? "");
        const primary = data.children[0];
        setActiveChildId(primary?.id ?? null);
      } catch {
        if (!cancelled) setError("Не удалось загрузить профиль");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshState, track]);

  React.useEffect(() => {
    if (!snapshot || loading) return;
    track("completion_step_viewed", { completionStep: step });
  }, [step, snapshot, loading, track]);

  const roleChipItems = React.useMemo<ChipItem[]>(
    () =>
      FAMILY_ROLE_OPTIONS.map((r) => ({
        id: r.value,
        label: r.label,
        active: familyRole === r.value,
        onClick: () => setFamilyRole(r.value),
      })),
    [familyRole],
  );

  const handleSaveAdult = async () => {
    setError("");
    // Role is optional and never blocks — only persist it if the user picked one.
    setLoading(true);
    try {
      if (familyRole) {
        const res = await fetch("/api/auth/me", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ familyRole }),
        });
        if (!res.ok) throw new Error("save");
        notifyFamilyPersonasChanged();
      }
      track("completion_step_completed", { completionStep: "adult" });
      await refreshState();
      setStep(nextStepAfterAdultSave());
    } catch {
      setError("Не удалось сохранить");
    } finally {
      setLoading(false);
    }
  };

  const handleChildSaved = async (saved?: SavedKid) => {
    setActiveChildId(saved?.id ?? null);
    setAddingAnotherChild(false);
    track("completion_step_completed", { completionStep: "child" });
    if (saved?.interests.length) trackChildContextCompleted();
    // Ребёнок уже сохранён: сбой обновления состояния не должен задерживать человека здесь.
    await refreshState().catch(() => {});
    setStep(nextStepAfterChildSave());
  };

  const handleAddAnotherChild = () => {
    track("completion_additional_child_added", {});
    setAddingAnotherChild(true);
    setActiveChildId(null);
    setStep("child");
  };

  const handleFinish = () => {
    track("completion_finished", {});
    trackOnboardingCompleted();
    onFinished({ alreadyComplete: false });
  };

  if (loading && !snapshot) {
    return (
      <div className="flex min-h-[200px] items-center justify-center px-6">
        <p className="text-sm text-neutral-500">Загрузка…</p>
      </div>
    );
  }

  if (error && !snapshot) {
    return (
      <div className="px-6 py-8 text-center">
        <p className="text-sm text-red-600">{error}</p>
        <Button className="mt-4" variant="outline" onClick={() => router.refresh()}>
          Повторить
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col px-5 pb-8 pt-2">
      <CompletionProgressBar step={step} />

      {step === "adult" && (
        <div className="animate-in fade-in space-y-4 duration-200">
          <div>
            <h3 className="text-base font-semibold text-neutral-900">Кто вы в семье?</h3>
            <p className="mt-1 text-sm text-neutral-500">
              Необязательно — поможет подбирать форматы и активности
            </p>
          </div>
          <ChipsRow items={roleChipItems} layout="masonry" className="max-h-[200px]" />
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
          <Button
            className="w-full rounded-2xl font-semibold"
            size="lg"
            disabled={loading}
            onClick={() => void handleSaveAdult()}
          >
            Далее
          </Button>
        </div>
      )}

      {step === "child" && (
        <div className="animate-in fade-in flex flex-col gap-5 duration-200">
          <h3 className="text-base font-semibold text-neutral-900">
            {addingAnotherChild ? "Ещё один ребёнок" : "Сколько лет ребёнку?"}
          </h3>
          <KidForm
            key={activeChildId ?? "new"}
            personId={activeChildId ?? undefined}
            submitLabel="Далее"
            onDone={(saved) => void handleChildSaved(saved)}
          />
        </div>
      )}

      {step === "add_more_children" && (
        <div className="animate-in fade-in space-y-4 duration-200">
          <div>
            <h3 className="text-base font-semibold text-neutral-900">Профиль готов</h3>
            <p className="mt-1 text-sm text-neutral-500">
              Можно добавить ещё детей для точных подборок
            </p>
          </div>
          <Button
            variant="outline"
            className="w-full rounded-2xl font-semibold"
            size="lg"
            onClick={handleAddAnotherChild}
          >
            Добавить ещё ребёнка
          </Button>
          <Button
            className="w-full rounded-2xl font-semibold"
            size="lg"
            onClick={handleFinish}
          >
            Продолжить
          </Button>
        </div>
      )}
    </div>
  );
}
