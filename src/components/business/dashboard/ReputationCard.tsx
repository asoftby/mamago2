import Link from "next/link";
import { ReputationRules } from "@/components/business/dashboard/ReputationRules";
import { ArrowRightIcon, MedalIcon } from "@/components/icons/solar";
import { contentAssistantEditHref, groupContentRecommendations } from "@/lib/business/contentAssistant";
import type { Reputation, ReputationTier } from "@/lib/business/reputation";
import type { BusinessContentAssistantSnapshot } from "@/server/services/business/businessContentAssistant.service";
import { cn } from "@/lib/utils";

const TIER: Record<ReputationTier, { label: string; text: string; bar: string }> = {
  BRONZE: { label: "Бронза", text: "text-amber-700", bar: "bg-amber-600" },
  SILVER: { label: "Серебро", text: "text-[#5C544B]", bar: "bg-stone-400" },
  GOLD: { label: "Золото", text: "text-[#8A6100]", bar: "bg-amber-400" },
};

const ROW = "flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl bg-white px-4 py-2 text-[15px] text-[#141210]";

function Task({ href, title, note }: { href: string; title: string; note: string }) {
  return (
    <Link prefetch={false} href={href} className={ROW}>
      <span className="min-w-0 break-words">{title}<span className="text-[#6F675F]"> · {note}</span></span>
      <ArrowRightIcon className="h-4 w-4 shrink-0 text-[#6F675F]" />
    </Link>
  );
}

/** One block: the score and what would raise it. */
export function ReputationCard({ reputation, snapshot, requestsHref }: {
  reputation: Reputation;
  snapshot: BusinessContentAssistantSnapshot;
  requestsHref: string;
}) {
  const { score, tier, waiting, unmarked } = reputation;
  const style = TIER[tier];
  const groups = groupContentRecommendations(snapshot.recommendations);

  return (
    // The reminder notifications of the assistant lead to this anchor.
    <section id="assistant" aria-label="Репутация" className="scroll-mt-6 rounded-[20px] bg-[#F6F1E9] p-5">
      <div className="flex items-center justify-between gap-3 text-[13px]">
        <p className="text-[#6F675F]">Репутация</p>
        <p className={cn("flex items-center gap-1 font-semibold", style.text)}>
          <MedalIcon className="h-4 w-4" />{style.label} · <span className="tabular-nums">{score}</span>
        </p>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-white">
        <div className={cn("h-full rounded-full", style.bar)} style={{ width: `${score}%` }} />
      </div>

      <div className="mt-4 space-y-2">
        {waiting > 0 && <Task href={requestsHref} title="Ответьте на заявки" note={`ждут: ${waiting}`} />}
        {unmarked > 0 && <Task href={requestsHref} title="Отметьте прошедшие визиты" note={String(unmarked)} />}
        {groups.map((group) => group.publications.length === 1 ? (
          <Task key={group.issue} title={group.title} note={group.publications[0].title}
            href={contentAssistantEditHref(group.publications[0].kind, group.publications[0].id, group.issue)} />
        ) : (
          <details key={group.issue} className="group space-y-1">
            <summary className={cn(ROW, "cursor-pointer list-none [&::-webkit-details-marker]:hidden")}>
              <span>{group.title}<span className="text-[#6F675F]"> · карточек: {group.publications.length}</span></span>
              <ArrowRightIcon className="h-4 w-4 shrink-0 text-[#6F675F] transition-transform group-open:rotate-90" />
            </summary>
            {group.publications.map((item) => (
              <Link key={`${item.kind}:${item.id}`} prefetch={false} href={contentAssistantEditHref(item.kind, item.id, group.issue)}
                className="ml-4 flex min-h-11 items-center rounded-2xl bg-white px-4 py-2 text-[14px] text-[#141210]">
                {item.title}
              </Link>
            ))}
          </details>
        ))}
        {snapshot.hasMore && <p className="text-[13px] text-[#6F675F]">Показана первая часть. После исправления появятся следующие.</p>}
      </div>

      <div className="mt-2"><ReputationRules /></div>
    </section>
  );
}
