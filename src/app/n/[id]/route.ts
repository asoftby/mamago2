import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import { buildAuthUrl } from "@/lib/auth/redirectTo";
import { resolveNotificationClickthroughDestination } from "@/lib/notifications/notificationClickthroughDestination";
import { resolveNotificationActionById } from "@/server/services/notification.service";

function redirectToRelativePath(path: string, status = 307): NextResponse {
  return new NextResponse(null, {
    status,
    headers: {
      Location: path,
      "Cache-Control": "private, no-store",
    },
  });
}

/**
 * GET /n/[id] — notification click-through resolver.
 *
 * Marks the notification as read/seen for the current user, then redirects to
 * the notification's destination via the shared service. Used by external and
 * modified-click links; ordinary in-app clicks use POST resolve-action.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  // Never perform a read mutation for a speculative GET.
  if (request.headers.has("next-router-prefetch") ||
      /prefetch|prerender/i.test([request.headers.get("purpose"), request.headers.get("sec-purpose")].join(" "))) {
    return new NextResponse(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });
  }
  const { id } = await params;

  const user = await getCurrentUser();
  if (!user) {
    return redirectToRelativePath(
      buildAuthUrl({
        redirectTo: `/n/${id}`,
      }),
    );
  }

  let destination: string | null;
  try {
    const action = await resolveNotificationActionById(user.id, id);
    destination = action.actionUrl;
  } catch (error) {
    if (error instanceof Error && error.message === "Notification not found") {
      return redirectToRelativePath("/");
    }
    throw error;
  }

  const resolvedDestination = resolveNotificationClickthroughDestination({
    destination,
    currentHost: request.headers.get("host") ?? request.nextUrl.host,
    currentProtocol: request.nextUrl.protocol,
  });

  if (resolvedDestination) {
    return redirectToRelativePath(resolvedDestination);
  }

  return redirectToRelativePath("/notifications");
}
