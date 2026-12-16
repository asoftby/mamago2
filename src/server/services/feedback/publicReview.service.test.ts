import assert from "node:assert/strict";
import test from "node:test";
import type { Prisma } from "@prisma/client";
import { submitPublicReview, visibleReviewPlan } from "./publicReview.service";

test("the transaction's active membership and plan visibility constrain the visit lookup", async () => {
  const previous = process.env.FAMILY_CORE_READS;
  process.env.FAMILY_CORE_READS = "1";
  try {
    for (const active of [true, false]) {
      const tx = {
        familyMembership: { findFirst: async ({ where }: Prisma.FamilyMembershipFindFirstArgs) => {
          assert.deepEqual(where, { userId: "adult", leftAt: null });
          return active ? { familyId: "family", historyAccess: "ALL" } : null;
        } },
        planItem: { findFirst: async ({ where }: Prisma.PlanItemFindFirstArgs) => {
          assert.deepEqual(where, active
            ? { id: "plan", familyId: "family", OR: [{ visibility: "FAMILY" }, { userId: "adult" }] }
            : { id: { in: [] } });
          return null;
        } },
      } as unknown as Prisma.TransactionClient;
      assert.equal(await visibleReviewPlan(tx, "adult", "plan"), null);
    }
  } finally {
    if (previous === undefined) delete process.env.FAMILY_CORE_READS;
    else process.env.FAMILY_CORE_READS = previous;
  }
});

test("only identical retries succeed, including after a lost resubmission race", async () => {
  const input = {
    user: { id: "adult", email: "adult@example.invalid", displayName: null, phoneVerifiedAt: new Date() },
    target: { type: "EVENT" as const, id: "event" }, rating: 5, text: "Original",
  };
  for (const status of ["PENDING", "PUBLISHED"]) {
    const saved = { id: "review", status, rating: 5, text: "Original", publicationConsentAt: new Date() };
    for (const lostRace of [false, true]) {
      const tx = {
        feedbackReaction: { upsert: async () => ({ id: "reaction" }) },
        feedbackReview: {
          findUnique: async () => lostRace ? { ...saved, status: "REJECTED" } : saved,
          updateMany: async () => { assert.ok(lostRace); return { count: 0 }; },
          findUniqueOrThrow: async () => saved,
        },
      } as unknown as Prisma.TransactionClient;
      assert.equal((await submitPublicReview(tx, input)).conflict, false);
      assert.equal((await submitPublicReview(tx, { ...input, rating: 1 })).conflict, true);
      assert.equal((await submitPublicReview(tx, { ...input, text: "Changed" })).conflict, true);
    }
  }
});
