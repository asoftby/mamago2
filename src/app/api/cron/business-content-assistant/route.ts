import { NextRequest, NextResponse } from "next/server";
import { runBusinessContentAssistantReminders } from "@/server/services/business/businessContentAssistantReminder.service";

/** Bounded business assistant reminder job; disabled by default. */
export async function GET(req: NextRequest) {
  try {
    const authHeader = req.headers.get("authorization");
    const cronSecret = process.env.CRON_SECRET;

    if (process.env.NODE_ENV === "production") {
      if (!cronSecret?.trim()) {
        return NextResponse.json({ error: "Cron not configured" }, { status: 503 });
      }
      if (authHeader !== `Bearer ${cronSecret}`) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
    } else if (cronSecret?.trim() && authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const result = await runBusinessContentAssistantReminders();
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    console.error("[CRON] business content assistant failed", error instanceof Error ? error.name : "error");
    return NextResponse.json({ error: "Business content assistant failed" }, { status: 500 });
  }
}
