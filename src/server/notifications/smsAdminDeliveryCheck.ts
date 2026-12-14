import "server-only";
import prisma from "@/lib/prisma";
import { checkRateLimit } from "@/lib/security/rateLimit";
import { isProductionAppEnv } from "@/lib/config/productionEnvGuard";
import { checkSmsByStatus } from "@/lib/sms/smsByStatus";
import { logAdminAudit } from "@/server/services/adminAuditLog.service";
import { executeSmsDeliveryCheck } from "./smsAdminDeliveryPolicy";

/** Called exclusively behind the admin-only POST, with an actor ID from the session. */
export async function checkLastAdminSmsDelivery(actorId: string) {
  return executeSmsDeliveryCheck(actorId, {
    live: isProductionAppEnv(),
    consume: async (key, limit, windowMs) => (await checkRateLimit(key, limit, windowMs, { failClosed: true })).allowed,
    findLatest: query => prisma.adminAuditLog.findFirst(query),
    check: checkSmsByStatus,
    audit: (id, metadata) => logAdminAudit({
      actorId: id, actorRole: "ADMIN", action: "ADMIN_SMS_TEST_DELIVERY_CHECKED", entityType: "USER", entityId: id, metadata,
    }),
  });
}
