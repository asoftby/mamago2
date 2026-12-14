import "server-only";
import { prisma } from "@/lib/prisma";
import { findCityBySlug } from "@/server/geo/findCityBySlug";
import { buildKudaDiscoveryWhere } from "@/server/discovery/kudaDiscoveryFeed";
import { loadHomeContext } from "./homeContext";
import { loadPersonalFamilyPicks } from "./load";
import { recordRecommendationRun } from "../RecommendationTraceService";
import { withImageDimensions } from "@/server/media/loadImageDimensionsByUrl";
import type { FamilyPicksProfile } from "./profile";
import type { HomeFamilyContext } from "@/features/city-home/lib/familyHome";
import type { PersonalFamilySelection } from "./select";

export async function deliverHomeFamilyPicks(input: {
  userId: string; citySlug: string; profile: FamilyPicksProfile; context: HomeFamilyContext;
  selection: PersonalFamilySelection; ageRanges?: string[]; dismissedIds: string[]; sessionId: string | null; signal?: AbortSignal;
}) {
  const result = await loadPersonalFamilyPicks({ userId: input.userId, citySlug: input.citySlug,
    selection: input.selection, manualAgeRanges: input.ageRanges, serverProfile: input.profile, excludeActivityIds: input.dismissedIds });
  // Reuse the recommendation candidate pool when available. Only if it is
  // empty, check the canonical public catalog once (not another client request).
  // A missing personal match is not proof that the public catalog is empty.
  let hasCatalogEvents = result.candidateCount > 0 || result.items.length > 0;
  if (!hasCatalogEvents) {
    const city = await findCityBySlug(input.citySlug);
    if (city) {
      const { where } = await buildKudaDiscoveryWhere(city.id, input.citySlug, {
        eventFilters: { dateRange: null, free: false, districtId: null, metroId: null, adultOnly: false },
      });
      hasCatalogEvents = Boolean(await prisma.activity.findFirst({ where, select: { id: true } }));
    }
  }
  const hydrated = await withImageDimensions(result.items, item => item.imageUrl);
  const fresh = await loadHomeContext(input.userId, undefined, { includeSelectionPreference: false });
  if (fresh.context.signature !== input.context.signature) throw new Error("profile_changed");
  if (input.signal?.aborted) throw new Error("delivery_aborted");
  const trace = hydrated.length ? await recordRecommendationRun({
    userId: input.userId, sessionId: input.sessionId, surface: "HOME", citySlug: input.citySlug,
    targetDateFrom: result.window.dateFrom, targetDateTo: result.window.dateTo,
    algorithmVersion: result.policyVersion, candidateCount: result.candidateCount,
    decisionContext: {
      intent: "family_picks", actor: { kind: "user", id: input.userId },
      subjects: input.profile.children.filter(child => input.selection.mode === "ALL_FAMILY"
        || (input.selection.mode === "CHILD" && child.id === input.selection.selectedChildId)
        || (input.selection.mode === "PERSONAS" && input.selection.selectedChildIds.includes(child.id)))
        .map(child => ({ kind: "child", refId: child.id, source: "profile" })),
      constraints: { policy: { value: result.policyVersion, source: "derived" }, selection: { value: input.selection, source: "manual" },
        ...(input.selection.mode === "DISCOVERY" && (input.ageRanges?.length ?? 0) === 0
          ? { profileInterestScope: { value: "family", source: "derived" as const } } : {}),
        sharedAlgorithm: { value: result.sharedAlgorithmVersion, source: "derived" } },
    },
    items: hydrated.map(item => {
      const selection = input.selection;
      const matchedIntent = selection.mode === "CHILD"
        ? item.matchedChildIds.includes(selection.selectedChildId)
        : selection.mode === "PERSONAS"
          ? item.matchedChildIds.some(id => selection.selectedChildIds.includes(id))
          : selection.mode === "DISCOVERY" && (input.ageRanges?.length ?? 0) > 0
            ? false : item.matchedChildIds.length > 0;
      return { entityType: "EVENT", entityId: item.id, position: item.position, score: item.score,
        reasonCodes: [
          ...(matchedIntent ? [item.allChildrenMatch ? "AGE_MATCH_ALL" : "AGE_MATCH"] : []),
          ...(item.interestBoost > 0 ? ["INTEREST_MATCH"] : []),
        ],
        scoreBreakdown: { sharedScore: item.score, interestBoost: item.interestBoost, startsAt: item.startsAt } };
    }),
  }) : null;
  return { ...result, hasCatalogEvents, context: input.context, runId: trace?.runId ?? null,
    items: hydrated.map(({ interestBoost, ...item }) => {
      void interestBoost; // Internal trace signal; never serialize it to the browser.
      return { ...item, exposureId: trace?.exposureIdByEntityKey.get(`EVENT:${item.id}`) ?? null };
    }) };
}
export type HomeFamilyDelivery = Awaited<ReturnType<typeof deliverHomeFamilyPicks>>;
