import "server-only";

import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import {
  CONTENT_ASSISTANT_BATCH,
  getEventContentIssues,
  getPlaceContentIssues,
  type ContentRecommendation,
} from "@/lib/business/contentAssistant";
import { getActivityNotExpiredForPublicWhere } from "@/server/public/publicContentVisibility";

// Restrict database candidates to missing fields, so complete publications cannot
// crowd out incomplete ones. Select only fields needed by these rules.
const emptyDescription = { in: ["", "<p></p>", "<p><br></p>", "<p>&nbsp;</p>"] };
const missingAge = { agePolicy: "UNKNOWN" as const, ageTags: { isEmpty: true } };
const noContacts = {
  AND: [
    { OR: [{ phone: null }, { phone: "" }] },
    { OR: [{ phone2: null }, { phone2: "" }] },
    { OR: [{ phone3: null }, { phone3: "" }] },
    { OR: [{ website: null }, { website: "" }] },
    { OR: [{ instagramHandle: null }, { instagramHandle: "" }] },
    { OR: [{ instagramUrl: null }, { instagramUrl: "" }] },
  ],
};
const placeMissingExceptHours = [
  { description: null },
  { description: emptyDescription },
  { images: { none: { kind: "GALLERY" as const } } },
  noContacts,
  missingAge,
] satisfies Prisma.PlaceWhereInput[] & Prisma.PlaceRevisionWhereInput[];

const placeMissing = [...placeMissingExceptHours, { openingHoursId: null }];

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
  const take = CONTENT_ASSISTANT_BATCH + 1;
  const [places, events] = await Promise.all([
    prisma.place.findMany({
      where: {
        ownerBusinessId: businessId,
        archivedAt: null,
        status: "PUBLISHED",
        revisions: { none: { status: { in: ["PENDING", "NEEDS_REVISION"] } } },
        OR: [
          { revisions: { none: { status: "DRAFT" } }, AND: [{ OR: placeMissing }] },
          { revisions: { some: { status: "DRAFT", OR: placeMissingExceptHours } } },
          { openingHoursId: null, revisions: { some: { status: "DRAFT", openingHoursId: null } } },
        ],
      },
      orderBy: { id: "asc" },
      take,
      select: {
        id: true, title: true, ...placeFields,
        revisions: {
          where: { status: "DRAFT" },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: placeFields,
        },
      },
    }),
    prisma.activity.findMany({
      where: {
        businessId,
        type: "EVENT",
        status: "PUBLISHED",
        AND: [
          getActivityNotExpiredForPublicWhere(now),
          { OR: [
            { description: null },
            { description: emptyDescription },
            { coverImageId: null, OR: [{ coverImageUrl: null }, { coverImageUrl: "" }] },
            { ...missingAge, ageMinMonths: null, ageMaxMonths: null, OR: [{ ageLabel: null }, { ageLabel: "" }] },
          ] },
        ],
      },
      orderBy: { id: "asc" },
      take,
      select: {
        id: true, title: true, description: true, agePolicy: true, ageTags: true,
        ageMinMonths: true, ageMaxMonths: true, ageLabel: true,
        coverImageId: true, coverImageUrl: true,
      },
    }),
  ]);

  const recommendations: ContentRecommendation[] = [
    ...places.slice(0, CONTENT_ASSISTANT_BATCH).map(({ id, title, revisions, ...place }) => ({
      kind: "place" as const, id, title, issues: getPlaceContentIssues(revisions[0] ? { ...revisions[0], openingHoursId: revisions[0].openingHoursId ?? place.openingHoursId } : place),
    })),
    ...events.slice(0, CONTENT_ASSISTANT_BATCH).map(({ id, title, ...event }) => ({
      kind: "event" as const, id, title, issues: getEventContentIssues(event),
    })),
  ].filter((item) => item.issues.length > 0);

  return { recommendations, hasMore: places.length >= take || events.length >= take };
}
