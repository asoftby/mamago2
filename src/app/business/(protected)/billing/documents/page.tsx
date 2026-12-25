import { getCurrentUser } from "@/lib/auth/server";
import { BusinessSectionHeader } from "@/components/business/sections/BusinessSectionHeader";
import { redirect } from "next/navigation";
import prisma from "@/lib/prisma";
import { AccountRow } from "@/components/account/AccountRow";
import { ClipboardIcon } from "@/components/icons/solar";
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
    <div>
      <BusinessSectionHeader title="Счета и документы" />
      {requests.length === 0 ? (
        <p className="py-10 text-center text-[15px] text-[#8a8179]">Здесь появятся ваши заявки на счёт.</p>
      ) : (
        <nav aria-label="Заявки на счёт" className="mt-2">
          {requests.map((item) => (
            <AccountRow key={item.id} href={businessRoute("/support?thread=" + encodeURIComponent(item.id))} Icon={ClipboardIcon}
              label={item.subject.replace(/^Счёт на /, "")}
              value={item.createdAt.toLocaleDateString("ru-BY", { timeZone: "Europe/Minsk" })} />
          ))}
        </nav>
      )}
    </div>
  );
}
