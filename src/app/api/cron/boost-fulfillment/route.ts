import { NextRequest, NextResponse } from "next/server";
import { authorizeCronRequest } from "@/server/cron/authorizeCron";
import { checkBoostFulfillment } from "@/server/services/promotion/boostFulfillment.service";

export async function GET(request: NextRequest) {
  if (!process.env.CRON_SECRET?.trim()) return new NextResponse(null, { status: 503 });
  const denied = authorizeCronRequest(request.headers.get("authorization"));
  if (denied) return denied;
  return NextResponse.json(await checkBoostFulfillment(), { headers: { "Cache-Control": "private, no-store" } });
}
