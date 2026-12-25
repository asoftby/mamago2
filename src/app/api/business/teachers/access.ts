import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import { getMyBusiness } from "@/server/business/getMyBusiness";
import { businessTeacherInputSchema } from "@/lib/offers/offerClassContent";

export const PRIVATE_HEADERS = { "Cache-Control": "private, no-store" };

export async function requireBusinessId(): Promise<{ businessId: string } | { error: NextResponse }> {
  const user = await getCurrentUser();
  if (!user) return { error: NextResponse.json({ error: "Требуется вход" }, { status: 401 }) };
  const business = await getMyBusiness(user.id);
  if (!business || business.operationalStatus !== "ACTIVE") {
    return { error: NextResponse.json({ error: "Бизнес недоступен" }, { status: 403 }) };
  }
  return { businessId: business.id };
}

export async function parseTeacher(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return { error: NextResponse.json({ error: "Некорректный JSON" }, { status: 400 }) };
  }
  const parsed = businessTeacherInputSchema.safeParse(body);
  if (!parsed.success) {
    return { error: NextResponse.json({ error: "Проверьте данные педагога", issues: parsed.error.flatten() }, { status: 422 }) };
  }
  return { input: parsed.data };
}
