import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/server";
import { requireSameOriginJsonMutation } from "@/lib/auth/requireSameOriginJsonMutation";
import { sellerSchema } from "@/lib/billing/seller";
import { saveSeller } from "@/server/billing/seller";

export async function PUT(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const rejection = requireSameOriginJsonMutation(request);
  if (rejection) return rejection;
  const parsed = sellerSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "INVALID", fields: parsed.error.issues.map(issue => issue.path[0]) }, { status: 400 });
  await saveSeller(parsed.data);
  return NextResponse.json({ ok: true });
}
