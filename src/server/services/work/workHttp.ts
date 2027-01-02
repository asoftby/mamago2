import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
import { getCurrentUser } from "@/lib/auth/server";
import { checkRateLimit } from "@/lib/security/rateLimit";
import { WorkDomainError } from "./workService";

type AdminActor = { id: string; role: "ADMIN" };
type StaffActor = { id: string; role: "ADMIN" | "MODERATOR" };

export function queryParams(request: Request): Record<string, string> {
  return Object.fromEntries(new URL(request.url).searchParams.entries());
}

/** A POST that only reads (search text must stay out of URLs) has its own, wider budget. */
type Options = { readOnly?: boolean };

/** Clients, contacts and deals: administrators only. */
export function handleWorkRequest(request: Request, handler: (actor: AdminActor) => Promise<Response>, options?: Options): Promise<Response> {
  return handleStaffRequest(request, ["ADMIN"], (actor) => handler({ id: actor.id, role: "ADMIN" }), options);
}

/** The same protection for screens that editors use as well. */
export async function handleStaffRequest(
  request: Request,
  roles: readonly StaffActor["role"][],
  handler: (actor: StaffActor) => Promise<Response>,
  { readOnly = false }: Options = {},
): Promise<Response> {
  const user = await getCurrentUser();
  const role = roles.find((item) => item === user?.role);
  if (!user || !role) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  // Protect cookie-authenticated admin mutations against cross-site submissions.
  if (request.method !== "GET" && request.method !== "HEAD") {
    const origin = request.headers.get("origin");
    const site = request.headers.get("sec-fetch-site");
    let wrongOrigin = false;
    if (origin) {
      try {
        const requestedHost = request.headers.get("x-forwarded-host") ?? new URL(request.url).host;
        wrongOrigin = new URL(origin).host !== requestedHost;
      } catch {
        wrongOrigin = true;
      }
    }
    if ((site && site !== "same-origin" && site !== "none") || wrongOrigin) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }

    const rate = readOnly
      ? await checkRateLimit(`work:admin-read:${user.id}`, 1200, 60 * 60 * 1000)
      : await checkRateLimit(`work:admin-write:${user.id}`, 400, 60 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });
    }
  }

  try {
    return await handler({ id: user.id, role });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", issues: error.issues.map(({ path, message }) => ({ path, message })) },
        { status: 400 },
      );
    }
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "INVALID_JSON" }, { status: 400 });
    }
    if (error instanceof WorkDomainError) {
      return NextResponse.json({ error: error.code, message: error.message }, {
        status: error.code === "NOT_FOUND" ? 404 : error.code === "CONFLICT" ? 409 : 400,
      });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") return NextResponse.json({ error: "CONFLICT" }, { status: 409 });
      if (error.code === "P2025") return NextResponse.json({ error: "CONFLICT" }, { status: 409 });
      if (error.code === "P2003") return NextResponse.json({ error: "INVALID_LINK" }, { status: 400 });
    }
    // Do not print contact PII from failed ORM operations or request payloads.
    console.error("[work] request failed:", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "INTERNAL_ERROR" }, { status: 500 });
  }
}
