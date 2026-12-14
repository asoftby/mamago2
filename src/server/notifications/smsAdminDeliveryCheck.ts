import "server-only";
import prisma from "@/lib/prisma";
import { checkRateLimit } from "@/lib/security/rateLimit";
import { isProductionAppEnv } from "@/lib/config/productionEnvGuard";
import { checkSmsByStatus, readAuditSmsId } from "@/lib/sms/smsByStatus";
import { SmsByDeliveryError } from "@/lib/sms/smsByResponse";
import { logAdminAudit } from "@/server/services/adminAuditLog.service";
import { testError, testSuccess, type TestResult } from "./notificationTestPolicy";

/** Called exclusively behind the admin-only POST, with an actor ID from the session. */
export async function checkLastAdminSmsDelivery(actorId: string): Promise<TestResult> {
  if (!isProductionAppEnv()) return testError("SMS_TEST_NOT_FOUND", 400);
  const limit = await checkRateLimit(`notification-test:sms-status:${actorId}`, 1, 15_000, { failClosed: true });
  if (!limit.allowed) return testError("RATE_LIMITED", 429);
  // Never accept a client-supplied ID or look up another administrator's SMS.
  const last = await prisma.adminAuditLog.findFirst({
    where: { actorId, action: "ADMIN_SMS_TEST_ACCEPTED" },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { metadata: true },
  });
  const smsId = readAuditSmsId(last?.metadata);
  if (!smsId) return testError("SMS_TEST_NOT_FOUND", 400);
  const checkedAt = new Date().toISOString();
  let result: TestResult;
  try {
    const receipt = await checkSmsByStatus(smsId);
    result = testSuccess({ ...receipt, messageId: smsId, checkedAt });
  } catch (error) {
    result = testError("SMS_STATUS_UNAVAILABLE", 502);
    result.body.checkedAt = checkedAt;
    result.body.httpStatus = error instanceof SmsByDeliveryError ? error.httpStatus ?? null : null;
  }
  try {
    await logAdminAudit({
      actorId, actorRole: "ADMIN", action: "ADMIN_SMS_TEST_DELIVERY_CHECKED", entityType: "USER", entityId: actorId,
      metadata: { smsId, status: typeof result.body.status === "string" ? result.body.status : "UNAVAILABLE" },
    });
  } catch {
    console.error("[admin:sms-test] status audit could not be persisted");
    result.body.auditWarning = true;
  }
  return result;
}
