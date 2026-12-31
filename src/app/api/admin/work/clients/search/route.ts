import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import { parseClientSearchInput } from "@/features/work/client360Model";
import { listCrmClients } from "@/features/work/client360Registry.server";

export const dynamic = "force-dynamic";

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return json({ error: "Unauthorized" }, 401);
    if (user.role !== "ADMIN" && user.role !== "MODERATOR") return json({ error: "Forbidden" }, 403);

    if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
      return json({ error: "Unsupported content type" }, 415);
    }
    const input = parseClientSearchInput(await request.json().catch(() => null));
    if (!input) return json({ error: "Invalid search" }, 400);

    return json(await listCrmClients(input));
  } catch {
    // Do not log request bodies, search values or database error details.
    return json({ error: "Search temporarily unavailable" }, 500);
  }
}
