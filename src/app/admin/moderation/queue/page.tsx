import prisma from "@/lib/prisma";
import { MODERATION_PENDING_EVENT_WHERE } from "@/lib/admin/queuePredicates";
import { moderatedPublicReviewWhere } from "@/lib/admin/getReviewsPendingCount";
import { describeContentColumns } from "@/lib/offers/offerPublishedEditGate";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { formatDistanceToNow } from "date-fns";
import { ru } from "date-fns/locale";
import { getPlaceDetailHref } from "@/lib/admin/placeDetailNavigation";
import { ModerationQueueTable, type ModerationQueueTableItem } from "./_components/ModerationQueueTable";

const QUEUE_RETURN = "/admin/moderation/queue";
const REVIEWS_HREF = "/admin/moderation/reviews";

interface QueueItem extends ModerationQueueTableItem {
  submittedAt: Date;
}

const ago = (date: Date) => formatDistanceToNow(date, { addSuffix: true, locale: ru });

async function getOfferRevisionItems(): Promise<QueueItem[]> {
  const revisions = await prisma.offerRevision.findMany({
    where: { status: "PENDING" },
    select: {
      id: true,
      changedFields: true,
      createdAt: true,
      offer: { select: { title: true, place: { select: { city: { select: { name: true } } } } } },
      author: { select: { email: true, displayName: true } },
    },
  });
  return revisions.map((revision) => ({
    id: revision.id,
    moderationId: revision.id,
    kind: "OFFER_UPDATE",
    title: revision.offer.title,
    text: `Изменено: ${describeContentColumns(revision.changedFields)}`,
    cityName: revision.offer.place?.city?.name ?? null,
    businessName: revision.author?.displayName ?? revision.author?.email ?? "—",
    submittedAt: revision.createdAt,
    submittedAtLabel: ago(revision.createdAt),
    reviewHref: `/admin/content/offers/revisions/${revision.id}`,
  }));
}

/** Новые публичные отзывы и отзывы о местах из прежней таблицы. */
async function getReviewItems(): Promise<QueueItem[]> {
  const [reviews, placeReviews] = await Promise.all([
    prisma.feedbackReview.findMany({
      where: { ...moderatedPublicReviewWhere, status: "PENDING" },
      select: {
        id: true, text: true, rating: true, createdAt: true, updatedAt: true, publicTargetType: true,
        reaction: { select: { targetId: true } },
      },
    }),
    prisma.placeReview.findMany({
      where: { status: "PENDING" },
      select: { id: true, text: true, rating: true, authorName: true, createdAt: true, place: { select: { title: true } } },
    }),
  ]);

  const ids = reviews.map((review) => review.reaction.targetId);
  const query = { where: { id: { in: ids } }, select: { id: true, title: true } } as const;
  const targets = ids.length
    ? (await Promise.all([prisma.activity.findMany(query), prisma.place.findMany(query), prisma.offer.findMany(query)])).flat()
    : [];
  const titles = new Map(targets.map((target) => [target.id, target.title]));
  const quote = (rating: number | null, text: string | null) => [rating ? `★ ${rating}` : null, text].filter(Boolean).join(" · ");

  return [
    ...reviews.map((review): QueueItem => ({
      id: review.id,
      moderationId: review.id,
      kind: "REVIEW",
      version: review.updatedAt.toISOString(),
      title: titles.get(review.reaction.targetId) ?? "Публикация недоступна",
      text: quote(review.rating, review.text),
      cityName: null,
      businessName: "Отзыв посетителя",
      submittedAt: review.createdAt,
      submittedAtLabel: ago(review.createdAt),
      reviewHref: REVIEWS_HREF,
    })),
    ...placeReviews.map((review): QueueItem => ({
      id: review.id,
      moderationId: review.id,
      kind: "PLACE_REVIEW",
      title: review.place.title,
      text: quote(review.rating, review.text),
      cityName: null,
      businessName: review.authorName,
      submittedAt: review.createdAt,
      submittedAtLabel: ago(review.createdAt),
      reviewHref: REVIEWS_HREF,
    })),
  ];
}

