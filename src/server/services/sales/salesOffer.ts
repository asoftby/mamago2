import "server-only";

import { offerChannels, offerLetter, type OfferFacts } from "@/features/sales/offer";
import type { ClientRef } from "@/features/sales/model";
import { getCanonicalPublicAppUrl } from "@/lib/config/publicAppUrl";
import { prismaBase as prisma } from "@/lib/prisma";
import { buildArticlePublicPath, buildCityPublicPath } from "@/lib/routing/cityPaths";
import { listPendingClaims } from "@/server/services/placeClaim.service";
import { INVITE_PARAM, inviteToken } from "./placeInvite";
import { loadOfferRow, type SalesClient } from "./salesQueries";

/** Everything the offer block of a client card shows. */
export async function loadSalesOffer(ref: ClientRef, client: Pick<SalesClient, "people" | "name">, now = new Date()) {
  const row = await loadOfferRow(ref, now);
  if (!row) return null;
  const registered = ref.kind === "business";
  const base = getCanonicalPublicAppUrl().replace(/\/+$/, "");
  const [place, article, claims] = await Promise.all([
    row.placeId ? prisma.place.findFirst({
      where: { id: row.placeId, ownerBusinessId: null },
      select: {
        id: true, slug: true, status: true, archivedAt: true, cityId: true, primaryCategoryId: true,
        city: { select: { slug: true } }, salesState: { select: { openedAt: true } },
      },
    }) : null,
    row.article ? prisma.article.findUnique({
      where: { id: row.article.id }, select: { id: true, slug: true, title: true, geoScope: true, city: { select: { slug: true } } },
    }) : null,
    row.status === "claim" ? listPendingClaims(registered ? { businessId: ref.id } : { placeId: row.placeId! }) : [],
  ]);
  const path = place && place.status === "PUBLISHED" && !place.archivedAt && place.city?.slug
    ? buildCityPublicPath({ citySlug: place.city.slug, type: "place", slug: place.slug ?? place.id }) : null;
  const similar = place?.cityId && place.primaryCategoryId ? await prisma.place.count({
    where: {
      cityId: place.cityId, primaryCategoryId: place.primaryCategoryId, status: "PUBLISHED", archivedAt: null,
      ownerBusiness: { is: { operationalStatus: "ACTIVE", verificationStatus: "APPROVED" } },
    },
  }) : 0;
  const writes = row.status === "need" || row.status === "wait" || row.status === "own" || row.status === "talk";
  const page = path && place ? {
    url: `${base}${path}`, claimUrl: writes ? `${base}${path}?${INVITE_PARAM}=${await inviteToken(place.id)}` : `${base}${path}`,
  } : null;
  const facts: OfferFacts = {
    name: client.name, registered, page, events: row.events, similar,
    article: article?.slug ? {
      title: article.title,
      url: `${base}${buildArticlePublicPath({ slug: article.slug, geoScope: article.geoScope, citySlug: article.city?.slug ?? null })}`,
    } : null,
  };
  return {
    status: row.status, reason: row.reason, article: row.article && { ...row.article, url: facts.article?.url ?? null },
    letter: writes ? offerLetter(facts) : null, channels: offerChannels(client.people),
    remindAt: row.remindAt, lastContactAt: row.lastContactAt,
    page: path && `${base}${path}`, events: row.events, similar, openedAt: place?.salesState?.openedAt?.toISOString() ?? null, claims,
  };
}
export type SalesOffer = NonNullable<Awaited<ReturnType<typeof loadSalesOffer>>>;
