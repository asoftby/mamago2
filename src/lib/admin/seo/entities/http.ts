import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { seoEntityPatchSchema } from "./patchInput";
import { SlugTakenError } from "@/lib/slug/slugTakenError";
import { providerForApiRoute } from "./service";
import {
  SEO_ROBOTS_INDEX_FOLLOW,
  SEO_ROBOTS_NOINDEX_FOLLOW,
} from "./robotsConstants";
import { getCurrentUser } from "@/lib/auth/server";

function requireAdminOrModerator(user: { role: string } | null) {
  return !!user && (user.role === "ADMIN" || user.role === "MODERATOR");
}

export async function handleEntitySeoGet(
  routeKey: "activity" | "place" | "offer" | "route" | "article",
  entityId: string
) {
  const user = await getCurrentUser();
  if (!requireAdminOrModerator(user)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }
  const provider = providerForApiRoute(routeKey);
  const model = await provider.loadEditorModel(entityId);
  if (!model) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ entity: model });
}

export async function handleEntitySeoPatch(
  req: NextRequest,
  routeKey: "activity" | "place" | "offer" | "route" | "article",
  entityId: string
) {
  const user = await getCurrentUser();
  if (!requireAdminOrModerator(user)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Некорректный JSON" }, { status: 400 });
  }
  const parsed = seoEntityPatchSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = issue?.path.join(".");
    return NextResponse.json(
      { error: field ? `Некорректное поле SEO «${field}»` : "Некорректные данные SEO" },
      { status: 400 },
    );
  }
  try {
    await providerForApiRoute(routeKey).updateSeo(entityId, parsed.data);
  } catch (error) {
    if (error instanceof SlugTakenError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2025") {
        return NextResponse.json({ error: "Страница не найдена" }, { status: 404 });
      }
      if (error.code === "P2002") {
        return NextResponse.json({ error: "Этот адрес уже занят" }, { status: 409 });
      }
    }
    throw error;
  }
  return NextResponse.json({ ok: true });
}

export async function handleEntityToggleIndexation(
  _req: NextRequest,
  routeKey: "activity" | "place" | "offer" | "route" | "article",
  entityId: string
) {
  const user = await getCurrentUser();
  if (!requireAdminOrModerator(user)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }
  const provider = providerForApiRoute(routeKey);
  await provider.toggleIndexation(entityId);
  return NextResponse.json({ ok: true });
}

export async function handleEntitySetIndexation(
  req: NextRequest,
  routeKey: "activity" | "place" | "offer" | "route" | "article",
  entityId: string
) {
  const user = await getCurrentUser();
  if (!requireAdminOrModerator(user)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (
    typeof body !== "object" ||
    body === null ||
    typeof (body as { index?: unknown }).index !== "boolean"
  ) {
    return NextResponse.json(
      { error: "Expected body: { index: boolean }" },
      { status: 400 },
    );
  }
  const index = (body as { index: boolean }).index;
  const provider = providerForApiRoute(routeKey);
  await provider.setIndexFollow(entityId, index);
  const seoRobots = index ? SEO_ROBOTS_INDEX_FOLLOW : SEO_ROBOTS_NOINDEX_FOLLOW;
  return NextResponse.json({ ok: true, seoRobots });
}

