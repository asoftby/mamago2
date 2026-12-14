import type { NextRequest } from "next/server";
import { handleNotificationTest } from "@/server/notifications/notificationTestHandler";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  return handleNotificationTest(request, "telegram", false);
}
