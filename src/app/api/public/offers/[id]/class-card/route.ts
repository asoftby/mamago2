import { NextResponse } from "next/server";
import { loadClassCard } from "@/server/offers/classCard.service";

/** Карточка занятия для быстрого просмотра в каталоге: запрашивается только при открытии. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const card = await loadClassCard(id);
  if (!card) return NextResponse.json({ error: "Занятие недоступно" }, { status: 404 });
  return NextResponse.json({ card });
}
