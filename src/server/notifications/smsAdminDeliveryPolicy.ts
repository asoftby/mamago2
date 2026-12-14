import { readAuditSmsId, type checkSmsByStatus } from "@/lib/sms/smsByStatus";
import { SmsByDeliveryError } from "@/lib/sms/smsByResponse";
import { testError, testSuccess, type TestResult } from "./notificationTestPolicy";

// Only successful sends with a usable numeric sms_id get the checkable action.
// An accepted send with only message_id remains auditable but never hides an older usable receipt.
export const SMS_TEST_CHECKABLE_ACTION = "ADMIN_SMS_TEST_ACCEPTED";
export const SMS_TEST_UNCHECKABLE_ACTION = "ADMIN_SMS_TEST_ACCEPTED_NO_SMS_ID";

export function latestCheckableSmsQuery(actorId: string) {
  return {
    where: { actorId, action: SMS_TEST_CHECKABLE_ACTION },
    orderBy: [{ createdAt: "desc" as const }, { id: "desc" as const }],
    select: { metadata: true as const, createdAt: true as const },
  };
}

type Dependencies = {
  live: boolean;
  consume: (key: string, limit: number, windowMs: number) => Promise<boolean>;
  findLatest: (query: ReturnType<typeof latestCheckableSmsQuery>) => Promise<{ metadata: unknown } | null>;
  check: typeof checkSmsByStatus;
  audit: (actorId: string, metadata: { smsId: string; status: string }) => Promise<unknown>;
};

/** The actor ID comes from the authenticated admin-only route, never from the body. */
export async function executeSmsDeliveryCheck(actorId: string, deps: Dependencies): Promise<TestResult> {
  if (!deps.live) return testError("SMS_TEST_NOT_FOUND", 400);
  if (!await deps.consume(`notification-test:sms-status:${actorId}`, 1, 15_000)) return testError("RATE_LIMITED", 429);
  const last = await deps.findLatest(latestCheckableSmsQuery(actorId));
  const smsId = readAuditSmsId(last?.metadata);
  if (!smsId) return testError("SMS_TEST_NOT_FOUND", 400);
  const checkedAt = new Date().toISOString();
  let result: TestResult;
  try {
    const receipt = await deps.check(smsId);
    result = testSuccess({ ...receipt, messageId: smsId, checkedAt });
  } catch (error) {
    result = testError("SMS_STATUS_UNAVAILABLE", 502);
    result.body.checkedAt = checkedAt;
    result.body.messageId = smsId;
    result.body.httpStatus = error instanceof SmsByDeliveryError ? error.httpStatus ?? null : null;
  }
  try {
    await deps.audit(actorId, { smsId, status: typeof result.body.status === "string" ? result.body.status : "UNAVAILABLE" });
  } catch {
    console.error("[admin:sms-test] status audit could not be persisted");
    result.body.auditWarning = true;
  }
  return result;
}
