import { NextResponse } from "next/server";
import { scanArticles } from "@/server/services/sales/articleMentions";
import { handleWorkRequest } from "@/server/services/work/workHttp";

export const runtime = "nodejs";

/** Looks through the next few published articles written before this section existed. */
export async function POST(request: Request) {
  return handleWorkRequest(request, async () => NextResponse.json(await scanArticles()), { readOnly: true });
}
