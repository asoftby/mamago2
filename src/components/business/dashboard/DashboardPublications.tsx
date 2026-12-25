"use client";

import { useState } from "react";
import Link from "next/link";
import { PublicationStatisticsDialog } from "@/components/business/shared/PublicationStatisticsDialog";
import { PublicationPromote, PublicationRow } from "@/components/business/shared/PublicationRow";
import { DASHBOARD_PILL } from "@/components/business/dashboard/dashboardPill";
import {
  hasPublicationStatistics,
  needsPublicationEdit,
  publicationStatusLabel,
  type DashboardPublication,
} from "@/lib/business/dashboardPublications";

/** Нажатие на опубликованную карточку сразу открывает её статистику. */
export function DashboardPublications({ items, allHref, periodLabel }: { items: DashboardPublication[]; allHref: string; periodLabel: string }) {
  const [selected, setSelected] = useState<DashboardPublication | null>(null);

  return (
    <section aria-labelledby="dashboard-publications" data-business-tour-target="publications">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="dashboard-publications" className="text-[21px] font-semibold text-[#141210]">
          Топ публикаций <small className="text-[13px] font-normal text-[#6F675F]">{periodLabel}</small>
        </h2>
        <Link href={allHref} className="shrink-0 py-2 text-[15px] font-semibold text-[#0369A1]">Все</Link>
      </div>
      <ul className="divide-y divide-[#ECE6DD]">
        {items.map((item) => {
          const published = hasPublicationStatistics(item.status);
          const fix = needsPublicationEdit(item.status);
          return (
            <li key={`${item.entityType}:${item.entityId}`}>
              <PublicationRow
                title={item.title}
                coverUrl={item.coverUrl}
                status={{ label: publicationStatusLabel(item.status), tone: item.status === "PUBLISHED" ? "success" : fix ? "alert" : "muted" }}
                open={published
                  ? { label: `Статистика: ${item.title}`, onClick: () => setSelected(item) }
                  : { label: item.title, href: fix
                      ? `/editor/${item.entityType.toLowerCase()}/${encodeURIComponent(item.entityId)}/edit?returnTo=%2Fbusiness%2Fdashboard`
                      : allHref }}
              >
                {published ? <span className={DASHBOARD_PILL}>Статистика</span> : null}
                {fix ? <span className={DASHBOARD_PILL}>Исправить</span> : null}
                {item.entityType !== "PLACE" ? (
                  <PublicationPromote target={{ id: item.entityId, publicationType: item.entityType }} endsAt={item.boostEndsAt} available={item.status === "PUBLISHED"} />
                ) : null}
              </PublicationRow>
            </li>
          );
        })}
      </ul>
      {selected ? (
        <PublicationStatisticsDialog
          open
          onOpenChange={(open) => { if (!open) setSelected(null); }}
          title={selected.title}
          entityType={selected.entityType}
          entityId={selected.entityId}
          initialSelection={{ period: "week" }}
        />
      ) : null}
    </section>
  );
}
