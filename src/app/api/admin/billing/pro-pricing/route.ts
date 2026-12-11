import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import { InvalidFinancialAmountError } from "@/lib/billing/money";
import { changeProPrice, ProPricingError, proPriceChangeSchema } from "@/server/services/billing/adminProPricing.service";

/** Next standalone can construct nextUrl using the internal listening host.
 * Use the HTTP Host and Next's request protocol; never trust forwarded-host
 * supplied by a caller. The ingress must preserve Host and the public scheme.
 */
function requestOrigin(request: NextRequest): string | null {
  const host = request.headers.get("host") ?? request.nextUrl.host;
  if (!/^(?:[a-z0-9.-]+|\[[0-9a-f:]+\])(?::[0-9]{1,5})?$/i.test(host)) return null;
  if (request.nextUrl.protocol !== "http:" && request.nextUrl.protocol !== "https:") return null;
  try {
    return new URL(`${request.nextUrl.protocol}//${host}`).origin;
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  // Cookie-authenticated money mutations must originate on the exact same origin.
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  if (!origin || origin !== requestOrigin(request) || (site !== null && site !== "same-origin")) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const contentType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    return NextResponse.json({ error: "UNSUPPORTED_MEDIA_TYPE" }, { status: 415 });
  }
  const parsed = proPriceChangeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "INVALID_PRICE" }, { status: 400 });
  try {
    return NextResponse.json(await changeProPrice(parsed.data, user.id));
  } catch (error) {
    if (error instanceof InvalidFinancialAmountError) return NextResponse.json({ error: "INVALID_PRICE" }, { status: 400 });
    if (error instanceof ProPricingError) {
      const status = { FORBIDDEN: 403, NOT_FOUND: 404, CONFLICT: 409, INVALID_PRICE: 400 }[error.code];
      return NextResponse.json({ error: error.code }, { status });
    }
    throw error;
  }
}
