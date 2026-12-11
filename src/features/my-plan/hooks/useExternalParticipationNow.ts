"use client";

import { useEffect, useState } from "react";
import { externalParticipationDeadline, type ExternalParticipationState } from "../lib/externalParticipation";

/** Re-render an open card at its cutoff, without polling or server requests. */
export function useExternalParticipationNow(date: string, state: ExternalParticipationState | null | undefined): Date {
  const [now, setNow] = useState(() => Date.now());
  const deadline = state ? externalParticipationDeadline(date, state.startsAt) : null;
  useEffect(() => {
    if (deadline === null || !Number.isFinite(deadline)) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const update = () => {
      if (timer !== undefined) clearTimeout(timer);
      const current = Date.now();
      setNow(current);
      if (current < deadline) timer = setTimeout(update, Math.min(deadline - current, 2_147_483_647));
    };
    update();
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      if (timer !== undefined) clearTimeout(timer);
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [deadline]);
  return new Date(Math.max(now, Date.now()));
}