async function getQueueItems(): Promise<QueueItem[]> {
  const [pendingPlaces, pendingRevisions, pendingEvents, pendingOffers, offerRevisionItems, reviewItems] =
    await Promise.all([
      prisma.place.findMany({
        where: { status: "PENDING" },
        select: {
          id: true,
          title: true,
          createdAt: true,
          city: { select: { name: true } },
          createdBy: {
            select: {
              business: { select: { name: true } },
              email: true,
            },
          },
        },
        orderBy: { createdAt: "asc" },
      }),
      prisma.placeRevision.findMany({
        where: { status: "PENDING" },
        select: {
          id: true,
          title: true,
          submittedAt: true,
          place: {
            select: {
              id: true,
              city: { select: { name: true } },
              createdBy: {
                select: {
                  business: { select: { name: true } },
                  email: true,
                },
              },
            },
          },
        },
        orderBy: { submittedAt: "asc" },
      }),
      prisma.activity.findMany({
        where: MODERATION_PENDING_EVENT_WHERE,
        select: {
          id: true,
          title: true,
          createdAt: true,
          cityId: true,
          place: {
            select: {
              city: { select: { name: true } },
            },
          },
          owner: {
            select: {
              business: { select: { name: true } },
              email: true,
            },
          },
        },
        orderBy: { createdAt: "asc" },
      }),
      prisma.offer.findMany({
        where: { status: "PENDING" },
        select: {
          id: true,
          title: true,
          createdAt: true,
          ownerBusiness: { select: { name: true } },
          place: {
            select: {
              city: { select: { name: true } },
              createdBy: {
                select: {
                  business: { select: { name: true } },
                  email: true,
                },
              },
            },
          },
        },
        orderBy: { createdAt: "asc" },
      }),
      getOfferRevisionItems(),
      getReviewItems(),
    ]);

  const eventCityIds = [
    ...new Set(
      pendingEvents.map((e) => e.cityId).filter((id): id is string => Boolean(id)),
    ),
  ];
  const eventCities =
    eventCityIds.length > 0
      ? await prisma.city.findMany({
          where: { id: { in: eventCityIds } },
          select: { id: true, name: true },
        })
      : [];
  const eventCityNameById = new Map(eventCities.map((c) => [c.id, c.name]));

  const eventItems: QueueItem[] = pendingEvents.map((ev) => ({
    id: ev.id,
    moderationId: ev.id,
    kind: "EVENT" as const,
    title: ev.title,
    cityName:
      ev.place?.city?.name ??
      (ev.cityId ? eventCityNameById.get(ev.cityId) ?? null : null),
    businessName: ev.owner?.business?.name || ev.owner?.email || "—",
    submittedAt: ev.createdAt,
    submittedAtLabel: formatDistanceToNow(ev.createdAt, { addSuffix: true, locale: ru }),
    reviewHref: `/editor/event/${ev.id}/edit?returnTo=${encodeURIComponent(QUEUE_RETURN)}`,
  }));

  const offerItems: QueueItem[] = pendingOffers.map((offer) => ({
    id: offer.id,
    moderationId: offer.id,
    kind: "OFFER",
    title: offer.title,
    cityName: offer.place?.city?.name ?? null,
    businessName:
      offer.place?.createdBy.business?.name || offer.place?.createdBy.email || offer.ownerBusiness?.name || "—",
    submittedAt: offer.createdAt,
    submittedAtLabel: formatDistanceToNow(offer.createdAt, { addSuffix: true, locale: ru }),
    reviewHref: `/editor/offer/${offer.id}/edit?returnTo=${encodeURIComponent(QUEUE_RETURN)}`,
  }));

  const placeItems: QueueItem[] = pendingPlaces.map((place) => ({
    id: place.id,
    moderationId: place.id,
    kind: "PLACE",
    title: place.title,
    cityName: place.city?.name || null,
    businessName: place.createdBy.business?.name || place.createdBy.email,
    submittedAt: place.createdAt,
    submittedAtLabel: formatDistanceToNow(place.createdAt, { addSuffix: true, locale: ru }),
    reviewHref: getPlaceDetailHref(place.id, QUEUE_RETURN),
  }));

  const revisionItems: QueueItem[] = pendingRevisions.map((revision) => ({
    id: revision.place.id,
    moderationId: revision.id,
    kind: "PLACE_UPDATE",
    title: revision.title || "Без названия",
    cityName: revision.place.city?.name || null,
    businessName:
      revision.place.createdBy.business?.name || revision.place.createdBy.email,
    submittedAt: revision.submittedAt || new Date(),
    submittedAtLabel: formatDistanceToNow(revision.submittedAt || new Date(), { addSuffix: true, locale: ru }),
    reviewHref: `${getPlaceDetailHref(revision.place.id, QUEUE_RETURN)}&mode=revision`,
  }));

  const items = [
    ...placeItems,
    ...revisionItems,
    ...eventItems,
    ...offerItems,
    ...offerRevisionItems,
    ...reviewItems,
  ];
  items.sort((a, b) => a.submittedAt.getTime() - b.submittedAt.getTime());
  return items;
}

export default async function ModerationQueuePage() {
  const items = await getQueueItems();

  return (
    <div className="p-4 sm:p-6 space-y-6">
      <AdminPageHeader title="Очередь модерации" subtitle={`Ждут решения: ${items.length}`} />

      <ModerationQueueTable items={items} />
    </div>
  );
}
