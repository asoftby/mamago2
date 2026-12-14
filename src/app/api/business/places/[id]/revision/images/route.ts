import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";

// Legacy per-image writes cannot carry the full revision baseline. Keep the
// route fail-closed for old clients; PATCH /revision accepts mediaSelection.
async function rejectLegacyWrite() {
  if (!await getCurrentUser()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ error: "Обновите страницу для безопасного редактирования фотографий" }, { status: 409 });
}
export const POST = rejectLegacyWrite;
export const DELETE = rejectLegacyWrite;
