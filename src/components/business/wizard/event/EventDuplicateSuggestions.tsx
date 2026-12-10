"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { editorEventEditHref } from "@/lib/content-editor/types";

type Match = { id: string; title: string; status: string; lastSessionAt: string | null; placeTitle: string | null };

export function EventDuplicateSuggestions({ title, eventId }: { title: string; eventId?: string }) {
  const [result, setResult] = useState<{ title: string; eventId?: string; matches: Match[] } | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const query = title.trim();
  useEffect(() => {
    if (query.length < 3 || query === "Новое событие") return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch("/api/business/events/duplicates", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: query, eventId }), signal: controller.signal,
        });
        if (!response.ok) return;
        const body = await response.json();
        if (!controller.signal.aborted) setResult({ title: query, eventId, matches: Array.isArray(body.matches) ? body.matches : [] });
      } catch { /* advisory check: submission is guarded independently */ }
    }, 450);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query,eventId]);
  const matches = result?.title === query && result.eventId === eventId ? result.matches : [];
  if (!matches.length || dismissed === query) return null;
  return <aside className="space-y-2 rounded-xl border border-border p-3 text-sm" aria-label="Похожие публикации">
    <p className="font-medium">Возможно, вы уже добавляли это событие</p>
    <p className="text-muted-foreground">Если это новое проведение, обновите расписание существующей публикации.</p>
    {matches.map(match => <div key={match.id} className="flex flex-wrap items-center justify-between gap-2 border-t pt-2">
      <div className="min-w-0">
        <p className="break-words font-medium">{match.title}</p>
        <p className="text-xs text-muted-foreground">{[
          match.status === "ARCHIVED" ? "В архиве" : match.status === "DRAFT" ? "Черновик" :
            match.lastSessionAt && new Date(match.lastSessionAt) < new Date() ? "Последний сеанс прошёл" : "Существующая публикация",
          match.placeTitle,
          match.lastSessionAt ? new Date(match.lastSessionAt).toLocaleDateString("ru-RU", { timeZone: "Europe/Minsk" }) : null,
        ].filter(Boolean).join(" · ")}</p>
      </div>
      <Link href={match.status === "ARCHIVED" ? `/business/publications/events?view=archived#event-${match.id}` : editorEventEditHref(match.id)} target="_blank" rel="noopener" className="font-medium underline">{match.status === "ARCHIVED" ? "Открыть архив" : "Открыть событие"}</Link>
    </div>)}
    <button type="button" onClick={() => setDismissed(query)} className="text-muted-foreground underline">Это другое событие</button>
  </aside>;
}
