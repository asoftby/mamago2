import "server-only";

import prisma from "@/lib/prisma";
import { normalizePhoneToE164 } from "@/lib/phone/phoneNormalize";
import { genCode4, hashCode, safeEq } from "@/lib/otp/otp";
import { sendQuickSms } from "@/lib/sms/smsBy";
import { SmsByDeliveryError } from "@/lib/sms/smsByResponse";
import { checkActivationRateLimit } from "@/server/auth/activationRateLimit";
import {
  type BusinessContactOtpClientState,
  BUSINESS_CONTACT_VERIFICATION_CODE_LENGTH,
  BUSINESS_CONTACT_VERIFICATION_PURPOSE,
  isE164Phone,
  BUSINESS_PHONE_ALREADY_LINKED_MESSAGE,
} from "./businessContactVerification.shared";
import {
  BusinessContactOtpEscalationError,
  BusinessContactSmsRateLimitError,
} from "./businessContactOtpErrors";
import {
  buildBusinessContactOtpClientState,
  isBusinessContactOtpLocked,
  lockDurationMsForNewTier,
  messageAfterLockApplied,
  remainingMsUntil,
  supportRequiredMessage,
  BUSINESS_CONTACT_OTP_SUPPORT_TIER,
} from "./businessContactOtpEscalation";

const OTP_EXPIRY_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_SEC = 60;
const SMS_SENDS_PER_HOUR = 12;
const SMS_SEND_WINDOW_MS = 60 * 60 * 1000;
/** Code comparisons allowed per issued code (claimed atomically before comparing). */
export const BUSINESS_CONTACT_OTP_CHECKS_PER_CODE = 3;
/** Verification requests per user, shared by every route that verifies a code. */
export const BUSINESS_CONTACT_VERIFY_REQUESTS_PER_WINDOW = 10;
const VERIFY_REQUEST_WINDOW_MS = 10 * 60 * 1000;
const STALE_OTP_MESSAGE = "Код больше не действует. Запросите новый";

const USER_OTP_ESCALATION_SELECT = {
  businessContactOtpFailedAttempts: true,
  businessContactOtpLockTier: true,
  businessContactOtpLockedUntil: true,
  businessContactOtpSupportRequired: true,
} as const;

const INVALID_OTP_MESSAGE = "Неверный код. Попробуйте еще раз.";

export function normalizeBusinessContactPhone(input: string): string {
  const phoneE164 = normalizePhoneToE164(String(input));

  if (!isE164Phone(phoneE164)) {
    throw new Error("Неверный формат телефона");
  }

  return phoneE164;
}

export function isBusinessContactPhoneVerifiedForUser(params: {
  phoneE164: string;
  userPhoneE164: string | null | undefined;
  userPhoneVerifiedAt: Date | null | undefined;
}): boolean {
  return (
    params.userPhoneE164 === params.phoneE164 &&
    params.userPhoneVerifiedAt instanceof Date
  );
}

function assertCanSendBusinessContactOtp(user: {
  businessContactOtpLockedUntil: Date | null;
  businessContactOtpSupportRequired: boolean;
}, now: Date): void {
  if (user.businessContactOtpSupportRequired) {
    throw new BusinessContactOtpEscalationError(
      supportRequiredMessage(),
      "OTP_SUPPORT"
    );
  }

  if (
    user.businessContactOtpLockedUntil &&
    user.businessContactOtpLockedUntil > now
  ) {
    const remainingMs = remainingMsUntil(user.businessContactOtpLockedUntil, now);
    throw new BusinessContactOtpEscalationError(
      `Повторная отправка кода будет доступна через ${formatRemainingShort(remainingMs)}.`,
      "OTP_LOCKED",
      {
        lockedUntil: user.businessContactOtpLockedUntil,
        remainingMs,
      }
    );
  }
}

function formatRemainingShort(ms: number): string {
  const m = Math.ceil(ms / 60000);
  if (m >= 60) {
    const h = Math.floor(m / 60);
    const min = m % 60;
    return min > 0 ? `${h} ч ${min} мин` : `${h} ч`;
  }
  return `${Math.max(1, m)} мин`;
}

