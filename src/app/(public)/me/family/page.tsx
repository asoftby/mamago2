import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/server";
import { prisma } from "@/lib/prisma";
import { childScopeFor } from "@/server/family/familyAccess";
import { loadFamilyBlockData } from "@/server/family/familyBlockData";
import { FamilyMembersCard } from "@/features/family/components/FamilyMembersCard";
import { AccountPage } from "@/components/account/AccountPage";
import { PageSlide } from "@/components/shared/PageSlide";

/** «Семья»: взрослые, приглашения и роль владельца. Открывается из «Профиля». */
export default async function FamilyPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?redirectTo=/me/family");

  const familyBlock = await loadFamilyBlockData(prisma, user, { includeChildren: false });
  // Семейные функции выключены — экрана нет.
  if (!familyBlock) redirect("/me");

  const childrenCount = await prisma.child.count({ where: await childScopeFor(user.id) });

  return (
    <PageSlide nested>
      <AccountPage title="Семья" backHref="/me" className="max-w-xl px-6 py-3 sm:px-6 lg:px-6 lg:py-10">
        <FamilyMembersCard {...familyBlock} hasChildren={childrenCount > 0} />
      </AccountPage>
    </PageSlide>
  );
}
