import Link from "next/link";
import { ChevronRight, Sparkles } from "lucide-react";
import { BusinessSurfaceCard } from "@/components/business/ui/BusinessSurfaceCard";
import {
  contentAssistantEditHref,
  groupContentRecommendations,
} from "@/lib/business/contentAssistant";
import type { BusinessContentAssistantSnapshot } from "@/server/services/business/businessContentAssistant.service";

export function RecommendationsPanel({ snapshot }: { snapshot: BusinessContentAssistantSnapshot }) {
  const groups = groupContentRecommendations(snapshot.recommendations);
  if (groups.length === 0 && !snapshot.hasMore) return null;

  return (
    <section id="assistant" aria-labelledby="business-assistant-title" className="scroll-mt-6">
      <BusinessSurfaceCard className="p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <Sparkles aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <div className="min-w-0">
            <h2 id="business-assistant-title" className="text-base font-semibold text-[#141210]">Помощник mamaGo</h2>
            <p className="mt-1 text-sm text-[#5C544B]">Помогаю сделать ваши публикации полезнее для посетителей.</p>
          </div>
        </div>
          <div className="mt-4 divide-y divide-stone-100">
            {groups.map((group) => (
              <details key={group.issue} className="group py-3 first:pt-0 last:pb-0" open={groups.length === 1}>
                <summary className="flex min-h-11 cursor-pointer list-none items-start justify-between gap-3 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary [&::-webkit-details-marker]:hidden">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#141210]">{group.title} <span className="font-normal tabular-nums text-[#6F675F]">· {group.publications.length}</span></p>
                    <p className="mt-1 text-xs leading-relaxed text-[#5C544B]">{group.explanation}</p>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[#6F675F] transition-transform group-open:rotate-90" aria-hidden="true" />
                </summary>
                <ul className="mt-2 space-y-1">
                  {group.publications.map((publication) => (
                    <li key={`${publication.kind}:${publication.id}`}>
                      <Link
                        prefetch={false}
                        href={contentAssistantEditHref(publication.kind, publication.id, group.issue)}
                        className="flex min-h-11 items-center justify-between gap-3 rounded-[14px] bg-[#FBF8F4] px-3 py-2 text-sm text-[#141210] hover:bg-[#F6F1E9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        <span className="min-w-0 break-words">{publication.title}<span className="block text-xs text-[#6F675F]">{publication.kind === "place" ? "Место" : "Событие"}</span></span>
                        <span className="shrink-0 text-xs font-medium text-primary">Исправить</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </details>
            ))}
            {snapshot.hasMore && <p className="pt-3 text-xs text-[#5C544B]">Показана первая часть рекомендаций. После исправления появятся следующие.</p>}
          </div>
      </BusinessSurfaceCard>
    </section>
  );
}
