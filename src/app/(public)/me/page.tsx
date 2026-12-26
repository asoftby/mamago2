import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/server";
import { prisma } from "@/lib/prisma";
import { buildAdultPreferenceDisplayLine } from "@/lib/adultPersonaSignals/buildAdultPreferenceLine";
import { ageYearsAt, childDisplayName } from "@/lib/child/birth";
import {
  AccountDesign,
  type AccountFamilyMember,
} from "@/features/me/components/account/AccountDesign";
import { PageSlide } from "@/components/shared/PageSlide";
import { childScopeFor } from "@/server/family/familyAccess";
import { loadFamilyBlockData } from "@/server/family/familyBlockData";

/** «6 лет, праздник в феврале» — месяц рождения подсказывает, когда готовить праздник. */
function childLine(child: { birthDate: Date | null; birthPrecision: "DAY" | "MONTH" | null }): string {
  const years = ageYearsAt(child, new Date());
  if (years == null || !child.birthDate) return "Укажите возраст";
  const age = years === 0 ? "До года" : `${years} ${new Intl.PluralRules("ru").select(years) === "one" ? "год" : new Intl.PluralRules("ru").select(years) === "few" ? "года" : "лет"}`;
  // «1 февраля» → «феврале»: предложный падеж из родительного.
  const month = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", timeZone: "UTC" })
    .format(child.birthDate).split(" ")[1]!;
  return `${age}, праздник в ${month.replace(/[яа]$/, "е")}`;
}

export default async function MePage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const childrenRaw = await prisma.child.findMany({
    where: await childScopeFor(user.id),
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    include: { systemInterests: true, customInterests: true },
  });

  const preferenceDisplayLine = await buildAdultPreferenceDisplayLine({
    preferenceSignalIds: user.preferenceSignalIds ?? [],
    leisureFormatSignalId: user.leisureFormatSignalId ?? null,
    preferenceSummary: user.preferenceSummary,
    leisureFormatSummary: user.leisureFormatSummary,
  });

  // Сначала дети, потом взрослый.
  const adultName = user.displayName?.trim() || "Я";
  const family: AccountFamilyMember[] = [
    ...childrenRaw.map((child, index): AccountFamilyMember => {
      const name = childDisplayName(child.name, index + 1);
      return {
        key: child.id,
        kind: "child",
        childData: {
          id: child.id,
          name: child.name,
          birthDate: child.birthDate,
          birthPrecision: child.birthPrecision,
          systemInterests: child.systemInterests.map(({ interestSlug }) => ({ interestSlug })),
          customInterests: child.customInterests.map(({ label }) => ({ label })),
        },
        initial: name.charAt(0).toUpperCase(),
        name,
        hint: childLine(child),
      };
    }),
    {
      key: "me",
      kind: "me",
      initial: adultName.charAt(0).toUpperCase(),
      avatarUrl: user.avatarUrl ?? null,
      name: adultName,
      hint: preferenceDisplayLine?.trim() || "Что вы любите?",
    },
  ];

  // Экран «Семья» есть, только когда включены семейные функции.
  const familyBlock = await loadFamilyBlockData(prisma, user, { includeChildren: false });

  return (
    <PageSlide nested={false}>
      <AccountDesign family={family} hasFamilyPage={familyBlock !== null} />
    </PageSlide>
  );
}
