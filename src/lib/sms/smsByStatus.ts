import { SmsByDeliveryError } from "./smsByResponse";

/** checkSMS accepts the numeric sms_id, not a bulk message_id. */
export function normalizeSmsId(value: unknown): string | null {
  const id = typeof value === "number" && Number.isSafeInteger(value) ? String(value)
    : typeof value === "string" ? value : "";
  return /^[1-9]\d{0,15}$/.test(id) ? id : null;
}

export function readAuditSmsId(metadata: unknown): string | null {
  return metadata && typeof metadata === "object" && !Array.isArray(metadata) && "smsId" in metadata
    ? normalizeSmsId(metadata.smsId) : null;
}

function readTimestamp(value: unknown): string | null {
  const seconds = typeof value === "number" ? value : typeof value === "string" && /^\d+$/.test(value) ? Number(value) : 0;
  if (!Number.isSafeInteger(seconds) || seconds <= 0 || seconds > 4_102_444_800) return null;
  return new Date(seconds * 1000).toISOString();
}

export function parseSmsStatusResponse(httpStatus: number, body: string, expectedId: string) {
  if (httpStatus < 200 || httpStatus >= 300) throw new SmsByDeliveryError("HTTP_ERROR", httpStatus);
  let data: unknown;
  try { data = JSON.parse(body); } catch { throw new SmsByDeliveryError("INVALID_RESPONSE", httpStatus); }
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new SmsByDeliveryError("INVALID_RESPONSE", httpStatus);
  const fields = data as Record<string, unknown>;
  if (normalizeSmsId(fields.sms_id) !== expectedId || (fields.error != null && fields.error !== false && fields.error !== "")) {
    throw new SmsByDeliveryError("INVALID_RESPONSE", httpStatus);
  }
  const sentAt = readTimestamp(fields.sent);
  const deliveredAt = readTimestamp(fields.delivered);
  return { status: deliveredAt ? "DELIVERED" : sentAt ? "SENT" : "UNKNOWN", sentAt, deliveredAt };
}

/** https://sms.by/api-docs/sms-messages/ — read-only checkSMS, no resend. */
export async function checkSmsByStatus(smsId: string) {
  if (normalizeSmsId(smsId) !== smsId) throw new SmsByDeliveryError("INVALID_RESPONSE");
  const token = process.env.SMS_BY_TOKEN;
  if (!token || ["YOUR_TOKEN_HERE", "your_sms_by_token_here"].includes(token)) throw new SmsByDeliveryError("NOT_CONFIGURED");
  try {
    const base = (process.env.SMS_BY_BASE_URL ?? "https://app.sms.by").replace(/\/$/, "");
    const url = new URL(base + "/api/v1/checkSMS");
    if (url.protocol !== "https:" || url.username || url.password) throw new SmsByDeliveryError("NOT_CONFIGURED");
    url.searchParams.set("token", token);
    url.searchParams.set("sms_id", smsId);
    const response = await fetch(url, { method: "GET", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10_000) });
    return parseSmsStatusResponse(response.status, await response.text(), smsId);
  } catch (error) {
    // The URL contains the provider token: never log it or expose raw responses.
    throw error instanceof SmsByDeliveryError ? error : new SmsByDeliveryError("NETWORK_ERROR");
  }
}
