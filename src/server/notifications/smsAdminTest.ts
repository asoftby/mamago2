import { SmsByDeliveryError, type SmsByResponse } from "@/lib/sms/smsByResponse";
import { testError, testSuccess, type TestResult } from "./notificationTestPolicy";
import { normalizeSmsId } from "@/lib/sms/smsByStatus";
import { SMS_TEST_CHECKABLE_ACTION, SMS_TEST_UNCHECKABLE_ACTION } from "./smsAdminDeliveryPolicy";

type Audit = (action: string, metadata: { providerStatus?: string; messageId?: string | null; smsId?: string | null; reason?: string; httpStatus?: number | null }) => Promise<unknown>;

export async function runSmsAdminTest(
  phoneDigits: string,
  live: boolean,
  audit: Audit,
  send: (params: { phoneDigits: string; message: string }) => Promise<SmsByResponse>,
): Promise<TestResult> {
  // Persist the attempt before any paid call; never record the phone or payload.
  await audit("ADMIN_SMS_TEST_ATTEMPT", {});
  const finish = async (action: string, metadata: Parameters<Audit>[1], result: TestResult) => {
    try {
      await audit(action, metadata);
    } catch {
      // The SMS may already have been accepted: do not report a false failure or retry.
      console.error("[admin:sms-test] result audit could not be persisted");
      result.body.auditWarning = true;
      if (result.body.canCheckDelivery) result.body.canCheckDelivery = false;
    }
    return result;
  };
  if (!live) {
    return finish("ADMIN_SMS_TEST_SIMULATED", {}, testSuccess({ status: "SIMULATED", checkedAt: new Date().toISOString() }));
  }
  try {
    const response = await send({ phoneDigits, message: "mamaGo: тест SMS." });
    const providerStatus = response.status?.toUpperCase() ?? "UNKNOWN";
    const rawId = String(response.sms_id ?? response.message_id ?? "");
    const messageId = /^[a-zA-Z0-9_-]{1,128}$/.test(rawId) ? rawId : null;
    const smsId = normalizeSmsId(response.sms_id);
    const status = providerStatus === "DELIVERED" ? "DELIVERED" : "ACCEPTED";
    return finish(smsId ? SMS_TEST_CHECKABLE_ACTION : SMS_TEST_UNCHECKABLE_ACTION, { providerStatus, messageId, smsId }, testSuccess({
      status, providerStatus, messageId, canCheckDelivery: smsId !== null, checkedAt: new Date().toISOString(),
    }));
  } catch (error) {
    const reason = error instanceof SmsByDeliveryError ? error.reason : "INTERNAL_ERROR";
    const httpStatus = error instanceof SmsByDeliveryError ? error.httpStatus ?? null : null;
    const result = testError(reason, reason === "NOT_CONFIGURED" ? 503 : 502);
    result.body.checkedAt = new Date().toISOString();
    result.body.httpStatus = httpStatus;
    return finish("ADMIN_SMS_TEST_FAILED", { reason, httpStatus }, result);
  }
}
