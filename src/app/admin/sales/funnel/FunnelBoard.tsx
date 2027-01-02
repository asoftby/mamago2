"use client";

import Link from "next/link";
import { useState } from "react";
import { Chip } from "@/components/ui/Chip";
import { SALES_STAGE_LABELS, isLate, salesDay, salesPath, type SalesStage } from "@/features/sales/model";
import { formatAdminNumber } from "@/lib/admin/formatRu";
import { cn } from "@/lib/utils";
import type { SalesFunnel } from "@/server/services/sales/salesQueries";
import { FormError } from "../_components/fields";
import { StageTag, stageChipClass } from "../_components/StageTag";
import { salesRequest, useSalesAction } from "../_components/useSalesAction";

/** Five columns on a desktop, one at a time on a phone. Dragging is a shortcut: the card changes the stage too. */
export function FunnelBoard({ columns }: { columns: SalesFunnel["columns"] }) {
  const { pending, error, run } = useSalesAction();
  const [shown, setShown] = useState<SalesStage>("FIRST_CONTACT");
  const [dragged, setDragged] = useState<{ key: string; stage: SalesStage } | null>(null);
  const [over, setOver] = useState<SalesStage | null>(null);

  function drop(stage: SalesStage) {
    const card = dragged;
    setDragged(null);
    setOver(null);
    if (!card || card.stage === stage) return;
    void run(() => salesRequest(`/sales/clients/${card.key}`, { action: "stage", stage }, "PATCH"), { success: `Этап: ${SALES_STAGE_LABELS[stage]}` });
  }

  return (
    <div className="space-y-3" aria-busy={pending}>
      <FormError>{error}</FormError>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] lg:hidden">
        {columns.map(({ stage, total }) => (
          <Chip key={stage} type="button" className={`shrink-0 ${stageChipClass(stage, shown === stage)}`} active={shown === stage} aria-pressed={shown === stage} onClick={() => setShown(stage)}>
            {SALES_STAGE_LABELS[stage]} {total}
          </Chip>
        ))}
      </div>
      <div className="grid gap-3 lg:grid-cols-5">
        {columns.map(({ stage, cards, total, amount }) => (
          <section key={stage} aria-label={SALES_STAGE_LABELS[stage]}
            onDragOver={(event) => { if (dragged) { event.preventDefault(); setOver(stage); } }}
            onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(null); }}
            onDrop={(event) => { event.preventDefault(); drop(stage); }}
            className={cn("min-w-0 rounded-2xl border border-[#ECE6DD] bg-white p-3 lg:block lg:min-h-64", shown !== stage && "hidden", over === stage && "ring-2 ring-ring")}>
            {/* Headings force one text colour on their spans, so the coloured chip stands beside the heading. */}
            <h2 className="sr-only">{SALES_STAGE_LABELS[stage]}: {total}</h2>
            <div aria-hidden className="t-card flex items-center justify-between gap-2"><StageTag stage={stage} /><span className="text-[#6F675F]">{total}</span></div>
            <p className="mt-1 min-h-5 text-xs text-[#6F675F]">{amount > 0 ? `${formatAdminNumber(amount)} BYN` : null}</p>
            <ul className="mt-2 space-y-2">
              {cards.map((card) => (
                <li key={card.key}>
                  <Link href={salesPath(`/${card.key}`)} draggable={!pending}
                    onDragStart={(event) => { event.dataTransfer.effectAllowed = "move"; setDragged({ key: card.key, stage }); }}
                    onDragEnd={() => { setDragged(null); setOver(null); }}
                    className="block rounded-xl border border-[#ECE6DD] bg-white p-3 hover:bg-[#FBF8F4]">
                    <span className="block break-words text-sm font-semibold text-[#141210]">{card.name}</span>
                    <span className={cn("block break-words text-xs", card.next && isLate(card.next.at) ? "text-red-700" : "text-[#6F675F]")}>
                      {card.next ? `${card.next.text}, ${salesDay(card.next.at)}` : "Нет следующего шага"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            {total === 0 ? <p className="py-3 text-sm text-[#6F675F]">Пусто</p> : null}
            {total > cards.length ? <p className="pt-2 text-xs text-[#6F675F]">И ещё {total - cards.length}</p> : null}
          </section>
        ))}
      </div>
    </div>
  );
}
