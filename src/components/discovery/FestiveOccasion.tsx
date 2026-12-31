"use client";

import { createContext, useContext, type ReactNode } from "react";
import { Snowflake, Sparkles } from "@/components/icons/solar";

/** Class for the animated holiday chip; styles live in globals.css (.mg-festive-chip). */
export const FESTIVE_CHIP_CLASS = "mg-festive-chip";

export function FestiveOccasionIcon({ slug }: { slug: string }) {
  const Icon = slug === "new-year" ? Snowflake : Sparkles;
  return <Icon className="mg-festive-chip__icon h-4 w-4 shrink-0" aria-hidden="true" />;
}

export type ActiveOccasion = { slug: string; name: string };

const ActiveOccasionsContext = createContext<ActiveOccasion[]>([]);

/** Shares the currently active public occasions (admin date range) with client chip rows. */
export function ActiveOccasionsProvider({ occasions, children }: { occasions: ActiveOccasion[]; children: ReactNode }) {
  return <ActiveOccasionsContext.Provider value={occasions}>{children}</ActiveOccasionsContext.Provider>;
}

export function useActiveOccasions(): ActiveOccasion[] {
  return useContext(ActiveOccasionsContext);
}
