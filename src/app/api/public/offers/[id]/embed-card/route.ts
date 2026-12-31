import { NextResponse } from "next/server";
import { resolveOfferEmbedCard } from "@/lib/article/articleMvpRenderData";

/** Подробности предложения для строки в публикации; только опубликованные. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const card = await resolveOfferEmbedCard(id);
  return card
    ? NextResponse.json(card, { headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" } })
    : NextResponse.json({ error: "Предложение не найдено" }, { status: 404 });
}
