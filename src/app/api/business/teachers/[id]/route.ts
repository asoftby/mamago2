import { NextRequest, NextResponse } from "next/server";
import { archiveBusinessTeacher, updateBusinessTeacher } from "@/server/business/businessTeachers.service";
import { PRIVATE_HEADERS, parseTeacher, requireBusinessId } from "../access";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

const notFound = () => NextResponse.json({ error: "Педагог не найден" }, { status: 404 });

export async function PUT(request: NextRequest, { params }: Context) {
  const access = await requireBusinessId();
  if ("error" in access) return access.error;
  const parsed = await parseTeacher(request);
  if (parsed.error) return parsed.error;
  const teacher = await updateBusinessTeacher(access.businessId, (await params).id, parsed.input);
  return teacher ? NextResponse.json({ teacher }, { headers: PRIVATE_HEADERS }) : notFound();
}

/** Убирает педагога из базы. В уже сохранённых карточках его копия остаётся. */
export async function DELETE(_request: NextRequest, { params }: Context) {
  const access = await requireBusinessId();
  if ("error" in access) return access.error;
  const archived = await archiveBusinessTeacher(access.businessId, (await params).id);
  return archived ? NextResponse.json({ ok: true }, { headers: PRIVATE_HEADERS }) : notFound();
}
