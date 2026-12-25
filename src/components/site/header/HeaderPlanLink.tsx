"use client";

import Link from "next/link";
import { CalendarIcon } from "@/components/icons/solar";
import { MY_PLAN_FULL_PAGE_HREF } from "@/features/my-plan/lib/upcomingPlanItems";
import { usePlanEntry } from "@/features/my-plan/hooks/usePlanEntry";

/** «Мой план» in the desktop header: time of the next item today, a dot for untimed ones. */
export function HeaderPlanLink() {
  const { text, dot, label } = usePlanEntry();

  return (
    <Link
      href={MY_PLAN_FULL_PAGE_HREF}
      className="relative inline-flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-primary px-[18px] text-[15px] font-semibold text-primary-foreground transition-colors hover:bg-primary-hover no-underline outline-none focus-visible:ring-2 focus-visible:ring-[#EF8759] focus-visible:ring-offset-2"
      aria-label={label}
    >
      <CalendarIcon className="h-5 w-5" />
      {text}
      {dot && (
        <span className="absolute right-0 top-0 h-3 w-3 rounded-full border-2 border-white bg-[#141210]" aria-hidden />
      )}
    </Link>
  );
}
