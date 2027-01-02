"use client";

import Link from "next/link";
import { useState } from "react";
import { CreditCard, FileText, Globe, MessageCircle, Phone, Users } from "@/components/icons/solar";
import { Chip } from "@/components/ui/Chip";
import { OUTCOME_LABELS, salesDay, salesTime } from "@/features/sales/model";
import type { TimelineEntry, TimelineGroup } from "@/server/services/sales/salesQueries";
import { Tag } from "../_components/StageTag";

const ICONS = { CALL: Phone, MESSAGE: MessageCircle, MEETING: Users, NOTE: FileText, MONEY: CreditCard, SITE: Globe } as const;
const GROUPS = [["all", "Всё"], ["talk", "Общение"], ["money", "Деньги"], ["site", "Сайт"]] as const;
const TONE = { AGREED: "bg-green-50 text-green-700", REFUSED: "bg-red-50 text-red-700", THINKING: undefined, NO_ANSWER: undefined } as const;

/** One history: what was written by hand and what happened on the site, newest first. */
export function Timeline({ entries }: { entries: TimelineEntry[] }) {
  const [group, setGroup] = useState<"all" | TimelineGroup>("all");
  const shown = entries.filter((entry) => group === "all" || entry.group === group);
  return (
    <section aria-labelledby="sales-history" className="rounded-2xl border border-[#ECE6DD] bg-white">
      <div className="space-y-3 p-4">
        <h2 id="sales-history" className="t-section text-[#141210]">История</h2>
        <div className="flex flex-wrap gap-2">
          {GROUPS.map(([value, label]) => (
            <Chip key={value} type="button" active={group === value} aria-pressed={group === value} onClick={() => setGroup(value)}>{label}</Chip>
          ))}
        </div>
      </div>
      {shown.length === 0 ? <p className="border-t border-[#ECE6DD] p-4 text-sm text-[#6F675F]">Записей нет.</p> : (
        <ol>
          {shown.map((entry, index) => {
            const Icon = ICONS[entry.icon];
            const day = salesDay(entry.at);
            const first = index === 0 || salesDay(shown[index - 1]!.at) !== day;
            return (
              <li key={`${entry.icon}-${entry.id}`} className={first ? "border-t border-[#ECE6DD]" : undefined}>
                {first ? <p className="px-4 pt-3 text-xs text-[#6F675F]">{day}</p> : null}
                <div className="flex gap-3 px-4 py-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#F6F1E9] text-[#141210]"><Icon className="size-4" aria-hidden /></span>
                  <div className="min-w-0 flex-1 text-sm text-[#141210]">
                    {entry.title || entry.outcome ? (
                      <div className="flex flex-wrap items-center gap-2">
                        {entry.title ? <span className="break-words font-semibold">{entry.title}</span> : null}
                        {entry.outcome ? <Tag className={TONE[entry.outcome]}>{OUTCOME_LABELS[entry.outcome]}</Tag> : null}
                      </div>
                    ) : null}
                    {entry.href ? <Link href={entry.href} className="break-words underline">{entry.text}</Link>
                      : <p className="whitespace-pre-line break-words">{entry.text}</p>}
                    <p className="text-xs text-[#6F675F]">{salesTime(entry.at)} · {entry.by ?? "записано автоматически"}</p>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
