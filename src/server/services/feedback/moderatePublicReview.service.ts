import { offerPublicCitySlug } from "@/lib/offers/offerPublicCity";
import "server-only";
import { prisma } from "@/lib/prisma";
import { isReviewTargetType } from "@/lib/feedback/reviewTarget";
import { publicActivityPath, resolveCanonicalCitySlugForEvent } from "@/lib/business/eventPublicLink";
import { getOfferPublicPath } from "@/lib/offers/offerPublicUrl";
import { buildCityPublicPath } from "@/lib/routing/cityPaths";

export async function moderatePublicReview(id: string, input: { moderatorId: string; version: string } & ({ action: "publish" } | { action: "reject"; reason: string })) {
  const published = input.action === "publish";
  const reason = input.action === "reject" ? input.reason : null;
    return await prisma.$transaction(async tx => {
      const row = await tx.feedbackReview.findUnique({ where: { id }, select: { publicTargetType: true, publicTargetId: true, reaction: { select: { userId: true } } } });
      if (!row?.reaction.userId || !row.publicTargetId || !isReviewTargetType(row.publicTargetType)) return false;
      const result = await tx.feedbackReview.updateMany({
        where: { id, updatedAt: new Date(input.version), status: input.action === "publish" ? "PENDING" : { in: ["PENDING", "PUBLISHED"] }, publicationConsentAt: { not: null }, phoneVerifiedAt: { not: null }, rating: { gte: 1, lte: 5 } },
        data: { status: published ? "PUBLISHED" : "REJECTED", moderatedById: input.moderatorId, moderatedAt: new Date(), rejectionReason: reason },
      });
      if (result.count !== 1) return false;
      let href: string | null = null;
      let title = "";
      let exists = false;
      if (row.publicTargetType === "EVENT") {
        const target = await tx.activity.findUnique({ where: { id: row.publicTargetId }, select: { title: true, slug: true, cityId: true, place: { select: { city: { select: { slug: true } } } }, venue: { select: { cityId: true } } } });
        title = target?.title ?? "";
        exists = Boolean(target);
        if (target) {
          const [city, venueCity] = await Promise.all([target.cityId ? tx.city.findUnique({ where: { id: target.cityId }, select: { slug: true } }) : null, target.venue?.cityId ? tx.city.findUnique({ where: { id: target.venue.cityId }, select: { slug: true } }) : null]);
          href = publicActivityPath(row.publicTargetId, resolveCanonicalCitySlugForEvent({ activityCitySlug: city?.slug, placeCitySlug: target.place?.city?.slug, venueCitySlug: venueCity?.slug }), target.slug);
        }
      } else if (row.publicTargetType === "PLACE") {
        const target = await tx.place.findUnique({ where: { id: row.publicTargetId }, select: { title: true, slug: true, city: { select: { slug: true } } } });
        title = target?.title ?? "";
        exists = Boolean(target);
        if (target?.city?.slug) href = buildCityPublicPath({ citySlug: target.city.slug, type: "place", slug: target.slug ?? row.publicTargetId });
      } else {
        const target = await tx.offer.findUnique({ where: { id: row.publicTargetId }, select: { title: true, slug: true, productType: true, classFormat: true, place: { select: { city: { select: { slug: true } } } } } });
        title = target?.title ?? "";
        exists = Boolean(target);
        const citySlug = target ? offerPublicCitySlug(target) : null;
        if (target?.slug && citySlug) href = getOfferPublicPath({ slug: target.slug }, citySlug);
      }
      if (published && !exists) throw new Error("Review target no longer exists");
      if (!published && row.publicTargetType !== "PLACE") href = "/me/plan";
      // Atomic in-app notification: a retried/stale moderation cannot duplicate it.
      await tx.notification.create({ data: {
        userId: row.reaction.userId, audience: "USER", type: "SYSTEM",
        title: published ? "Ваш отзыв опубликован" : "Ваш отзыв отклонён",
        body: `${title ? `«${title}». ` : ""}${published ? "Спасибо, что поделились впечатлениями." : `Причина: ${reason}`}`,
        actionMode: href ? "PAGE" : "MODAL", actionUrl: href, ctaAction: href, ctaLabel: href ? "Посмотреть" : null,
        entityType: row.publicTargetType, entityId: row.publicTargetId,
        metadata: { kind: "PUBLIC_REVIEW_MODERATION", reviewId: id },
      } });
      return true;
    });
}
