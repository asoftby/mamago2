"use client";

import { useEffect, useState } from "react";
import { BusinessOnboardingTour, sendBusinessOnboardingAction } from "@/components/business/dashboard/BusinessOnboardingTour";

/** Обучение: само открывается один раз новому бизнесу, дальше по кнопке. */
export function DashboardLearning({ autoOpen }: { autoOpen: boolean }) {
  const [open, setOpen] = useState(autoOpen);
  useEffect(() => {
    // Сразу запоминаем показ, чтобы обновление страницы не открыло его снова.
    if (autoOpen) void sendBusinessOnboardingAction("tour_skip");
  }, [autoOpen]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="min-h-11 text-[15px] font-semibold text-[#0369A1] outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1]"
      >
        Возможности кабинета
      </button>
      <BusinessOnboardingTour open={open} onClose={() => setOpen(false)} />
    </>
  );
}
