import prisma from "@/lib/prisma";
import type { OperationsSnapshotPayload } from "../snapshot/payload";
import { STALE_THRESHOLD_SEC } from "./getOperationsView";

/** Показатели свежего снимка для разделов статистики. Устаревший снимок — «нет данных». */
export async function getSnapshotKpis(): Promise<Record<string, unknown>> {
  const snapshot = await prisma.operationsSnapshot.findUnique({ where: { id: "current" } });
  if (!snapshot || Date.now() - snapshot.generatedAt.getTime() > STALE_THRESHOLD_SEC * 1000) return {};
  return (snapshot.payload as unknown as OperationsSnapshotPayload).kpis;
}