export async function sendBusinessContactVerificationCode(params: {
  userId: string;
  phone: string;
}): Promise<{
  expiresAt: string;
  resendAfterSec: number;
  otpState: ReturnType<typeof buildBusinessContactOtpClientState>;
}> {
  const phoneE164 = normalizeBusinessContactPhone(params.phone);
  const phoneDigits = phoneE164.replace(/\D/g, "");
  const now = new Date();

  const escalationUser = await prisma.user.findUnique({
    where: { id: params.userId },
    select: USER_OTP_ESCALATION_SELECT,
  });

  if (!escalationUser) {
    throw new Error("Пользователь не найден");
  }

  assertCanSendBusinessContactOtp(escalationUser, now);

  // Consume the *shared* per-user budget before OTP writes/provider calls.
  // Both onboarding and account-settings routes call this service; enforcing
  // the limit in just one HTTP handler permits cross-route quota bypass.
  // Charge attempts even when provider delivery later fails or numbers change.
  // Paid SMS must fail CLOSED on a limiter/DB statement failure. The generic
  // checkRateLimit is intentionally fail-open for login, and is unsafe here.
  const budget = await checkActivationRateLimit({
    key: `business-contact-sms:user:${params.userId}`,
    limit: SMS_SENDS_PER_HOUR,
    windowMs: SMS_SEND_WINDOW_MS,
  });
  if (!budget.allowed) throw new BusinessContactSmsRateLimitError();

  // A verified contact must not be associated with another user's account.
  const otherOwner = await prisma.user.findFirst({
    where: {
      id: { not: params.userId },
      OR: [
        { phoneE164 },
        { businessContactVerifiedPhoneE164: phoneE164 },
      ],
    },
    select: { id: true },
  });
  if (otherOwner) {
    throw new Error(BUSINESS_PHONE_ALREADY_LINKED_MESSAGE);
  }

  const existing = await prisma.phoneOtp.findUnique({
    where: {
      userId_phoneE164_purpose: {
        userId: params.userId,
        phoneE164,
        purpose: BUSINESS_CONTACT_VERIFICATION_PURPOSE,
      },
    },
  });

  if (existing && existing.expiresAt > now) {
    const elapsed = (now.getTime() - existing.lastSentAt.getTime()) / 1000;
    const remaining = RESEND_COOLDOWN_SEC - elapsed;

    if (remaining > 0) {
      throw new Error(`Повторная отправка через ${Math.ceil(remaining)} сек.`);
    }
  }

  const code = genCode4();
  const codeHash = hashCode(code);
  const expiresAt = new Date(now.getTime() + OTP_EXPIRY_MS);

  await prisma.$transaction(async (tx) => {
    await tx.phoneOtp.upsert({
      where: {
        userId_phoneE164_purpose: {
          userId: params.userId,
          phoneE164,
          purpose: BUSINESS_CONTACT_VERIFICATION_PURPOSE,
        },
      },
      create: {
        userId: params.userId,
        phoneE164,
        purpose: BUSINESS_CONTACT_VERIFICATION_PURPOSE,
        codeHash,
        expiresAt,
        lastSentAt: now,
        attempts: 0,
      },
      update: {
        codeHash,
        expiresAt,
        lastSentAt: now,
        attempts: 0,
      },
    });

    await tx.user.update({
      where: { id: params.userId },
      data: {
        businessContactOtpFailedAttempts: 0,
      },
    });
  });

  if (process.env.NODE_ENV === "development" && process.env.FORCE_SMS !== "true") {
    console.log(
      `[OTP dev] ${phoneE164} [${BUSINESS_CONTACT_VERIFICATION_PURPOSE}] -> ${code}`
    );
  } else {
    try {
      const smsResult = await sendQuickSms({
        phoneDigits,
        message: `Ваш код: ${code}`,
      });
      // Provider accepted the message; actual handset delivery is not yet confirmed.
      console.info("[business-contact-otp] SMS queued", { status: smsResult.status ?? null });
    } catch (error) {
      // Do not erase the OTP/cooldown on provider errors. HTTP 5xx, malformed
      // responses and timeouts are ambiguous: the provider may still deliver
      // the code. Even an explicit refusal must not refund the send budget
      // (otherwise a caller can hammer the provider during an outage).
      // The existing 60-second cooldown and 10-minute expiry remain enforced.
      console.warn("[business-contact-otp] SMS not confirmed", {
        reason: error instanceof SmsByDeliveryError ? error.reason : "UNKNOWN",
      });
      throw error;
    }
  }

  const fresh = await prisma.user.findUnique({
    where: { id: params.userId },
    select: {
      businessContactOtpLockedUntil: true,
      businessContactOtpSupportRequired: true,
    },
  });

  return {
    expiresAt: expiresAt.toISOString(),
    resendAfterSec: RESEND_COOLDOWN_SEC,
    otpState: buildBusinessContactOtpClientState(
      fresh ?? {
        businessContactOtpLockedUntil: null,
        businessContactOtpSupportRequired: false,
      },
      new Date()
    ),
  };
}

