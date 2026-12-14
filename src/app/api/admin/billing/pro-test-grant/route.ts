import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import { isTestProConfirmationEnabled } from "@/server/services/billing/testProConfirmation.service";
import { grantTestPro, testProGrantSchema, TestGrantConflict } from "@/server/services/billing/testProGrant.service";

export async function POST(request: NextRequest) {
  if (!isTestProConfirmationEnabled()) return new NextResponse(null, { status: 404 });
  const user = await getCurrentUser();
  const host = request.headers.get("host") ?? request.nextUrl.host;
  if (!user || user.role !== "ADMIN" || request.headers.get("sec-fetch-site") !== "same-origin" ||
      request.headers.get("origin") !== request.nextUrl.protocol + "//" + host) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return NextResponse.json({ error: "UNSUPPORTED_MEDIA_TYPE" }, { status: 415 });
  }
  const parsed = testProGrantSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "INVALID_GRANT" }, { status: 400 });
  try {
    return NextResponse.json(await grantTestPro(parsed.data, user.id));
  } catch (error) {
    if (error instanceof TestGrantConflict) return NextResponse.json({ error: "CONFLICT" }, { status: 409 });
    throw error;
  }
}
