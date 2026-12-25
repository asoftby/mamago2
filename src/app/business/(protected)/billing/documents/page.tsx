import { getCurrentUser } from "@/lib/auth/server";
import { BusinessSectionHeader } from "@/components/business/sections/BusinessSectionHeader";
import { redirect } from "next/navigation";
import prisma from "@/lib/prisma";
import Link from "next/link";
import { businessRoute } from "@/lib/business/navigation";

// Force dynamic rendering
export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function BillingDocumentsPage() {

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

  const requests = await prisma.supportThread.findMany({
    where: { businessId: business.id, createdById: user.id, subject: { startsWith: "Счёт на " } },
    orderBy: { createdAt: "desc" }, take: 30, select: { id: true, subject: true, createdAt: true },
  });

  return (
    <div className="space-y-6">
      <BusinessSectionHeader
        eyebrow="КАБИНЕТ"
        title="Документы"
        description="Счета оформляет поддержка. Здесь можно открыть переписку по заявкам."
      />
      {requests.length === 0 && <p>Заявок на счёт пока нет.</p>}
      {requests.map(item => (
        <Link key={item.id} className="block rounded-xl border bg-white p-4" href={businessRoute("/support?thread=" + encodeURIComponent(item.id))}>
          {item.subject} · {item.createdAt.toLocaleDateString("ru-BY", { timeZone: "Europe/Minsk" })} →
        </Link>
      ))}
    </div>
  );
}
