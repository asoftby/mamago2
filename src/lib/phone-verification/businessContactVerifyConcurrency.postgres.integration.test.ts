/**
 * Concurrent verification regression against disposable PostgreSQL.
 * A burst of parallel verification requests must not compare more codes
 * than the per-code limit, and a correct code must not win after the burst.
 * Synthetic data only; no SMS is sent (the OTP row is written directly).
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import NodeModule from "node:module";

const dbUrl = new URL(process.env.DATABASE_URL ?? "http://invalid");
assert.ok(
  ["localhost", "127.0.0.1"].includes(dbUrl.hostname) && dbUrl.pathname === "/seo_redirect_test",
  "Requires disposable local seo_redirect_test PostgreSQL",
);
process.env.OTP_SECRET ||= "synthetic_ci_otp_secret_no_real_data_20261202";

const loader = NodeModule as unknown as { _load: (request: string, ...args: unknown[]) => unknown };
const originalLoad = loader._load;
loader._load = function (request, ...args) {
  if (request === "server-only") return {};
  return originalLoad.apply(this, [request, ...args]);
};

async function main() {
  const prisma = (await import("@/lib/prisma")).default;
  const { hashCode } = await import("@/lib/otp/otp");
  const {
    verifyBusinessContactVerificationCode,
    BUSINESS_CONTACT_OTP_CHECKS_PER_CODE,
    BUSINESS_CONTACT_VERIFY_REQUESTS_PER_WINDOW,
  } = await import("./businessContactVerification");
  const { BUSINESS_CONTACT_VERIFICATION_PURPOSE } = await import("./businessContactVerification.shared");

  const marker = randomUUID().slice(0, 12);
  const userIds: string[] = [];
  // Each independent scenario needs its own number: the mixed burst can
  // legitimately verify its number, and the next user must not inherit it.
  const phonesByUser = new Map<string, string>();
  let nextPhoneSuffix = Math.floor(Math.random() * 9_000_000);
  async function freshUser(label: string) {
    let phone: string;
    do {
      phone = "+37529" + String(1_000_000 + nextPhoneSuffix);
      nextPhoneSuffix = (nextPhoneSuffix + 1) % 9_000_000;
    } while ([...phonesByUser.values()].includes(phone) || await prisma.user.findFirst({
      where: { OR: [{ phoneE164: phone }, { businessContactVerifiedPhoneE164: phone }] },
      select: { id: true },
    }));
    const user = await prisma.user.create({ data: { email: `verify-${label}-${marker}@example.test` } });
    userIds.push(user.id);
    phonesByUser.set(user.id, phone);
    return user.id;
  }
  function phoneFor(userId: string): string {
    const phone = phonesByUser.get(userId);
    assert.ok(phone, "scenario must have an allocated phone");
    return phone;
  }
  async function issueCode(userId: string, code: string) {
    const phone = phoneFor(userId);
    const now = new Date();
    await prisma.phoneOtp.upsert({
      where: { userId_phoneE164_purpose: { userId, phoneE164: phone, purpose: BUSINESS_CONTACT_VERIFICATION_PURPOSE } },
      create: { userId, phoneE164: phone, purpose: BUSINESS_CONTACT_VERIFICATION_PURPOSE, codeHash: hashCode(code),
        expiresAt: new Date(now.getTime() + 10 * 60_000), lastSentAt: now, attempts: 0 },
      update: { codeHash: hashCode(code), expiresAt: new Date(now.getTime() + 10 * 60_000), lastSentAt: now, attempts: 0 },
    });
  }
  const verify = (userId: string, code: string) =>
    verifyBusinessContactVerificationCode({ userId, phone: phoneFor(userId), code, target: "business" });

  try {
    // 1. A parallel burst of wrong codes compares at most N codes in total.
    const burstUser = await freshUser("burst");
    await issueCode(burstUser, "4321");
    const burst = await Promise.allSettled(
      Array.from({ length: 8 }, (_, i) => verify(burstUser, String(1000 + i))),
    );
    assert.ok(burst.every((r) => r.status === "rejected"), "no wrong code succeeds");
    const afterBurst = await prisma.phoneOtp.findUnique({
      where: { userId_phoneE164_purpose: { userId: burstUser, phoneE164: phoneFor(burstUser), purpose: BUSINESS_CONTACT_VERIFICATION_PURPOSE } },
    });
    assert.ok(afterBurst, "code row is kept for a later decision");
    assert.ok(afterBurst.attempts <= BUSINESS_CONTACT_OTP_CHECKS_PER_CODE,
      `attempts ${afterBurst.attempts} must not exceed ${BUSINESS_CONTACT_OTP_CHECKS_PER_CODE}`);

    // 2. After the per-code limit is spent, the correct code is refused too.
    await prisma.user.update({ where: { id: burstUser }, data: {
      businessContactOtpLockedUntil: null, businessContactOtpFailedAttempts: 0,
    } });
    await assert.rejects(verify(burstUser, "4321"));
    const burstState = await prisma.user.findUniqueOrThrow({ where: { id: burstUser } });
    assert.equal(burstState.businessContactVerifiedPhoneE164, null, "phone is not verified after the burst");

    // 3. The correct code inside a burst of guesses wins only if it is among
    //    the first N claimed comparisons; in total at most N comparisons run.
    const mixedUser = await freshUser("mixed");
    await issueCode(mixedUser, "7777");
    const guesses = Array.from({ length: 7 }, (_, i) => String(2000 + i)).concat("7777");
    const mixed = await Promise.allSettled(guesses.map((code) => verify(mixedUser, code)));
    const wrongCompared = mixed.filter((r) => r.status === "rejected" &&
      /Неверный код|временно недоступен|обратитесь|поддерж/i.test(String((r.reason as Error).message))).length;
    const succeeded = mixed.filter((r) => r.status === "fulfilled").length;
    assert.ok(succeeded <= 1);
    assert.ok(wrongCompared + succeeded <= BUSINESS_CONTACT_OTP_CHECKS_PER_CODE,
      `${wrongCompared + succeeded} comparisons ran; limit ${BUSINESS_CONTACT_OTP_CHECKS_PER_CODE}`);

    // 4. Sequential happy path still works and consumes the code once.
    const happyUser = await freshUser("happy");
    await issueCode(happyUser, "2468");
    await assert.rejects(verify(happyUser, "1357"), /Неверный код/);
    const ok = await verify(happyUser, "2468");
    assert.equal(ok.phoneE164, phoneFor(happyUser));
    assert.equal(await prisma.phoneOtp.count({ where: { userId: happyUser } }), 0, "code is consumed");
    await assert.rejects(verify(happyUser, "2468"), /не найден/, "a consumed code cannot be replayed");

    // 5. Per-user request budget across routes (fails closed when exhausted).
    const budgetUser = await freshUser("budget");
    for (let i = 0; i < BUSINESS_CONTACT_VERIFY_REQUESTS_PER_WINDOW; i++) {
      await issueCode(budgetUser, "9999");
      await prisma.user.update({ where: { id: budgetUser }, data: {
        businessContactOtpLockedUntil: null, businessContactOtpFailedAttempts: 0, businessContactOtpLockTier: 0,
      } });
      await assert.rejects(verify(budgetUser, "0001"));
    }
    await issueCode(budgetUser, "9999");
    await prisma.user.update({ where: { id: budgetUser }, data: {
      businessContactOtpLockedUntil: null, businessContactOtpFailedAttempts: 0, businessContactOtpLockTier: 0,
    } });
    await assert.rejects(verify(budgetUser, "9999"), /Слишком много попыток/, "request budget blocks even the right code");

    console.log("businessContactVerifyConcurrency.postgres.integration.test.ts: OK");
  } finally {
    await prisma.rateLimitEntry.deleteMany({ where: { key: { in: userIds.map((id) => "business-contact-verify:user:" + id) } } })
      .catch(() => {});
    await prisma.phoneOtp.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
