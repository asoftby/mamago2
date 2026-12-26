"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useResolvedEventDetail } from "@/contexts/PublicationIntentContext";
import { MobilePlanBottomStack } from "@/features/my-plan/components/MobilePlanBottomStack";
import { MY_PLAN_FULL_PAGE_HREF } from "@/features/my-plan/lib/upcomingPlanItems";
import { MY_PLAN_OPEN_EVENT, MY_PLAN_OPEN_QUERY, MY_PLAN_OPEN_VALUE } from "@/lib/my-plan/myPlanOpenIntent";
import { isMyPlanShellExcludedPath } from "@/lib/intent";
import { resolveMobileBottomSlot } from "@/lib/mobile/bottomSlot";

/** «Мой план» — одна страница. Здесь: просьбы открыть его и нижняя панель телефона. */
export function MyPlanProvider() {
  const pathname = usePathname();
  const router = useRouter();
  const resolvedEventDetail = useResolvedEventDetail(pathname);

  // Тосты «Открыть» и старые ссылки с ?myPlan=open ведут на ту же страницу.
  useEffect(() => {
    const open = () => router.push(MY_PLAN_FULL_PAGE_HREF);
    window.addEventListener(MY_PLAN_OPEN_EVENT, open);
    return () => window.removeEventListener(MY_PLAN_OPEN_EVENT, open);
  }, [router]);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get(MY_PLAN_OPEN_QUERY) === MY_PLAN_OPEN_VALUE) {
      router.replace(MY_PLAN_FULL_PAGE_HREF);
    }
  }, [pathname, router]);

  if (isMyPlanShellExcludedPath(pathname)) return null;
  // Внизу максимум один липкий элемент: на деталях событий это панель покупки.
  return resolveMobileBottomSlot(pathname, resolvedEventDetail) === "plan"
    ? <MobilePlanBottomStack />
    : null;
}
