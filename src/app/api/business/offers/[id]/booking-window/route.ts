import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth/server";
import { getMyBusiness } from "@/server/business/getMyBusiness";
import {
  PARTY_DEFAULT_HORIZON_DAYS,
  PARTY_DEFAULT_LEAD_TIME_HOURS,
  isPartyHorizonDays,
  isPartyLeadTimeHours,
} from "@/lib/offers/partyOrderWindow";

export const runtime = "nodejs";

const schema = z.object({
  leadTimeHours: z.number().int().refine(isPartyLeadTimeHours),
  horizonDays: z.number().int().refine(isPartyHorizonDays),
}).strict();

type Context = { params: Promise<{ id: string }> };

async function ownedOffer(id: string) {
  const user = await getCurrentUser();
  if (!user) return { error: NextResponse.json({ error: "Требуется вход" }, { status: 401 }) };
  const business = await getMyBusiness(user.id);
  if (!business || business.operationalStatus !== "ACTIVE")
    return { error: NextResponse.json({ error: "Бизнес недоступен" }, { status: 403 }) };
  const offer = await prisma.offer.findFirst({
    where: { id, place: { ownerBusinessId: business.id }, productType: { in: ["PARTY_SERVICE", "PARTY_PACKAGE"] } },
    select: { id: true, offerBooking: { select: { leadTimeHours: true, horizonDays: true } } },
  });
  if (!offer) return { error: NextResponse.json({ error: "Предложение не найдено" }, { status: 404 }) };
  return { offer };
}

/** Order window of a party offer: «не позже чем за» and horizon. Operational, not moderated content. */
export async function GET(_request: NextRequest, { params }: Context) {
  const { id } = await params;
  const found = await ownedOffer(id);
  if (found.error) return found.error;
  return NextResponse.json(
    { leadTimeHours: found.offer.offerBooking?.leadTimeHours ?? PARTY_DEFAULT_LEAD_TIME_HOURS, horizonDays: found.offer.offerBooking?.horizonDays ?? PARTY_DEFAULT_HORIZON_DAYS },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function PUT(request: NextRequest, { params }: Context) {
  const { id } = await params;
  const found = await ownedOffer(id);
  if (found.error) return found.error;
  let raw: unknown;
  try { raw = await request.json(); }
  catch { return NextResponse.json({ error: "Некорректный JSON" }, { status: 400 }); }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: "Недопустимый срок или горизонт" }, { status: 422 });
  await prisma.offerBooking.upsert({
    where: { offerId: id },
    create: { offerId: id, ...parsed.data },
    update: parsed.data,
  });
  return NextResponse.json(parsed.data, { headers: { "Cache-Control": "private, no-store" } });
}
