import prisma from "@/lib/prisma";
import { redirect } from "next/navigation";
import { renderCurrencyText } from "@/components/icons/BelarusianRubleIcon";
import { AccountRow } from "@/components/account/AccountRow";
import { BillingAction } from "@/components/business/billing/BillingAction";
import { InvoiceRequest } from "@/components/business/billing/InvoiceRequest";
import { BusinessSectionHeader } from "@/components/business/sections/BusinessSectionHeader";
import { BookIcon, CalendarIcon, ClipboardIcon } from "@/components/icons/solar";
import { getCurrentUser } from "@/lib/auth/server";
import { BUSINESS_BILLING_DOCUMENTS_HREF, BUSINESS_BILLING_HISTORY_HREF, BUSINESS_BILLING_REQUISITES_HREF } from "@/lib/business/navigation";
import { formatPrice } from "@/lib/formatters/format-price";
import { getAdvertisingBalancePageData } from "@/server/services/billing/billingBalance.service";
import { currentPlan, proOffers } from "@/server/services/billing/cabinet";
import { PayerNotice } from "@/components/business/billing/PayerNotice";
import { invoicePayer } from "@/lib/billing/payer";
import { getSeller } from "@/server/billing/seller";
import { getCabinetOffer } from "@/server/billing/currentOffer";
import { getBusinessPayer } from "@/server/business/payerProfile";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const CARD = "flex flex-col rounded-[22px] bg-[#F6F1E9] p-5";

/** Один экран: тариф и баланс (на десктопе рядом) и три перехода. */
export default async function BillingPage({ searchParams }: { searchParams: Promise<{ open?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const business = await prisma.business.findUnique({
    where: { ownerUserId: user.id, members: { some: { userId: user.id, isActive: true, role: "OWNER" } } },
    select: { id: true },
  });
  if (!business) redirect("/business/onboarding");

  const [plan, offers, data, { profile }, seller, terms, { open }] = await Promise.all([
    currentPlan(business.id), proOffers(), getAdvertisingBalancePageData(business.id), getBusinessPayer(user.id), getSeller(), getCabinetOffer(business.id), searchParams,
  ]);
  const payer = invoicePayer(profile);
  const invoicing = Boolean(seller);
  const suspended = data?.account.status === "SUSPENDED";

  return (
    <div className="space-y-3">
      <BusinessSectionHeader title="Тариф и оплата" />

      {!payer && <PayerNotice />}

      <div className="grid gap-3 lg:grid-cols-2">
        <section className={CARD} aria-label="Тариф">
          <div className="flex-1">
            <p className="text-sm text-[#6F675F]">Ваш тариф</p>
            <p className="t-page font-semibold leading-tight text-[#141210]">{plan.name === "FREE" ? "Бесплатный" : plan.name}</p>
            {plan.validity ? <p className="text-sm text-[#6F675F]">{plan.validity}</p> : null}
          </div>
          <BillingAction primary label={plan.action} title={plan.action} initiallyOpen={open === "pro"}>
            <InvoiceRequest businessId={business.id} offers={offers} payer={payer} invoicing={invoicing} terms={terms} />
          </BillingAction>
        </section>

        <section className={CARD} aria-label="Рекламный баланс">
          <div className="flex-1">
            <p className="text-sm text-[#6F675F]">Баланс на продвижение</p>
            <p className="break-words t-page font-semibold leading-tight tabular-nums text-[#141210]">
              {renderCurrencyText(formatPrice(data?.account.depositBalance.toNumber() ?? 0, { hideZero: true }), { iconSize: "digit" })}
            </p>
            <p className="text-sm text-[#6F675F]">
              {suspended ? "Счёт приостановлен. Напишите в поддержку." : "Списывается только после вашего подтверждения, не сгорает."}
            </p>
          </div>
          {suspended ? null : (
            <BillingAction label="Пополнить" title="Пополнить баланс" initiallyOpen={open === "topup"}>
              <InvoiceRequest businessId={business.id} payer={payer} invoicing={invoicing} terms={terms} />
            </BillingAction>
          )}
        </section>
      </div>

      <nav aria-label="Оплата и документы">
        <AccountRow href={BUSINESS_BILLING_HISTORY_HREF} label="История операций" Icon={CalendarIcon} />
        <AccountRow href={BUSINESS_BILLING_DOCUMENTS_HREF} label="Счета и документы" Icon={ClipboardIcon} />
        <AccountRow href={BUSINESS_BILLING_REQUISITES_HREF} label="Реквизиты" Icon={BookIcon} />
      </nav>
    </div>
  );
}
