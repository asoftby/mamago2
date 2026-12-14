import prisma from "@/lib/prisma";
import { deriveNorthStar, deriveHabit } from "@/lib/admin/dashboardViewModels";
import type { AnalyticsProductKpis } from "@/lib/analytics/adminOverviewTypes";
import { STALE_THRESHOLD_SEC } from "@/server/ops/read/getOperationsView";
import type { OperationsSnapshotPayload } from "@/server/ops/snapshot/payload";

/** Only read the existing materialized snapshot; do not aggregate product activity
 * or update the Operations dashboard's last-viewed state. */
export async function getAnalyticsProductKpis(): Promise<AnalyticsProductKpis> {
  const snapshot = await prisma.operationsSnapshot.findUnique({
    where: { id: "current" },
    select: { payload: true, generatedAt: true },
  }).catch(error => {
    console.error("[analytics] Unable to read product KPI snapshot", error);
    return null;
  });
  const fresh = snapshot && Date.now() - snapshot.generatedAt.getTime() <= STALE_THRESHOLD_SEC * 1000;
  const kpis = fresh ? ((snapshot.payload as unknown as OperationsSnapshotPayload).kpis ?? {}) : {};
  return {
    generatedAt: fresh ? snapshot.generatedAt.toISOString() : null,
    northStar: deriveNorthStar(kpis),
    habit: deriveHabit(kpis),
  };
}
