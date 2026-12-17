/**
 * PostgreSQL: linking a business Telegram chat that another account already used
 * (BT-07), and a phone click must not move the request's version (BK-16).
 *
 *   DATABASE_URL=... NODE_OPTIONS=--conditions=react-server \
 *     pnpm exec tsx --test src/server/services/telegram/businessTelegramLink.postgres.integration.test.ts
 */
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import test from "node:test";

import prisma, { prismaBase } from "@/lib/prisma";
import { getBusinessTelegramConfig } from "@/server/config/businessTelegram.config";
import { createBookingActivity } from "@/server/services/booking/bookingActivity.service";
import { consumeBusinessTelegramLink } from "./businessTelegram.service";

const sfx = randomUUID().slice(0, 8);

async function account(name: string) {
  const user = await prisma.user.create({
    data: { email: `tg-${name}-${sfx}@it.test`, passwordHash: "x" },
  });
  const business = await prisma.business.create({ data: { name: `TG ${name} ${sfx}`, ownerUserId: user.id } });
  await prisma.businessMember.create({ data: { businessId: business.id, userId: user.id, role: "OWNER" } });
  return { userId: user.id, businessId: business.id };
}

async function link(owner: { userId: string; businessId: string }) {
  const token = randomBytes(24).toString("hex");
  await prismaBase.businessTelegramLinkToken.create({
    data: {
      ...owner, environment: getBusinessTelegramConfig().environment,
      tokenHash: createHash("sha256").update(token).digest("hex"),
      expiresAt: new Date(Date.now() + 60_000),
    },
  });
  return token;
}

test("a chat active for another account is refused, a disconnected one is taken over", async () => {
  const first = await account("first");
  const second = await account("second");
  const chatId = String(Date.now());
  const actor = { chatId, telegramUserId: chatId };

  assert.equal(await consumeBusinessTelegramLink(await link(first), actor), true);

  const token = await link(second);
  assert.equal(await consumeBusinessTelegramLink(token, actor), "chat_in_use");

  await prismaBase.businessTelegramConnection.updateMany({
    where: { userId: first.userId }, data: { isActive: false },
  });
  // The refused attempt rolled back, so the same link still works.
  assert.equal(await consumeBusinessTelegramLink(token, actor), true);
  const rows = await prismaBase.businessTelegramConnection.findMany({ where: { telegramChatId: chatId } });
  assert.deepEqual(rows.map((row) => [row.userId, row.isActive]), [[second.userId, true]]);
});

test("a phone click is logged without changing lastActivityAt", async () => {
  const { businessId } = await account("phone");
  const before = new Date("2026-01-01T00:00:00Z");
  const request = await prisma.bookingRequest.create({
    data: {
      businessId, publicationType: "OFFER", status: "NEW", lastActivityAt: before,
      customerName: "Тест", customerPhone: "+375291112233",
    },
    select: { id: true },
  });
  await createBookingActivity({ bookingId: request.id, type: "PHONE_CLICKED", actorType: "BUSINESS" });
  const after = await prisma.bookingRequest.findUniqueOrThrow({
    where: { id: request.id }, select: { lastActivityAt: true, activities: { select: { type: true } } },
  });
  assert.equal(after.lastActivityAt.getTime(), before.getTime());
  assert.deepEqual(after.activities.map((a) => a.type), ["PHONE_CLICKED"]);
});

test.after(async () => {
  await prisma.$disconnect();
  await prismaBase.$disconnect();
});
