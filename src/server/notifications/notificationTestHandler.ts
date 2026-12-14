import "server-only";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import { requireSameOriginJsonMutation } from "@/lib/auth/requireSameOriginJsonMutation";
import { checkRateLimit } from "@/lib/security/rateLimit";
import { isProductionAppEnv } from "@/lib/config/productionEnvGuard";
import { emailService } from "@/features/email/server/email-service";
import { resolveEmailRecipient } from "@/features/email/server/email-config";
import { getActiveTelegramConnectionForCurrentEnvironment } from "@/server/services/telegram/telegramConnection.service";
import { TelegramChannel } from "@/server/services/telegram/TelegramChannel";
import { sendQuickSms } from "@/lib/sms/smsBy";
import { logAdminAudit } from "@/server/services/adminAuditLog.service";
import { executeNotificationTest, isEmptyTestBody, isTestChannel, testError, testSuccess, type TestResult } from "./notificationTestPolicy";
import { runSmsAdminTest } from "./smsAdminTest";
import { checkLastAdminSmsDelivery } from "./smsAdminDeliveryCheck";

async function emailTest(email: string, adminOnly: boolean): Promise<TestResult> {
  const { actualTo, debugRedirect } = resolveEmailRecipient(email);
  if (adminOnly && actualTo !== email) return testError("EMAIL_DEBUG_REDIRECT_ACTIVE", 409);
  const result = await emailService.sendNotificationEmail({
    to: email,
    subject: "Тестовое письмо mamaGo",
    title: "Тестовое уведомление",
    body: "Почтовый канал уведомлений настроен и готов к отправке.",
    ctaLabel: "Открыть настройки",
    ctaUrl: "/settings/notifications",
  });
  const details = { status: result.status, intendedTo: email, actualTo, redirected: debugRedirect };
  if (result.status === "SENT") return testSuccess({ ...details, messageId: result.messageId ?? null });
  const failure = testError(result.reason ?? "EMAIL_NOT_AVAILABLE", result.status === "SKIPPED" ? 503 : 500);
  return { ...failure, body: { ...failure.body, ...details } };
}

async function telegramTest(userId: string): Promise<TestResult> {
  const connection = await getActiveTelegramConnectionForCurrentEnvironment(userId);
  if (!connection?.isActive) return testError("TELEGRAM_NOT_CONNECTED", 400);
  try {
    await new TelegramChannel().sendMessage({
      chatId: connection.telegramChatId,
      text: "Тестовое уведомление mamaGo. Telegram подключён и работает.",
    });
    return testSuccess();
  } catch (error) {
    return testError(error instanceof Error && error.message.includes("bot token")
      ? "TELEGRAM_BOT_NOT_CONFIGURED" : "TELEGRAM_SEND_FAILED", 500);
  }
}

export async function handleNotificationTest(request: NextRequest, channel: string, adminOnly: boolean) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ ok: false, code: "UNAUTHORIZED" }, { status: 401 });
    if ((adminOnly || channel === "sms") && user.role !== "ADMIN") {
      return NextResponse.json({ ok: false, code: "FORBIDDEN" }, { status: 403 });
    }
    const rejection = requireSameOriginJsonMutation(request);
    if (rejection) return rejection;
    if (!isEmptyTestBody(await request.json().catch(() => null))) {
      return NextResponse.json({ ok: false, code: "INVALID_REQUEST" }, { status: 400 });
    }
    if (channel === "sms-status" && adminOnly) {
      const result = await checkLastAdminSmsDelivery(user.id);
      return NextResponse.json(result.body, { status: result.status });
    }
    if (!isTestChannel(channel) || (!adminOnly && channel === "sms")) {
      return NextResponse.json({ ok: false, code: "NOT_FOUND" }, { status: 404 });
    }
    const result = await executeNotificationTest(user, channel, adminOnly, {
      consume: async (key, limit, windowMs) => (await checkRateLimit(key, limit, windowMs, { failClosed: true })).allowed,
      email: emailTest,
      telegram: telegramTest,
      sms: (actorId, phoneDigits) => runSmsAdminTest(phoneDigits, isProductionAppEnv(), (action, metadata) => logAdminAudit({
        actorId, actorRole: "ADMIN", action, entityType: "USER", entityId: actorId, metadata,
      }), params => sendQuickSms({ ...params, reportFailure: false })),
    });
    return NextResponse.json(result.body, { status: result.status });
  } catch {
    console.error("[notification-test] unexpected failure");
    return NextResponse.json({ ok: false, code: "INTERNAL_ERROR" }, { status: 500 });
  }
}
