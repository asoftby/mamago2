import { NextRequest, NextResponse } from "next/server";
import {
  BusinessTeacherLimitError,
  createBusinessTeacher,
  listBusinessTeachers,
} from "@/server/business/businessTeachers.service";
import { PRIVATE_HEADERS, parseTeacher, requireBusinessId } from "./access";

export const runtime = "nodejs";

/** Общая база педагогов бизнеса: только своя, публично не отдаётся. */
export async function GET() {
  const access = await requireBusinessId();
  if ("error" in access) return access.error;
  return NextResponse.json({ teachers: await listBusinessTeachers(access.businessId) }, { headers: PRIVATE_HEADERS });
}

export async function POST(request: NextRequest) {
  const access = await requireBusinessId();
  if ("error" in access) return access.error;
  const parsed = await parseTeacher(request);
  if (parsed.error) return parsed.error;
  try {
    const teacher = await createBusinessTeacher(access.businessId, parsed.input);
    return NextResponse.json({ teacher }, { status: 201, headers: PRIVATE_HEADERS });
  } catch (error) {
    if (error instanceof BusinessTeacherLimitError) {
      return NextResponse.json({ error: "Слишком много педагогов. Удалите тех, кто больше не работает" }, { status: 409 });
    }
    throw error;
  }
}
