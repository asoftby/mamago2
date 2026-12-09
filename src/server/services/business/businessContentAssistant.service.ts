import "server-only";

import prisma from "@/lib/prisma";
import {
  CONTENT_ASSISTANT_BATCH,
  getEventContentIssues,
  getPlaceContentIssues,
  type ContentRecommendation,
} from "@/lib/business/contentAssistant";
import { getActivityNotExpiredForPublicWhere } from "@/server/public/publicContentVisibility";

// Use one validator for all text (including legacy HTML). A SQL prefilter
// based on a list of empty strings can hide incomplete publications.
const SCAN_PAGE = 64;

async function collectRecommendations<T extends { id: string }>(
  fetchPage: (after: string | undefined) => Promise<T[]>,
  evaluate: (row: T) => ContentRecommendation,
): Promise<ContentRecommendation[]> {
  const found: ContentRecommendation[] = [];
  let after: string | undefined;
  while (found.length <= CONTENT_ASSISTANT_BATCH) {
    const rows = await fetchPage(after);
    for (const row of rows) {
      const item = evaluate(row);
      if (item.issues.length) found.push(item);
      if (found.length > CONTENT_ASSISTANT_BATCH) return found;
    }
    if (rows.length < SCAN_PAGE) break;
    after = rows[rows.length - 1].id;
  }
  return found;
}

const placeFields = {
  description: true,
  agePolicy: true,
  ageTags: true,
  images: { where: { kind: "GALLERY" as const }, take: 1, select: { id: true } },
  openingHoursId: true,
  phone: true,
  phone2: true,
  phone3: true,
  website: true,
  instagramHandle: true,
  instagramUrl: true,
} as const;

export type BusinessContentAssistantSnapshot = {
  recommendations: ContentRecommendation[];
  hasMore: boolean;
};

export async function getBusinessContentAssistant(businessId: string, now = new Date()): Promise<BusinessContentAssistantSnapshot> {
  // Keyset pagination, scoped to this business and eligible publications.
  // Stop as soon as the display limit plus one actual recommendation is found.
  // Complete publications never consume a recommendation slot.
  const [places, events] = await Promise.all([
    collectRecommendations(
      (after) => prisma.place.findMany({
        where: {
          ownerBusinessId: businessId,
          archivedAt: null,
          status: "PUBLISHED",
          ...(after ? { id: { gt: after } } : {}),
          revisions: { none: { status: { in: ["PENDING", "NEEDS_REVISION"] } } },
        },
        orderBy: { id: "asc" },
        take: SCAN_PAGE,
        select: {
          id: true, title: true, ...placeFields,
          revisions: {
            where: { status: "DRAFT" },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: 1,
            select: placeFields,
          },
        },
      }),
      ({ id, title, revisions, ...place }) => ({
        kind: "place", id, title,
        issues: getPlaceContentIssues(revisions[0]
          ? { ...revisions[0], openingHoursId: revisions[0].openingHoursId ?? place.openingHoursId }
          : place),
      }),
    ),
    collectRecommendations(
      (after) => prisma.activity.findMany({
        where: {
          businessId,
          type: "EVENT",
          status: "PUBLISHED",
          ...(after ? { id: { gt: after } } : {}),
          AND: [getActivityNotExpiredForPublicWhere(now)],
        },
        orderBy: { id: "asc" },
        take: SCAN_PAGE,
        select: {
          id: true, title: true, description: true, agePolicy: true, ageTags: true,
          ageMinMonths: true, ageMaxMonths: true, ageLabel: true,
          coverImageId: true, coverImageUrl: true,
        },
      }),
      ({ id, title, ...event }) => ({
        kind: "event", id, title, issues: getEventContentIssues(event),
      }),
    ),
  ]);

  return {
    recommendations: [...places.slice(0, CONTENT_ASSISTANT_BATCH), ...events.slice(0, CONTENT_ASSISTANT_BATCH)],
    hasMore: places.length > CONTENT_ASSISTANT_BATCH || events.length > CONTENT_ASSISTANT_BATCH,
  };
}
