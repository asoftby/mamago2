import "server-only";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { WELCOME_SCENARIO_KEY, SCENARIO_TEMPLATE, validateScenarioBinding, type TransactionalScenario } from "@/features/email-studio/lib/welcome-binding-policy";

const versionSelect = {
  id: true,
  templateId: true,
  version: true,
  publishedType: true,
  subject: true,
  preheader: true,
  blocksJson: true,
  template: { select: { name: true, type: true, status: true } },
} as const satisfies Prisma.EmailTemplateVersionSelect;

export async function getScenarioBinding(scenario: TransactionalScenario) {
  const binding = await prisma.emailScenarioBinding.findUnique({
    where: { scenarioKey: scenario },
    select: { version: { select: versionSelect } },
  });
  return binding?.version ?? null;
}

export async function getWelcomeVersion(id: string) {
  return prisma.emailTemplateVersion.findUnique({ where: { id }, select: versionSelect });
}

export async function listEligibleScenarioVersions(scenario: TransactionalScenario) {
  const rows = await prisma.emailTemplateVersion.findMany({
    where: { publishedType: SCENARIO_TEMPLATE[scenario].type, template: { type: SCENARIO_TEMPLATE[scenario].type, status: { not: "ARCHIVED" } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 100,
    select: versionSelect,
  });
  return rows.filter((row) => validateScenarioBinding(scenario, row) !== null);
}

/** Explicit selection; never activate a draft or an unverified legacy snapshot. */
export async function setScenarioBinding(scenario: TransactionalScenario, versionId: string | null, expectedVersionId: string | null) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.emailScenarioBinding.findUnique({
      where: { scenarioKey: scenario },
      select: { versionId: true },
    });
    if ((current?.versionId ?? null) !== expectedVersionId) return { ok: false, reason: "conflict" } as const;
    if (versionId === null) {
      await tx.emailScenarioBinding.deleteMany({ where: { scenarioKey: scenario } });
      return { ok: true } as const;
    }
    const candidate = await tx.emailTemplateVersion.findUnique({
      where: { id: versionId },
      select: versionSelect,
    });
    if (!candidate || !validateScenarioBinding(scenario, candidate)) return { ok: false, reason: "invalid_version" } as const;
    await tx.emailScenarioBinding.upsert({
      where: { scenarioKey: scenario },
      create: { scenarioKey: scenario, versionId },
      update: { versionId },
    });
    return { ok: true } as const;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export const getWelcomeBinding = () => getScenarioBinding(WELCOME_SCENARIO_KEY);
export const listEligibleWelcomeVersions = () => listEligibleScenarioVersions(WELCOME_SCENARIO_KEY);
export const setWelcomeBinding = (versionId: string | null, expectedVersionId: string | null) =>
  setScenarioBinding(WELCOME_SCENARIO_KEY, versionId, expectedVersionId);
