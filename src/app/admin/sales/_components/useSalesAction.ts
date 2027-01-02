"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";

type Failure = { error?: string; message?: string; issues?: { message: string }[] };

export async function salesRequest<T>(path: string, body: unknown, method: "POST" | "PATCH" = "POST"): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/admin${path}`, {
      method, credentials: "same-origin", cache: "no-store",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
  } catch {
    throw new Error("Нет связи. Проверьте интернет и повторите.");
  }
  if (response.ok) return await response.json() as T;
  const failure = await response.json().catch(() => ({})) as Failure;
  throw new Error(failure.issues?.[0]?.message ?? failure.message
    ?? (response.status === 429 ? "Слишком много действий подряд. Повторите позже."
      : response.status === 401 || response.status === 403 ? "Нет доступа. Войдите ещё раз." : "Не получилось сохранить. Повторите."));
}

/** One write at a time: double clicks are ignored, the screen is refreshed after success. */
export function useSalesAction() {
  const router = useRouter();
  const inFlight = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function run<T>(request: () => Promise<T>, { success, onDone }: { success?: string; onDone?: (result: T) => void } = {}) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError("");
    try {
      const result = await request();
      if (success) toast.success(success);
      onDone?.(result);
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не получилось сохранить. Повторите.");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }
  return { pending, error, setError, run };
}
