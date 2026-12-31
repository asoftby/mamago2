"use client";

import { lazy, Suspense, useState } from "react";
import { BarChart3 } from "@/components/icons/solar";

const PublicationStatisticsDialog = lazy(() => import("@/components/business/shared/PublicationStatisticsDialog").then(m => ({ default: m.PublicationStatisticsDialog })));

export function AdminPublicationStatisticsButton({ entityType, entityId, title }: {
  entityType: "EVENT" | "OFFER" | "PLACE";
  entityId: string;
  title: string;
}) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm text-gray-700 hover:bg-gray-100" onClick={() => setOpen(true)} aria-label={"Статистика: " + title} title="Статистика">
      <BarChart3 className="h-4 w-4" aria-hidden="true" />
      <span>Статистика</span>
    </button>
    {open && <Suspense fallback={<span className="text-xs text-gray-500" role="status">Загрузка…</span>}>
      <PublicationStatisticsDialog open onOpenChange={setOpen} entityType={entityType} entityId={entityId} title={title} viewer="admin" />
    </Suspense>}
  </>;
}
