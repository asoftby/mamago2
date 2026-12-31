import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/security/rateLimit";
import { getTrustedClientIp } from "@/lib/security/clientIp";
import { publicReadRateLimit } from "@/lib/security/publicReadRateLimit";
import { previewPartyOfferAvailability, previewPartyOffersAvailability } from "@/server/birthday/partyAvailabilityPreview.service";
import { PARTY_PREVIEW_BATCH_SIZE } from "@/lib/birthday/partyAvailability";

export const runtime = "nodejs";
const offerIdSchema = z.string().min(1).max(128);
const schema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  timeFrom: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  timeTo: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  childrenCount: z.coerce.number().int().min(0).max(500),
  adultsCount: z.coerce.number().int().min(0).max(500),
});
export async function GET(request: NextRequest) {
  const limit = await checkRateLimit(...publicReadRateLimit("party_preview", getTrustedClientIp(request)));
  if (!limit.allowed) return NextResponse.json({ error: "Слишком много запросов" }, { status: 429 });
  const params = request.nextUrl.searchParams;
  const batch = params.has("offerIds");
  const ids = z.array(offerIdSchema).min(1).max(batch ? PARTY_PREVIEW_BATCH_SIZE : 1)
    .safeParse(params.getAll(batch ? "offerIds" : "offerId"));
  const parsed = schema.safeParse(Object.fromEntries(params));
  if (!ids.success || !parsed.success || (batch && params.has("offerId")))
    return NextResponse.json({ error: "Некорректные параметры" }, { status: 422 });
  const input = parsed.data;
  const date = new Date(input.date + "T00:00:00.000Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== input.date ||
      input.timeFrom >= input.timeTo || input.childrenCount + input.adultsCount < 1)
    return NextResponse.json({ error: "Некорректная дата или интервал" }, { status: 422 });
  try {
    const result = batch
      ? { availabilityByOffer: await previewPartyOffersAvailability({ ...input, offerIds: ids.data }) }
      : await previewPartyOfferAvailability({ ...input, offerId: ids.data[0] });
    return NextResponse.json({ ...result, finalConfirmationRequired: true },
      { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ ...(batch
      ? { availabilityByOffer: Object.fromEntries(ids.data.map(id => [id, "UNKNOWN"])) }
      : { availability: "UNKNOWN" }), finalConfirmationRequired: true },
      { headers: { "Cache-Control": "private, no-store" } });
  }
}
