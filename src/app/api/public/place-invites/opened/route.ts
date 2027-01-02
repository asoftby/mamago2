import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getTrustedClientIp } from "@/lib/security/clientIp";
import { checkRateLimit } from "@/lib/security/rateLimit";
import { markInviteOpened } from "@/server/services/sales/placeInvite";

const schema = z.object({ token: z.string().regex(/^[\w-]{16}$/) });

/** The personal link from a letter was opened in a browser. Answers the same for any token. */
export async function POST(request: NextRequest) {
  const limit = await checkRateLimit(`place_invite:${getTrustedClientIp(request)}`, 30, 10 * 60_000);
  const input = schema.safeParse(await request.json().catch(() => null));
  if (limit.allowed && input.success) await markInviteOpened(input.data.token);
  return new NextResponse(null, { status: 204 });
}
