"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";

type Candidate = {
  offerId: string;
  businessId: string;
  priceByn: number | null;
  availability: "AVAILABLE" | "UNKNOWN";
  title: string | null;
  placeTitle: string | null;
};

/**
 * After a refusal or a timeout the parent picks ONE other performer.
 * Exactly one new request is sent; nobody else is contacted.
 */
export function PartyAlternativePicker({ partyId, itemId, category, version }: {
  partyId: string; itemId: string; category: string; version: number;
}) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "loading" | "ready" | "sending">("idle");
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setState("loading");
    setError(null);
    try {
      const response = await fetch(`/api/parent/parties/${encodeURIComponent(partyId)}/candidates?category=${encodeURIComponent(category)}&itemId=${encodeURIComponent(itemId)}`,
        { credentials: "same-origin" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "Не удалось подобрать исполнителей");
      setCandidates(Array.isArray(data.candidates) ? data.candidates : []);
      setState("ready");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось подобрать исполнителей");
      setState("idle");
    }
  }

  async function choose(offerId: string) {
    setState("sending");
    setError(null);
    try {
      const response = await fetch(`/api/parent/parties/${encodeURIComponent(partyId)}/items/${encodeURIComponent(itemId)}/alternative`, {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ offerId, expectedVersion: version }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "Не удалось отправить заявку");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось отправить заявку");
      setState("ready");
    }
  }

  return (
    <div className="space-y-3 border-t border-border pt-3">
      {state === "idle" || state === "loading" ? (
        <Button type="button" variant="outline" className="min-h-11" disabled={state === "loading"} onClick={() => void load()}>
          {state === "loading" ? "Подбираем…" : "Выбрать другого исполнителя"}
        </Button>
      ) : candidates.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Свободных исполнителей на эту дату пока нет. Можно изменить состав праздника или отменить эту услугу.
        </p>
      ) : (
        <ul className="space-y-2" aria-label="Другие исполнители">
          {candidates.map((candidate) => (
            <li key={candidate.offerId} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3">
              <div className="min-w-0">
                <p className="font-medium text-foreground">{candidate.title ?? "Предложение"}</p>
                <p className="text-sm text-muted-foreground">
                  {[candidate.placeTitle,
                    candidate.priceByn != null ? "от " + candidate.priceByn.toLocaleString("ru-RU") + " BYN" : "цена по запросу",
                    candidate.availability === "AVAILABLE" ? "время свободно" : "свободно ли время, уточнит исполнитель"]
                    .filter(Boolean).join(" · ")}
                </p>
              </div>
              <Button type="button" className="min-h-11" disabled={state === "sending"}
                onClick={() => void choose(candidate.offerId)}>
                {state === "sending" ? "Отправляем…" : "Отправить заявку"}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    </div>
  );
}
