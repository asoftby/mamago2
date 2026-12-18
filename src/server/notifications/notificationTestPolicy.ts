import type { CurrentUser } from "@/lib/auth/server";

export type TestChannel = "email" | "telegram" | "sms" | "sms-status";
export type TestActor = Pick<CurrentUser, "id" | "role" | "email" | "phoneE164" | "phoneVerifiedAt">;
export type TestResult = { status: number; body: { ok: boolean; code?: string; [key: string]: unknown } };
export const testError = (code: string, status: number): TestResult => ({ status, body: { ok: false, code } });
export const testSuccess = (body: Record<string, unknown> = {}): TestResult => ({ status: 200, body: { ...body, ok: true } });

export function isTestChannel(value: string): value is TestChannel {
  return value === "email" || value === "telegram" || value === "sms" || value === "sms-status";
}
export function isEmptyTestBody(body: unknown): boolean {
  return !!body && typeof body === "object" && !Array.isArray(body) && Object.keys(body).length === 0;
}

type Dependencies = {
  consume: (key: string, limit: number, windowMs: number) => Promise<boolean>;
  email: (email: string, adminOnly: boolean) => Promise<TestResult>;
  telegram: (userId: string) => Promise<TestResult>;
  sms: (actorId: string, phoneDigits: string) => Promise<TestResult>;
  smsStatus: (actorId: string) => Promise<TestResult>;
};

/** The recipient can only come from the authenticated server-side actor. */
export async function executeNotificationTest(
  actor: TestActor | null,
  channel: TestChannel,
  adminOnly: boolean,
  deps: Dependencies,
): Promise<TestResult> {
  if (!actor) return testError("UNAUTHORIZED", 401);
  if ((adminOnly || channel === "sms" || channel === "sms-status") && actor.role !== "ADMIN") return testError("FORBIDDEN", 403);
  if (!adminOnly && (channel === "sms" || channel === "sms-status")) return testError("NOT_FOUND", 404);
  if (channel === "sms-status") return deps.smsStatus(actor.id);
  if (channel === "email" && !actor.email) return testError("EMAIL_MISSING", 400);
  const phone = actor.phoneE164;
  if (channel === "sms" && (!actor.phoneVerifiedAt || !phone || !/^\+[1-9]\d{6,14}$/.test(phone))) {
    return testError("VERIFIED_PHONE_REQUIRED", 400);
  }
  // Shared keys across admin and self-service endpoints.
  if (!await deps.consume(`notification-test:${channel}:${actor.id}`, 1, 60_000)) {
    return testError("RATE_LIMITED", 429);
  }
  if (channel === "sms") {
    if (!phone) return testError("VERIFIED_PHONE_REQUIRED", 400);
    if (!await deps.consume(`notification-test:sms:daily:${actor.id}`, 5, 86_400_000)) {
      return testError("RATE_LIMITED", 429);
    }
    return deps.sms(actor.id, phone.slice(1));
  }
  if (channel === "email") return deps.email(actor.email, adminOnly);
  return deps.telegram(actor.id);
}
