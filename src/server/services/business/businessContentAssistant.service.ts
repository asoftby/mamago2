import "server-only";
import prisma from "@/lib/prisma";
import {
  CONTENT_ASSISTANT_BATCH,
  CONTENT_ISSUES,
  type ContentIssue,
  type ContentRecommendation,
} from "@/lib/business/contentAssistant";

export type BusinessContentAssistantSnapshot = {
  recommendations: ContentRecommendation[];
  hasMore: boolean;
};

export async function getBusinessContentAssistant(businessId: string, now = new Date()): Promise<BusinessContentAssistantSnapshot> {
  const take = CONTENT_ASSISTANT_BATCH + 1;
  // The transactional PostgreSQL projection includes complete publications but
  // the composite index seeks directly to incomplete, still-eligible rows.
  // Exactly two bounded reads; no HTML, source publications or session scans.
  const read = (kind: "PLACE" | "EVENT") => prisma.businessContentAssistantCandidate.findMany({
    where: { businessId, kind, hasIssues: true, eligibleThrough: { gte: now } },
    orderBy: [{ eligibleThrough: "asc" }, { publicationId: "asc" }],
    take,
    select: { publicationId: true, title: true, issues: true },
  });
  const [places, events] = await Promise.all([read("PLACE"), read("EVENT")]);
  const toRecommendations = (rows: typeof places, kind: "place" | "event"): ContentRecommendation[] =>
    rows.slice(0, CONTENT_ASSISTANT_BATCH).map(({ publicationId, title, issues }) => ({
      kind, id: publicationId, title,
      issues: issues.filter((issue): issue is ContentIssue => Object.hasOwn(CONTENT_ISSUES, issue)),
    }));

  return {
    recommendations: [...toRecommendations(places, "place"), ...toRecommendations(events, "event")],
    hasMore: places.length >= take || events.length >= take,
  };
}
