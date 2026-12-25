import { isDeferredPublicFeatureEnabled } from "@/lib/config/publicReleaseScope";
import { NextRequest, NextResponse } from "next/server";
import { PartyCategory } from "@prisma/client";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/server";
import prisma from "@/lib/prisma";
import { checkRateLimit } from "@/lib/security/rateLimit";
import { findCandidatesForParty } from "@/server/birthday/partyOrderCandidates.service";
import { partyRouteError, privatePartyResponse } from "@/server/birthday/partyRouteResponses";

const querySchema = z.object({ category: z.nativeEnum(PartyCategory), itemId: z.string().min(1).max(64).optional() }).strict();

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isDeferredPublicFeatureEnabled("birthdayBuilder")) {
    return NextResponse.json(
      { error: "Not found" },
      { status: 404, headers: { "Cache-Control": "private, no-store" } },
    );
  }
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Требуется вход" }, { status: 401 });
    const limit = await checkRateLimit("birthday_candidates:" + user.id, 10, 60_000);
    if (!limit.allowed) return NextResponse.json({ error: "Слишком много запросов" }, { status: 429 });
    const input = querySchema.parse(Object.fromEntries(request.nextUrl.searchParams));
    const { id } = await params;
    const proposal = await findCandidatesForParty(user.id, id, input.category, [], input.itemId);
    // One bounded query (≤5 rows) so the parent sees names, not ids.
    const offers = proposal.candidates.length ? await prisma.offer.findMany({
      where: { id: { in: proposal.candidates.map((candidate) => candidate.offerId) } },
      select: { id: true, title: true, place: { select: { title: true } } },
    }) : [];
    const labels = new Map(offers.map((offer) => [offer.id, offer]));
    return privatePartyResponse({
      ...proposal,
      candidates: proposal.candidates.map((candidate) => ({
        ...candidate,
        title: labels.get(candidate.offerId)?.title ?? null,
        placeTitle: labels.get(candidate.offerId)?.place?.title ?? null,
      })),
    });
  } catch (error) {
    return partyRouteError(error);
  }
}
