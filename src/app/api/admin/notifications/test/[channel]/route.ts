import type { NextRequest } from "next/server";
import { handleNotificationTest } from "@/server/notifications/notificationTestHandler";

export const runtime = "nodejs";

export async function POST(request: NextRequest, { params }: { params: Promise<{ channel: string }> }) {
  const { channel } = await params;
  return handleNotificationTest(request, channel, true);
}
