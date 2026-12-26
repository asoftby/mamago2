"use client";

import { lazy, Suspense, type ComponentProps } from "react";
import { ResponsiveOverlay } from "@/components/ui/responsive-overlay";
import { MY_PLAN_V3_SHEET_TOKENS, MY_PLAN_V3_TOKENS } from "../v3/myPlanV3Tokens";
import { PlanPanelErrorBoundary, PlanPanelLoading } from "../PlanPanelRecovery";

// The screen is heavy and opened on demand: keep it out of the first load (scripts/verify-home-plan-panel-split.mjs).
const DayScenarioScreen = lazy(() =>
  import("./DayScenarioScreen").then((module) => ({ default: module.DayScenarioScreen })),
);

type ScreenProps = Omit<ComponentProps<typeof DayScenarioScreen>, "onBack" | "onClose">;

/** «Собрать день» над страницей «Мой план»: шторка на телефоне, окно на компьютере. */
export function DayScenarioOverlay({ open, onClose, ...screen }: ScreenProps & { open: boolean; onClose: () => void }) {
  return (
    <ResponsiveOverlay
      open={open}
      onOpenChange={(next) => { if (!next) onClose(); }}
      a11yTitle="Собрать день"
      variant="chromeless"
      dismissible={true}
      showCloseButton={false}
      heightMode="tall"
      dialogContentClassName="!max-w-[572px] !h-[min(90dvh,760px)] !min-h-0"
      bodyClassName="min-h-0 overflow-hidden"
    >
      <div
        style={{ ...MY_PLAN_V3_TOKENS, ...MY_PLAN_V3_SHEET_TOKENS }}
        className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[var(--mp-bg)] text-[var(--mp-tx)]"
      >
        <PlanPanelErrorBoundary onClose={onClose}>
          <Suspense fallback={<PlanPanelLoading onClose={onClose} />}>
            <DayScenarioScreen {...screen} onBack={onClose} onClose={onClose} />
          </Suspense>
        </PlanPanelErrorBoundary>
      </div>
    </ResponsiveOverlay>
  );
}
