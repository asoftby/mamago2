import { NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requireAdminOrModerator } from "@/lib/article/requireAdminOrModerator";
import { PUBLIC_DISCOVERY_OCCASION_TYPES } from "@/lib/discovery/occasionUtils";
import { suggestArticleSeason } from "@/lib/ai/suggestArticleSeason";
import { AiBudgetExceededError, resolveAiBudgetPrincipal, withAiBudget } from "@/server/ai/aiBudget";

export const runtime = "nodejs";
export const maxDuration = 30;

const bodySchema = z.object({
  title: z.string().trim().min(3).max(300),
  text: z.string().trim().max(200_000),
});

/** Предложение повода для статьи. Ничего не сохраняет и не подтверждает сезон. */
export async function POST(request: Request) {
  const user = await requireAdminOrModerator();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const principal = await resolveAiBudgetPrincipal(user, "content.create");
  if (!principal) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Проверьте заголовок и текст статьи: заголовок от 3 до 300 символов, текст до 200 000" }, { status: 400 });

  try {
    // The same occasions the editor's select offers for a new choice.
    const occasions = await prisma.occasion.findMany({
      where: { type: { in: PUBLIC_DISCOVERY_OCCASION_TYPES }, isActive: true, startsAt: { not: null }, endsAt: { not: null } },
      select: { id: true, name: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    });
    const result = await withAiBudget({
      principal,
      endpoint: "suggest-season",
      logSecurityEvent: (event) => console.warn(`[security] ${event}`),
      operation: () => suggestArticleSeason({ ...parsed.data, occasions }),
    });
    if (!result.ok) {
      return NextResponse.json(
        { error: result.code === "OPENROUTER_NOT_CONFIGURED" ? "AI-подсказка не настроена" : "Не удалось получить подсказку. Попробуйте ещё раз." },
        { status: 503 },
      );
    }
    return NextResponse.json({ suggestion: result.suggestion });
  } catch (error) {
    if (error instanceof AiBudgetExceededError) {
      return NextResponse.json({ error: "Слишком много AI-запросов. Попробуйте позже." }, { status: 429, headers: { "Retry-After": "60" } });
    }
    console.error("[articles/suggest-season] failed", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ error: "Не удалось получить подсказку. Попробуйте ещё раз." }, { status: 500 });
  }
}
