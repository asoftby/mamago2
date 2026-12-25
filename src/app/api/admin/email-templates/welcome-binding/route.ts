import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { requireAdminApiUser } from "@/lib/auth/requireAdminApi";
import { requireSameOriginJsonMutation } from "@/lib/auth/requireSameOriginJsonMutation";
import { validateScenarioBinding, TRANSACTIONAL_SCENARIOS, type TransactionalScenario } from "@/features/email-studio/lib/welcome-binding-policy";
import { getScenarioBinding, getWelcomeVersion, listEligibleScenarioVersions, setScenarioBinding } from "@/features/email-studio/server/welcome-binding.service";
import { renderBoundScenarioVersion, getScenarioPreviewOrigin } from "@/features/email-studio/server/welcome-binding-render.service";

const Id = z.string().min(1).max(128);
const Mutation = z.object({ versionId: Id.nullable(), expectedVersionId: Id.nullable() }).strict();
const Scenario = z.enum(TRANSACTIONAL_SCENARIOS);
const noStore = { "Cache-Control": "no-store" };
function json(value: unknown, status = 200) {
  return NextResponse.json(value, { status, headers: noStore });
}
type Version = NonNullable<Awaited<ReturnType<typeof getWelcomeVersion>>>;
function summary(scenario: TransactionalScenario, version: Version) {
  return { id: version.id, templateId: version.templateId, version: version.version,
    name: version.template.name, subject: version.subject, eligible: Boolean(validateScenarioBinding(scenario, version)) };
}

export async function GET(req: NextRequest) {
  const auth = await requireAdminApiUser();
  if (auth instanceof NextResponse) return auth;
  const scenario = Scenario.safeParse(req.nextUrl.searchParams.get("scenario") ?? "WELCOME_EMAIL");
  if (!scenario.success) return json({ error: "Неизвестный сценарий." }, 400);
  try {
    const previewId = req.nextUrl.searchParams.get("previewVersionId");
    if (previewId !== null) {
      if (!Id.safeParse(previewId).success) return json({ error: "Некорректная версия." }, 400);
      const candidate = await getWelcomeVersion(previewId);
      const origin = getScenarioPreviewOrigin(scenario.data);
      const preview = candidate && await renderBoundScenarioVersion(scenario.data, candidate, {
        userName: "Аня Петрова", inviterName: "Аня", businessName: "Демо-команда", expiresInDays: 7,
        ctaUrl: origin + (scenario.data === "WELCOME_EMAIL" ? "/me/plan" :
          scenario.data === "VERIFY_EMAIL" ? "/api/auth/verify-email/demo-token" :
            scenario.data === "RESET_PASSWORD" ? "/reset-password/demo-token" :
              scenario.data === "BUSINESS_INVITE" ? "/invite/business?token=demo-token" : "/invite/family?token=demo-token"),
      }, true);
      return preview ? json({ subject: preview.subject, html: preview.html, versionId: previewId })
        : json({ error: "Версия не подходит для отправки." }, 400);
    }
    const [active, versions] = await Promise.all([getScenarioBinding(scenario.data), listEligibleScenarioVersions(scenario.data)]);
    return json({ active: active ? summary(scenario.data, active) : null, versions: versions.map((version) => summary(scenario.data, version)) });
  } catch {
    return json({ error: "Не удалось загрузить версии письма." }, 500);
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApiUser();
  if (auth instanceof NextResponse) return auth;
  const rejected = requireSameOriginJsonMutation(req);
  if (rejected) return rejected;
  const scenario = Scenario.safeParse(req.nextUrl.searchParams.get("scenario") ?? "WELCOME_EMAIL");
  if (!scenario.success) return json({ error: "Неизвестный сценарий." }, 400);
  let body: unknown;
  try { body = await req.json(); } catch { return json({ error: "Некорректный JSON." }, 400); }
  const parsed = Mutation.safeParse(body);
  if (!parsed.success) return json({ error: "Некорректная версия." }, 400);
  try {
    const result = await setScenarioBinding(scenario.data, parsed.data.versionId, parsed.data.expectedVersionId);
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
