/**
 * One-off, idempotent backfill of «Праздники» placements (AUDIT LX-01).
 *
 * Published, non-archived party Offers (PARTY_PACKAGE / PARTY_SERVICE) on a
 * published Place get BIRTHDAY placement APPROVED: REQUESTED rows are
 * approved, missing rows are created. REJECTED rows (withdrawn by an admin)
 * are never touched. Each change is written to AdminAuditLog.
 *
 * Dry-run by default. Writes need --apply; any PROD run additionally needs
 * --prod-approved (separate owner approval). Re-running is a no-op.
 *
 *   pnpm exec tsx scripts/release/backfill-birthday-placements.ts            # dry-run
 *   pnpm exec tsx scripts/release/backfill-birthday-placements.ts --apply    # DEV / local
 */
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";

export type BackfillPlan = {
  approve: string[];
  create: string[];
  skippedWithdrawn: string[];
  warnings: string[];
};

export async function planBirthdayPlacementBackfill(db: PrismaClient): Promise<BackfillPlan> {
  const offers = await db.offer.findMany({
    where: {
      productType: { in: ["PARTY_PACKAGE", "PARTY_SERVICE"] },
      status: "PUBLISHED",
      archivedAt: null,
      place: { status: "PUBLISHED", archivedAt: null },
    },
    select: {
      id: true, productType: true, category: true,
      placements: { where: { key: "BIRTHDAY" }, select: { status: true } },
    },
    orderBy: { createdAt: "asc" },
  });
  const plan: BackfillPlan = { approve: [], create: [], skippedWithdrawn: [], warnings: [] };
  for (const offer of offers) {
    const status = offer.placements[0]?.status;
    if (status === "APPROVED") continue;
    if (status === "REJECTED") { plan.skippedWithdrawn.push(offer.id); continue; }
    (status === "REQUESTED" ? plan.approve : plan.create).push(offer.id);
    if (offer.productType === "PARTY_SERVICE" && !offer.category) {
      plan.warnings.push(`${offer.id}: PARTY_SERVICE without category stays out of the catalogue`);
    }
  }
  return plan;
}

export async function applyBirthdayPlacementBackfill(db: PrismaClient, plan: BackfillPlan, runId: string) {
  let changed = 0;
  for (const offerId of [...plan.approve, ...plan.create]) {
    await db.$transaction(async (tx) => {
      const now = new Date();
      const existing = await tx.offerPlacement.findUnique({
        where: { offerId_key: { offerId, key: "BIRTHDAY" } },
        select: { status: true },
      });
      if (existing?.status === "APPROVED" || existing?.status === "REJECTED") return;
      if (existing) {
        await tx.offerPlacement.update({
          where: { offerId_key: { offerId, key: "BIRTHDAY" } },
          data: { status: "APPROVED", reviewedAt: now, reviewedById: null },
        });
      } else {
        await tx.offerPlacement.create({
          data: { offerId, key: "BIRTHDAY", status: "APPROVED", reviewedAt: now },
        });
      }
      await tx.adminAuditLog.create({
        data: {
          actorId: null, actorRole: "SYSTEM_SCRIPT", action: "offer.placement_approved",
          entityType: "Offer", entityId: offerId,
          before: { key: "BIRTHDAY", status: existing?.status ?? null },
          after: { key: "BIRTHDAY", status: "APPROVED" },
          metadata: { source: "scripts/release/backfill-birthday-placements", runId },
        },
      });
      changed++;
    });
  }
  return changed;
}

async function main() {
  const apply = process.argv.includes("--apply");
  const appEnv = (process.env.APP_ENV ?? "").trim().toLowerCase();
  if (apply && (appEnv === "production" || appEnv === "prod") && !process.argv.includes("--prod-approved")) {
    console.error("Refusing to write PROD without --prod-approved (owner approval).");
    process.exit(2);
  }
  const db = new PrismaClient();
  try {
    const plan = await planBirthdayPlacementBackfill(db);
    console.log(JSON.stringify({
      mode: apply ? "apply" : "dry-run",
      approve: plan.approve.length, create: plan.create.length,
      skippedWithdrawn: plan.skippedWithdrawn.length, warnings: plan.warnings,
      offerIds: { approve: plan.approve, create: plan.create },
    }, null, 2));
    if (apply) {
      const changed = await applyBirthdayPlacementBackfill(db, plan, randomUUID());
      console.log(`changed: ${changed}`);
    }
  } finally {
    await db.$disconnect();
  }
}

if (process.argv[1]?.endsWith("backfill-birthday-placements.ts")) void main();
