import { getCurrentUser } from "@/lib/auth/server";
import { BusinessSectionHeader } from "@/components/business/sections/BusinessSectionHeader";
import { redirect } from "next/navigation";
import prisma from "@/lib/prisma";
import { DocumentsList } from "@/components/business/billing/DocumentsList";

// Force dynamic rendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function BillingDocumentsPage() {
  if (process.env.NEXT_PUBLIC_BILLING_ENABLED !== "true") {
    redirect("/business/dashboard");
  }

  const user = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  // Get user's business
  const business = await prisma.business.findUnique({
    where: { ownerUserId: user.id, members: { some: { userId: user.id, isActive: true, role: "OWNER" } } },
    select: { id: true },
  });

  if (!business) {
    redirect("/business/onboarding");
  }

  return (
    <div className="space-y-6">
      <BusinessSectionHeader
        eyebrow="КАБИНЕТ"
        title="Документы"
        description="Счета, акты и договоры организации."
      />
      <DocumentsList groupedDocuments={{}} />
    </div>
  );
}