export async function verifyBusinessContactVerificationCode(params: {
  userId: string;
  phone: string;
  code: string;
  target: "business" | "account";
}): Promise<{
  phoneE164: string;
  verifiedAt: string;
  otpState: ReturnType<typeof buildBusinessContactOtpClientState>;
}> {
  const phoneE164 = normalizeBusinessContactPhone(params.phone);
  const code = String(params.code).replace(/\D/g, "");

  if (code.length !== BUSINESS_CONTACT_VERIFICATION_CODE_LENGTH) {
    throw new Error("Код должен содержать 4 цифры");
  }

  const now = new Date();

  const user = await prisma.user.findUnique({
    where: { id: params.userId },
    select: USER_OTP_ESCALATION_SELECT,
  });

  if (!user) {
    throw new Error("Пользователь не найден");
  }

  if (user.businessContactOtpSupportRequired) {
    throw new BusinessContactOtpEscalationError(
      supportRequiredMessage(),
      "OTP_SUPPORT"
    );
  }

  if (isBusinessContactOtpLocked(user, now)) {
    const until = user.businessContactOtpLockedUntil!;
    const remainingMs = remainingMsUntil(until, now);
    throw new BusinessContactOtpEscalationError(
      `Ввод кода временно недоступен. Попробуйте снова через ${formatRemainingShort(remainingMs)}.`,
      "OTP_LOCKED",
      { lockedUntil: until, remainingMs }
    );
  }

  // One request budget per user across every verification route. Fails
  // CLOSED: a limiter failure must not open unlimited verification attempts.
  const requestBudget = await checkActivationRateLimit({
    key: `business-contact-verify:user:${params.userId}`,
    limit: BUSINESS_CONTACT_VERIFY_REQUESTS_PER_WINDOW,
    windowMs: VERIFY_REQUEST_WINDOW_MS,
  });
  if (!requestBudget.allowed) {
    throw new BusinessContactOtpEscalationError(
      "Слишком много попыток. Попробуйте позже.",
      "OTP_LOCKED",
    );
  }

  const otpRecord = await prisma.phoneOtp.findUnique({
    where: {
      userId_phoneE164_purpose: {
        userId: params.userId,
        phoneE164,
        purpose: BUSINESS_CONTACT_VERIFICATION_PURPOSE,
      },
    },
  });

  if (!otpRecord) {
    throw new Error("Код не найден. Запросите новый");
  }

  if (otpRecord.expiresAt < now) {
    await prisma.phoneOtp.deleteMany({ where: { id: otpRecord.id, codeHash: otpRecord.codeHash } });
    throw new Error("Код истёк. Запросите новый");
  }

  // Claim one comparison on this exact code before comparing (compare-and-swap).
  // Parallel requests cannot read the lock state first and then all compare:
  // at most BUSINESS_CONTACT_OTP_CHECKS_PER_CODE comparisons exist per code.
  const claimed = await prisma.phoneOtp.updateMany({
    where: {
      id: otpRecord.id,
      codeHash: otpRecord.codeHash,
      attempts: { lt: BUSINESS_CONTACT_OTP_CHECKS_PER_CODE },
      expiresAt: { gt: now },
    },
    data: { attempts: { increment: 1 } },
  });
  if (claimed.count !== 1) {
    throw new Error(STALE_OTP_MESSAGE);
  }

  const inputHash = hashCode(code);
  const isValid = safeEq(inputHash, otpRecord.codeHash);

  if (!isValid) {
    const afterIncrement = await prisma.user.update({
      where: { id: params.userId },
      data: { businessContactOtpFailedAttempts: { increment: 1 } },
      select: USER_OTP_ESCALATION_SELECT,
    });

    if (afterIncrement.businessContactOtpFailedAttempts < 3) {
      throw new BusinessContactOtpEscalationError(
        INVALID_OTP_MESSAGE,
        "OTP_INVALID"
      );
    }

    const newTier = afterIncrement.businessContactOtpLockTier + 1;

    if (newTier >= BUSINESS_CONTACT_OTP_SUPPORT_TIER) {
      await prisma.user.update({
        where: { id: params.userId },
        data: {
          businessContactOtpSupportRequired: true,
          businessContactOtpFailedAttempts: 0,
          businessContactOtpLockedUntil: null,
        },
      });
      throw new BusinessContactOtpEscalationError(
        supportRequiredMessage(),
        "OTP_SUPPORT"
      );
    }

    const durationMs = lockDurationMsForNewTier(newTier);
    if (durationMs == null) {
      throw new Error("Внутренняя ошибка блокировки OTP");
    }

    const lockedUntil = new Date(now.getTime() + durationMs);

    await prisma.user.update({
      where: { id: params.userId },
      data: {
        businessContactOtpLockTier: newTier,
        businessContactOtpLockedUntil: lockedUntil,
        businessContactOtpFailedAttempts: 0,
      },
    });

    throw new BusinessContactOtpEscalationError(
      messageAfterLockApplied(newTier),
      "OTP_LOCKED",
      {
        lockedUntil,
        remainingMs: durationMs,
      }
    );
  }

  await prisma.$transaction(async (tx) => {
    // Repeat the ownership check when consuming OTP, not only when sending it.
    const conflictingOwner = await tx.user.findFirst({
      where: {
        id: { not: params.userId },
        OR: [
          { phoneE164 },
          { businessContactVerifiedPhoneE164: phoneE164 },
        ],
      },
      select: { id: true },
    });
    if (conflictingOwner) {
      throw new Error(BUSINESS_PHONE_ALREADY_LINKED_MESSAGE);
    }

    await tx.user.update({
      where: { id: params.userId },
      data: {
        ...(params.target === "business"
          ? {
              businessContactVerifiedPhoneE164: phoneE164,
              businessContactPhoneVerifiedAt: now,
            }
          : { phoneE164, phoneVerifiedAt: now }),
        businessContactOtpFailedAttempts: 0,
        businessContactOtpLockTier: 0,
        businessContactOtpLockedUntil: null,
        businessContactOtpSupportRequired: false,
      },
    });

    // Consume exactly the code that was compared; a concurrent resend wins.
    const consumed = await tx.phoneOtp.deleteMany({
      where: { id: otpRecord.id, codeHash: otpRecord.codeHash },
    });
    if (consumed.count !== 1) {
      throw new Error(STALE_OTP_MESSAGE);
    }
  });

  const fresh = await prisma.user.findUnique({
    where: { id: params.userId },
    select: {
      businessContactOtpLockedUntil: true,
      businessContactOtpSupportRequired: true,
    },
  });

  return {
    phoneE164,
    verifiedAt: now.toISOString(),
    otpState: buildBusinessContactOtpClientState(fresh!, new Date()),
  };
}

export async function loadBusinessContactOtpClientState(
  userId: string
): Promise<BusinessContactOtpClientState> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      businessContactOtpLockedUntil: true,
      businessContactOtpSupportRequired: true,
    },
  });

  if (!user) {
    return {
      supportRequired: false,
      lockedUntil: null,
      remainingMs: 0,
    };
  }

  return buildBusinessContactOtpClientState(user);
}
