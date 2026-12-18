import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { requireAdminApiUser } from "@/lib/auth/requireAdminApi";
import { requireSameOriginJsonMutation } from "@/lib/auth/requireSameOriginJsonMutation";
import { validateWelcomeBinding } from "@/features/email-studio/lib/welcome-binding-policy";
import { getWelcomeBinding, getWelcomeVersion, listEligibleWelcomeVersions, setWelcomeBinding } from "@/features/email-studio/server/welcome-binding.service";
import { renderBoundWelcomeVersion } from "@/features/email-studio/server/welcome-binding-render.service";

const Id = z.string().min(1).max(128);
const Mutation = z.object({ versionId: Id.nullable(), expectedVersionId: Id.nullable() }).strict();
const noStore = { "Cache-Control": "no-store" };
function json(value: unknown, status = 200) {
  return NextResponse.json(value, { status, headers: noStore });
}
type Version = NonNullable<Awaited<ReturnType<typeof getWelcomeVersion>>>;
function summary(version: Version) {
  return { id: version.id, templateId: version.templateId, version: version.version,
    name: version.template.name, subject: version.subject, eligible: Boolean(validateWelcomeBinding(version)) };
}

export async function GET(req: NextRequest) {
  const auth = await requireAdminApiUser();
  if (auth instanceof NextResponse) return auth;
  try {
    const previewId = req.nextUrl.searchParams.get("previewVersionId");
    if (previewId !== null) {
      if (!Id.safeParse(previewId).success) return json({ error: "Некорректная версия." }, 400);
      const candidate = await getWelcomeVersion(previewId);
      const preview = candidate && await renderBoundWelcomeVersion(candidate, {
        userName: "Аня Петрова", ctaUrl: "https://mamago.by/me/plan",
      });
      return preview ? json({ subject: preview.subject, html: preview.html, versionId: previewId })
        : json({ error: "Версия не подходит для отправки." }, 400);
    }
    const [active, versions] = await Promise.all([getWelcomeBinding(), listEligibleWelcomeVersions()]);
    return json({ active: active ? summary(active) : null, versions: versions.map(summary) });
  } catch {
    return json({ error: "Не удалось загрузить версии приветственного письма." }, 500);
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApiUser();
  if (auth instanceof NextResponse) return auth;
  const rejected = requireSameOriginJsonMutation(req);
  if (rejected) return rejected;
  let body: unknown;
  try { body = await req.json(); } catch { return json({ error: "Некорректный JSON." }, 400); }
  const parsed = Mutation.safeParse(body);
  if (!parsed.success) return json({ error: "Некорректная версия." }, 400);
  try {
    const result = await setWelcomeBinding(parsed.data.versionId, parsed.data.expectedVersionId);
    if (!result.ok) return result.reason === "conflict"
      ? json({ error: "Активная версия изменилась. Обновите список." }, 409)
      : json({ error: "Версия не подходит для отправки." }, 400);
    return json({ ok: true });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      return json({ error: "Параллельное изменение. Обновите список." }, 409);
    }
    return json({ error: "Не удалось изменить привязку." }, 500);
  }
}
