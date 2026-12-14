import "server-only";
import prisma from "@/lib/prisma";
import { contentAssistantReminderDueAt } from "@/lib/business/contentAssistantReminderPolicy";
import { isPlatformContentStaff } from "@/server/permissions/business-permissions";

/**
 * Called only after a successful authenticated partner content mutation.
 * Neither system imports, review sync, nor staff edits count as partner activity.
 * A missing schedule is fine: the scheduler initializes it with a grace period.
 * Do not turn a successful publication save into an error if bookkeeping fails.
 */
export async function recordBusinessContentActivity(
  user: { id: string; role: string },
  kind: "place" | "event",
  id: string,
  now = new Date(),
): Promise<void> {
  if (isPlatformContentStaff(user.role)) return;
  try {
    await prisma.businessContentAssistantState.updateMany({
      where: {
        activityCheckedAt: { lte: now },
        business: {
          operationalStatus: "ACTIVE",
          members: { some: { userId: user.id, isActive: true, role: { in: ["OWNER", "MANAGER"] } } },
          ...(kind === "place" ? { places: { some: { id } } } : { activities: { some: { id, type: "EVENT" } } }),
        },
      },
      data: { activityCheckedAt: now, sentCount: 0, nextCheckAt: contentAssistantReminderDueAt(now, 0) },
    });
  } catch (error) {
    console.error("[business-content-assistant] activity bookkeeping failed", error);
  }
}
