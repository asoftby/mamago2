import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthCookieOptions } from "@/lib/auth/cookie";
import { getCurrentUser } from "@/lib/auth/server";
import { buildBookingLinkQuery } from "@/lib/business/bookingLinkQuery";
import { buildSurfaceRedirectDestination } from "@/lib/routing/surface";
import {
  ACTIVE_BUSINESS_COOKIE_MAX_AGE_SECONDS,
  ACTIVE_BUSINESS_COOKIE_NAME,
} from "@/server/business/activeBusinessCookie";
import { getMyBusiness } from "@/server/business/getMyBusiness";
import { listCabinetBusinesses } from "@/server/permissions/business-permissions";

const schema = z.object({ businessId: z.string().min(1).max(128) }).strict();

const requestHost = (request: NextRequest) =>
  request.headers.get("x-forwarded-host") ?? request.headers.get("host");

/** Same scope as the session cookie: the editor opens on another subdomain. */
function rememberCompany(request: NextRequest, response: NextResponse, businessId: string) {
  response.cookies.set(ACTIVE_BUSINESS_COOKIE_NAME, businessId, {
    ...getAuthCookieOptions(requestHost(request) ?? undefined),
    maxAge: ACTIVE_BUSINESS_COOKIE_MAX_AGE_SECONDS,
  });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

/** Переключить компанию в кабинете. */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Требуется вход" }, { status: 401 });
  const body = schema.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Не указана компания" }, { status: 400 });
  const companies = await listCabinetBusinesses(user.id);
  if (!companies.some((company) => company.id === body.data.businessId)) {
    return NextResponse.json({ error: "Компания недоступна" }, { status: 404 });
  }
  return rememberCompany(request, NextResponse.json({ ok: true }), body.data.businessId);
}

/**
 * Ссылка на заявку другой компании пользователя: открыть её компанию и вернуться к заявке.
 * Страница не может поставить cookie сама, поэтому переход идёт через этот адрес.
 */
export async function GET(request: NextRequest) {
  const query = buildBookingLinkQuery(Object.fromEntries(request.nextUrl.searchParams));
  // Location без request.url: за обратным прокси там внутренний адрес сервера.
  const response = new NextResponse(null, { status: 303, headers: {
    "Cache-Control": "private, no-store",
    Location: buildSurfaceRedirectDestination({
      targetSurface: "business",
      targetPath: `/bookings?${query}`,
      currentHost: requestHost(request),
      currentProtocol: request.headers.get("x-forwarded-proto"),
    }),
  } });
  const bookingId = query.get("request") ?? query.get("id");
  const user = await getCurrentUser();
  const business = user && bookingId ? await getMyBusiness(user.id, bookingId) : null;
  return business?.operationalStatus === "ACTIVE" ? rememberCompany(request, response, business.id) : response;
}
