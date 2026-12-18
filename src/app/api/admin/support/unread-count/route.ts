import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import { prisma } from "@/lib/prisma";

/** Per-administrator unread support messages; never exposes another account's data. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role !== "ADMIN" && user.role !== "MODERATOR") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  try {
    const unreadCount = await prisma.notification.count({
      where: {
        userId: user.id,
        audience: "ADMIN",
        type: "SUPPORT_STAFF_MESSAGE",
        readAt: null,
        archivedAt: null,
      },
    });
    return NextResponse.json({ unreadCount }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[support] admin unread count failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
