"use client";

import { useResolvedEventDetail } from "@/contexts/PublicationIntentContext";

import { useCallback, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuthMe } from "@/features/birthday/builder/hooks/useAuthMe";
import { MyPlanWidget } from "@/features/my-plan/components/MyPlanWidget";
import { MyPlanOverlay } from "@/features/my-plan/components/MyPlanOverlay";
import { MobilePlanBottomStack } from "@/features/my-plan/components/MobilePlanBottomStack";
import { PlanQuickAddHost } from "@/features/my-plan/components/PlanQuickAddHost";
import { MyPlanStateProvider } from "@/features/my-plan/hooks/useMyPlan";
import { landingFromOpenEvent, MY_PLAN_OPEN_EVENT } from "@/lib/my-plan/myPlanOpenIntent";
import { isMyPlanShellExcludedPath, shouldHideMyPlanWidget } from "@/lib/intent";
import { isMyPlanFullPageRoute, resolveMobileBottomSlot } from "@/lib/mobile/bottomSlot";
import { PlanOverlayProvider, usePlanOverlay } from "@/lib/my-plan/usePlanOverlay";

function MyPlanOverlayHost({ pathname }: { pathname: string }) {
  const hidePlanEntry = shouldHideMyPlanWidget(pathname);
  const router = useRouter();
  const { isLoading: authLoading } = useAuthMe();
  const { isOpen: planOpen, open: openPlan, close: closePlan } = usePlanOverlay();
  const hidePlanEntryEffective = hidePlanEntry;
  // Внизу максимум один липкий элемент: на деталях (events/activity/offers) это
  // EventStickyActionBar (`purchase`), «Мой план» рендерим только для слота `plan`.
  const resolvedEventDetail = useResolvedEventDetail(pathname);
  const showMobilePlanBar = resolveMobileBottomSlot(pathname, resolvedEventDetail) === "plan";

  // Открытие по URL param ?myPlan=open (гость или пользователь)
  useEffect(() => {
    if (authLoading) return;
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("myPlan") !== "open") return;
    params.delete("myPlan");
    const qs = params.toString();
    const newUrl = `${pathname || "/"}${qs ? `?${qs}` : ""}`;
    router.replace(newUrl, { scroll: false });
    queueMicrotask(() => openPlan());
  }, [authLoading, router, pathname, openPlan]);

  const handleOpenMyPlan = useCallback(
    (event: Event) => {
      openPlan(landingFromOpenEvent(event) ?? undefined);
    },
    [openPlan],
  );

  useEffect(() => {
    window.addEventListener(MY_PLAN_OPEN_EVENT, handleOpenMyPlan);
    return () => window.removeEventListener(MY_PLAN_OPEN_EVENT, handleOpenMyPlan);
  }, [handleOpenMyPlan]);

  const handlePlanOpenChange = useCallback(
    (open: boolean) => {
      if (!open) {
        closePlan();
      } else {
        openPlan();
      }
    },
    [openPlan, closePlan],
  );

  return (
    <>
      {!hidePlanEntryEffective ? <MyPlanWidget /> : null}
      {showMobilePlanBar ? <MobilePlanBottomStack keepVisible={planOpen} /> : null}
      <MyPlanOverlay open={planOpen} onOpenChange={handlePlanOpenChange} />
      <PlanQuickAddHost />
    </>
  );
}

export function MyPlanProvider() {
  const pathname = usePathname();
  if (isMyPlanShellExcludedPath(pathname)) {
    return null;
  }
  const isFullPageRoute = isMyPlanFullPageRoute(pathname);

  return (
    <PlanOverlayProvider>
      <MyPlanStateProvider>
        {!isFullPageRoute && pathname ? <MyPlanOverlayHost pathname={pathname} /> : null}
      </MyPlanStateProvider>
    </PlanOverlayProvider>
  );
}
