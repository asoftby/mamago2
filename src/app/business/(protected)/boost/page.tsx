import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/server";
import { getMyBusiness } from "@/server/business/getMyBusiness";
import { BoostPanel } from "@/components/business/promotion/BoostLauncher";
import { BusinessSectionHeader } from "@/components/business/sections/BusinessSectionHeader";

export default async function BusinessBoostHubPage({
  searchParams,
}: {
  searchParams?: Promise<{ publicationType?: string; publicationId?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!(await getMyBusiness(user.id))) redirect("/business/onboarding");

  const { publicationType, publicationId } = (await searchParams) ?? {};
  const target = (publicationType === "EVENT" || publicationType === "OFFER") && publicationId
    ? { publicationType: publicationType as "EVENT" | "OFFER", id: publicationId }
    : undefined;

  return (
    <main className="mx-auto max-w-md space-y-5 p-4 sm:p-6">
      <BusinessSectionHeader title="Продвижение" description="Поднимите публикацию в каталоге на 1, 3 или 7 дней." />
      <BoostPanel target={target} />
    </main>
  );
}
