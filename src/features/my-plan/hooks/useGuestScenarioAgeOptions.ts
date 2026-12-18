"use client";

import { useEffect, useState } from "react";
import { parseGuestAgeOptions, type GuestAgeOption } from "../lib/dayScenarioUi/model";

/** No invented fallback taxonomy: a failed/empty catalog is explicit and retryable. */
export function useGuestScenarioAgeOptions(enabled: boolean) {
  const [options, setOptions] = useState<GuestAgeOption[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setStatus("loading");
    void (async () => {
      try {
        const response = await fetch("/api/public/signals/age", { signal: controller.signal, cache: "no-store" });
        const data = await response.json();
        if (controller.signal.aborted) return;
        const next = parseGuestAgeOptions(data.options);
        if (!response.ok || data.error || !next.length) throw new Error("age catalog unavailable");
        setOptions(next);
        setStatus("ready");
      } catch {
        if (!controller.signal.aborted) { setOptions([]); setStatus("error"); }
      }
    })();
    return () => controller.abort();
  }, [enabled, attempt]);
  return { options, status, retry: () => setAttempt(n => n + 1) };
}
