import { getCurrentUser } from "@/lib/auth/server";
import { BusinessSectionHeader } from "@/components/business/sections/BusinessSectionHeader";
import { redirect } from "next/navigation";
import prisma from "@/lib/prisma";
import { AccountRow } from "@/components/account/AccountRow";
import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { formatPrice } from "@/lib/formatters/format-price";
import { BookIcon, ClipboardIcon } from "@/components/icons/solar";
import { INVOICE_SUBJECT } from "@/lib/billing/invoice";
import { businessRoute } from "@/lib/business/navigation";
import { getPagePublicUrl } from "@/lib/pagePublicUrl";
import { getCurrentOffer } from "@/server/billing/currentOffer";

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
    where: { businessId: business.id, createdById: user.id, subject: { startsWith: INVOICE_SUBJECT } },
    orderBy: { createdAt: "desc" }, take: 30, select: { id: true, subject: true, createdAt: true },
  });

  const offer = await getCurrentOffer();

  return (
    <div>
      <BusinessSectionHeader title="Счета и документы" />
      {offer && (
        <nav aria-label="Документы" className="mt-2">
          <AccountRow href={getPagePublicUrl({ type: "LEGAL", slug: offer.offer })} Icon={BookIcon} label={`Публичная оферта · редакция от ${offer.offerDate}`} />
        </nav>
      )}
      {requests.length === 0 ? (
        <p className="py-10 text-center text-[15px] text-[#8a8179]">Здесь будут храниться ваши счета.</p>
      ) : (
        <nav aria-label="Счета" className="mt-2">
          {requests.map((item) => {
            // Subject: «Счёт на <что> · <сумма> BYN».
            const parts = item.subject.slice(INVOICE_SUBJECT.length).split(" · ");
            const sum = parts.at(-1)?.endsWith(" BYN") ? parts.pop()!.slice(0, -4) : "";
            const name = parts.join(" · ");
            const date = item.createdAt.toLocaleDateString("ru-RU", { timeZone: "Europe/Minsk", day: "2-digit", month: "2-digit" });
            return (
              <AccountRow key={item.id} href={businessRoute("/billing/invoice/" + encodeURIComponent(item.id))} Icon={ClipboardIcon}
                label={`${name.charAt(0).toUpperCase()}${name.slice(1)} · ${date}`}
                value={sum && renderCurrencyText(formatPrice(sum, { hideZero: true }), { iconSize: "digit" })} />
            );
          })}
        </nav>
      )}
    </div>
  );
}
