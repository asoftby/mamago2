import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { getActionCenterData, getContentQueuesData } from "./dashboardData";
import { getReviewsPendingCount } from "./getReviewsPendingCount";

async function main() {
  const url = new URL(process.env.DATABASE_URL ?? "invalid:");
  if (url.hostname !== "127.0.0.1") throw new Error("Local fixture database required");

  const marker = randomUUID();
  const user = await prisma.user.create({ data: { email: `${marker}@example.invalid` } });
  const place = await prisma.place.create({
    data: { title: marker, shortDesc: "fixture", createdByUserId: user.id, status: "PUBLISHED" },
  });
  const before = await getReviewsPendingCount();

  const legacy = (status: "PENDING" | "PUBLISHED") => prisma.placeReview.create({
    data: { placeId: place.id, source: "MAMAGO", authorName: "Fixture", rating: 5, status, publishedAt: new Date() },
  });
  let next = 0;
  const submitted = (targetType: "PLACE" | "EVENT" | "OFFER", review: { status?: "PUBLISHED"; publicationConsentAt?: null } = {}) => {
    const targetId = `${marker}-${next++}`;
    return prisma.feedbackReaction.create({
      data: {
        actorKey: `user:${user.id}`, userId: user.id, targetType, targetId, occurrenceKey: "public-review", value: 1, source: "PLAN",
        review: { create: {
          text: "Fixture", status: "PENDING", rating: 5, publicTargetId: targetId, publicTargetType: targetType,
          publicationConsentAt: new Date(), phoneVerifiedAt: new Date(), ...review,
        } },
      },
    });
  };

  try {
    await legacy("PENDING");
    await legacy("PUBLISHED");
    for (const publicTargetType of ["PLACE", "EVENT", "OFFER"] as const) await submitted(publicTargetType);
    // Их нет в очереди модерации, значит нет и в счётчике.
    await submitted("PLACE", { status: "PUBLISHED" });
    await submitted("PLACE", { publicationConsentAt: null });

    const expected = before + 4;
    assert.equal(await getReviewsPendingCount(), expected);
    assert.equal((await getActionCenterData()).find((item) => item.id === "pending-reviews")?.count, expected);
    assert.equal((await getContentQueuesData()).find((item) => item.id === "reviews")?.count, expected);
  } finally {
    await prisma.feedbackReaction.deleteMany({ where: { userId: user.id } });
    await prisma.place.delete({ where: { id: place.id } });
    await prisma.user.delete({ where: { id: user.id } });
  }
  console.log("pending reviews count: OK");
}

main().then(() => process.exit(0), (error) => { console.error(error); process.exit(1); });
