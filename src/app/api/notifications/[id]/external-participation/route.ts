import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import { answerExternalParticipation } from "@/server/services/planExternalParticipation.service";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => null);
  if (body?.answer !== "yes" && body?.answer !== "no") return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  const { id } = await params;
  const result = await answerExternalParticipation(user.id, id, body.answer);
  return result ? NextResponse.json(result) : NextResponse.json({ error: "not_found" }, { status: 404 });
}
