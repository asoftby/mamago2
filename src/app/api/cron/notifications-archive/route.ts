import { NextRequest, NextResponse } from "next/server";
import { authorizeCronRequest } from "@/server/cron/authorizeCron";
import { archiveExpiredReadNotifications } from "@/server/notifications/jobs/archive-read-notifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const rejected = authorizeCronRequest(req.headers.get("authorization"));
  if (rejected) return rejected;
  try {
    return NextResponse.json({ success: true, ...(await archiveExpiredReadNotifications()) });
  } catch (error) {
    console.error("[CRON] notifications-archive failed", error);
    return NextResponse.json({ error: "Notifications archive failed" }, { status: 500 });
  }
}
