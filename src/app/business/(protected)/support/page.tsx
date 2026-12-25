import { getCurrentUser } from "@/lib/auth/server";
import { getMyBusiness } from "@/server/business/getMyBusiness";
import { BusinessSupportChat } from "@/features/support/BusinessSupportChat";
import { BusinessSectionHeader } from "@/components/business/sections/BusinessSectionHeader";
import { redirect } from "next/navigation";

export default async function BusinessSupportPage({ searchParams }: { searchParams: Promise<{ thread?: string }> }) {
  const { thread } = await searchParams;
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const business = await getMyBusiness(user.id);
  if (!business) redirect("/business");
  return (
    <div className="mx-auto max-w-2xl space-y-3">
      <BusinessSectionHeader title="Поддержка" />
      <BusinessSupportChat businessId={business.id} initialThreadId={thread} />
    </div>
  );
}
